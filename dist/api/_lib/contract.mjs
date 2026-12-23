// This is the entire wire format. Never forward a general-purpose event or a
// request header. Every valid message can be reconstructed using just dates,
// a random installation nonce and four nested boolean flags.
export const calendarDay = t => new Date(t + 28800000).toISOString().slice(0,10)
export const daysAgo = (t,n) => calendarDay(t - n*86400000)
function exact(value,keys) {
  return value && typeof value==='object' && !Array.isArray(value) &&
    Object.keys(value).length===keys.length && keys.every(k=>Object.hasOwn(value,k))
}
export function parsePulse(raw, now=Date.now()) {
  if (typeof raw!=='string' || raw.length>512) return null
  let parsed
  try { parsed=JSON.parse(raw) } catch { return null }
  if (typeof parsed?.id!=='string' || !/^[a-f0-9]{32}$/.test(parsed.id)) return null
  const {id,days}=parsed
  if (exact(parsed,['id','forget']) && parsed.forget===true) return {id,forget:true}
  if (!exact(parsed,['id','days']) || !Array.isArray(days) || !days.length || days.length>8) return null
  const valid=new Set(Array.from({length:8},(_,i)=>daysAgo(now,i)))
  const items=[]
  for (const item of days) {
    if (!exact(item,['date','flags']) || !valid.delete(item.date) || ![1,3,7,15].includes(item.flags)) return null
    items.push({date:item.date,flags:item.flags})
  }
  return {id,days:items}
}
export async function pulseBody(request,now) {
  if (request.method!=='POST' || new URL(request.url).search ||
    !/^text\/plain(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('content-type')||'') ||
    Number(request.headers.get('content-length'))>512 || !request.body) return null
  const reader=request.body.getReader()
  const decoder=new TextDecoder('utf-8',{fatal:true})
  let raw='',length=0
  try {
    while (true) {
      const {value,done}=await reader.read()
      if (done) break
      length+=value.byteLength
      if (length>512) { reader.cancel().catch(()=>{}); return null }
      raw+=decoder.decode(value,{stream:true})
    }
    return parsePulse(raw+decoder.decode(),now)
  } catch { return null }
  finally {reader.releaseLock()}
}
