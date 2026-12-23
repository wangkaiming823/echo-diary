import test from 'node:test'
import assert from 'node:assert/strict'
import {participation} from '../../dist/participation.js'

const DAY=86400000
const tick=()=>new Promise(resolve=>setImmediate(resolve))
const deferred=()=>{ let resolve; const promise=new Promise(r=>{resolve=r});return {promise,resolve} }
const ok={status:204}
function fixture({start='2026-12-31T15:59:59Z',hidden=false}={}) {
  const values=new Map()
  const requests=[]
  const events=new EventTarget()
  const timers=new Map()
  let seq=0,now=Date.parse(start),randomCalls=0
  const clock={
    setTimeout(fn,delay) { timers.set(++seq,{fn,time:now+delay});return seq },
    clearTimeout(id) { timers.delete(id) },
  }
  const storage={
    getItem(k) {
      // Do not accept accidental access to the account, settings or a diary.
      if(!k.startsWith('echo-pulse-v1')) throw Error('unexpected storage key')
      return values.get(k)??null
    },
    setItem(k,v) { values.set(k,String(v)) },
    removeItem(k) { values.delete(k) },
  }
  const random={getRandomValues(bytes) { randomCalls++;return bytes.fill(randomCalls) }}
  const state={
    values,requests,events,storage,timers,
    respond:async()=>ok,
    created:()=>randomCalls,
    fetcher:async(url,options)=>{
      const payload=JSON.parse(options.body)
      requests.push({url,options,payload})
      return state.respond(payload,options)
    },
    open(args={}) {
      return participation({storage,clock,now:()=>now,random,win:events,doc:events,locks:null,fetcher:state.fetcher,...args})
    },
    async visibility(hidden) {
      events.hidden=hidden
      events.dispatchEvent(new Event('visibilitychange'))
      await tick()
    },
    async advance(ms) {
      now+=ms
      for(const [id,timer] of timers) if(timer.time<=now && timers.delete(id)) timer.fn()
      await tick()
    },
    restore:()=>{events.dispatchEvent(new Event('online'));return tick()},
  }
  events.hidden=hidden
  return state
}

test('no opt-in means no requests, identifier, timers or diary access',async()=>{
  const f=fixture()
  const p=f.open()
  assert.equal(p.choice(),null)
  assert.equal(p.asked(),null)
  assert.equal(p.choose('yes'),false)
  p.visit();p.write();p.added()
  await f.visibility(false)
  await f.restore()
  assert.equal(f.values.size,0)
  assert.equal(f.timers.size,0)
  assert.equal(f.created(),0)
  assert.equal(await p.erase(),true)
  assert.equal(p.choice(),false)
  p.destroy()
  const next=f.open()
  assert.equal(next.choice(),false)
  assert.equal(next.visit(),false)
  const disabled=f.open({enabled:false})
  assert.equal(disabled.choose(true),false)
  assert.equal(disabled.asked(),null)
  const denied=f.open({storage:{getItem(){throw Error('blocked')},removeItem(){throw Error('blocked')}}})
  assert.equal(denied.choose(true),false)
  await tick()
  assert.equal(f.requests.length,0)
  assert.equal(f.created(),0)
})

test('opted-in browser sends only an ID, Beijing date and monotone stages, never caller content or credentials',async()=>{
  const f=fixture()
  const p=f.open()
  const privateText='不要上传日记、心情、搜索词或任何附件'
  assert.ok(p.choose(true));await tick()
  assert.equal(p.choice(),true)
  p.visit();p.visit();await tick()
  assert.equal(p.added(privateText),false)
  p.write({title:privateText});await tick()
  const shown=p.asked(privateText);await tick()
  assert.equal(shown,'2026-12-31')
  assert.ok(p.added(shown));await tick()
  p.added(shown);p.write();p.asked();await tick()
  assert.equal(f.requests.length,4)
  const id=f.requests[0].payload.id
  assert.match(id,/^[0-9a-f]{32}$/)
  for(const [i,{url,payload,options}] of f.requests.entries()) {
    assert.equal(url,'/api/diary-pulse')
    assert.equal(options.method,'POST')
    assert.equal(options.credentials,'omit')
    assert.equal(options.cache,'no-store')
    assert.equal(options.referrerPolicy,'no-referrer')
    assert.equal(options.redirect,'error')
    assert.deepEqual(options.headers,{'Content-Type':'text/plain;charset=UTF-8'})
    assert.deepEqual(payload,{id,days:[{date:'2026-12-31',flags:[1,3,7,15][i]}]})
  }
  assert.ok(!JSON.stringify([...f.values]).includes(privateText))
  p.destroy()
  const other=f.open()
  await tick()
  assert.equal(f.requests.length,4)
  assert.equal(f.created(),1)
  other.destroy()
  assert.equal(f.timers.size,0)
})

test('only visible pages count as visits and a midnight reply stays on the question date',async()=>{
  const f=fixture({hidden:true})
  const p=f.open()
  p.choose(true);await tick()
  assert.equal(f.requests.length,0)
  await f.visibility(false)
  const shown=p.asked();await tick()
  await f.advance(1100)
  assert.deepEqual(f.requests.at(-1).payload.days,[{date:'2027-01-01',flags:1}])
  p.added(shown);await tick()
  assert.deepEqual(f.requests.at(-1).payload.days,[{date:'2026-12-31',flags:15}])
  await f.visibility(true)
  await f.advance(DAY)
  assert.equal(f.requests.length,4)
  await f.visibility(false)
  assert.deepEqual(f.requests.at(-1).payload.days,[{date:'2027-01-02',flags:1}])
  p.destroy()
})

test('offline retries compact the strongest day stage, expire older days, reject malformed state and rotate after 90 idle days',async()=>{
  const f=fixture()
  f.respond=async()=>{throw Error('offline')}
  const p=f.open()
  p.choose(true)
  const shown=p.asked()
  p.added(shown)
  await tick()
  const id=f.requests.at(-1).payload.id
  await f.visibility(true)
  for (let d=1;d<=9;d++) {
    await f.advance(DAY)
    await f.visibility(false)
    p.write();await tick()
    await f.visibility(true)
  }
  await f.visibility(false)
  assert.equal(p.added(shown),false)
  await tick()
  assert.deepEqual(f.requests.at(-1).payload.days,Array.from({length:8},(_,i)=>({
    date:'2027-01-0'+(i+2), flags:3,
  })))
  const key=[...f.values.keys()].find(k=>k.endsWith('/3'))
  f.values.set(key,'diary and secret data')
  f.respond=async()=>({status:200}) // an HTML fallback is not an ack
  await f.restore()
  assert.doesNotMatch(JSON.stringify(f.requests),/secret data/)
  f.respond=async()=>ok
  const prior=f.requests.length
  await f.advance(300_001)
  assert.equal(f.requests.length,prior+1)
  await f.restore()
  assert.equal(f.requests.length,prior+1)
  await f.visibility(true)
  await f.advance(90*DAY)
  await f.visibility(false)
  assert.notEqual(f.requests.at(-1).payload.id,id)
  assert.equal(f.requests.at(-1).payload.days.length,1)
  assert.equal(f.created(),2)
  assert.ok(!JSON.stringify([...f.values]).includes(id))
  p.destroy()
})

test('late confirmations cannot erase progress from a second tab or overwrite its opt-out',async()=>{
  const f=fixture()
  const pending=deferred()
  const p=f.open()
  f.respond=()=>pending.promise
  p.choose(true);await tick()
  const id=f.requests[0].payload.id
  const q=f.open()
  const shown=q.asked()
  q.added(shown);await tick()
  assert.equal(f.requests.at(-1).payload.days[0].flags,15)
  assert.equal(f.requests.at(-1).payload.id,id)
  assert.equal(q.choose(false),true)
  const before=f.requests.length
  pending.resolve(ok)
  await tick()
  p.write();p.visit()
  await f.restore()
  assert.equal(f.requests.length,before)
  assert.deepEqual([...f.values.values()],['off'])
  assert.ok(p.choose(true))
  await tick()
  assert.notEqual(f.requests.at(-1).payload.id,id)
  assert.equal(q.added(shown),false)
  p.destroy();q.destroy()
})

test('forget waits for the existing write, deletes by ID only and stays paused on failure even on reload',async()=>{
  const f=fixture()
  const post=deferred()
  const p=f.open()
  f.respond=payload=>payload.forget?{status:503}:post.promise
  p.choose(true);await tick()
  const id=f.requests[0].payload.id
  const result=p.erase()
  assert.equal(p.pendingErase(),true)
  assert.equal(p.choice(),false)
  assert.equal(p.choose(true),false)
  p.write();p.asked();p.added();await tick()
  assert.equal(f.requests.length,1)
  post.resolve(ok)
  assert.equal(await result,false)
  assert.deepEqual(f.requests[1].payload,{id,forget:true})
  p.destroy()
  const q=f.open()
  await f.restore()
  assert.equal(f.requests.length,2)
  assert.equal(q.pendingErase(),true)
  assert.equal(q.choice(),false)
  f.respond=async()=>ok
  assert.ok(await q.erase())
  assert.deepEqual(f.requests[2].payload,{id,forget:true})
  assert.equal(q.pendingErase(),false)
  assert.equal(q.choice(),false)
  assert.deepEqual([...f.values.values()],['off'])
  await f.restore()
  assert.equal(f.requests.length,3)
  q.destroy()
})

test('an unattended open tab and network recovery do not manufacture next-day visits',async()=>{
  const f=fixture({start:'2026-12-31T08:00:00Z'})
  const p=f.open()
  p.choose(true);await tick()
  await f.advance(DAY)
  await f.restore()
  await f.advance(DAY)
  assert.equal(f.requests.length,1)
  f.events.dispatchEvent(new Event('pointerdown'))
  await tick()
  assert.deepEqual(f.requests.at(-1).payload.days,[{date:'2027-01-02',flags:1}])
  await f.advance(DAY)
  assert.equal(f.requests.length,2)
  p.write();await tick()
  assert.deepEqual(f.requests.at(-1).payload.days,[{date:'2027-01-03',flags:3}])
  p.destroy()
  f.events.dispatchEvent(new Event('focus'))
  await f.advance(DAY)
  assert.equal(f.requests.length,3)
  assert.equal(f.timers.size,0)
})

test('same-origin locks serialize deletion with a pending upload from another page',async()=>{
  const f=fixture()
  let last=Promise.resolve()
  const locks={request(name,fn){ last=last.then(fn,fn);return last }}
  const post=deferred()
  f.respond=payload=>payload.forget?ok:post.promise
  const p=f.open({locks})
  p.choose(true);await tick()
  const q=f.open({locks})
  q.write()
  const erase=q.erase()
  assert.equal(q.erase(),erase)
  await tick()
  assert.equal(f.requests.length,1)
  assert.equal(p.choice(),false)
  post.resolve(ok)
  assert.ok(await erase)
  assert.equal(f.requests.length,2)
  assert.deepEqual(f.requests[1].payload,{id:f.requests[0].payload.id,forget:true})
  assert.deepEqual([...f.values.values()],['off'])
  p.destroy();q.destroy()
})

test('stalled requests time out and retry, stopping permanently after opting out',async()=>{
  const f=fixture({start:'2026-12-29T08:00:00Z'})
  const p=f.open()
  f.respond=(_,opts)=>new Promise((resolve,reject)=>{
    opts.signal.addEventListener('abort',()=>reject(Error('timeout')))
  })
  p.choose(true);await tick()
  await f.advance(9_000)
  assert.ok(f.requests[0].options.signal.aborted)
  await f.advance(2_000)
  assert.equal(f.requests.length,2)
  assert.ok(p.choose(false))
  await f.advance(400_000)
  assert.equal(f.requests.length,2)
  assert.ok(f.requests[1].options.signal.aborted)
  assert.equal(f.timers.size,0)
  p.destroy()
})

test('rejects endpoints carrying query data, fragments, credentials or unsafe origins',async()=>{
  const f=fixture()
  for (const endpoint of ['/api/diary-pulse?q=secret','/path#secret','https://name:secret@example.com/path','//example.com/path','http://example.com/path']) {
    const p=f.open({endpoint})
    assert.equal(p.choose(true),false)
  }
  await tick()
  assert.equal(f.requests.length,0)
  assert.equal(f.created(),0)
})

test('a completed save can finish in the background but a hidden prompt is not an exposure',async()=>{
  const f=fixture({hidden:true})
  const p=f.open()
  p.choose(true)
  assert.equal(p.write(),false)
  await f.visibility(false)
  await f.visibility(true)
  assert.ok(p.write())
  assert.equal(p.asked(),null)
  await tick()
  assert.deepEqual(f.requests.map(r=>r.payload.days[0].flags),[1,3])
  p.destroy()
})
