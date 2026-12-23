import { DatabaseSync } from 'node:sqlite'
import { randomBytes, createHash } from 'node:crypto'
import { mergeRecordPatch, normalizeMetadata, sameEnrichmentSource } from '../dist/enrichment.js'

export class RequestError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
export function check(test, message, status = 400) {
  if (!test) throw new RequestError(status, message)
}

export function openStore(file) {
  const db = new DatabaseSync(file)
  db.exec(`
    PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS users(
      id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, hash TEXT NOT NULL, salt TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions(
      token TEXT PRIMARY KEY, owner INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS records(
      owner INTEGER NOT NULL REFERENCES users(id), id TEXT NOT NULL, time INTEGER NOT NULL,
      openAt INTEGER NOT NULL, mood INTEGER NOT NULL, size INTEGER NOT NULL, seen INTEGER NOT NULL,
      revision INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY(owner,id)
    );
    CREATE INDEX IF NOT EXISTS record_dates ON records(owner,time);
    CREATE TABLE IF NOT EXISTS subscriptions(
      endpoint TEXT PRIMARY KEY, owner INTEGER NOT NULL REFERENCES users(id), subscription TEXT NOT NULL,
      sessionToken TEXT NOT NULL, retryAt INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS deliveries(
      endpoint TEXT NOT NULL REFERENCES subscriptions(endpoint) ON DELETE CASCADE,
      owner INTEGER NOT NULL, recordId TEXT NOT NULL,
      PRIMARY KEY(endpoint,owner,recordId),
      FOREIGN KEY(owner,recordId) REFERENCES records(owner,id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS capsule_expiry ON records(openAt) WHERE openAt>0;
  `)
  return db
}

export const MAX_MEDIA_BYTES = 16 * 1024 * 1024
const maxTime = 8640000000000000
const maxClockSkew = 5 * 60 * 1000

function stringField(value, limit) {
  check(
    typeof value === 'string' && value.length <= limit,
    '文本格式无效或过长',
  )
  return value
}

export function decodeFile(media) {
  check(media && typeof media === 'object', '附件格式无效')
  const type = stringField(media.type, 160)
  check(
    /^(image|video|audio)\/[\w.+-]+(?:;[^\r\n]*)?$/i.test(type),
    '附件必须是图片、音频或视频',
  )
  const data = stringField(media.data, Math.ceil(MAX_MEDIA_BYTES / 3) * 4)
  check(data.length % 4 === 0 && !/[^A-Za-z0-9+/=]/.test(data), '附件编码无效')
  const bytes = Buffer.from(data, 'base64')
  check(bytes.length > 0 && bytes.toString('base64') === data, '附件编码无效')
  return { type, data, bytes }
}

function recordContent(input) {
  const content = stringField(input.content ?? '', 32000)
  const summary = stringField(input.summary ?? '', 500)
  const response = stringField(input.response ?? '', 32000)
  const media = input.media ?? []
  check(Array.isArray(media) && media.length <= 12, '单条记录最多 12 个附件')
  let total = 0
  const normalized = media.map((m) => {
    const { type, data, bytes } = decodeFile(m)
    total += bytes.length
    check(total <= MAX_MEDIA_BYTES, '单条记录的附件合计不能超过 16 MB', 413)
    return { type, data, name: stringField(m.name ?? '', 256) }
  })
  check(content.trim() || normalized.length, '请写下内容或添加附件')
  const metadata = normalizeMetadata(content, input.fields, input.themes)
  check(metadata, '日记整理字段格式无效')
  return { content, media: normalized, summary, response, ...metadata }
}

export const hashToken = (raw) => createHash('sha256').update(raw).digest('hex')
export function newSession(db, user, now) {
  const raw = randomBytes(32).toString('base64url')
  db.prepare('DELETE FROM sessions WHERE expires<=?').run(now)
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(
    hashToken(raw),
    user.id,
    now + 30 * 86400000,
  )
  return raw
}

const fields = 'id,time,openAt,mood,size,seen,revision'
const projected =
  fields + ',CASE WHEN openAt <= ? THEN body ELSE NULL END AS body'
export function view(row) {
  const { body, ...meta } = row
  return {
    ...meta,
    seen: !!meta.seen,
    locked: body === null,
    ...(body === null ? {} : JSON.parse(body)),
  }
}
export function getOne(db, owner, id, now) {
  const row = db
    .prepare('SELECT ' + projected + ' FROM records WHERE owner=? AND id=?')
    .get(now, owner, id)
  check(row, '找不到这条记录', 404)
  return view(row)
}
export function listRecords(db, owner, now) {
  return db
    .prepare(
      'SELECT ' +
        projected +
        ' FROM records WHERE owner=? ORDER BY time DESC,id',
    )
    .all(now, owner)
    .map(view)
}
function stamp(value) {
  check(
    Number.isSafeInteger(value) && value >= 0 && value <= maxTime,
    '日期无效',
  )
  return value
}
function moodValue(value) {
  check(Number.isInteger(value) && value >= 0 && value <= 5, '情绪无效')
  return value
}
export function addRecord(db, owner, input, now, restoring = false) {
  const id = input.id ?? randomBytes(16).toString('hex')
  check(
    typeof id === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(id),
    '记录编号无效',
  )
  const openAt = stamp(input.openAt ?? 0)
  check(restoring || !openAt || openAt > now, '请选择未来的开封时间')
  check(!restoring || openAt <= now, '只能恢复已经解锁的记录')
  // Keep historical dates intact. A device a few minutes ahead must not put
  // a new entry in the future or change the server's capsule unlock clock.
  const requestedTime = stamp(input.time ?? now)
  check(restoring || requestedTime <= now + maxClockSkew, '记录时间不能晚于现在')
  const time = restoring ? requestedTime : Math.min(requestedTime, now)
  const mood = moodValue(input.mood ?? 0)
  const body = recordContent(input)
  const result = db
    .prepare('INSERT OR IGNORE INTO records VALUES(?,?,?,?,?,?,?,?,?)')
    .run(
      owner,
      id,
      time,
      openAt,
      mood,
      body.content.length,
      Number(restoring && !!input.seen),
      1,
      JSON.stringify(body),
    )
  check(result.changes === 1, '相同编号的记录已存在', 409)
  return getOne(db, owner, id, now)
}
export function editRecord(db, owner, id, input, now) {
  const current = getOne(db, owner, id, now)
  check(!current.locked, '胶囊到期后才能编辑', 423)
  check(
    input.revision === current.revision,
    '记录已在其他设备更新，请刷新后重试',
    409,
  )
  if (input.ifSource !== undefined)
    check(sameEnrichmentSource(current, input.ifSource), '日记内容已更新', 409)
  const body = recordContent(mergeRecordPatch(current, input))
  const mood = moodValue(input.mood ?? current.mood)
  const seen = input.seen ?? current.seen
  check(typeof seen === 'boolean', '已读状态无效')
  db.prepare(
    'UPDATE records SET body=?,size=?,mood=?,seen=?,revision=revision+1 WHERE owner=? AND id=?',
  ).run(
    JSON.stringify(body),
    body.content.length,
    mood,
    Number(seen),
    owner,
    id,
  )
  return getOne(db, owner, id, now)
}
