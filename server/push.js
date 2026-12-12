import { createPrivateKey, createPublicKey, createSign } from 'node:crypto'
import { check } from './store.js'

const browserGateways = [
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
  'push.apple.com',
  'notify.windows.com',
]
export function validateEndpoint(value) {
  check(typeof value === 'string' && value.length <= 4096, '通知订阅无效')
  let url
  try {
    url = new URL(value)
  } catch {
    check(false, '通知地址无效')
  }
  const allowed = browserGateways.some(
    (h) => url.hostname === h || url.hostname.endsWith('.' + h),
  )
  check(
    allowed &&
      url.protocol === 'https:' &&
      !url.port &&
      !url.username &&
      !url.password &&
      !url.hash,
    '不支持此推送服务',
  )
  return url
}

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
export function pushConfig(env) {
  if (!env.VAPID_PRIVATE_KEY || !env.VAPID_SUBJECT) return null
  const subject = new URL(env.VAPID_SUBJECT)
  if (!['mailto:', 'https:'].includes(subject.protocol))
    throw new Error('VAPID_SUBJECT must be a contact URL')
  const key = createPrivateKey(env.VAPID_PRIVATE_KEY.replaceAll('\\n', '\n'))
  const jwk = createPublicKey(key).export({ format: 'jwk' })
  if (jwk.crv !== 'P-256') throw new Error('VAPID key must be P-256')
  const publicKey = Buffer.concat([
    Buffer.from([4]),
    Buffer.from(jwk.x, 'base64url'),
    Buffer.from(jwk.y, 'base64url'),
  ]).toString('base64url')
  return { key, publicKey, subject: subject.href }
}

export async function deliver(endpoint, config, now) {
  const url = validateEndpoint(endpoint)
  const token =
    b64({ typ: 'JWT', alg: 'ES256' }) +
    '.' +
    b64({
      aud: url.origin,
      exp: Math.floor(now / 1000) + 3600,
      sub: config.subject,
    })
  const signer = createSign('SHA256')
  signer.update(token)
  const signature = signer
    .sign({ key: config.key, dsaEncoding: 'ieee-p1363' })
    .toString('base64url')
  const result = await fetch(url, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
    headers: {
      TTL: '86400',
      Authorization:
        'vapid t=' + token + '.' + signature + ', k=' + config.publicKey,
    },
  })
  await result.body?.cancel()
  return result.status
}

export async function sendDue(db, config, now = Date.now(), send = deliver) {
  if (!config) return
  const pending = db
    .prepare(
      `SELECT s.endpoint,s.owner,r.id FROM subscriptions s
    JOIN records r ON s.owner=r.owner AND r.openAt>0 AND r.openAt<=? AND r.seen=0
    LEFT JOIN deliveries d ON s.endpoint=d.endpoint AND r.owner=d.owner AND r.id=d.recordId
    WHERE d.recordId IS NULL AND s.retryAt<=? ORDER BY r.openAt LIMIT 60`,
    )
    .all(now, now)
  const groups = new Map()
  for (const row of pending) {
    if (!groups.has(row.endpoint)) groups.set(row.endpoint, [])
    groups.get(row.endpoint).push(row)
  }
  await Promise.all(
    [...groups].map(async ([endpoint, rows]) => {
      let status
      try {
        status = await send(endpoint, config, now)
      } catch {
        status = 503
      }
      // The subscription may have been removed or reassigned while the request was in flight.
      const owner = rows[0].owner
      if (
        !db
          .prepare('SELECT 1 FROM subscriptions WHERE endpoint=? AND owner=?')
          .get(endpoint, owner)
      )
        return
      if (status === 404 || status === 410) {
        db.prepare(
          'DELETE FROM subscriptions WHERE endpoint=? AND owner=?',
        ).run(endpoint, owner)
      } else if (status >= 200 && status < 300) {
        const mark = db.prepare(
          'INSERT OR IGNORE INTO deliveries SELECT ?,owner,id FROM records WHERE owner=? AND id=?',
        )
        for (const row of rows) mark.run(endpoint, owner, row.id)
      } else {
        db.prepare('UPDATE subscriptions SET retryAt=? WHERE endpoint=?').run(
          now + 5 * 60000,
          endpoint,
        )
      }
    }),
  )
}
