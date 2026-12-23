// One browser, one opt-in. The only form sent to the counter is assembled
// below from a random ID, calendar dates and four cumulative yes/no flags.
const KEY = 'echo-pulse-v1'
const LAST = KEY + '/last'
const LOCK = KEY + '/send'
const DAY = 86_400_000
const OFFSET = 8 * 3_600_000
const ID = /^[a-f0-9]{32}$/
const FLAG = [15,7,3,1] // added, shown, wrote, visited
const date = day => new Date(day * DAY).toISOString().slice(0,10)
const slot = (day,flag) => KEY + '/' + (day % 8) + '/' + flag
const noop = () => false
const disabled = {
  choice:()=>null, choose:noop, pendingErase:noop, erase:async()=>false,
  visit:noop, write:noop, asked:()=>null, added:noop, destroy:()=>{},
}

export function participation({
  enabled=true, endpoint='/api/diary-pulse', now=Date.now, storage,
  win=globalThis.window, doc=globalThis.document, clock=globalThis,
  fetcher=globalThis.fetch, random=globalThis.crypto, locks,
}={}) {
  if (!enabled || !fetcher || !random?.getRandomValues) return disabled
  if (typeof endpoint!=='string' || !/^(?:https:\/\/[\w.-]+(?::\d+)?)?\/(?!\/)[\w./-]+$/.test(endpoint)) return disabled
  try { storage ??= globalThis.localStorage } catch { return disabled }
  if (!storage) return disabled
  try { if (locks===undefined) locks=globalThis.navigator?.locks } catch { locks=null }

  const today = () => Math.floor((now()+OFFSET)/DAY)
  const visible = () => !doc?.hidden && !doc?.prerendering
  const get = key => { try { return storage.getItem(key) } catch { return null } }
  const current = () => {
    const value=get(KEY)
    return ID.test(value) ? value : null
  }
  const pendingErase = () => /^erase:[a-f0-9]{32}$/.test(get(KEY))
  const choice = () => current() ? true : get(KEY)==='off'||pendingErase() ? false : null
  const newID = () => Array.from(random.getRandomValues(new Uint8Array(16)),
    n=>n.toString(16).padStart(2,'0')).join('')
  const withLock = async work => locks?.request ? locks.request(LOCK,work) : Promise.resolve().then(work)
  let stopped=false, running, erasing, controller, again=false, lastQuestion
  let retry, midnight, lastActive, delay=2000

  // Each stage has its own slot so a slower tab cannot overwrite a stronger
  // action. A receipt acknowledges only the version that was actually posted.
  function clearDays(keepID,day) {
    for (let i=0;i<8;i++) {
      const d=day-i
      for (const flag of [...FLAG,0]) {
        const key=slot(d,flag)
        if (!keepID || !get(key)?.startsWith(keepID+':'+d+':')) storage.removeItem(key)
      }
    }
    if (!keepID) storage.removeItem(LAST)
  }
  function mark(id,d,flag) {
    const key=slot(d,flag)
    const stamp=id+':'+d+':'+flag
    if (get(key)!==stamp) storage.setItem(key,stamp)
  }
  function daysToSend(id) {
    const days=[]
    const day=today()
    for (let d=day-7;d<=day;d++) {
      const prefix=id+':'+d+':'
      const flags=FLAG.find(f=>get(slot(d,f))===prefix+f)
      if (flags && get(slot(d,0))!==prefix+flags) days.push({date:date(d),flags})
    }
    return days
  }
  async function post(payload) {
    const abort=new AbortController()
    const deadline=clock.setTimeout(()=>abort.abort(),8500)
    controller=abort
    try {
      const response=await fetcher(endpoint,{
        method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},
        credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',redirect:'error',
        keepalive:true,body:JSON.stringify(payload),signal:abort.signal,
      })
      return response.status===204
    } catch { return false }
    finally { clock.clearTimeout(deadline);controller=null }
  }
  function scheduleRetry() {
    if (stopped || !current() || !visible() || retry) return
    retry=clock.setTimeout(()=>{retry=null;flush()},delay)
    delay=Math.min(300_000,delay*2)
  }
  function flush() {
    if (stopped || !current()) return
    if (running) { again=true;return }
    clock.clearTimeout(retry)
    retry=null
    running=withLock(async()=>{
      const id=current()
      if (stopped || !id) return
      const days=daysToSend(id)
      if (!days.length) return
      const success=await post({id,days})
      if (stopped || current()!==id) return
      if (!success) return scheduleRetry()
      delay=2000
      for (const day of days) {
        const d=Date.parse(day.date)/DAY
        if (d<today()-7 || current()!==id) continue
        const prefix=id+':'+d+':'
        const ack=get(slot(d,0))
        if (!FLAG.some(f=>f>=day.flags && ack===prefix+f)) storage.setItem(slot(d,0),prefix+day.flags)
      }
    }).catch(scheduleRetry).finally(()=>{
      running=null
      if (again) { again=false;flush() }
    })
  }
  function pause() {
    clock.clearTimeout(retry)
    clock.clearTimeout(midnight)
    retry=midnight=null
    again=false
    lastQuestion=null
    lastActive=null
    stopWaiting()
  }
  function stopWaiting() {
    win?.removeEventListener('focus',visit)
    doc?.removeEventListener('pointerdown',visit,true)
  }
  function nextDay() {
    midnight=null
    if (stopped || !current() || !visible()) return
    // An untouched browser left open overnight is not a return. Wait for a
    // foreground action if no visit or save just happened before midnight.
    if (now()-lastActive<=60_000) return visit()
    win?.addEventListener('focus',visit)
    doc?.addEventListener('pointerdown',visit,true)
  }
  function record(flag,questionDate) {
    // A save explicitly started in the foreground can finish after the tab
    // loses focus. A visit or an exposure always needs a visible page.
    if (stopped || (!visible() && (flag===1 || flag===7 || lastActive==null))) return null
    let id=current()
    if (!id) return null
    try {
      const day=today()
      const last=get(LAST)
      const previous=Number(last?.split(':')[1])
      if (last!==id+':'+day) {
        if (last?.startsWith(id+':') && day-previous>=90) {
          const next=newID()
          if (current()!==id) return null
          storage.setItem(KEY,next)
          id=next
          lastQuestion=null
        }
        clearDays(id,day)
        storage.setItem(LAST,id+':'+day)
      }
      if (current()!==id) return null
      if (!midnight) {
        stopWaiting()
        midnight=clock.setTimeout(nextDay,DAY-((now()+OFFSET)%DAY)+50)
      }
      lastActive=now()
      if (flag===15) {
        // A reply written across midnight belongs to the day of exposure.
        // A stale dialog must not carry over a previous consent decision.
        mark(id,day,1)
        if (lastQuestion?.id!==id || lastQuestion.date!==questionDate ||
          lastQuestion.day>day || lastQuestion.day<day-7) { flush();return null }
        mark(id,lastQuestion.day,15)
      } else mark(id,day,flag)
      if (flag===7) lastQuestion={id,day,date:date(day)}
      flush()
      return date(day)
    } catch { return null }
  }
  function visit() { return !!record(1) }
  function changed(event) {
    if (event.key!==KEY && event.key!==null) return
    pause()
    if (current()) visit()
    else if (!pendingErase()) controller?.abort()
  }
  function choose(enabled) {
    if (stopped || typeof enabled!=='boolean' || (enabled && pendingErase())) return false
    try {
      if (!enabled) {
        storage.setItem(KEY,'off')
        pause()
        controller?.abort()
        clearDays(null,today())
      } else {
        if (!current()) {
          clearDays(null,today())
          storage.setItem(KEY,newID())
        }
        visit()
      }
      return choice()===enabled
    } catch { return false }
  }
  function erase() {
    if (stopped) return Promise.resolve(false)
    if (erasing) return erasing
    const id=current() || (pendingErase() && get(KEY)?.slice(6))
    if (!id) return Promise.resolve(choose(false))
    const marker='erase:'+id
    try {
      // Pause all tabs immediately. Keep the ID for an explicit retry only.
      storage.setItem(KEY,marker)
      pause()
      clearDays(null,today())
    } catch { return Promise.resolve(false) }
    erasing=Promise.resolve(running).then(()=>withLock(async()=>{
      if (stopped || get(KEY)!==marker) return get(KEY)==='off'
      if (!await post({id,forget:true})) return false
      if (get(KEY)===marker) storage.setItem(KEY,'off')
      return true
    })).catch(noop).finally(()=>{erasing=null})
    return erasing
  }
  function destroy() {
    stopped=true
    pause()
    controller?.abort()
    win?.removeEventListener('storage',changed)
    win?.removeEventListener('online',flush)
    win?.removeEventListener('pageshow',visit)
    doc?.removeEventListener('visibilitychange',visit)
  }
  win?.addEventListener('storage',changed)
  win?.addEventListener('online',flush)
  win?.addEventListener('pageshow',visit)
  doc?.addEventListener('visibilitychange',visit)
  visit()
  return {
    choice, choose, pendingErase, erase, visit,
    write:()=>!!record(3),
    asked:()=>record(7),
    added:(questionDate=lastQuestion?.date)=>!!record(15,questionDate),
    destroy,
  }
}
