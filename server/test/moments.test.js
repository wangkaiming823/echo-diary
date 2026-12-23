import test from 'node:test'
import assert from 'node:assert/strict'
import {moods} from '../../dist/storage.js'
import {localEnrichment} from '../../dist/enrichment.js'
import {pendingStories, promisesFor} from '../../dist/memory.js'
import {motifs, vignette} from '../../dist/vignettes.js'
import {
  isMoodOnly, isMoment, dailyOpening, afterMood, stampNames, motifFor, collectMoments,
  photoQuestion, momentReply, returnInvitation,
} from '../../dist/moments.js'

const date=new Date(2026,11,31,19,20)
const tomorrow=new Date(2027,0,1)
const note=(content,overrides={})=>({time:+date,id:'my-note',mood:0,content,...overrides})
const scenes=[
  ['rain','外面下雨了，忘带伞。'],
  ['table','下班买到了最后一个烤红薯。'],
  ['walk','骑车绕着公园转了一圈。'],
  ['pet','窗台的小猫在晒太阳。'],
  ['flower','阳台的月季终于开了。'],
  ['sea','海鸥停在帆船上。'],
  ['night','加班回家时，家里的灯还亮着。'],
  ['letter','给外婆写信。'],
]
test('a complete set of distinct self-contained stamps, with local questions for each',()=>{
  assert.deepEqual(motifs,scenes.map(([id])=>id))
  assert.equal(new Set(motifs.map(vignette)).size,8)
  for (const [id,text] of scenes) {
    assert.equal(motifFor(note(text)),id)
    assert.ok(stampNames[id])
    assert.match(vignette(id),/^<svg/)
    assert.doesNotMatch(vignette(id),/script|href|foreignObject|onload|url\(/i)
    assert.ok(momentReply(note(text)).question.endsWith('？'))
    assert.equal(dailyOpening(date,0,id).id,id)
  }
  assert.deepEqual(localEnrichment('下班买到了最后一个烤红薯。').themes,['烤红薯'])
})
test('opening changes with local date and time, offering eight subjects before repeating',()=>{
  for (const hour of [0,7,12,16,19,22]) {
    const local=new Date(2026,11,23,hour)
    const list=Array.from({length:8},(_,i)=>dailyOpening(local,i))
    assert.equal(new Set(list.map(it=>it.id)).size,8)
    assert.equal(new Set(list.map(it=>it.question)).size,8)
    assert.deepEqual(dailyOpening(local),list[0])
    assert.ok(list.every(it=>it.placeholder && it.question.endsWith('？')))
  }
  assert.notEqual(dailyOpening(date).question,dailyOpening(tomorrow).question)
  assert.equal(new Set(moods.map((_,i)=>afterMood(i).question)).size,6)
})
test('only real personal notes earn stamps, grouped newest first without changing the timeline',()=>{
  const older=note('下班那杯咖啡。',{time:+date-1})
  const later=note('早餐很香。',{time:+date+1,id:'b'})
  const photo=note('',{media:[{type:'image/png'}],id:'c'})
  const noNotes=[
    note(''),note('  '),note('小猫',{locked:true}),note('小猫',{example:true}),
    note('猫咪',{openAt:1,seen:true}),note('猫咪',{openAt:+tomorrow,seen:false}),
    ...moods.map((label,mood)=>note('此刻的心情是'+label+'。',{mood})),
  ]
  for(const row of noNotes) {
    assert.equal(isMoment(row),false)
    assert.equal(momentReply(row),null)
  }
  assert.ok(isMoodOnly(noNotes.at(-1)))
  assert.equal(momentReply(photo).question,photoQuestion)
  const list=[older,photo,...noNotes,later]
  const groups=collectMoments(list)
  assert.equal(groups.size,2)
  assert.deepEqual(groups.get('table'),[later,older])
  assert.equal(list[0],older)
  assert.ok(isMoment(note('此刻的心情是开心。因为猫咪来了。')))
})
test('one concrete follow-up respects privacy, refusal and negative or future events',()=>{
  assert.match(momentReply(note('烤红薯很好吃')).question,/烤红薯/)
  assert.doesNotMatch(momentReply(note('没吃到烤红薯')).question,/剥开/)
  assert.doesNotMatch(momentReply(note('明天去跑步')).question,/终点|那一段路/)
  assert.doesNotMatch(momentReply(note('咖啡',{mood:3})).question,/第一口/)
  for (const text of ['不想聊了','咖啡，别问','约在云朵路42号','手机 133 0000 0000','在医院等妈妈']) {
    assert.equal(momentReply(note(text)),null)
  }
  assert.equal(momentReply(note('妈妈的咖啡'),false),null)
})
test('ask tomorrow stores no quote, resolves the current version, and switches to a pending plan if relevant',()=>{
  const values=new Map()
  const store={getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value)}
  const plans=promisesFor(store,'this-account')
  const row=note('烤红薯')
  plans.change(row.id,1,date,true)
  assert.doesNotMatch(JSON.stringify([...values]),/红薯|剥开|闻到/)
  assert.equal(plans.due([row],date),null)
  const invite=r=>returnInvitation(plans.due([r],tomorrow),pendingStories([r],tomorrow))
  assert.equal(invite(row).question,momentReply(row).question)
  assert.equal(invite(row).motif,'table')
  assert.equal(invite(note('今天散步')).motif,'walk')
  assert.match(invite(note('明天和妈妈一起吃饭')).question,/和妈妈吃饭/)
  assert.equal(invite(note('保密，妈妈在医院。')).repeat,false)
  assert.doesNotMatch(JSON.stringify(invite(note('保密，妈妈在医院。'))),/妈妈|医院/)
  assert.equal(invite({...row,openAt:1,seen:true}),null)
  plans.change(row.id,0)
  assert.equal(invite(row),null)
})

import {postOnThisDay} from '../../dist/moments.js'

test('one voluntary look back, using real local anniversaries and excluding private, answered or downbeat records',()=>{
  const item=(y,m,d,id,extra={})=>note('咖啡和夕阳。',{id,time:+new Date(y,m-1,d,11),...extra})
  const now=new Date(2026,2,31,0,5)
  const yesterday=item(2026,3,30,'y'), week=item(2026,3,24,'w')
  const anniversary=item(2025,3,31,'a'), second=item(2025,3,31,'b')
  assert.equal(postOnThisDay([yesterday,week],now).row,week)
  assert.equal(postOnThisDay([yesterday,week,anniversary],now).row,anniversary)
  assert.equal(postOnThisDay([anniversary,second],now,{favorites:new Set(['b'])}).row,second)
  assert.equal(postOnThisDay([anniversary,week],now,{skip:new Set(['a'])}).row,week)
  for (const invalid of [item(2026,3,3,'feb-overflow'),item(2026,2,28,'feb'),{...week,example:true},
    {...week,openAt:1,seen:true},{...week,mood:3},{...week,content:'请保密'},{...week,content:'现在不想写'}])
    assert.equal(postOnThisDay([invalid],now),undefined)
  const before=new Date(2026,2,9,0,1)
  assert.equal(postOnThisDay([item(2026,3,8,'sun')],before).label,'昨天')
})
