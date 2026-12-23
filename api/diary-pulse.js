import {parsePulse} from '../analytics/contract.mjs'

const writeOnly='https://echo-capsule-diary-261211.wangkaiming823.chatgpt.site/api/diary-pulse'
const site='https://echo-diary-steel.vercel.app'
export default async function pulse(req,res) {
  const finish=code=>{res.statusCode=code;res.end()}
  res.setHeader('Cache-Control','private, no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  if (req.method!=='POST') return finish(405)
  // no-referrer may serialize a same-origin POST's Origin as "null".
  const origin=req.headers.origin, from=req.headers['sec-fetch-site']
  if ((origin!==site && !(from==='same-origin' && (!origin || origin==='null'))) ||
      (from && from!=='same-origin')) return finish(403)
  if (req.url.includes('?') || Number(req.headers['content-length'])>512 ||
      !/^text\/plain(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type']||'')) return finish(400)
  let payload
  try {
    const body=req.body
    payload=parsePulse(Buffer.isBuffer(body) ? body.toString('utf8') : body)
  } catch {}
  if (!payload) return finish(400)
  try {
    // Reconstruct the request rather than forwarding any browser headers.
    const response=await fetch(writeOnly,{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(7000),
      headers:{'Content-Type':'text/plain;charset=UTF-8','X-Echo-Wire':'1'},
      body:JSON.stringify(payload),
    })
    return finish(response.status===204?204:503)
  } catch {return finish(503)}
}
