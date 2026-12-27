// Offline preview and ArkWeb both use an asynchronous native callback.
const pending = new Map()
let sequence = 0
globalThis.echoResult = (id,ok) => {
  const task = pending.get(id)
  if (!task) return
  clearTimeout(task.timer)
  pending.delete(id)
  if(ok) task.resolve(true)
  else task.reject(Error('操作未完成，请检查权限或重试'))
}
function invoke(method,data='') {
  return new Promise((resolve,reject)=>{
    const id=++sequence
    const timer=setTimeout(()=>globalThis.echoResult(id,false),180000)
    pending.set(id,{resolve,reject,timer})
    try { globalThis.DiaryNative.invoke(id,method,data) }
    catch { globalThis.echoResult(id,false) }
  })
}
let queue=Promise.resolve()
globalThis.echoDevice={
  clearExports:()=>invoke('clearExports'),
  permission: enable=>enable ? invoke('permission') : Promise.resolve(false),
  schedule(rows){
    const dates=[...new Set(rows.map(r=>r.openAt).filter(t=>t>Date.now()))].sort((a,b)=>a-b).slice(0,20)
    queue=queue.catch(()=>{}).then(()=>invoke('schedule',JSON.stringify(dates)))
    return queue
  },
  async share(blob,name){
    const data=await new Promise((resolve,reject)=>{
      const reader=new FileReader()
      reader.onload=()=>resolve(reader.result.split(',')[1])
      reader.onerror=()=>reject(reader.error)
      reader.readAsDataURL(blob)
    })
    await invoke(name.endsWith('.json')?'backup':'share',data)
  }
}
