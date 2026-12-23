import test from 'node:test'
import assert from 'node:assert/strict'
import {buildLookup} from '../../dist/lookup.js'
import {sampleLibrary} from '../../dist/storage.js'

const when=new Date(2026,2,9,19,45)
const note=(id,content,more={})=>({id,content,time:+when,mood:0,...more})
const ids=(index,query,filters)=>index.search(query,filters,when).map(doc=>doc.row.id)

test('local lookup checks order and adjacency after intersecting inverted postings',()=>{
  const index=buildLookup([
    note('both','牵着小猫从窗边经过。',{summary:'早安 世界',themes:['周末'],time:+when-10}),
    note('one','窗前有一只小猫。'),
    note('pairs','小猫正困。昨天猫从窗口跑走了。'),
    note('fold','Ｃａｆｅ́ 开门了🌷。'),
  ])
  assert.deepEqual(ids(index,'猫'),['one','pairs','both'])
  assert.deepEqual(ids(index,'小猫从'),['both'])
  assert.deepEqual(ids(index,'  周末　窗边 小猫  世界 小猫 '),['both'])
  assert.deepEqual(ids(index,'从猫小'),[])
  assert.deepEqual(ids(index,'CAfé 🌷'),['fold'])
  assert.deepEqual(ids(index,'ＦＥ́'),['fold'])
  assert.deepEqual(ids(index,'#周末'),['both'])
  assert.deepEqual(ids(index,'开心'),[])
  assert.deepEqual(ids(index,'2026-03-09').length,4)
  index.clear()
  assert.deepEqual(ids(index,''),[])
})

test('sealed, due unread, examples and other local accounts are never examined or indexed',()=>{
  const guards=[
    {locked:true}, {openAt:1,seen:false}, {openAt:1,seen:'false'},
    {openAt:Date.now()+86400000,seen:true,locked:false}, {openAt:1,locked:true,seen:true},
    {openAt:NaN,seen:true,locked:false}, {openAt:'later',seen:true}, {openAt:-1,seen:true},
    {example:true}, {example:true,personal:true}, {account:'乙'},
  ].map((entry,i)=>Object.defineProperty(note('deny'+i,'',entry),'content',{
    get(){throw Error('must not touch this row')},
  }))
  const opened=note('ok','给未来的自己',{seen:true,openAt:1,reply:'来自春天的回信'})
  const legacy={...sampleLibrary().find(row=>!row.openAt),account:'访客',example:false}
  const guest=buildLookup([legacy,{...legacy,id:'written',personal:true}],{account:'访客'})
  assert.deepEqual(ids(guest,''),['written'])
  const local=note('local','散步',{account:'甲'})
  const index=buildLookup([...guards,...sampleLibrary(),legacy,opened,local],{account:'甲'})
  assert.deepEqual(ids(index,''),['ok','local'])
  assert.deepEqual(ids(index,'春天'),['ok'])
  assert.deepEqual(ids(index,'已拆胶囊'),['ok'])
  assert.deepEqual(ids(index,'',{kind:'capsule'}),['ok'])
  opened.seen=false
  assert.deepEqual(ids(index,'春天'),[])
  local.account='乙'
  assert.deepEqual(ids(index,'散步'),[])
})

test('filters intersect across mood, text and attachment type, never binary data or filenames',()=>{
  const index=buildLookup([
    note('image','有雨。',{media:[{type:'image/jpeg',name:'不展示.jpg',data:'私密字节'}]}),
    note('audio','雨中唱歌',{media:[{type:'audio/webm'},{type:'video/mp4'}],mood:1}),
    note('plain','今天下雨了。'),
    note('only','',{media:[{type:'video/mp4'}]}),
  ])
  assert.deepEqual(ids(index,'不展示'),[])
  assert.deepEqual(ids(index,'私密字节'),[])
  assert.deepEqual(ids(index,'雨',{kind:'image',mood:0}),['image'])
  assert.deepEqual(ids(index,'照片'),['image'])
  assert.deepEqual(ids(index,'语音 雨',{kind:'video'}),['audio'])
  assert.deepEqual(ids(index,'',{kind:'video'}),['audio','only'])
  assert.deepEqual(ids(index,'',{kind:'text'}),['plain'])
  assert.deepEqual(ids(index,'雨',{mood:'0'}),['image','plain'])
  assert.deepEqual(ids(index,'雨',{kind:'image',mood:1}),[])
})

test('date filters use local calendar days, Monday week starts and inclusive custom ranges',()=>{
  const rows=[0,1,6,7,8,9,29,30].map(days=>note('d'+days,'晨跑',{time:+new Date(2026,2,9-days,0,0)}))
  const index=buildLookup([...rows].reverse())
  assert.deepEqual(ids(index,'',{period:'today'}),['d0'])
  assert.deepEqual(ids(index,'',{period:'week'}),['d0'])
  assert.deepEqual(ids(index,'',{period:'month'}),['d0','d1','d6','d7','d8'])
  assert.deepEqual(ids(index,'',{period:'7'}),['d0','d1','d6'])
  assert.deepEqual(ids(index,'',{period:'30'}),['d0','d1','d6','d7','d8','d9','d29'])
  assert.deepEqual(ids(index,'晨跑',{period:'custom',from:'2026-03-02',to:'2026-03-03'}),['d6','d7'])
  assert.deepEqual(ids(index,'晨跑',{period:'custom',from:'2026-03-10',to:'2026-03-03'}),[])
})
