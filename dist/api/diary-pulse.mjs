import {pulseBody} from './_lib/contract.mjs'

const writeOnly='https://echo-capsule-diary-261211.wangkaiming823.chatgpt.site/api/diary-pulse'
const site='https://echo-diary-steel.vercel.app'
const finish=status=>new Response(null,{status,headers:{
  'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
}})

async function pulse(request) {
  if (request.method!=='POST') return finish(405)
  // no-referrer may serialize a same-origin POST's Origin as "null".
  const origin=request.headers.get('origin'), from=request.headers.get('sec-fetch-site')
  if ((origin!==site && !(from==='same-origin' && (!origin || origin==='null'))) ||
      (from && from!=='same-origin')) return finish(403)
  let payload
  try { payload=await pulseBody(request) } catch {return finish(400)}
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

export default {fetch:pulse}
