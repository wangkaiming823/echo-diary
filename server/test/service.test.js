import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { generateKeyPairSync } from 'node:crypto'
import { createApp } from '../app.js'
import { enrichDiary } from '../enrich.js'
import { openStore, addRecord } from '../store.js'
import { validateEndpoint, sendDue, pushConfig } from '../push.js'

async function setup(t, provider) {
  const directory = await mkdtemp(join(tmpdir(), 'echo-diary-'))
  let now = Date.UTC(2026, 11, 12)
  const server = createApp({
    file: join(directory, 'db'),
    dist: new URL('../../dist', import.meta.url).pathname,
    env: {},
    provider,
    clock: () => now,
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve))
    await rm(directory, { recursive: true, force: true })
  })
  const url = 'http://127.0.0.1:' + server.address().port
  async function call(path, method = 'GET', body, cookie = '', headers = {}) {
    const res = await fetch(url + '/api/' + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie,
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    return {
      status: res.status,
      body: await res.json(),
      cookie: res.headers.get('set-cookie')?.split(';')[0],
    }
  }
  async function account(name, route = 'register') {
    const r = await call(route, 'POST', {
      name,
      password: 'sufficient-length-for-testing',
    })
    assert.equal(r.status, 200, JSON.stringify(r.body))
    return r.cookie
  }
  return {
    call,
    account,
    now,
    advance(ms) {
      now += ms
    },
  }
}

test('a sealed entry is inaccessible on both devices until the server unlocks it', async (t) => {
  const { call, account, now, advance } = await setup(t)
  const a = await account('owner'),
    second = await account('owner', 'login'),
    b = await account('another')
  const secret = {
    id: 'example',
    content: 'private contents',
    mood: 3,
    media: [{ type: 'audio/webm', data: 'AQID' }],
    summary: 'private title',
    openAt: now + 15000,
  }
  const created = await call('records', 'POST', secret, a)
  assert.equal(created.status, 200)
  assert.deepEqual(
    Object.keys(created.body.record).sort(),
    [
      'id',
      'time',
      'openAt',
      'mood',
      'size',
      'seen',
      'revision',
      'locked',
    ].sort(),
  )
  const list = await call('records', 'GET', undefined, second)
  assert.deepEqual(list.body.records, [created.body.record])
  const backup = await call('backup', 'GET', undefined, a)
  assert.deepEqual(backup.body, {
    version: 1, records: [], excludedLocked: 1, excludedUnseen: 0,
  })
  assert.equal(
    (await call('records/example', 'PATCH', { openAt: 0 }, second)).status,
    423,
  )
  assert.equal((await call('records/example', 'GET', undefined, b)).status, 404)
  assert.equal((await call('records/example', 'DELETE', {}, b)).status, 404)
  advance(15000)
  const opened = (await call('records/example', 'GET', undefined, second)).body
    .record
  assert.equal(opened.content, secret.content)
  assert.equal(opened.media[0].data, secret.media[0].data)
  assert.equal(opened.locked, false)
  // Reaching the deadline, viewing a metadata listing or reading the API
  // response must not put the private contents in the exported file.
  assert.deepEqual((await call('backup', 'GET', undefined, a)).body, {
    version: 1, records: [], excludedLocked: 0, excludedUnseen: 1,
  })
  assert.equal(
    (
      await call(
        'records/example',
        'PATCH',
        { revision: 1, response: 'after opening', seen: true },
        second,
      )
    ).status,
    200,
  )
  const afterOpen = (await call('backup', 'GET', undefined, a)).body
  assert.equal(afterOpen.excludedLocked, 0)
  assert.equal(afterOpen.excludedUnseen, 0)
  assert.equal(afterOpen.records.length, 1)
  assert.equal(afterOpen.records[0].content, secret.content)
  assert.equal(afterOpen.records[0].response, 'after opening')
  assert.equal(afterOpen.records[0].media[0].data, secret.media[0].data)
  assert.equal(
    (
      await call(
        'records/example',
        'PATCH',
        { revision: 1, content: 'stale' },
        a,
      )
    ).status,
    409,
  )
  assert.equal(
    (await call('records/example', 'DELETE', { revision: 1 }, a)).status,
    409,
  )
  assert.equal((await call('logout', 'POST', {}, second)).status, 200)
  assert.equal((await call('records', 'GET', undefined, second)).status, 401)
  assert.equal((await call('records', 'GET', undefined, a)).status, 200)
})

test('backdating preserves diary dates without advancing capsule access or rejecting legacy backups', async (t) => {
  const { call, account, now, advance } = await setup(t)
  const owner = await account('dates')
  const save = (id, time, openAt = 0) =>
    call('records', 'POST', { id, content: id, time, openAt }, owner)
  const old = Date.UTC(2024, 1, 29, 9, 30)
  assert.equal((await save('leap', old)).body.record.time, old)
  assert.equal((await save('epoch', 0)).body.record.time, 0)
  assert.equal((await save('bad', -1)).status, 400)
  assert.equal((await save('drift', now + 300000)).body.record.time, now)
  assert.equal((await save('future', now + 300001)).status, 400)
  assert.equal((await save('stale', old, old + 1)).status, 400)
  assert.equal((await save('unread', old, now + 1000)).body.record.locked, true)
  assert.equal((await save('locked', old, now + 2000)).body.record.locked, true)
  advance(1000)
  const mixed = (await call('backup', 'GET', undefined, owner)).body
  assert.deepEqual(mixed.records.map(row => row.id), ['drift', 'leap', 'epoch'])
  assert.equal(mixed.excludedLocked, 1)
  assert.equal(mixed.excludedUnseen, 1)
  const legacy = {id:'legacy', content:'from an old device', time:now + 86400000}
  const restored = await call('restore', 'POST', {version:1, records:[legacy]}, owner)
  assert.equal(restored.body.added, 1)
  assert.equal((await call('records/legacy', 'GET', undefined, owner)).body.record.time, legacy.time)
})

test('backup roundtrip preserves media and restore is atomic across validation errors', async (t) => {
  const { call, account, now } = await setup(t)
  const a = await account('owner')
  const input = {
    id: 'photo',
    content: 'sunset',
    mood: 1,
    media: [{ type: 'image/png', name: '夕阳.png', data: 'AAEC' }],
  }
  assert.equal(
    (
      await call('records', 'POST', input, a, {
        Origin: 'https://another.example',
      })
    ).status,
    403,
  )
  assert.equal((await call('records', 'POST', input, a)).status, 200)
  const backup = (await call('backup', 'GET', undefined, a)).body
  assert.deepEqual(backup.records[0].media, input.media)
  assert.equal(
    (await call('records/photo', 'DELETE', { revision: 1 }, a)).status,
    200,
  )
  const invalid = {
    version: 1,
    records: [
      ...backup.records,
      { ...input, id: 'bad', openAt: now + 86400000 },
    ],
  }
  assert.equal((await call('restore', 'POST', invalid, a)).status, 400)
  assert.equal(
    (await call('records', 'GET', undefined, a)).body.records.length,
    0,
  )
  const imported = (await call('restore', 'POST', backup, a)).body
  assert.deepEqual(imported, { added: 1, skipped: 0 })
  assert.deepEqual((await call('restore', 'POST', backup, a)).body, {
    added: 0,
    skipped: 1,
  })
  assert.equal(
    (await call('records/photo', 'GET', undefined, a)).body.record.content,
    'sunset',
  )
})

test('due push queue batches by device, marks success and forgets expired subscriptions', async (t) => {
  const db = openStore(':memory:')
  t.after(() => db.close())
  db.prepare('INSERT INTO users VALUES(1,?,?,?)').run('member', 'hash', 'salt')
  const now = Date.now()
  for (const id of ['one', 'two'])
    addRecord(db, 1, { id, content: 'private', openAt: now + 10 }, now)
  const endpoint = 'https://fcm.googleapis.com/fcm/send/some-device'
  const gone = 'https://updates.push.services.mozilla.com/wpush/v2/expired'
  for (const e of [endpoint, gone])
    db.prepare(
      'INSERT INTO subscriptions(endpoint,owner,subscription,sessionToken) VALUES(?,1,?,?)',
    ).run(e, '{}', 't')
  const calls = []
  const transport = async (url) => {
    calls.push(url)
    return url === gone ? 410 : 201
  }
  await sendDue(db, {}, now, transport)
  assert.equal(calls.length, 0)
  await sendDue(db, {}, now + 10, transport)
  assert.deepEqual(calls.sort(), [endpoint, gone].sort())
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM deliveries').get().n, 2)
  await sendDue(db, {}, now + 1000, transport)
  assert.equal(calls.length, 2)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM subscriptions').get().n, 1)
  assert.throws(() => validateEndpoint('https://example.com/endpoint'))
  const key = generateKeyPairSync('ec', {
    namedCurve: 'P-256',
  }).privateKey.export({ format: 'pem', type: 'pkcs8' })
  assert.equal(
    Buffer.from(
      pushConfig({
        VAPID_SUBJECT: 'mailto:admin@example.com',
        VAPID_PRIVATE_KEY: key,
      }).publicKey,
      'base64url',
    ).length,
    65,
  )
})

test('the enrichment route calls one adapter and validates its result against the original text', async (t) => {
  const content = '夜跑后，今天一点都不开心。'
  const result = {
    fields: [['当时的感受', ['今天一点都不开心。']]],
    themes: ['跑步'],
    summary: '今天一点都不开心',
  }
  let calls = 0
  let response = result
  const {call, account} = await setup(t, async (input, options) => {
    calls++
    assert.equal(input, content)
    assert.ok(options.signal instanceof AbortSignal)
    return response
  })
  assert.equal((await call('session')).body.enrichEnabled, true)
  assert.equal((await call('ai/enrich', 'POST', {content})).status, 401)
  const user = await account('writer')
  assert.equal((await call('ai/enrich', 'POST', {content: ''}, user)).status, 400)
  assert.equal(calls, 0)
  const enriched = await call('ai/enrich', 'POST', {content}, user)
  assert.equal(enriched.status, 200)
  assert.deepEqual(enriched.body, result)
  assert.equal(calls, 1)
  response = {...result, fields: [['当时的感受', ['我很开心']]]}
  assert.equal((await call('ai/enrich', 'POST', {content}, user)).status, 502)
})

test('the enrichment route is disabled until an adapter is supplied', async (t) => {
  const {call, account} = await setup(t)
  assert.equal((await call('session')).body.enrichEnabled, false)
  const user = await account('writer')
  assert.equal((await call('ai/enrich','POST',{content:'我的日记'},user)).status,503)
})

test('a hanging enrichment adapter is aborted after five seconds', async (t) => {
  t.mock.timers.enable({apis: ['setTimeout']})
  let adapterSignal
  const pending = enrichDiary({content:'一次夜跑'}, (_, {signal}) => {
    adapterSignal = signal
    return new Promise(() => {})
  }, {})
  t.mock.timers.tick(5000)
  await assert.rejects(pending, {status:504})
  assert.equal(adapterSignal.aborted, true)
})
