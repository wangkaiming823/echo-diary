import test from 'node:test'
import assert from 'node:assert/strict'
import { memoryCandidates, chooseMemory } from '../../dist/memory.js'

const now = new Date(2026, 11, 15, 14)
const note = (days, content, extra = {}) => ({
  id: String(days), time: new Date(2026, 11, 15 - days, 9).getTime(), content, ...extra,
})
const history = [note(65,'我和小满一起爬山。'),note(14,'小满陪我去爬山。')]

test('long-term topics are grounded in previous journals and reflect edits and removals', () => {
  const choices = memoryCandidates(history, now)
  assert.deepEqual(choices.map(c=>c.name), ['小满','爬山'])
  assert.deepEqual(choices[0].sources.map(r=>r.id), ['14','65'])
  assert.match(choices[0].question,/小满陪我去爬山/)
  assert.deepEqual(memoryCandidates(history.slice(0,1), now), [])
  assert.deepEqual(memoryCandidates([history[0],note(14,'去买面包。')], now), [])
  assert.deepEqual(memoryCandidates(history, now, ['小满','爬山']), [])
})

test('avoid private capsules, sensitive events and duplicate mentions on one day', () => {
  for (const extra of [{openAt:1,seen:true},{openAt:1,seen:false},{locked:true}]) {
    assert.deepEqual(memoryCandidates([history[0],{...history[1],...extra}],now),[])
  }
  assert.deepEqual(memoryCandidates([history[0],history[0]],now),[])
  assert.equal(memoryCandidates([...history,note(1,'和小满绝交了。')],now).some(c=>c.name==='小满'),false)
})

test('supports an ongoing event and uses current context without citing today as history', () => {
  const plan = memoryCandidates([note(14,'报名了马拉松，刚开始准备。')],now)
  assert.equal(plan[0].name,'马拉松')
  const today = memoryCandidates([note(0,'小满来了。'),history[0]],now)
  assert.deepEqual(today[0].sources.map(r=>r.id), ['65'])
})

test('model chooses only an existing source and releases its session', async t => {
  const choices = memoryCandidates(history,now)
  let answer = '1', closed = 0
  t.after(()=>delete globalThis.LanguageModel)
  globalThis.LanguageModel = {
    availability: async ()=>'available',
    create: async ()=>({prompt: async ()=>answer,destroy:()=>closed++}),
  }
  const signal = new AbortController().signal
  assert.equal(await chooseMemory(choices,signal),choices[1])
  answer = 'invent a new memory'
  assert.equal(await chooseMemory(choices,signal),null)
  answer = '-1'
  assert.equal(await chooseMemory(choices,signal),false)
  assert.equal(closed,3)
})
