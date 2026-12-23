import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { calendarDay, daysAgo, parsePulse } from '../../dist/api/_lib/contract.mjs'
import { aggregate, reportingApi } from '../../analytics/collector.mjs'

const schema=readFileSync(new URL('../../analytics/schema.sql',import.meta.url),'utf8')
const now=Date.parse('2027-01-01T16:00:00.000Z') // Jan 2, 00:00 in Beijing
const day=86400000
const base='https://pulse.example/api/'
const nonce=n=>n.toString(16).padStart(32,'0')
const packet=(n,...rows)=>({id:nonce(n),days:rows.map(([date,flags])=>({date,flags}))})

// Execute the real D1 statements and schema in SQLite. A failed batch must
// roll back earlier writes, just as it would on the reporting site.
function fixture(t) {
  const sqlite=new DatabaseSync(':memory:')
  t.after(()=>sqlite.close())
  sqlite.exec(schema)
  const db={
    prepare(sql) {
      const stmt=sqlite.prepare(sql)
      return {stmt,bind:(...args)=>({stmt,args})}
    },
    async batch(statements) {
      sqlite.exec('BEGIN')
      try {
        const rows=statements.map(({stmt,args=[]})=>({
          results:stmt.all(...args).map(row=>({...row})),
        }))
        sqlite.exec('COMMIT')
        return rows
      } catch (err) {
        sqlite.exec('ROLLBACK')
        throw err
      }
    },
  }
  async function send(payload,time=now) {
    const res=await reportingApi(new Request(base+'count',{
      method:'POST',body:JSON.stringify(payload),headers:{'Content-Type':'text/plain;charset=UTF-8'},
    }),db,time)
    assert.equal(res.status,204)
    assert.equal(await res.text(),'')
  }
  const rows=()=>({
    first:sqlite.prepare('SELECT * FROM pulse_first').all(),
    days:sqlite.prepare('SELECT * FROM pulse_day').all(),
  })
  return {db,send,rows}
}

test('Beijing midnight, leap days and the exact eight-date retry window',()=>{
  assert.equal(calendarDay(now-1),'2027-01-01')
  assert.equal(calendarDay(now),'2027-01-02')
  assert.equal(daysAgo(now,2),'2026-12-31')
  assert.equal(daysAgo(Date.parse('2028-02-29T16:00:00Z'),1),'2028-02-29')
  const all=packet(1,...Array.from({length:8},(_,i)=>[daysAgo(now,i),15]))
  assert.deepEqual(parsePulse(JSON.stringify(all),now),all)
  assert.equal(parsePulse(JSON.stringify(all),now-1),null)
  assert.equal(parsePulse(JSON.stringify(all),now+day),null)
})

test('only exact messages can write, including on streamed and malformed requests',async t=>{
  const {db,rows}=fixture(t)
  const good=packet(1,['2027-01-02',7])
  const raw=JSON.stringify(good)
  const bad=[
    '','{','null','[]','   ',JSON.stringify(raw),raw+' '.repeat(513),
    ...[
      {...good,id:'0'.repeat(31)},{...good,id:'x'.repeat(32)},{...good,id:123},
      {...good,account:'id'},{...good,diary:'text'},{...good,query:'search'},
      {...good,days:[{...good.days[0],mood:0}]},{...good,days:[{...good.days[0],title:'title'}]},
      {...good,forget:true},{id:good.id,forget:false},{id:good.id,forget:true,body:'text'},
      packet(1),packet(1,['2027-01-01',3],['2027-01-01',7]),
      packet(1,['2027-01-03',3]),packet(1,['2026-12-25',3]),packet(1,['2026-12-32',1]),
      ...[0,2,4,5,6,8,14,16,31,'7',true,null].map(flags=>packet(1,['2027-01-02',flags])),
    ].map(body=>JSON.stringify(body)),
  ]
  const chunks=(...parts)=>new ReadableStream({start(c){
    for (const part of parts) c.enqueue(part)
    c.close()
  }})
  const bytes=Buffer.from(raw)
  const stream=body=>({body,duplex:'half',headers:{'content-type':'text/plain'}})
  for (const {query='',...init} of [
    ...bad.map(body=>({body})),
    {method:'GET',body:undefined},{body:raw,query:'?text=private'},
    {body:raw,headers:{'content-type':'application/json'}},
    {body:raw,headers:{'content-type':'text/plain','content-length':'513'}},
    stream(chunks(bytes,Buffer.alloc(512,32))),
    stream(chunks(Buffer.from([0xff]),bytes)),
  ]) {
    const res=await reportingApi(new Request(base+'count'+query,{method:'POST',...init}),db,now)
    assert.equal(res.status,400)
    assert.equal(await res.text(),'')
  }
  assert.deepEqual(rows(),{first:[],days:[]})
  const split=stream(chunks(bytes.subarray(0,18),bytes.subarray(18)))
  const res=await reportingApi(new Request(base+'count',{method:'POST',...split}),db,now)
  assert.equal(res.status,204)
  assert.equal(rows().days.length,1)
})

test('out-of-order retries can advance first days but never downgrade or duplicate a supplement',async t=>{
  const {db,send,rows}=fixture(t)
  await send(packet(1,['2027-01-02',15]))
  const older=packet(1,['2027-01-02',1],['2026-12-31',3],['2026-12-30',1])
  await send(older)
  await send(older)
  await send(packet(1,['2026-12-29',1]))
  await send(packet(1,['2026-12-31',7]))
  const data=rows()
  assert.equal(data.first.length,1)
  assert.equal(data.days.length,4)
  assert.equal(JSON.stringify(data).includes(nonce(1)),false)
  const key=data.first[0].browser
  assert.match(key,/^[a-f0-9]{64}$/)
  assert.deepEqual({...data.first[0]},{
    browser:key,first_seen:'2026-12-29',first_written:'2026-12-31',last_seen:'2027-01-02',
  })
  assert.ok(data.days.every(d=>d.browser===key))
  assert.deepEqual(data.days.map(d=>d.flags).sort((a,b)=>a-b),[1,1,7,15])
  const report=await aggregate(db,7,now)
  assert.equal(report.totals.added,1)
  assert.equal(report.totals.asked,1)
  assert.equal(JSON.stringify(report).includes(key),false)
  assert.equal(JSON.stringify(report).includes(nonce(1)),false)
})

test('first visitors and first writers have separate next-day cohorts; unfinished days stay provisional',async t=>{
  const {db,send}=fixture(t)
  const a='2026-12-30',b='2026-12-31',c='2027-01-01',d='2027-01-02'
  await send(packet(1,[a,1],[b,15],[c,1])) // visits next day, later returns without writing
  await send(packet(2,[a,3],[b,15],[c,15])) // writes on consecutive days
  await send(packet(3,[b,7],[d,3])) // skips Jan 1
  await send(packet(4,[c,15],[d,3])) // returned today, still provisional
  await send(packet(5,[d,1]))
  await send(packet(6,[b,1],[d,15]))
  const report=await aggregate(db,7,now)
  assert.deepEqual(report.totals,{
    visitors:6,writers:5,asked:5,added:4,firstVisitors:6,firstWriters:5,
    matureVisitors:4,matureWriters:3,visitorReturns:2,writerReturns:2,writerRepeats:1,
  })
  assert.deepEqual(report.days.at(-3),{
    date:b,visitors:4,writers:3,asked:3,added:2,firstVisitors:2,firstWriters:2,
    visitorReturns:0,writerReturns:1,writerRepeats:0,
  })
  assert.equal(report.days.at(-2).writerRepeats,1)
  assert.deepEqual((await aggregate(db,7,now+day-1)).totals,report.totals)
  assert.deepEqual((await aggregate(db,7,now+day)).totals,{
    ...report.totals,matureVisitors:5,matureWriters:4,visitorReturns:3,writerReturns:3,writerRepeats:2,
  })
})

test('7/14/30/90-day ranges deduplicate across days and expire inactive browsers on reads',async t=>{
  const {db,send,rows}=fixture(t)
  for(const age of [90,89,30,29,14,13,7,6,0]){
    const date=daysAgo(now,age)
    await send(packet(age+1,[date,15]),now-age*day)
    await send(packet(200,[date,15]),now-age*day)
  }
  for(const [window,count] of [[7,2],[14,4],[30,6],[90,8]]) {
    const res=await reportingApi(new Request(base+'report?days='+window),db,now)
    assert.equal(res.status,200)
    assert.equal(res.headers.get('cache-control'),'private, no-store')
    const report=await res.json()
    assert.equal(report.days.length,window)
    assert.equal(report.days[0].date,daysAgo(now,window-1))
    assert.equal(report.days.at(-1).date,'2027-01-02')
    assert.equal(report.days.at(-2).visitors,0)
    assert.equal(report.since,daysAgo(now,89))
    assert.equal(report.totals.added,count+1)
    assert.equal(report.totals.firstVisitors,count)
    assert.equal(report.totals.firstWriters,count)
  }
  assert.equal(rows().first.length,9)
  assert.equal(rows().days.length,16)
  const expired=await aggregate(db,90,now+90*day)
  assert.equal(expired.since,null)
  assert.deepEqual(rows(),{first:[],days:[]})
})

test('withdrawal removes only the requested browser, including its first days, and is idempotent',async t=>{
  const {db,send,rows}=fixture(t)
  await send(packet(2,['2027-01-02',1]))
  const before=rows()
  await send(packet(1,['2026-12-31',15],['2027-01-01',3]))
  await send({id:nonce(1),forget:true})
  await send({id:nonce(1),forget:true})
  assert.deepEqual(rows(),before)
  await send({id:nonce(2),forget:true})
  assert.deepEqual(rows(),{first:[],days:[]})
  const report=await aggregate(db,7,now)
  assert.equal(report.since,null)
  assert.ok(Object.values(report.totals).every(value=>value===0))
})

test('unsupported routes, invalid windows and database failures never leak data',async t=>{
  const {db}=fixture(t)
  const failure={prepare(){throw Error('sensitive details')}}
  for (const [path,status,method='GET',connection=db] of [
    ['report?days=8',400],['report?days=07',400],['report',405,'POST'],['records',404],
    ['report',503,'GET',failure],
  ]) {
    const res=await reportingApi(new Request(base+path,{method}),connection,now)
    assert.equal(res.status,status)
    assert.equal(res.headers.get('cache-control'),'private, no-store')
    assert.equal(await res.text(),'')
  }
  const res=await reportingApi(new Request(base+'report'),db,now)
  assert.equal((await res.json()).days.length,14)
})
