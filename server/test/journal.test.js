import test from 'node:test'
import assert from 'node:assert/strict'
import {nextDayPlan, createHighlightHistory, recommendations, extractedFields} from '../../dist/journal.js'
import {localEnrichment, normalizeEnrichment, normalizeMetadata, normalizeTitle} from '../../dist/enrichment.js'
const noon=(d)=>new Date(2026,11,d,12).getTime()
const saved=(id,d,mood,content,extra={})=>({id,time:noon(d),mood,content,...extra})
const history=[
  saved('newer',7,1,'今天和同事讨论了项目'),
  saved('older',2,4,'开会被问到项目进度'),
  saved('other',5,1,'去海边散步'),
  saved('locked',1,1,'同事项目',{locked:true}),
  saved('same-day',10,1,'同事项目'),
]
test('related reflections use earlier open entries and show their chronology',()=>{
  const entry=saved('now',10,1,'项目得到认可')
  const result=recommendations(entry,history,null,noon(10))
  assert.deepEqual(result.cards.map(r=>r.id),['older','newer'])
  assert.equal(result.related,true)
})
test('comfort selects positive memories and unrelated entries stay off the receipt',()=>{
  const result=recommendations(saved('now',10,3,'有点累'),history,null,noon(10))
  assert.deepEqual(result.cards.map(r=>r.id).sort(),['newer','other'])
  assert.equal(recommendations(saved('now',10,1,'雪莲'),history,null,noon(10)).related,false)
  assert.deepEqual(recommendations(null,[]).cards,[])
})
test('structured entries quote the speaker and omit unmentioned fields',()=>{
  assert.deepEqual(extractedFields('跑完五公里。我觉得开心。明天打算休息。'),[
    ['记下的事',['跑完五公里。']],['当时的感受',['我觉得开心。']],['接下来的打算',['明天打算休息。']],
  ])
  assert.deepEqual(extractedFields(''),[])
})

test('highlights include all three positive moods and only opened past memories', () => {
  const now = noon(10)
  const rows = [
    saved('calm',4,0,'晚霞'), saved('happy',5,1,'散步'), saved('excited',6,2,'旅行'),
    saved('sad',7,3,'想家'), saved('today',10,1,'今天'), saved('later',11,1,'明天'),
    saved('due',2,1,'未拆',{openAt:noon(8),seen:false,locked:false}),
    saved('opened',1,0,'已拆',{openAt:noon(8),seen:true,locked:false}),
  ]
  for (const mood of [null,0,1,2,3,4,5]) {
    const latest = mood === null ? null : saved('latest',10,mood,'量子纠缠',{themes:[]})
    const result = recommendations(latest,rows,null,now)
    assert.deepEqual(result.cards.map(r=>r.id).sort(), ['calm','excited','happy','opened'])
    assert.equal(result.title, mood >= 3 ? '那些还不错的日子' : '过去的高光时刻')
  }
})

test('themes take precedence; growth shows the five most recent matches in chronological order', () => {
  const rows = Array.from({length:6}, (_,i)=>saved(String(i),i+1,3,'完成训练',{themes:['跑步']}))
  rows.push(saved('dinner',7,1,'和跑步小组聚餐',{themes:['聚餐']}))
  const current = saved('now',10,2,'五公里',{themes:['跑步']})
  const result = recommendations(current,rows,null,noon(10))
  assert.equal(result.title,'一路走来的「跑步」')
  assert.deepEqual(result.cards.map(r=>r.id),['1','2','3','4','5'])
  const legacy = recommendations(saved('now',10,1,'跑完五公里'),[
    saved('run',3,1,'昨天夜跑'), saved('meal',5,1,'聚餐'),
  ],null,noon(10))
  assert.deepEqual(legacy.cards.map(r=>r.id),['run'])
})

test('anniversary pins the most recent qualifying year and last entry of that day', () => {
  const rows = [
    {id:'old',time:new Date(2022,11,10,12).getTime(),mood:1},
    {id:'am',time:new Date(2025,11,10,8).getTime(),mood:2},
    {id:'pm',time:new Date(2025,11,10,19).getTime(),mood:0},
    {id:'late',time:new Date(2025,11,10,23).getTime(),mood:5},
    ...Array.from({length:8},(_,i)=>saved(String(i),i+1,1,'过去')),
  ]
  const result = recommendations(null,rows,null,noon(10))
  assert.equal(result.anniversary.id,'pm')
  assert.equal(result.cards[0].id,'pm')
  assert.equal(result.cards.length,6)
})

test('only seen cards are deprioritized across visits, isolated per account; seven-day window expires', () => {
  const store = new Map()
  const storage = {getItem:key=>store.get(key),setItem:(key,value)=>store.set(key,value)}
  const visit = account => createHighlightHistory(account,storage,()=>0.5)
  const rows = Array.from({length:9},(_,i)=>saved(String(i),1,1,'以前'))
  const pick = (visit,d) => recommendations(null,rows,visit,noon(d)).cards.map(r=>r.id)
  const first = visit('a')
  const cards = pick(first,10)
  first.shown(cards.slice(0,2),noon(10))
  assert.deepEqual(pick(first,10),cards)
  assert.deepEqual(pick(visit('a'),11),['2','3','4','5','6','7'])
  assert.deepEqual(pick(visit('b'),11),cards)
  assert.deepEqual(pick(visit('a'),17),['2','3','4','5','6','7'])
  assert.deepEqual(pick(visit('a'),18),cards)
  first.shown(rows.map(r=>r.id),noon(10))
  assert.equal(pick(visit('a'),11).length,6)
})

test('homepage carousel ranks topic cards by content and mood instead of chronology', () => {
  const rows = [
    saved('short',1,0,'跑步',{themes:['跑步']}),
    saved('detailed',6,1,'今天终于绕着河岸跑完了整整五公里',{themes:['跑步']}),
    saved('sealed',2,1,'以前跑步的记录'.repeat(15),{themes:['跑步'],openAt:noon(7),seen:false}),
  ]
  const latest = saved('now',10,1,'跑步',{themes:['跑步']})
  assert.deepEqual(recommendations(latest,rows,null,noon(10),true).cards.map(r=>r.id),['detailed','short'])
  assert.deepEqual(recommendations(null,rows,null,noon(10),true).cards.map(r=>r.id),['detailed','short'])
})

test('enrichment preserves negation, caps titles by code point and normalizes running themes', () => {
  const content = '答辩结束了。今天一点都不开心。明天打算夜跑。'
  const local = localEnrichment(content)
  assert.deepEqual(local.fields, [
    ['记下的事', ['答辩结束了。']],
    ['当时的感受', ['今天一点都不开心。']],
    ['接下来的打算', ['明天打算夜跑。']],
  ])
  assert.deepEqual(local.themes, ['答辩', '跑步'])
  assert.deepEqual(normalizeEnrichment(content, {...local, themes: ['答辩', '夜跑', '跑了五公里']}), local)
  assert.equal(normalizeTitle(content, '开心'), '')
  for (const invalid of [
    {summary: '美好的一天'},
    {themes: ['工作']},
    {fields: [['当时的感受', ['很开心。']]]},
    {fields: [['当时的感受', ['开心。']]]},
    {fields: [['记下的事', ['今天一点都不开心。']]]},
  ]) {
    assert.equal(normalizeEnrichment(content, {...local, ...invalid}), null)
  }
  const emoji = '🌻'.repeat(16)
  assert.equal(localEnrichment(emoji).summary, '🌻'.repeat(15))
  assert.equal(normalizeTitle(emoji, emoji), '')
})

test('short titles end on a complete clause when one is available', () => {
  assert.equal(localEnrichment('好开心，和小满绕着小河散步，路过一家开到深夜的书店。').summary, '和小满绕着小河散步')
  assert.equal(localEnrichment('昨天和室友散步，风很轻，心情很平静。').summary, '昨天和室友散步')
  assert.equal(localEnrichment('今天并没有去爬山，朋友也没有从远方回来。').summary, '今天并没有去爬山')
  assert.equal(localEnrichment('今天很开心。').summary, '今天很开心')
})

test('fallback metadata remains valid when a negation precedes a split or there are no topics', () => {
  for (const content of ['并不是我觉得开心。', '不是我打算休息。', '今天一点都不开心', '', '🎹']) {
    const {fields, themes} = localEnrichment(content)
    assert.deepEqual(normalizeMetadata(content, fields, themes), {fields, themes})
  }
  assert.deepEqual(localEnrichment('今天一点都不开心').themes, [])
  assert.ok(localEnrichment('今天练习小提琴。').themes.includes('小提琴'))
})

test('same-theme echoes use saved themes and canonical keywords for older entries', () => {
  const source = saved('now', 12, 2, '期待周末', {themes: ['跑步']})
  const prior = [
    saved('legacy', 1, 1, '跑了五公里'),
    saved('enriched', 3, 0, '系好鞋带出门了', {themes: ['跑步']}),
    saved('no-theme', 2, 1, '夜跑', {themes: []}),
    saved('different', 5, 1, '散步时看到夜跑的人', {themes: ['散步']}),
    saved('sealed', 7, 1, '夜跑', {locked: true}),
  ]
  const result = recommendations(source, prior, null, noon(12))
  assert.equal(result.title, '一路走来的「跑步」')
  assert.deepEqual(result.cards.map(row => row.id), ['legacy', 'enriched'])
})

test('follow up on yesterday’s explicit plans only, including across year boundaries', () => {
  const now = new Date(2027, 0, 1, 9)
  const plan = saved('plan', 31, 4, '明天要答辩了，好紧张。')
  assert.deepEqual(nextDayPlan([plan], now), {id: 'plan', question: '昨天你说「明天要答辩了」，今天怎么样了？'})
  assert.equal(nextDayPlan([plan], new Date(2027, 0, 2)), null)
  assert.equal(nextDayPlan([plan], new Date(2026, 11, 31)), null)
  for (const content of ['明天不用答辩了','明天要面试，但已经取消了','今天跑步了','明天不想去跑步']) {
    assert.equal(nextDayPlan([{...plan,content}], now), null)
  }
  for (const extra of [{locked:true}, {openAt:1,seen:true}, {openAt:1,seen:false}]) {
    assert.equal(nextDayPlan([{...plan,...extra}], now), null)
  }
})

import {weekMarks} from '../../dist/journal.js'
test('weekly stamps show only the latest visible mood per day, across the year boundary',()=>{
  const now=new Date(2027,0,2,18)
  const row=(n,mood,more={})=>({time:+new Date(2027,0,2-n,mood+1),mood,...more})
  const result=weekMarks([row(7,2),row(6,1),row(2,4),row(2,0),row(1,5,{locked:true}),row(0,0,{openAt:1,seen:true})],now)
  assert.equal(result.days,2)
  assert.deepEqual(result.marks.map(r=>r.mood),[1,undefined,undefined,undefined,4,undefined,undefined])
})
