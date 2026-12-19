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

import { lifeInsights, pendingStories } from '../../dist/memory.js'

test('insights count distinct dates, require evidence and never include capsules', () => {
  const series=[1,4,12].map(n=>note(n,'下班去跑步了',{mood:1}))
  assert.equal(lifeInsights([...series,series[0],note(92,'跑步',{mood:2})],now)[0].count,3)
  for(const extra of [{locked:true},{openAt:1,seen:true},{mood:4},{content:'和小满跑步后绝交了'}])
    assert.deepEqual(lifeInsights([...series.slice(0,2),{...series[2],...extra}],now),[])
  assert.deepEqual(lifeInsights([series[0],series[0],series[1]],now),[])
})

test('follow up after the planned day, stop when resolved, answered or private',()=>{
  const plan=note(4,'后天要面试')
  assert.equal(pendingStories([plan],now)[0].name,'面试')
  assert.deepEqual(pendingStories([plan],now,new Set([plan.id])),[])
  for(const event of [note(1,'后天要面试'),note(1,'下周要面试'),note(1,'明天不去面试'),{...plan,openAt:1},{...plan,locked:true}]){
    assert.deepEqual(pendingStories([event],now),[])
    assert.deepEqual(memoryCandidates([event],now),[])
  }
  for(const content of ['面试已经结束了','面试取消了','面试通过了']){
    assert.deepEqual(pendingStories([plan,note(1,content)],now),[])
    assert.deepEqual(memoryCandidates([plan,note(1,content)],now),[])
  }
})

import { promisesFor } from '../../dist/memory.js'

test('scheduled check-ins use local midnight, stay scoped and read the current record only',()=>{
  const data=new Map()
  const storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)}
  const plans=promisesFor(storage,'device/me')
  const row=note(0,'一件小事')
  plans.change(row.id,3,now)
  const tomorrow=new Date(2026,11,16)
  assert.equal(plans.due([row],tomorrow),null)
  plans.change(row.id,1,now)
  assert.equal(plans.read().length,1)
  assert.ok(!JSON.stringify([...data.values()]).includes(row.content))
  assert.equal(promisesFor(storage,'cloud/me').due([row],tomorrow),null)
  assert.equal(plans.due([{...row,openAt:1,seen:true}],tomorrow),null)
  assert.equal(plans.due([{...row,locked:true}],tomorrow),null)
  assert.equal(plans.due([],tomorrow),null)
  assert.equal(plans.due([{...row,content:'修改后'}],tomorrow).sources[0].content,'修改后')
  plans.change(row.id,0)
  assert.equal(plans.due([row],tomorrow),null)
})
