// Durable state contains references only. Resolve everything, including
// snippets and cancelled plans, against the live rows of one account.
import {buildThreads,recallContext} from './threads.js'
import {isPrivateMoment,promisesFor} from './memory.js'
import {isMoment,motifFor} from './moments.js'

export function shortQuote(text,limit=40) {
  const chars=Array.from((text||'').trim().replace(/\s+/g,' '))
  return chars.length>limit ? chars.slice(0,limit-1).join('')+'…' : chars.join('')
}
export function dateLabel(time,now=new Date()) {
  const src=new Date(time)
  return src.toLocaleDateString('zh-CN',{year:src.getFullYear()===now.getFullYear()?undefined:'numeric',month:'short',day:'numeric'})
}
export function dayNumber(time) {
  const d=new Date(time)
  return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000
}
function allowed(row,includeMedia=false) {
  return !!(row && !row.deleted && !row.hidden && !row.example && !row.sealed && !row.openAt &&
    row.saved!==false && !['draft','capsule','deleted'].includes(row.type) && row.status!=='draft' &&
    !row.draft && !row.locked && !row.private && !row.capsule && !row.isDraft &&
    typeof row.content==='string' && (row.content.trim() || includeMedia) && isMoment(row))
}
// An attachment alone can grow a flower. It cannot be used as a source for
// memory retrieval, model input, or an unsolicited follow-up.
export function canIllustrate(row) {
  return allowed(row,true) && !isPrivateMoment(row.content) &&
    !/不想再说|不想说|别问|不想被问|不想聊|不想写|算了吧|到此为止|别再提|别记住|别记这/.test(row.content)
}
export function eligible(row) {
  return canIllustrate(row) && !!row.content.trim()
}
export function companionMemory(storage,scope) {
  const prefix='echo-origin/'+scope+'/', key='echo-memory-control/'+scope
  const plans=promisesFor(storage,scope)
  function read() {
    let value
    try {value=JSON.parse(storage.getItem(key))} catch {}
    const ids=name=>new Set(Array.isArray(value?.[name])?value[name].filter(id=>typeof id==='string'):[])
    return {hidden:ids('hidden'),dismissed:ids('dismissed'),separate:ids('separate')}
  }
  function change(name,ids,add=true) {
    const all=read()
    if (!Object.hasOwn(all,name)) return
    for (const id of ids) {
      if (add) all[name].add(id)
      else all[name].delete(id)
    }
    storage.setItem(key,JSON.stringify(all,(_,v)=>v instanceof Set?[...v]:v))
    if (add && (name==='hidden'||name==='dismissed')) {
      for(const id of ids) plans.change(id,0)
    }
  }
  function connect(id,to) {
    if (id===to) return
    if (to) storage.setItem(prefix+id,to)
    else storage.removeItem(prefix+id)
    change('separate',[id],to==='')
  }
  function index(rows,enabled=true,now=new Date(),gentle=true) {
    if(!enabled) return {threads:[],people:[],notes:[],byId:new Map(),choices:[],reminders:[],hidden:[],now}
    const {hidden,dismissed,separate}=read()
    const links=new Map()
    const filtered=[],notes=[]
    for(const row of rows) {
      if(!row||row.time>+now||!allowed(row))continue
      if(isPrivateMoment(row.content))filtered.push(row)
      else if(eligible(row)){
        filtered.push(row)
        notes.push(row)
      }
    }
    for(const row of notes) {
      const id=storage.getItem(prefix+row.id)
      if (separate.has(row.id)) links.set(row.id,'')
      else if (id) links.set(row.id,id)
    }
    // Sensitive updates may veto a previous plan; the thread engine never
    // returns their text or includes them in the retrieval index.
    const built=buildThreads(filtered,{now,links,hidden,dismissed})
    const byId=new Map(),choices=[],reminders=[]
    for(const t of built.threads) for (const s of t.sources) byId.set(s.id,t)
    const today=dayNumber(now)
    const appointments=plans.read().sort((a,b)=>a.at-b.at)
    const explicit=new Set()
    function suggest(thread,row,at,manual) {
      const sources=thread.sources.filter(s=>s.time<=row.time)
      const due=dayNumber(at)
      const reminder=new Date(at)
      reminder.setHours(19,0,0,0)
      if (+reminder>+now+60000) reminders.push(+reminder)
      if (due>today||today-due>(manual?7:2)||dayNumber(row.time)>=today) return
      choices.push({
        kind:manual?'appointment':'pending',id:row.id,sources,thread,
        repeat:!!manual?.repeat,motif:motifFor(row),time:row.time,at,
        label:(manual?'约好再聊':'还没写完的事')+' · '+dateLabel(row.time,now),
        question:shortQuote(row.content,46),
      })
    }
    for(const a of appointments) {
      const t=byId.get(a.id)
      if (!t || t.sources.at(-1).id!==a.id || explicit.has(t)) continue
      explicit.add(t)
      suggest(t,t.sources.at(-1),a.at,a)
    }
    for(const t of built.threads) if (t.status==='pending' && t.due && !explicit.has(t))
      suggest(t,t.sources.at(-1),t.due)
    // Yesterday's last unresolved concern can be brought back on the home
    // page. Never interrupt a later journal, compete with a plan, send a
    // notification for an inferred feeling, or copy a concern to storage.
    if (gentle && !choices.length) {
      const latest=rows.reduce((a,r)=>r && r.time<=+now && !r.deleted && !r.example &&
        !r.sealed && !r.openAt && !r.capsule && r.type!=='capsule' && (!a||r.time>a.time) ? r : a,null)
      const t=latest && byId.get(latest.id)
      if (t && t.status==='noted' && t.sources.length===1 &&
          today-dayNumber(latest.time)===1 && +now-latest.time>=6*3600000 &&
          !explicit.has(t) && !dismissed.has(latest.id) && !separate.has(latest.id) &&
          !/(?:不再|不太|没那么|不怎么|没有|不用|不必|没什么|不|别)(?:再)?(?:怕|担心|紧张|难过|焦虑)|别问|别提|算了|已经|好些|好了|放心|放下|松了|解决|想开|释然|结束|没事了|还好|取消|改期|不用了|放弃|不去了|不想|再也不|不需要|不打算|万一|如果|假如|要是|后天|下周|下个|下月|周[一二三四五六日天末]|星期|[月号日]再|[天周月]后/u.test(latest.content) &&
          /(?:我|心里|始终|有点|还是|一直|挺|最|特别|好|很|真|还在|总|真的|^)(?:发愁|惦记|挂念|放不下|担心|紧张|焦虑|没底|忐忑|有点怕|害怕|不知怎么|犹豫|在纠结|睡不着)/u.test(latest.content)) {
        choices.push({kind:'concern', id:latest.id, sources:[latest], thread:t,
          label:'昨天挂心的事', question:shortQuote(latest.content,46),
          time:latest.time, at:+now, motif:motifFor(latest)})
      }
    }
    return {...built,byId,choices,now,separate,
      reminders:[...new Set(reminders)].sort((a,b)=>a-b),
      hidden:notes.filter(r=>hidden.has(r.id)),
      notes:notes.filter(r=>byId.has(r.id)).sort((a,b)=>b.time-a.time)}
  }
  return {index,read,change,connect,plans}
}

export function priorNotes(index,row,limit=2) {
  if (!index.byId.has(row.id)) return []
  const own=index.byId.get(row.id)
  const related=recallContext(index,row,limit+4)
  return related.filter(s=>(!index.separate.has(row.id)&&!index.separate.has(s.id))||
    index.byId.get(s.id)===own).slice(0,limit).reverse()
}

// Small, visible excerpts only. No attachments, stable IDs, user names from
// the account, exact timestamps, assistant text or generated summaries.
export function passages(threads,mode,now=new Date()) {
  const review=mode==='review'
  const ranked=review ? [...threads].sort((a,b)=>
    Number(b.sources.length>1)-Number(a.sources.length>1) ||
    b.sources.at(-1).time-a.sources.at(-1).time) : threads.slice(0,1)
  const input=[], used=new Set()
  for(const [i,thread] of ranked.entries()) {
    const notes=thread.sources.filter(s=>eligible(s) && Number.isFinite(s.time) && s.time<=+now)
    const sources=review && notes.length>2 ? [notes[0],notes.at(-1)] : notes.slice(mode==='revisit'?-1:-2)
    if(input.length+sources.length>(review?8:3)) break
    for(const s of sources) {
      if (used.has(s.id)) continue
      used.add(s.id)
      const daysAgo=dayNumber(now)-dayNumber(s.time)
      if (daysAgo<0||daysAgo>60000) continue
      const n=review?138:mode==='reply'&&s===notes.at(-1)?260:146
      let text=s.content.trim().replace(/\s+/gu,' ')
      if(text.length>n) {
        const first=Math.floor(n*.59)
        const clean=str=>str.replace(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/g,'')
        text=clean(text.slice(0,first))+'…'+clean(text.slice(first-n+1))
      }
      input.push({text,daysAgo,group:review?i+1:1})
    }
    if(review&&i>=5)break
  }
  return input
}

// Only for a return question explicitly requested by the author. Drop the
// answer if the source, its date, the appointment or the account changed.
// The diary and the quote are never copied into this small, local outbox.
export function returnNotes(storage,scope,cryptoApi=globalThis.crypto) {
  const key='echo-return-questions/'+scope
  function list() {
    try {
      const parsed=JSON.parse(storage.getItem(key))
      if(Array.isArray(parsed))return parsed.filter(x=>typeof x?.id==='string'&&typeof x?.q==='string'&&
        x.q.length<=120&&x.q.endsWith('？')&&Number.isFinite(x.at)&&typeof x.mark==='string')
    } catch{}
    return []
  }
  function save(values) {
    if(!values.length)storage.removeItem(key)
    else storage.setItem(key,JSON.stringify(values))
  }
  async function fingerprint(row) {
    const bytes=new TextEncoder().encode(JSON.stringify([scope,row.id,row.time,row.content]))
    const sum=await cryptoApi.subtle.digest('SHA-256',bytes)
    return [...new Uint8Array(sum)].map(v=>v.toString(16).padStart(2,'0')).join('')
  }
  function drop(id) {
    const items=list()
    const remaining=items.filter(v=>v.id!==id)
    if(items.length!==remaining.length)save(remaining)
  }
  async function set(row,at,answer,stillValid=()=>true) {
    const q=answer.split('\n').at(-1).trim()
    if(!eligible(row)||!q.endsWith('？')||q.length>120||/[<>“”]|https?:/.test(q)||
      isPrivateMoment(q)||!Number.isFinite(at))return false
    const mark=await fingerprint(row)
    if(!stillValid())return false
    save([...list().filter(v=>v.id!==row.id),{id:row.id,mark,q,at}].slice(-24))
    return true
  }
  function clean(index,plans) {
    const items=list()
    if(!items.length)return
    const remaining=items.filter(v=>plans.some(p=>p.id===v.id&&p.at===v.at) &&
      index.byId.get(v.id)?.sources.at(-1).id===v.id && dayNumber(index.now)-dayNumber(v.at)<=7)
    if(remaining.length!==items.length)save(remaining)
  }
  async function due(row,at,now=new Date()) {
    const saved=list().find(x=>x.id===row.id&&x.at===at)
    if(!saved||+now<at||dayNumber(now)-dayNumber(at)>7||!eligible(row))return
    if(saved.mark!==await fingerprint(row)){drop(row.id);return}
    if(!list().some(x=>x.mark===saved.mark&&x.q===saved.q&&x.at===at))return
    return saved.q
  }
  return {set,drop,due,clean,clear:()=>storage.removeItem(key),has:id=>list().some(v=>v.id===id)}
}
