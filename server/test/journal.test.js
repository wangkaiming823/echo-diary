import test from 'node:test'
import assert from 'node:assert/strict'
import {recommendations, extractedFields} from '../../dist/journal.js'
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
