import {pulseBody} from '../dist/api/_lib/contract.mjs'

// This is a write-only bridge. It has no URL, query, header or response
// forwarding facility. Only the managed server runtime has PULSE_ACCESS.
const counter='https://echo-diary-pulse-261223.wangkaiming823.chatgpt.site/api/count'
const finish=status=>new Response(null,{status,headers:{
  'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
}})
let minute=-1, count=0
export async function handlePulseRelay(request,env,fetcher=fetch) {
  if (request.method!=='POST') return finish(405)
  // A browser on another origin cannot attach this header without a CORS
  // preflight. There is deliberately no public cross-origin response.
  if (request.headers.get('x-echo-wire')!=='1' || request.headers.get('sec-fetch-site')==='cross-site') return finish(403)
  const payload=await pulseBody(request)
  if (!payload) return finish(400)
  if (!env.PULSE_ACCESS) return finish(503)
  const current=Math.floor(Date.now()/60000)
  if (current!==minute) { minute=current; count=0 }
  if (!payload.forget && ++count>1200) return finish(429)
  const controller=new AbortController()
  const timeout=setTimeout(()=>controller.abort(),4700)
  try {
    const receipt=await fetcher(counter,{
      method:'POST',redirect:'error',signal:controller.signal,
      headers:{'Content-Type':'text/plain;charset=UTF-8','OAI-Sites-Authorization':'Bearer '+env.PULSE_ACCESS},
      body:JSON.stringify(payload),
    })
    return finish(receipt.status===204 ? 204 : 503)
  } catch { return finish(503) }
  finally {clearTimeout(timeout)}
}
