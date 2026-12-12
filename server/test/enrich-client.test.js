import test from 'node:test'
import assert from 'node:assert/strict'
import { enrich } from '../../dist/enrich-client.js'

const record = { content: '今天夜跑。今天一点都不开心。明天打算休息。' }
const model = {
  fields: [
    ['记下的事', ['今天夜跑。']],
    ['当时的感受', ['今天一点都不开心。']],
    ['接下来的打算', ['明天打算休息。']],
  ],
  themes: ['跑步'],
  summary: '今天一点都不开心',
}

test('one request returns all card data without calling the legacy title model', async () => {
  let calls = 0
  const result = await enrich(record, {
    request: async (content, signal) => {
      calls++
      assert.equal(content, record.content)
      assert.equal(signal.aborted, false)
      return model
    },
    suggestTitle: () => assert.fail('unexpected second call'),
  })
  assert.equal(calls, 1)
  assert.deepEqual(result, model)
})

test('disabled, unavailable and invalid providers keep literal local fields', async () => {
  const local = await enrich(record)
  assert.deepEqual(local.themes, ['跑步'])
  assert.deepEqual(local.fields[1], ['当时的感受', ['今天一点都不开心。']])
  assert.deepEqual(await enrich(record, {request: async () => { throw Error('offline') }}), local)
  assert.deepEqual(await enrich(record, {request: async () => ({...model, summary:'开心'})}), local)
})

test('five-second deadline cancels the request and ignores its late response', async t => {
  t.mock.timers.enable({apis:['setTimeout']})
  let finish, signal
  const pending = enrich(record, {request: (_, s) => {
    signal = s
    return new Promise(resolve => { finish = resolve })
  }})
  t.mock.timers.tick(4999)
  assert.equal(signal.aborted, false)
  t.mock.timers.tick(1)
  assert.equal(signal.aborted, true)
  finish(model)
  assert.deepEqual(await pending, await enrich(record))
})
