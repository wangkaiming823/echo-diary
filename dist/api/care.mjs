// Same-origin adapter. The browser's cookies, account, origin and referrer
// are never copied to the push worker, and no response can list devices.
const bridge='https://echo-capsule-diary-261211.wangkaiming823.chatgpt.site/api/care'
const site='https://echo-diary-steel.vercel.app'
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}
const finish=status=>new Response(null,{status,headers})

// Keep this allowlist in sync with worker/care.js. Invalid requests must
// never cross the gateway, even when the destination validates independently.
function careEndpoint(raw) {
  if(typeof raw!=='string'||raw.length>4096||raw.includes('#')||raw.includes('\\'))return false
  let u
  try{u=new URL(raw)}catch{return false}
  if(u.href!==raw||u.protocol!=='https:'||u.port||u.username||u.password)return false
  const {hostname,pathname}=u
  if(/^(?:[a-z0-9-]{1,63}\.)?notify\.windows\.com$/.test(hostname)) {
    return pathname==='/w/' && /^\?token=(?:[a-zA-Z0-9_\-+=.~]|%[A-Fa-f\d]{2}){16,}$/.test(u.search)
  }
  if(raw.includes('?'))return false
  if(hostname==='fcm.googleapis.com')return /^\/(?:fcm\/send|wp)\/[A-Za-z0-9_:.=-]{16,}$/.test(pathname)
  if(hostname==='updates.push.services.mozilla.com')return /^\/wpush\/v[12]\/[A-Za-z0-9_:.=-]{16,}$/.test(pathname)
  if(hostname==='web.push.apple.com')return /^\/[A-Za-z0-9_:.=-]{16,}$/.test(pathname)
  return false
}

async function bodyFor(request) {
  if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get('content-type')||'')||
      Number(request.headers.get('content-length'))>4608||!request.body)return
  const reader=request.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true})
  let raw='',size=0,input
  try{
    for(;;){
      const {done,value}=await reader.read()
      if(done)break
      size+=value.byteLength
      if(size>4608){reader.cancel().catch(()=>{});return}
      raw+=decoder.decode(value,{stream:true})
    }
    input=JSON.parse(raw+decoder.decode())
  }catch{return}
  finally{reader.releaseLock()}
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==3)return
  const {id,forget,handle,endpoint,times}=input
  if(typeof id!=='string'||!/^[0-9a-f]{32}$/.test(id))return
  if(forget===true&&typeof handle==='string'&&/^[0-9a-f]{64}$/.test(handle))return {id,handle,forget:true}
  if(!careEndpoint(endpoint)||
      !Array.isArray(times)||!times.length||times.length>8)return
  const now=Date.now()
  if(!times.every((at,i)=>Number.isSafeInteger(at)&&at%60000===0&&at>now&&
      at<=now+366*86400000&&(!i||at-times[i-1]>=14400000)))return
  return {id,endpoint,times}
}

async function care(request) {
  if(!['GET','POST'].includes(request.method))return finish(405)
  if(request.url.includes('?'))return finish(400)
  const origin=request.headers.get('origin'), from=request.headers.get('sec-fetch-site')
  if(new URL(request.url).origin!==site ||
      (origin!==site && !(from==='same-origin'&&(!origin||origin==='null'))) ||
      (from&&from!=='same-origin'))return finish(403)
  const init={method:request.method,headers:{'X-Echo-Care':'1'},redirect:'error',
    credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(8000)}
  if(request.method==='POST'){
    const payload=await bodyFor(request)
    if(!payload)return finish(400)
    init.body=JSON.stringify(payload)
    init.headers['Content-Type']='application/json'
  }
  try{
    const result=await fetch(bridge,init)
    if(request.method==='GET'&&result.status===200){
      const {key}=await result.json()
      if(typeof key==='string'&&/^[A-Za-z0-9_-]{87}$/.test(key))return Response.json({key},{headers})
      return finish(503)
    }
    if(request.method==='POST'&&[204,400,409,429].includes(result.status))return finish(result.status)
    return finish(503)
  }catch{return finish(503)}
}
export default {fetch:care}
