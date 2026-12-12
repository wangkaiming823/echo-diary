import test from 'node:test'
import assert from 'node:assert/strict'
import { modelStatus, summarizeOnDevice } from '../../dist/local-ai.js'

test('local summarization only creates models already available in the diary language', async (t) => {
  const original = globalThis.Summarizer
  t.after(() => {
    if (original === undefined) delete globalThis.Summarizer
    else globalThis.Summarizer = original
  })
  let ready = 'downloadable',
    sessions = 0,
    closed = 0
  globalThis.Summarizer = {
    availability: async (options) =>
      options.outputLanguage === 'zh' ? 'unavailable' : ready,
    create: async () => {
      sessions++
      return {
        summarize: async () => 'A quiet afternoon',
        destroy() {
          closed++
        },
      }
    },
  }
  assert.equal(await modelStatus('zh'), 'unavailable')
  assert.equal(
    await summarizeOnDevice('A quiet afternoon well spent at home.', 'en'),
    '',
  )
  assert.equal(sessions, 0)
  ready = 'available'
  assert.equal(
    await summarizeOnDevice('今天回到老家，在河边坐了一会儿。', 'en'),
    '',
  )
  assert.equal(sessions, 0)
  assert.equal(
    await summarizeOnDevice('A quiet afternoon well spent at home.', 'en'),
    'A quiet afternoon',
  )
  assert.equal(sessions, 1)
  assert.equal(closed, 1)
})
