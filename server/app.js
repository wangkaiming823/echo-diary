import { createServer } from 'node:http'
import { randomBytes, scrypt as derive, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { resolve, extname, sep } from 'node:path'
import { readFile, stat } from 'node:fs/promises'
import {
  openStore,
  addRecord,
  editRecord,
  getOne,
  listRecords,
  hashToken,
  newSession,
  RequestError,
  check,
} from './store.js'
import { pushConfig, sendDue, validateEndpoint } from './push.js'
import { assist, enrichDiary, enrichmentProvider, EnrichmentError } from './ai.js'

const scrypt = promisify(derive)
const sessionName = 'echo_session'
const mediaTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
}
const mutating = (method) => ['POST', 'PATCH', 'DELETE'].includes(method)
const rawCookie = (req) =>
  (req.headers.cookie || '')
    .split(';')
    .map((v) => v.trim())
    .find((v) => v.startsWith(sessionName + '='))
    ?.slice(sessionName.length + 1) || ''

async function readJson(req, limit) {
  check(
    (req.headers['content-type'] || '').split(';')[0] === 'application/json',
    '仅接受 JSON',
    415,
  )
  check(Number(req.headers['content-length'] || 0) <= limit, '请求过大', 413)
  const buffers = []
  let length = 0
  for await (const chunk of req) {
    length += chunk.length
    check(length <= limit, '请求过大', 413)
    buffers.push(chunk)
  }
  let body
  try {
    body = JSON.parse(Buffer.concat(buffers).toString('utf8') || '{}')
  } catch {
    throw new RequestError(400, '请求格式无效')
  }
  check(
    body && typeof body === 'object' && !Array.isArray(body),
    '请求格式无效',
  )
  return body
}

export function createApp({
  file, dist, env = process.env, clock = Date.now, provider = enrichmentProvider,
}) {
  const db = openStore(file)
  const config = pushConfig(env)
  const failures = new Map()
  const windowMs = 15 * 60000
  function allow(key, limit, now) {
    if (failures.size > 4096) {
      for (const [k, v] of failures) if (v.until <= now) failures.delete(k)
      check(failures.size <= 8192, '请求过多，请稍后再试', 429)
    }
    const previous = failures.get(key)
    const v =
      previous && previous.until > now
        ? previous
        : { count: 0, until: now + windowMs }
    v.count++
    failures.set(key, v)
    check(v.count <= limit, '请求过多，请稍后再试', 429)
  }
  function clearDevice(token) {
    db.prepare('DELETE FROM subscriptions WHERE sessionToken=?').run(token)
    db.prepare('DELETE FROM sessions WHERE token=?').run(token)
  }
  function cookie(res, value) {
    const secure =
      env.NODE_ENV === 'production' || env.PUBLIC_ORIGIN?.startsWith('https:')
    res.setHeader(
      'Set-Cookie',
      sessionName +
        '=' +
        value +
        '; HttpOnly; Path=/; SameSite=Lax; Max-Age=' +
        (value ? 2592000 : 0) +
        (secure ? '; Secure' : ''),
    )
  }
  function quota(owner) {
    const { size } = db
      .prepare(
        'SELECT SUM(length(CAST(body AS BLOB))) AS size FROM records WHERE owner=?',
      )
      .get(owner)
    check(
      (size || 0) <= 64 * 1024 * 1024,
      '账号存储已满，请导出或整理附件',
      413,
    )
  }
  function atomic(fn) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      db.exec('COMMIT')
      return result
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
  }
  async function api(req, res, path) {
    const now = clock(),
      method = req.method
    const raw = rawCookie(req),
      token = hashToken(raw)
    let user = db
      .prepare(
        'SELECT id,name FROM users JOIN sessions ON owner=id WHERE token=? AND expires>?',
      )
      .get(token, now)
    const session = () => ({
      user: user ? { name: user.name } : null,
      now,
      pushKey: config?.publicKey || null,
      aiEnabled: !!env.OPENAI_API_KEY,
      enrichEnabled: typeof provider === 'function',
    })
    if (path === '/api/session' && method === 'GET') return session()
    if (mutating(method)) {
      const origin = req.headers.origin
      check(
        !origin ||
          origin === (env.PUBLIC_ORIGIN || 'http://' + req.headers.host),
        '请求来源不匹配',
        403,
      )
      check(
        req.headers['sec-fetch-site'] !== 'cross-site',
        '请求来源不匹配',
        403,
      )
    }
    if (
      (path === '/api/login' || path === '/api/register') &&
      method === 'POST'
    ) {
      const body = await readJson(req, 2048)
      const name =
        typeof body.name === 'string' ? body.name.trim().normalize('NFKC') : ''
      check(
        name.length >= 2 && name.length <= 48 && !/[\x00-\x1f\x7f]/.test(name),
        '账号名称需为 2 至 48 个字符',
      )
      check(
        typeof body.password === 'string' &&
          body.password.length >= 10 &&
          body.password.length <= 128,
        '密码需为 10 至 128 个字符',
      )
      allow('auth:' + req.socket.remoteAddress, 60, now)
      allow('user:' + name, 15, now)
      const existing = db
        .prepare('SELECT id,name,hash,salt FROM users WHERE name=?')
        .get(name)
      const salt =
        path === '/api/register'
          ? randomBytes(16).toString('hex')
          : existing?.salt || 'dbdedc0c3c986cdd27b68ccc2b365367'
      const key = await scrypt(body.password, salt, 64, {
        N: 32768,
        r: 8,
        p: 1,
        maxmem: 64 * 1024 * 1024,
      })
      if (path === '/api/register') {
        const row = db
          .prepare('INSERT OR IGNORE INTO users(name,hash,salt) VALUES(?,?,?)')
          .run(name, key.toString('hex'), salt)
        check(row.changes === 1, '账号名已被使用', 409)
        user = { id: row.lastInsertRowid, name }
      } else {
        check(
          existing && timingSafeEqual(key, Buffer.from(existing.hash, 'hex')),
          '账号或密码不正确',
          401,
        )
        user = existing
      }
      if (raw) clearDevice(token)
      cookie(res, newSession(db, user, now))
      return session()
    }
    check(user, '请先登录', 401)
    const owner = user.id
    if (path === '/api/logout' && method === 'POST') {
      if (
        req.headers['content-type'] ||
        Number(req.headers['content-length'] || 0) > 0
      )
        await readJson(req, 2048)
      clearDevice(token)
      cookie(res, '')
      user = null
      return session()
    }
    if (path === '/api/records') {
      if (method === 'GET') return { records: listRecords(db, owner, now), now }
      if (method === 'POST') {
        const input = await readJson(req, 24 * 1024 * 1024)
        return atomic(() => {
          const record = addRecord(db, owner, input, now)
          quota(owner)
          return { record, now }
        })
      }
    }
    const match = /^\/api\/records\/([\w-]{1,80})$/.exec(path)
    if (match) {
      if (method === 'GET')
        return { record: getOne(db, owner, match[1], now), now }
      if (method === 'PATCH') {
        const input = await readJson(req, 24 * 1024 * 1024)
        return atomic(() => {
          const record = editRecord(db, owner, match[1], input, now)
          quota(owner)
          return { record, now }
        })
      }
      if (method === 'DELETE') {
        const input = await readJson(req, 2048)
        const record = getOne(db, owner, match[1], now)
        check(
          input.revision === record.revision,
          '记录已在其他设备更新，请刷新后重试',
          409,
        )
        const deleted = db
          .prepare('DELETE FROM records WHERE owner=? AND id=? AND revision=?')
          .run(owner, match[1], input.revision)
        check(deleted.changes === 1, '记录已更新，请刷新后重试', 409)
        return { ok: true, now }
      }
    }
    if (path === '/api/backup' && method === 'GET') {
      const records = listRecords(db, owner, now)
      const unlocked = records.filter((row) => !row.locked)
      const visible = unlocked.filter((row) => !row.openAt || row.seen)
      return {
        version: 1,
        records: visible,
        excludedLocked: records.length - unlocked.length,
        excludedUnseen: unlocked.length - visible.length,
      }
    }
    if (path === '/api/restore' && method === 'POST') {
      const data = await readJson(req, 80 * 1024 * 1024)
      check(
        data.version === 1 &&
          Array.isArray(data.records) &&
          data.records.length <= 20000,
        '备份格式无效',
      )
      return atomic(() => {
        let added = 0,
          skipped = 0
        for (const r of data.records) {
          check(r && typeof r.id === 'string' && !r.locked, '备份包含无效记录')
          if (
            db
              .prepare('SELECT 1 FROM records WHERE owner=? AND id=?')
              .get(owner, r.id)
          ) {
            skipped++
            continue
          }
          addRecord(db, owner, r, now, true)
          added++
        }
        quota(owner)
        return { added, skipped }
      })
    }
    if (path === '/api/push' && (method === 'POST' || method === 'DELETE')) {
      const data = await readJson(req, 16384)
      if (method === 'DELETE') {
        check(typeof data.endpoint === 'string', '通知订阅无效')
        db.prepare(
          'DELETE FROM subscriptions WHERE owner=? AND endpoint=?',
        ).run(owner, data.endpoint)
      } else {
        check(config, '服务器尚未配置推送', 503)
        const endpoint = validateEndpoint(data.subscription?.endpoint).href
        db.prepare(
          'INSERT INTO subscriptions(endpoint,owner,subscription,sessionToken) VALUES(?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET owner=excluded.owner,sessionToken=excluded.sessionToken,retryAt=0',
        ).run(endpoint, owner, '{}', token)
      }
      return { ok: true }
    }
    if (method === 'POST' && path === '/api/ai/enrich') {
      if (provider) {
        allow('ai:' + owner, 12, now)
        allow('ai:global', 120, now)
      }
      return enrichDiary(await readJson(req, 192 * 1024), provider, env)
    }
    if (
      method === 'POST' &&
      (path === '/api/ai/summary' || path === '/api/ai/transcribe')
    ) {
      check(env.OPENAI_API_KEY, '服务端尚未启用 AI', 503)
      allow('ai:' + owner, 12, now)
      allow('ai:global', 120, now)
      return assist(
        path.split('/').pop(),
        await readJson(req, 24 * 1024 * 1024),
        env,
      )
    }
    throw new RequestError(404, '找不到此接口')
  }
  const http = createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cache-Control', 'no-store')
    try {
      const path = new URL(req.url, 'http://localhost').pathname
      if (path.startsWith('/api/')) {
        const data = await api(req, res, path)
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.end(JSON.stringify(data))
      } else {
        check(
          req.method === 'GET' || req.method === 'HEAD',
          '不支持此操作',
          405,
        )
        const root = resolve(dist)
        const file = resolve(
          root,
          '.' + decodeURIComponent(path === '/' ? '/index.html' : path),
        )
        check(file.startsWith(root + sep), '路径无效', 404)
        const info = await stat(file).catch(() => null)
        check(info?.isFile(), '文件不存在', 404)
        res.setHeader(
          'Content-Type',
          mediaTypes[extname(file)] || 'application/octet-stream',
        )
        res.end(req.method === 'HEAD' ? undefined : await readFile(file))
      }
    } catch (err) {
      if (res.headersSent) {
        res.end()
        return
      }
      const known = err instanceof RequestError || err instanceof EnrichmentError
      res.statusCode = known ? err.status : 500
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.end(
        JSON.stringify({
          error: known ? err.message : '服务器暂时无法处理请求',
        }),
      )
    }
  })
  let sending = false
  const timer = setInterval(async () => {
    if (sending || !config) return
    sending = true
    try {
      await sendDue(db, config, clock())
    } catch {
      console.error('Push queue processing failed')
    } finally {
      sending = false
    }
  }, 10000)
  timer.unref()
  http.on('close', () => {
    clearInterval(timer)
    db.close()
  })
  return http
}
