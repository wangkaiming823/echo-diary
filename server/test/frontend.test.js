import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { createApp } from '../app.js'
import { DiaryStore, api, openRecord } from '../../dist/storage.js'
import { analyzeMood, summarizeText } from '../../dist/compose.js'

test('emotion suggestions reflect negation and later feelings', () => {
  assert.notEqual(analyzeMood('今天一点也不开心'), analyzeMood('今天很开心'))
  assert.equal(
    analyzeMood('上午很紧张，但是下午终于放松了'),
    analyzeMood('放松'),
  )
  assert.equal(
    summarizeText('今天起得早。终于把设计做完了。'),
    '终于把设计做完了',
  )
})

test('frontend store writes, edits, exports and deletes against the same-origin server', async (t) => {
  const server = createApp({
    file: ':memory:',
    dist: fileURLToPath(new URL('../../dist/', import.meta.url)),
    env: {},
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const origin = 'http://127.0.0.1:' + server.address().port
  const originalFetch = globalThis.fetch
  let cookie = ''
  t.mock.method(globalThis, 'fetch', async (path, options = {}) => {
    const result = await originalFetch(new URL(path, origin), {
      ...options,
      headers: { ...options.headers, cookie },
    })
    const updated = result.headers.get('set-cookie')
    if (updated) cookie = updated.split(';')[0]
    return result
  })

  const indexHtml = await (await fetch('/')).text()
  for (const [, url] of indexHtml.matchAll(
    /(?:src|href)="([^"#]+\.(?:js|css))"/g,
  )) {
    const res = await fetch(url)
    assert.equal(res.status, 200, url)
    assert.match(res.headers.get('content-type'), /javascript|css/)
  }

  await api('register', 'POST', {
    name: 'smoke',
    password: 'local-service-test',
  })
  const store = new DiaryStore('smoke', true)
  const saved = await store.save({
    id: 'now',
    content: '傍晚看到了蓝鲸',
    mood: 1,
    media: [],
    openAt: 0,
  })
  await store.save({
    id: 'future',
    content: '未来的蓝鲸胶囊',
    mood: 2,
    media: [],
    openAt: Date.now() + 86400000,
  })
  const rows = await store.list()
  const sealed = rows.find((row) => !openRecord(row))
  assert.equal(sealed.content, undefined)
  const result = {
    fields: [['记下的事', ['傍晚看到了蓝鲸']]],
    themes: ['蓝鲸'],
    summary: '看到了蓝鲸',
  }
  // A response edited while enrichment is pending must survive its writeback.
  await store.patch(saved, { response: '我还记得' })
  const enriched = await store.patchEnrichment(saved, result)
  assert.equal(enriched.reply, '我还记得')
  assert.deepEqual(enriched.fields, result.fields)
  assert.deepEqual((await store.backup()).records[0].themes, result.themes)
  const changed = await store.patch(enriched, {
    content: '傍晚看到了海豚',
    mood: 0,
  })
  assert.equal(changed.fields, undefined)
  assert.equal(changed.themes, undefined)
  assert.equal(changed.summary, '')
  assert.equal(await store.patchEnrichment(saved, result), null)
  assert.equal((await store.list()).find(row => row.id === saved.id).content, '傍晚看到了海豚')
  assert.equal((await store.backup()).records.length, 1)
  await store.remove(changed)
  assert.equal(await store.patchEnrichment(saved, result), null)
  assert.deepEqual(
    (await store.list()).map((row) => row.id),
    ['future'],
  )
})

test('system picker media types retain recordings and handle missing information conservatively', async () => {
  const {mediaType} = await import('../../dist/storage.js')
  assert.equal(mediaType('audio/webm;codecs=opus', '我的录音'), 'audio/webm;codecs=opus')
  assert.equal(mediaType('', '照片.JPG'), 'image/jpeg')
  assert.equal(mediaType('application/octet-stream', '下载.m4a'), 'audio/mp4')
  for (const [type,name] of [['text/html','假.jpg'],['','photo.jpg.exe'],['','png'],['','bad.constructor'],['image/','photo'],['image/png\ntext/html','f.png']])
    assert.equal(mediaType(type,name), '')
})
