import {calendarDay,daysAgo,pulseBody} from '../dist/api/_lib/contract.mjs'

const secureHeaders={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}
const empty=status=>new Response(null,{status,headers:secureHeaders})
const digest=async id=>{
  const input=new TextEncoder().encode('echo-pulse/1/'+id)
  const bytes=await crypto.subtle.digest('SHA-256',input)
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('')
}
function prune(db,now) {
  const first=daysAgo(now,89)
  return [
    db.prepare('DELETE FROM pulse_day WHERE day < ?').bind(first),
    db.prepare('DELETE FROM pulse_first WHERE last_seen < ?').bind(first),
  ]
}
export async function recordPulse(db,body,now) {
  const key=await digest(body.id)
  if (body.forget) {
    await db.batch([
      db.prepare('DELETE FROM pulse_day WHERE browser=?').bind(key),
      db.prepare('DELETE FROM pulse_first WHERE browser=?').bind(key),
    ])
    return
  }
  // The whole outbox is a single transaction. Old retries can bring a first
  // day forward but cannot erase a supplement or create an extra visitor.
  const days=body.days.slice().sort((a,b)=>a.date.localeCompare(b.date))
  const first=days[0].date, last=days.at(-1).date
  const firstWrite=days.find(d=>d.flags>=3)?.date || null
  await db.batch([
    ...prune(db,now),
    db.prepare(`INSERT INTO pulse_first(browser,first_seen,first_written,last_seen)
      VALUES(?,?,?,?) ON CONFLICT(browser) DO UPDATE SET
        first_seen=min(first_seen,excluded.first_seen),
        last_seen=max(last_seen,excluded.last_seen),
        first_written=CASE WHEN excluded.first_written IS NULL THEN first_written
          WHEN first_written IS NULL THEN excluded.first_written
          ELSE min(first_written,excluded.first_written) END`).bind(key,first,firstWrite,last),
    ...days.map(d=>db.prepare(`INSERT INTO pulse_day(browser,day,flags) VALUES(?,?,?)
      ON CONFLICT(browser,day) DO UPDATE SET flags=max(flags,excluded.flags)`).bind(key,d.date,d.flags)),
  ])
}

const measures = {
  visitors:'1',writers:'d.flags>=3',asked:'d.flags>=7',added:'d.flags=15',
  firstVisitors:'d.day=f.first_seen',firstWriters:'d.day=f.first_written',
  visitorReturns:'d.day=f.first_seen AND n.flags IS NOT NULL',
  writerReturns:'d.day=f.first_written AND n.flags IS NOT NULL',
  writerRepeats:'d.day=f.first_written AND n.flags>=3',
}
const returns=new Set(['visitorReturns','writerReturns','writerRepeats'])
function query(db,first,today,cutoff) {
  const fields=[]
  const metrics=cutoff ? {...measures,matureVisitors:measures.firstVisitors,matureWriters:measures.firstWriters} : measures
  const bindings=[]
  for (const [name,criteria] of Object.entries(metrics)) {
    const mature=!!cutoff && (returns.has(name)||name.startsWith('mature'))
    if(mature) bindings.push(cutoff)
    fields.push('COUNT('+(cutoff?'DISTINCT ':'')+'CASE WHEN '+criteria+
      (mature?' AND d.day<=?':'')+' THEN d.browser END) AS '+name)
  }
  return db.prepare('SELECT '+(cutoff?'':'d.day AS date,')+fields.join(',')+`
    FROM pulse_day AS d JOIN pulse_first AS f ON d.browser=f.browser
    LEFT JOIN pulse_day AS n ON n.browser=d.browser AND n.day=date(d.day,'+1 day')
    WHERE d.day BETWEEN ? AND ? `+(cutoff?'':'GROUP BY d.day ORDER BY d.day'))
    .bind(...bindings,first,today)
}
export async function aggregate(db,period,now=Date.now()) {
  if (![7,14,30,90].includes(period)) throw Error('Invalid period')
  const today=calendarDay(now),first=daysAgo(now,period-1)
  const [,,history,daily,total]=await db.batch([
    ...prune(db,now),
    db.prepare('SELECT min(day) AS since FROM pulse_day'),
    query(db,first,today), query(db,first,today,daysAgo(now,2)),
  ])
  const byDate=new Map(daily.results.map(row=>[row.date,row]))
  const zero=Object.fromEntries(Object.keys(measures).map(k=>[k,0]))
  const days=Array.from({length:period},(_,i)=>{
    const date=daysAgo(now,period-i-1)
    return byDate.get(date) || {date,...zero}
  })
  return {today,since:history.results[0]?.since??null,generatedAt:now,days,totals:total.results[0]}
}

// This router lives solely on the owner-private reporting Site. The public
// site has only a fixed, write-only relay. Never return visitor rows.
export async function reportingApi(request,db,now=Date.now()) {
  const url=new URL(request.url)
  try {
    if (url.pathname==='/api/count') {
      const body=await pulseBody(request,now)
      if (!body) return empty(400)
      await recordPulse(db,body,now)
      return empty(204)
    }
    if (url.pathname!=='/api/report') return empty(404)
    if (request.method!=='GET') return empty(405)
    const period=url.searchParams.get('days')??'14'
    if (!['7','14','30','90'].includes(period)) return empty(400)
    const stats=await aggregate(db,Number(period),now)
    return Response.json(stats,{headers:secureHeaders})
  } catch {return empty(503)}
}
