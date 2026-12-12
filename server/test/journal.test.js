import test from 'node:test'
import assert from 'node:assert/strict'
import {recommendations, extractedFields} from '../../dist/journal.js'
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
  const result=recommendations(entry,history)
  assert.deepEqual(result.cards.map(r=>r.id),['older','newer'])
  assert.equal(result.related,true)
})
test('comfort selects positive memories and unrelated entries stay off the receipt',()=>{
  const result=recommendations(saved('now',10,3,'有点累'),history)
  assert.deepEqual(result.cards.map(r=>r.id).sort(),['newer','other'])
  assert.equal(recommendations(saved('now',10,1,'雪莲'),history).related,false)
  assert.deepEqual(recommendations(null,[]).cards,[])
})
test('structured entries quote the speaker and omit unmentioned fields',()=>{
  assert.deepEqual(extractedFields('跑完五公里。我觉得开心。明天打算休息。'),[
    ['记下的事',['跑完五公里。']],['当时的感受',['我觉得开心。']],['接下来的打算',['明天打算休息。']],
  ])
  assert.deepEqual(extractedFields(''),[])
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
    saved('different', 5, 1, '散步时看到夜跑的人', {themes: ['散步']}),
    saved('sealed', 7, 1, '夜跑', {locked: true}),
  ]
  const result = recommendations(source, prior)
  assert.equal(result.title, '一路走来的「跑步」')
  assert.deepEqual(result.cards.map(row => row.id), ['legacy', 'enriched'])
})
