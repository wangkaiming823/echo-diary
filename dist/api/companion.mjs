// One explicit action, one inference. No journal storage, analytics, client
// credentials, model tools, arbitrary system prompts or automatic retries.
const site='https://echo-diary-steel.vercel.app'
const reply=(status,code,text)=>Response.json(text?{text}:{code},{status,headers:{
  'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer',
}})

const instructions={reply:true,revisit:true,review:true}
const exact=(obj,fields)=>obj && Object.getPrototypeOf(obj)===Object.prototype &&
  Object.keys(obj).length===fields.length && fields.every(k=>Object.hasOwn(obj,k))
const sensitive=/(?:https?:\/\/|[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:\d[ -]?){11}|(?:密码|验证码|密钥|私钥|password|api[ _-]?key)\s*[:：是=]|sk-[\w-]{12})/i
async function read(request) {
  const max=10240
  if (!request.body || Number(request.headers.get('content-length'))>max) return
  const reader=request.body.getReader(), raw=new Uint8Array(max)
  let offset=0
  for (;;) {
    const {done,value}=await reader.read()
    if (done) break
    if (offset+value.length>max) {await reader.cancel(); return}
    raw.set(value,offset)
    offset+=value.length
  }
  const obj=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw.subarray(0,offset)))
  if (!exact(obj,['mode','entries']) || typeof obj.mode!=='string' || !Object.hasOwn(instructions,obj.mode)) return
  const long=obj.mode==='review'
  if (!Array.isArray(obj.entries)||!obj.entries.length||obj.entries.length>(long?12:4)) return
  let size=0
  for (const item of obj.entries) {
    if (!exact(item,['text','daysAgo','group']) ||
      typeof item.text!=='string' || !item.text.trim() || item.text.length>360 ||
      sensitive.test(item.text) || /[\u0000-\u0008\u000b-\u001f\u007f]/.test(item.text) ||
      !Number.isSafeInteger(item.daysAgo)||item.daysAgo<0||item.daysAgo>60000||
      !Number.isSafeInteger(item.group)||item.group<1||item.group>(long?12:1)) return
    size+=item.text.length
  }
  if (size<2||size>(long?2000:920)) return
  return obj
}

// Bounded per-instance burst guard. No address, diary text or user key.
let minute=-1,count=0,day=-1,daily=0
const guard=()=>{
  const m=Math.floor(Date.now()/60000),d=Math.floor(m/1440)
  if (m!==minute) {minute=m;count=0}
  if (d!==day) {day=d;daily=0}
  if (count>=12||daily>=140) return false
  count++; daily++
  return true
}

async function infer(payload,signal) {
  if(process.env.VERCEL!=='1')throw Error('setup')
  const runtime=await import('./_lib/runtime/local-model.mjs').catch(()=>{throw Error('loader')})
  return runtime.infer(payload,signal)
}
export async function respond(request,{run=infer,check=guard}={}) {
  if (request.method!=='POST') return reply(405,'method')
  const origin=request.headers.get('origin'),from=request.headers.get('sec-fetch-site')
  if (new URL(request.url).origin!==site ||
      (origin!==site && !(from==='same-origin' && (!origin || origin==='null'))) ||
      (from && from!=='same-origin') || request.headers.get('x-echo-consent')!=='one-shot')
    return reply(403,'consent')
  if (request.url.includes('?') || !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('content-type')||''))
    return reply(400,'invalid')
  let payload
  try {payload=await read(request)} catch {}
  if (!payload) return reply(400,'invalid')
  if (!check()) return reply(429,'busy')
  const {mode,entries}=payload
  try {
    const text=await run(payload,AbortSignal.any([request.signal,AbortSignal.timeout(160000)]))
    if (typeof text!=='string'||!/[\u3400-\u9fff]/.test(text)||
        text.length>(mode==='review'?420:140) || /[<>]|\x60|\*\*|\]\(|\b(?:www\.|data:)/i.test(text) ||
        sensitive.test(text) || entries.some(e=>e.text.trim()===text.trim())) return reply(502,'incomplete')
    return reply(200,'ok',text.trim())
  } catch (err) {
    const code=err?.message
    if (code==='busy') return reply(429,'busy')
    return reply(503,['setup','loader','binding','dependency','module','native','disk','download','model','integrity','context','incomplete','length']
      .includes(code)?code:'unavailable')
  }
}
export default {fetch:request=>respond(request)}
