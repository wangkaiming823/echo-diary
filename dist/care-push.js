// One web-push subscription per browser profile. Scope is used only on this
// device. This module receives times, never journal rows or generated text.
const storageKey='echo-care-device-v1'
const origin='https://echo-diary-steel.vercel.app'
const minute=60000
const asHex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')
const unavailable='暂时连不上提醒服务，请联网后重试。'
const unsupported='此设备暂不支持后台提醒。iPhone 请先把网页版添加到主屏幕，再从主屏幕打开。'
const permissionHint='通知未获允许。请在浏览器的站点设置中允许通知后重试。'
let serial=Promise.resolve()
function exclusive(nav,run) {
  if(nav?.locks?.request)return nav.locks.request(storageKey,run)
  const operation=serial.then(run,run)
  serial=operation.catch(()=>{})
  return operation
}
function normalize(times,now) {
  if(!Array.isArray(times))throw Error('提醒时间无效。')
  const sorted=times.filter(t=>Number.isSafeInteger(t)&&t>now)
    .map(t=>Math.ceil(t/minute)*minute).sort((a,b)=>a-b)
  const selected=[]
  for(const t of sorted){
    if(t>now+366*86400000||selected.length>=8)break
    if(!selected.length||t-selected.at(-1)>=4*3600000)selected.push(t)
  }
  return selected
}
function waitFor(promise,ms=6500) {
  let timer
  return Promise.race([promise,new Promise((_,reject)=>{
    timer=setTimeout(()=>reject(Error('浏览器通知服务未就绪，请稍后重试。')),ms)
  })]).finally(()=>clearTimeout(timer))
}
function decodeKey(key) {
  if(typeof key!=='string'||!/^[a-z0-9_-]{87}$/i.test(key))throw Error(unavailable)
  const bytes=Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')+'='),c=>c.charCodeAt(0))
  if(bytes[0]!==4)throw Error(unavailable)
  return bytes
}

export function carePush({enabled=false,scope,win=globalThis.window,nav=globalThis.navigator,
  random=globalThis.crypto,fetcher=globalThis.fetch,now=Date.now}={}) {
  const active=!!(enabled&&scope&&typeof scope==='string'&&win?.location?.origin===origin)
  let stopped=false,wanted
  const supported=()=>!!(active&&!stopped&&win.isSecureContext&&win.Notification&&win.PushManager&&
    nav?.serviceWorker&&random?.getRandomValues&&random?.subtle&&fetcher)
  const fingerprint=async endpoint=>asHex(new Uint8Array(await random.subtle.digest(
    'SHA-256',new TextEncoder().encode(endpoint))))
  function read(){
    if(!active)return null
    try{
      const state=JSON.parse(win.localStorage.getItem(storageKey))
      if(typeof state?.scope==='string'&&/^[a-f0-9]{32}$/.test(state.id)&&
          /^[a-f0-9]{64}$/.test(state.handle)&&Array.isArray(state.times))return state
    }catch{}
    return null
  }
  function save(state) {
    try{win.localStorage.setItem(storageKey,JSON.stringify(state))}
    catch{throw Error('无法保存提醒设置，请检查浏览器存储权限。')}
  }
  function own(){
    const state=read()
    return state?.scope===scope?state:null
  }
  const current=state=>read()?.id===state.id
  const isOn=()=>{const s=own();return !stopped&&!!s&&!s.erasing&&!s.starting}
  const pending=()=>!stopped&&!!own()?.erasing
  async function request(body){
    const controller=new AbortController()
    const timer=setTimeout(()=>controller.abort(),9500)
    let response
    try{
      const init={method:body?'POST':'GET',credentials:'omit',cache:'no-store',redirect:'error',
        referrerPolicy:'no-referrer',signal:controller.signal}
      if(body)Object.assign(init,{headers:{'Content-Type':'application/json'},
        body:JSON.stringify(body),keepalive:true})
      response=await fetcher('/api/care',init)
      if(!body&&response.status===200)return decodeKey((await response.json()).key)
      if(body&&response.status===204)return
    }catch{throw Error(unavailable)}
    finally{clearTimeout(timer)}
    if(response.status===409)throw Error('浏览器的订阅已变更，关闭提醒后再开启试试。')
    if(response.status===429)throw Error('这次调整太频繁，请稍后再试。')
    if(response.status===400)throw Error('提醒时间或浏览器的推送地址不受支持。')
    throw Error(unavailable)
  }
  async function manager() {
    const service=await waitFor(nav.serviceWorker.ready)
    if(!service?.pushManager)throw Error(unsupported)
    return service.pushManager
  }
  async function unsubscribe(state) {
    try{
      const reg=await waitFor(nav.serviceWorker.getRegistration(),2500)
      const sub=await waitFor(reg?.pushManager?.getSubscription(),2500)
      if(sub&&await fingerprint(sub.endpoint)===state.handle&&current(state))await waitFor(sub.unsubscribe(),2500)
    }catch{
      // Permission may already have been revoked by the OS. The server-side
      // deletion is independent of the browser subscription.
    }
  }
  async function retire(state){
    if(!current(state))return
    save({...state,erasing:true})
    const [,server]=await Promise.allSettled([unsubscribe(state),state.dirty||state.times.length?
      request({id:state.id,handle:state.handle,forget:true}):Promise.resolve()])
    if(server.status==='rejected')throw server.reason
    if(current(state))win.localStorage.removeItem(storageKey)
  }
  // A previous profile may have opted out while offline. Finish that one
  // deletion on reconnect without touching a subsequent subscription.
  async function finishErasure(){
    const prior=read()
    if(!prior?.erasing)return
    await exclusive(nav,async()=>{
      if(!stopped&&current(prior)&&read()?.erasing)await retire(prior)
    })
  }
  async function schedule(state,subscription,times){
    if(!current(state))return
    if(!state.dirty&&JSON.stringify(state.times)===JSON.stringify(times)){
      if(state.starting)save({...state,starting:false})
      return
    }
    save({...state,dirty:true})
    await request(times.length?{id:state.id,endpoint:subscription.endpoint,times}:
      {id:state.id,handle:state.handle,forget:true})
    if(current(state))save({...state,times,dirty:false,starting:false})
  }
  // Call only from the explicit enable button. Passive sync never asks for
  // permission and never calls PushManager.subscribe.
  async function enable(times=[]){
    if(!supported())throw Error(unsupported)
    wanted=normalize(times,now())
    const notify=win.Notification
    if(notify.permission==='denied')throw Error(permissionHint)
    if(notify.permission!=='granted'&&await notify.requestPermission()!=='granted')throw Error(permissionHint)
    return exclusive(nav,async()=>{
      if(stopped||!wanted)return false
      const old=read()
      if(old && (old.scope!==scope||old.erasing||old.starting))await retire(old)
      if(stopped||!wanted)return false
      const service=await manager()
      const key=await request()
      if(stopped||!wanted)return false
      let sub=await service.getSubscription()
      let state=own()
      if(state&&(!sub||await fingerprint(sub.endpoint)!==state.handle)){
        await retire(state)
        state=null
      }
      if(stopped||!wanted)return false
      const prior=sub?.options?.applicationServerKey
      if(prior && asHex(new Uint8Array(prior))!==asHex(key))
        throw Error('浏览器里有其他通知订阅。请清除旧通知权限后重试。')
      const created=!sub
      try{sub??=await service.subscribe({userVisibleOnly:true,applicationServerKey:key})}
      catch{throw Error('此设备未能订阅推送，日记里的约定仍然有效。')}
      if(stopped||!wanted){if(created)await sub.unsubscribe().catch(()=>{});return false}
      const fresh=!state
      try{
        if(!state){
          state={scope,id:asHex(random.getRandomValues(new Uint8Array(16))),
            handle:await fingerprint(sub.endpoint),times:[],starting:true}
          save(state)
        }
        await schedule(state,sub,normalize(wanted,now()))
        return current(state)&&!stopped
      }catch(e){
        if(fresh){
          if(state&&current(state))await retire(read()).catch(()=>{})
          else if(created)await sub.unsubscribe().catch(()=>{})
        }
        throw e
      }
    })
  }
  async function sync(times=[]){
    if(!active||stopped)return false
    wanted=normalize(times,now())
    if(!own()){
      await finishErasure()
      return false
    }
    return exclusive(nav,async()=>{
      const state=own()
      if(stopped||!state)return false
      if(state.erasing||state.starting||!supported()||win.Notification.permission!=='granted'){
        await retire(state)
        return false
      }
      const sub=await (await manager()).getSubscription()
      if(!sub||await fingerprint(sub.endpoint)!==state.handle){
        await retire(state)
        return false
      }
      if(stopped||!wanted)return false
      await schedule(state,sub,normalize(wanted,now()))
      return current(state)&&!stopped
    })
  }
  async function disable(){
    if(!active||stopped)return
    wanted=undefined
    return exclusive(nav,async()=>{
      const state=own()
      if(state)await retire(state)
    })
  }
  function online(){
    if(read()?.erasing)finishErasure().catch(()=>{})
    else if(wanted&&isOn())sync(wanted).catch(()=>{})
  }
  if(active)win.addEventListener('online',online)
  function destroy(){
    stopped=true
    wanted=undefined
    if(active)win.removeEventListener('online',online)
  }
  return {supported,enabled:isOn,pending,enable,sync,disable,destroy}
}
