import {test} from 'node:test'
import assert from 'node:assert/strict'
import {companionMemory,passages,priorNotes,returnNotes} from '../../dist/companion-memory.js'
import {webcrypto} from 'node:crypto'

function local(){
  const store=new Map()
  return {setItem:(k,v)=>store.set(k,v),getItem:k=>store.get(k)??null,removeItem:k=>store.delete(k),
    dump:()=>[...store.values()].join('')}
}
const date=(day,hour=9)=>new Date(2026,11,day,hour)
const row=(id,day,content,fields={})=>({id,time:+date(day),content,openAt:0,...fields})
const a=row('a',18,'明天是我第一次上台。小满说她会坐在第一排，可我还是怕第一句就唱错。')
const b=row('b',21,'第一句果然唱错了。小满在台下接住了第二句，我俩都笑了。')
const sound='“明天是我第一次上台”\n后来，小满说的那件事怎么样了？'

test('the first-run story works with actual journal entries, even across months',()=>{
  const db=local(), book=companionMemory(db,'device/one')
  const before=book.index([a],true,date(18))
  assert.deepEqual(before.reminders,[+date(19,19)])
  assert.deepEqual(before.choices,[])
  assert.equal(book.index([a],true,date(19)).choices[0].id,'a')
  const after=book.index([b,a],true,date(160))
  assert.equal(after.threads.length,1)
  assert.equal(after.people[0].name,'小满')
  assert.deepEqual(after.threads[0].sources,[a,b])
  assert.deepEqual(after.choices,[])
  assert.deepEqual(priorNotes(after,b),[a])
  assert.deepEqual(priorNotes(after,a),[])
  assert.equal(db.dump(),'')
})

test('manual links, retraction, forgetting, cancellation and restoration are scoped by account',()=>{
  const db=local(), book=companionMemory(db,'a'),other=companionMemory(db,'b')
  function read(){return companionMemory(db,'a').index([a,b],true,date(30))}
  book.connect('b','')
  assert.equal(read().threads.length,2)
  assert.deepEqual(priorNotes(read(),b),[])
  book.connect('b',null)
  assert.equal(read().threads.length,1)
  book.connect('b','a')
  const otherRow={...b,content:'今天出门买了一本新书。'}
  assert.equal(book.index([otherRow,a],true,date(30)).threads.length,1)
  book.plans.change(a.id,1,date(18))
  book.change('dismissed',[a.id])
  assert.equal(book.index([a],true,date(19)).choices.length,0)
  assert.equal(book.plans.read().length,0)
  book.change('hidden',[a.id,b.id])
  assert.equal(read().threads.length,0)
  assert.equal(other.index([a,b],true,date(30)).notes.length,2)
  assert.deepEqual(read().hidden,[a,b])
  book.change('hidden',[a.id],false)
  assert.deepEqual(read().notes,[a])
  assert.equal(db.dump().includes('小满'),false)
  assert.deepEqual(book.index([a],false,date(19)).notes,[])
})

test('confirmed excerpts never contain identifiers, media, future text, capsules or private data',()=>{
  const db=local(), book=companionMemory(db,'one')
  const excluded=[
    {...b,id:'c',openAt:+date(19)}, {...b,id:'d',openAt:+date(31)},
    {...b,id:'e',draft:true}, {...b,id:'f',private:true}, {...b,id:'g',example:true},
    row('z',17,'别告诉别人，密码是abc456'),row('t',22,'今天发生的事不要记住，别问。'),row('q',30,'出去玩')
  ]
  const clean={...a,media:[{name:'friend.jpg'}],summary:'Private',fields:{where:'somewhere'}}
  const current=book.index([...excluded,clean],true,date(22))
  assert.deepEqual(current.notes,[clean])
  assert.deepEqual(passages(current.threads,'reply',date(22)),[{text:a.content,daysAgo:4,group:1}])
  assert.deepEqual(passages([{sources:excluded}],'review',date(22)),[])
})

test('tomorrow saves one question only. It expires, cancels and follows source edits without crossing accounts',async()=>{
  const db=local(), scope='device/me', note=returnNotes(db,scope,webcrypto)
  const book=companionMemory(db,scope)
  const due=+date(19,0)
  book.plans.change('a',1,date(18))
  assert.equal(await note.set(a,due,sound,()=>false),false)
  assert.equal(await note.set(a,due,'没有问题。'),false)
  assert.equal(await note.set({...a,openAt:due},due,sound),false)
  assert.equal(await note.set(a,due,sound),true)
  assert.equal(db.dump().includes('第一次上台'),false)
  assert.equal(await note.due(a,due,date(18)),undefined)
  assert.equal(await note.due(a,due,date(19)),sound.split('\n')[1])
  assert.equal(await returnNotes(db,'other',webcrypto).due(a,due,date(19)),undefined)
  assert.equal(await note.due({...a,content:'改成别的安排。'},due,date(19)),undefined)
  assert.equal(note.has('a'),false)
  for(const [rows,day,plans] of [[[a,b],21,book.plans.read()],[[a],27,book.plans.read()],[[a],19,[]],[[],19,book.plans.read()]]){
    await note.set(a,due,sound)
    note.clean(book.index(rows,true,date(day)),plans)
    assert.equal(note.has('a'),false)
  }
})

test('a saved continuation can share a timestamp with its explicit parent, never a future source',()=>{
  const db=local(), book=companionMemory(db,'scope')
  const last={...b,id:'c',content:'小满接住那句的时候，我笑得差点忘了第三句。'}
  book.connect('c','b')
  const result=book.index([last,b,a],true,date(21))
  assert.deepEqual(result.threads[0].sources,[a,b,last])
  assert.deepEqual(priorNotes(result,b),[a])
  assert.deepEqual(priorNotes(result,last),[a,b])
  book.connect('b','c')
  assert.equal(book.index([last,b,a],true,date(21)).notes.length,3)
})

test('nicknames introduced in an older note remain useful across years and vanish with their source',()=>{
  const old=row('mia',-801,'安安是我的大学室友。毕业那天我们在操场坐到了天黑。')
  const newDay=row('now',9,'安安寄来的明信片到了，还是那张操场的照片。')
  const book=companionMemory(local(),'personal')
  const index=book.index([newDay,old],true,date(20))
  assert.deepEqual(index.people.find(p=>p.name==='安安').sources,[old,newDay])
  assert.deepEqual(priorNotes(index,newDay),[old])
  book.change('hidden',['mia'])
  assert.deepEqual(book.index([newDay,old],true,date(20)).people,[])
  const someone=row('third',10,'我的同事叫Mia。')
  const unrelated=row('else',13,'Miami 今天很暖和。')
  assert.equal(book.index([someone,unrelated],true,date(20)).people[0].count,1)
})

test('the index and excerpt builder do not even read excluded capsule text',()=>{
  const book=companionMemory(local(),'a')
  const locked=[{sealed:true},{openAt:+date(3)},{capsule:true},{draft:true},{hidden:true},{type:'capsule'}]
    .map((fields,i)=>Object.defineProperty(row(String(i),1,'',fields),'content',{get(){throw Error('opened a capsule')}}))
  assert.equal(book.index(locked,true,date(4)).notes.length,0)
  assert.deepEqual(passages([{sources:locked}],'review',date(4)),[])
})

test('only yesterday’s last visible concern can reappear, locally, below actual appointments',()=>{
  const db=local(), book=companionMemory(db,'mine')
  const worry=row('w',22,'我还是有点担心阿哲会误会我说的那句话。')
  const read=(rows,day=23,gentle=true)=>book.index(rows,true,date(day),gentle)
  assert.deepEqual(read([worry]).choices.map(c=>c.kind),['concern'])
  assert.deepEqual(read([worry]).reminders,[])
  assert.deepEqual(read([worry],23,false).choices,[])
  assert.deepEqual(read([worry],22).choices,[])
  assert.deepEqual(read([worry],24).choices,[])
  assert.equal(db.dump(),'')
  for(const late of ['阿哲回消息了。','不想聊，别再提。','我们和好了。','这是个秘密。']){
    const newer=row('n',23,late)
    assert.deepEqual(read([worry,newer]).choices,[])
  }
  for(const text of ['我最担心的事已经解决。','我一直担心阿哲，但现在放心了。','我还是担心下周会下雨。','我还是担心那件事，不想聊了。','我不担心这件事。']) {
    assert.deepEqual(read([row('x',22,text)]).choices,[],text)
  }
  book.plans.change('w',1,date(22))
  assert.deepEqual(read([worry]).choices.map(c=>c.kind),['appointment'])
  book.change('dismissed',['w'])
  assert.deepEqual(read([worry]).choices,[])
  book.change('hidden',['w'])
  assert.deepEqual(read([worry]).notes,[])
})
