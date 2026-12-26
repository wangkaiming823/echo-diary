import test from 'node:test'
import assert from 'node:assert/strict'
import {plantsFor,visitingNote,encodeGift,decodeGift,bouquetSelection} from '../../dist/garden-model.js'
import {openingRound,choiceIcon} from '../../dist/seeds.js'
import {flowerNames,flowerSvg} from '../../dist/botany.js'
import {visitorNames,visitorSvg} from '../../dist/visitors.js'
import {companionMemory,eligible} from '../../dist/companion-memory.js'
import {composeDraftKey,pendingSlot} from '../../dist/compose.js'

const today = new Date(2026,11,19,10)
const tomorrow = new Date(2026,11,20,10)
const row={id:'r',time:+today,mood:1,content:'和小林在湖边看见两只白鸟。',media:[]}

test('the garden is rebuilt from real moments, including media and excluding sensitive or forgotten text',()=>{
  const reject=[null,{},...[
    {id:'hidden'}, {example:true,personal:true},{private:true}, {hidden:true},{status:'draft'},
    {locked:true}, {sealed:true}, {deleted:true}, {saved:false}, {draft:true}, {isDraft:true},
    {type:'capsule'}, {type:'deleted'}, {type:'draft'}, {capsule:true}, {openAt:1,seen:true,locked:false},
    {time:Infinity}, {time:NaN}, {time:+tomorrow}, {mood:6}, {mood:-1}, {mood:1.5},
    {content:'此刻的心情是开心。'}, {content:' '}, {content:'请保密，今天真的很开心。'},
    {content:'不想再说一个字'}, {content:'柜子密码是 123456。'},
  ].map(o=>({...row,...o}))]
  const photo={...row,id:'photo',time:+today-10,content:'',media:[{type:'image/png'}]}
  const flowers=plantsFor([...reject,photo,row],new Set(['hidden']),today)
  assert.deepEqual(flowers.map(f=>f.id),['r','photo'])
  assert.equal(eligible(photo),false)
  assert.equal(JSON.stringify(flowers).includes('小林'),false)
  assert.equal(JSON.stringify(flowers).includes('image'),false)
  assert.equal(flowers[0].full,false)
  for(const next of ['还有一只在树上。','\n树上还有一只','  \n  真好']) {
    const edited={...row,mood:2,content:row.content+next}
    assert.deepEqual(plantsFor([edited],undefined,today),[{...flowers[0],mood:2,full:true}])
  }
  for(const content of ['啊！！！','好开心。   ','   ？！','笔记！\n']) {
    assert.equal(plantsFor([{...row,content}],undefined,today)[0].full,false)
  }
  assert.deepEqual(plantsFor([row],new Set([row.id]),today),[])
  assert.deepEqual(plantsFor([]),[])
})

test('a postmark never opens a pending plan or a dismissed, hidden, scheduled or separated story',()=>{
  const data=new Map()
  const book=companionMemory({getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)},'device/X')
  const pick=(r=row,enabled=true,state={})=>{
    const index=book.index([r],enabled,tomorrow)
    return visitingNote(index,book.read(),book.plans.read(),new Set(),state,tomorrow)
  }
  assert.equal(pick().row.id,row.id)
  assert.equal(pick().label,'昨天')
  assert.equal(pick(row,false),undefined)
  assert.equal(pick({...row,mood:3}),undefined)
  assert.equal(pick(row,true,{id:row.id}),undefined)
  for(const content of ['后天和妈妈一起吃火锅。','下周三和小满去看展，很期待。','明天去参加面试。'])
    assert.equal(pick({...row,content,mood:2}),undefined)
  book.plans.change(row.id,7,today)
  assert.equal(pick(),undefined)
  book.plans.change(row.id,0)
  for(const flag of ['hidden','dismissed','separate']){
    book.change(flag,[row.id])
    assert.equal(pick(),undefined)
    book.change(flag,[row.id],false)
    assert.ok(pick())
  }
})

test('the daily deck has 30 choices and a new face across both a save and midnight',()=>{
  const first=openingRound(today,0,0,true)
  assert.deepEqual(first.choices.map(c=>c.name),['重播','暂停','快进'])
  const seen=new Set()
  for(let i=0;i<10;i++) {
    const round=openingRound(today,0,i*2,true)
    assert.equal(round.choices.length,3)
    assert.equal(openingRound(today,0,i*2+1,true).choices,undefined)
    for(const c of round.choices) {
      seen.add(c.question)
      assert.ok(c.placeholder.length)
      assert.ok(choiceIcon(c.icon).includes('svg'))
    }
  }
  assert.equal(seen.size,30)
  for(let count=1;count<23;count++){
    const saved=openingRound(today,count)
    assert.notEqual(saved.question,openingRound(today,count+1).question)
    assert.notEqual(saved.question,openingRound(tomorrow,count).question)
  }
  assert.doesNotMatch(choiceIcon('<script>'),/script/)
})

test('a gift link allows only flower choices and a fixed wish, never a record or metadata',()=>{
  const all=Array.from({length:9},(_,i)=>({...row,mood:i%6,full:true,variant:11}))
  for(let n=1;n<=9;n++)for(let c=0;c<4;c++){
    const selected=all.slice(0,n)
    const link=encodeGift(selected,c)
    assert.match(link,/^#flowers=[0-3][a-f]{1,9}$/)
    const received=decodeGift(link)
    assert.deepEqual(received,{caption:c,flowers:bouquetSelection(selected)})
    assert.deepEqual(Object.keys(received.flowers[0]).sort(),['full','mood','variant'])
    assert.equal(link,encodeGift(selected.map(({mood})=>({mood})),c))
  }
  for(const bad of ['#flowers=4b','#flowers=-1f','#flowers=0','#flowers=0ggg','#flowers=0aaaaabbbbb',
    '#flowers=0b?name=1','#flowers=0f%00','#flowers=0a\n','#flowers=0<script>','?flowers=1a','#flower=1a'])
    assert.equal(decodeGift(bad),undefined)
  for(const flowers of [[],[null],[{mood:-1}],[{mood:'1'}],[...all,all[0]]])assert.throws(()=>encodeGift(flowers))
  assert.throws(()=>encodeGift(all,4))
})

test('garden and gift writing slots cannot take over ordinary, quick, capsule or follow-up drafts',()=>{
  const account='device/a'
  const opts=[{},{inline:true},{startSealed:true},{followUp:{id:'abc'}},{gardenSource:'plant'},{gardenSource:'gift'}]
  const slots=opts.map(o=>{
    const key=composeDraftKey({account,...o})
    assert.equal(pendingSlot('device/b',key),undefined)
    const slot=pendingSlot(account,key)
    assert.ok(slot)
    assert.equal(composeDraftKey({account,resumeSlot:slot}),key)
    return slot
  })
  assert.equal(new Set(slots).size,opts.length)
  assert.equal(pendingSlot(account,JSON.stringify([account,'garden/secret'])),undefined)
})

test('the art is self-contained, including both growth stages, all six plants and three messengers',()=>{
  assert.equal(flowerNames.length,6)
  assert.equal(visitorNames.length,3)
  for(let mood=0;mood<6;mood++)for(let v=0;v<12;v++)for(const full of [true,false]){
    const art=flowerSvg(mood,v,full)
    assert.equal(art.includes('blossom-twin'),full)
    assert.equal(art.includes('blossom-head'),true)
    assert.doesNotMatch(art,/<script|<image|<foreignObject|href=|url\(/i)
  }
  for(let kind=0;kind<3;kind++)assert.notEqual(visitorSvg(kind),visitorSvg(kind,false))
})
