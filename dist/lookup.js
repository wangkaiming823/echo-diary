// Private, ephemeral search. No draft store, file reads, request, storage
// writes, or URLs. Build a fresh index from the active account's visible rows.
import { inJournal, isGuestExample, moods } from './storage.js'
import { stamp } from './journal.js'
import { vignette } from './vignettes.js'

const mediaKinds = { image:'照片', audio:'语音', video:'视频' }
const dayKey = date => [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-')
const normalize = text => text.normalize('NFKC').toLowerCase()
const termsFor = query => [...new Set(normalize(query).trim().split(/\s+/u).filter(Boolean))]
const text = value => typeof value === 'string' ? value.trim() : ''

function eligible(row, account) {
  if (!row || !row.id || !Number.isFinite(row.time) || row.example ||
      (account != null && row.account != null && row.account !== account)) return false
  // Don't even read searchable fields until visibility has been checked.
  if (row.openAt != null && row.openAt !== 0 &&
      (!Number.isFinite(row.openAt) || row.openAt < 0 || row.seen !== true || row.openAt > Date.now())) return false
  return inJournal(row) && !isGuestExample(row)
}
function describe(row) {
  const kinds = new Set()
  for (const item of row.media || []) {
    const kind = item?.type?.split('/')[0]
    if (Object.hasOwn(mediaKinds,kind)) kinds.add(kind)
  }
  const labels = [...kinds].map(kind=>mediaKinds[kind])
  if (row.openAt) labels.push('已拆胶囊')
  const title = text(row.summary) || text(row.title)
  const body = text(row.content)
  const reply = row.openAt ? text(row.reply) || text(row.response) : ''
  const themes = (row.themes || []).map(text).filter(Boolean).map(t=>'#'+t)
  const date = dayKey(new Date(row.time))
  const fields = [title,body,reply,...themes,...labels,moods[row.mood],date].filter(Boolean).map(normalize)
  return {row, title, body, reply, themes, labels, date, kinds, fields}
}

// Post single characters as well as overlapping pairs. A one-character
// query is meaningful in Chinese. Longer strings are checked in the forward
// index after intersecting postings, including the order of adjacent pairs.
function grams(value, query=false) {
  const keys = new Set()
  let prior = ''
  for (const char of value) {
    if (!query) keys.add(char)
    if (prior) keys.add(prior + char)
    prior=char
  }
  if (query && !keys.size && prior) keys.add(prior)
  return keys
}
function dateBounds({period,from,to},now) {
  const y=now.getFullYear(), m=now.getMonth(), d=now.getDate()
  const today=dayKey(now)
  if (period==='custom') return [from || '',to || '']
  if (period==='today') return [today,today]
  if (period==='month') return [dayKey(new Date(y,m,1)),today]
  const offset={week:(now.getDay()+6)%7, '7':6, '30':29}[period]
  if (typeof offset==='number') return [dayKey(new Date(y,m,d-offset)),today]
  return ['','']
}
function accepts(doc,{mood,kind},start,end) {
  if (mood!=='' && mood!=null && Number(mood)!==doc.row.mood) return false
  if ((start && doc.date<start) || (end && doc.date>end)) return false
  if (kind==='capsule') return !!doc.row.openAt
  if (kind==='text') return !doc.kinds.size && !!doc.body
  return !kind || doc.kinds.has(kind)
}

export function buildLookup(rows, {account}={}) {
  const forward=new Map(), postings=new Map()
  for (const row of rows) {
    if (!eligible(row,account) || forward.has(row.id)) continue
    const doc=describe(row)
    forward.set(row.id,doc)
    for (const field of doc.fields) {
      for (const gram of grams(field)) {
        if (!postings.has(gram)) postings.set(gram,new Set())
        postings.get(gram).add(row.id)
      }
    }
  }
  function search(query='',filters={},now=new Date()) {
    const terms=termsFor(query)
    const [start,end]=dateBounds(filters,now)
    const buckets=[]
    for (const term of terms) {
      for (const gram of grams(term,true)) {
        const bucket=postings.get(gram)
        if (!bucket) return []
        buckets.push(bucket)
      }
    }
    buckets.sort((a,b)=>a.size-b.size)
    const [smallest=forward.keys(),...others]=buckets
    const matches=[]
    for (const id of smallest) {
      if (!others.every(list=>list.has(id))) continue
      const doc=forward.get(id)
      if (!eligible(doc.row,account) || !accepts(doc,filters,start,end)) continue
      if (terms.every(t=>doc.fields.some(field=>field.includes(t)))) matches.push(doc)
    }
    return matches.sort((a,b)=>b.row.time-a.row.time)
  }
  return {search,clear(){forward.clear();postings.clear()}}
}

function node(tag,cls,value) {
  const el=document.createElement(tag)
  if (cls) el.className=cls
  if (value!=null) el.textContent=value
  return el
}
function button(cls,label,handler) {
  const b=node('button',cls,label)
  b.type='button'
  b.onclick=handler
  return b
}
function filter(cls,label,options,selected) {
  const input=node('select',cls)
  input.setAttribute('aria-label',label)
  for (const [value,name] of options) input.add(new Option(name,value))
  if (options.some(([v])=>v===String(selected))) input.value=String(selected)
  return input
}

// Keep accents, emoji and punctuation exactly as written. Build offsets only
// for displayed excerpts; the main index doesn't need per-character maps.
const splitter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh',{granularity:'grapheme'}) : null
function highlight(el,source,terms,limit=54) {
  const folded=normalize(source)
  const ranges=[]
  for (const term of terms) {
    for(let i=folded.indexOf(term);i!==-1;i=folded.indexOf(term,i+term.length)) {
      ranges.push([i,i+term.length])
      // The first match determines the displayed window.
      if (ranges.length>limit*2) break
    }
  }
  ranges.sort((a,b)=>a[0]-b[0])
  // Bound the amount of text kept while locating a hit in a long entry.
  const parts=splitter ? splitter.segment(source) : source
  const pieces=[]
  const firstHit=ranges[0]?.[0] ?? 0
  let offset=0,first=-1,truncated=false,skipped=false
  for (const part of parts) {
    if (first>=0 && pieces.length>=Math.max(0,first-10)+limit) {truncated=true;break}
    const value=part.segment ?? part
    const start=offset
    offset+=normalize(value).length
    if (first<0 && offset>firstHit) first=pieces.length
    pieces.push({value,start,end:offset})
    if (first<0 && pieces.length>=limit*2) {skipped=true;pieces.splice(0,limit)}
  }
  const start=Math.max(0,Math.min(first-10,pieces.length-limit))
  if (start || skipped) el.append('…')
  let last, mark
  for (const p of pieces.slice(start,start+limit)) {
    const hit=ranges.some(([a,b])=>p.end>a && p.start<b)
    if (hit!==mark) {
      last=hit ? node('mark') : document.createTextNode('')
      el.append(last)
      mark=hit
    }
    last.textContent+=p.value
  }
  if (truncated) el.append('…')
  return el
}
function result(doc,terms,read) {
  const b=button('lookup-result','',()=>read(doc.row))
  const top=node('span','lookup-meta')
  const face=node('span','lookup-face')
  face.innerHTML=stamp(doc.row.mood)
  top.append(face,highlight(node('span'),moods[doc.row.mood] || '',terms),
    highlight(node('time'),doc.date,terms))
  b.append(top)
  const hit = s=>terms.some(term=>normalize(s).includes(term))
  const title=doc.title || doc.body || doc.labels.join(' · ') || '一条日记'
  b.append(highlight(node('strong'),title,terms,26))
  if (doc.body && doc.title && doc.body.replace(/[。！？!?]$/u,'')!==doc.title.replace(/[。！？!?]$/u,''))
    b.append(highlight(node('span','lookup-excerpt'),doc.body,terms))
  if (doc.reply && hit(doc.reply))
    b.append(highlight(node('span','lookup-excerpt'),'回信 · '+doc.reply,terms))
  const labels=[...doc.labels,...doc.themes.filter(hit)]
  if (labels.length && labels.join(' · ')!==title)
    b.append(highlight(node('span','lookup-labels'),labels.join(' · '),terms))
  return b
}
const batch=12
export function mountLookup(root,{rows=[],account,read,query='',state={},onQuery,onState}) {
  let index, alive=true, composing=false
  let limit=Number.isSafeInteger(state.limit) && state.limit>0 ? state.limit : batch
  const wrap=node('section','lookup')
  wrap.setAttribute('aria-label','搜索日记')
  const bar=node('div','lookup-bar')
  const search=node('input','lookup-input')
  search.type='search'
  search.enterKeyHint='search'
  search.autocomplete='off'
  search.spellcheck=false
  search.setAttribute('autocorrect','off')
  search.setAttribute('autocapitalize','off')
  search.setAttribute('aria-label','搜索日记')
  search.placeholder='搜日记、主题或回信'
  search.maxLength=120
  search.value=String(state.query ?? query ?? '').slice(0,120)
  let lastQuery=search.value
  const icon=node('span','lens')
  icon.setAttribute('aria-hidden','true')
  const clear=button('lookup-clear','×',()=>{
    search.value=''
    change(true)
    search.focus()
  })
  clear.setAttribute('aria-label','清空关键词')
  bar.append(icon,search,clear)
  const filters=node('div','lookup-filters')
  const period=filter('lookup-period','按时间筛选',[
    ['','全部时间'],['today','今天'],['week','本周'],['7','近 7 天'],
    ['month','本月'],['30','近 30 天'],['custom','选日期'],
  ],state.period)
  const mood=filter('lookup-mood','按心情筛选',[
    ['','全部心情'],...moods.map((name,i)=>[String(i),name]),
  ],state.mood)
  const kind=filter('lookup-kind','按类型筛选',[
    ['','全部类型'],['image','照片'],['audio','语音'],['video','视频'],
    ['text','纯文字'],['capsule','已拆胶囊'],
  ],state.kind)
  filters.append(period,mood,kind)
  const dates=node('div','lookup-dates')
  const date=(label,value)=>{
    const date=node('input')
    date.type='date'
    date.setAttribute('aria-label',label)
    date.max=dayKey(new Date())
    date.value=value || ''
    return date
  }
  const from=date('开始日期',state.from), to=date('结束日期',state.to)
  dates.append(from,node('span','','至'),to)
  const summary=node('div','lookup-summary')
  const count=node('span')
  count.setAttribute('role','status')
  function clearFilters() {
    search.value=period.value=mood.value=kind.value=from.value=to.value=''
  }
  const reset=button('lookup-reset','全部清除',()=>{
    clearFilters()
    change(true)
  })
  summary.append(count,reset)
  const list=node('div','lookup-list')
  const more=button('lookup-more','再看一些',()=>{
    limit+=batch
    render()
    onState?.(snapshot())
  })
  const privacy=node('small','lookup-privacy','只在本机搜索，未拆胶囊和草稿不会出现。')
  wrap.append(bar,filters,dates,summary,list,more,privacy)
  root.replaceChildren(wrap)
  function snapshot() {
    return {query:search.value,period:period.value,mood:mood.value,kind:kind.value,from:from.value,to:to.value,limit}
  }
  function change(typed=false) {
    if (!alive) return
    limit=batch
    lastQuery=search.value
    render()
    if (typed) onQuery?.(search.value)
    onState?.(snapshot())
  }
  function render() {
    if (!alive) return
    const current=snapshot()
    const terms=termsFor(current.query)
    const filtered=!!(terms.length || current.period || current.mood || current.kind)
    clear.hidden=!current.query
    dates.hidden=current.period!=='custom'
    for (const select of filters.children) select.classList.toggle('selected',!!select.value)
    const invalid=!dates.hidden && current.from && current.to && current.from>current.to
    const matches=filtered && !invalid ? (index??=buildLookup(rows,{account})).search(current.query,current) : []
    summary.hidden=!filtered
    count.textContent=invalid ? '结束日期应晚于或等于开始日期' : '找到 '+matches.length+' 条'
    more.hidden=matches.length<=limit
    list.replaceChildren()
    if (!matches.length && !invalid) {
      const empty=node('div','lookup-empty')
      const print=node('span','lookup-print')
      print.innerHTML=vignette('letter')
      empty.append(print,node('strong','',filtered?'没有找到这段回忆':'还记得哪几个字？'),
        node('p','',filtered?'试试更短的词，或放宽筛选条件。':'试试「小猫 窗边」，用空格隔开关键词。'))
      list.append(empty)
    }
    for (const doc of matches.slice(0,limit)) {
      const item=result(doc,terms,row=>{
        if (alive && list.contains(item) && eligible(row,account)) read(row,snapshot())
      })
      list.append(item)
    }
  }
  search.oncompositionstart=()=>{composing=true}
  search.oncompositionend=()=>{composing=false;if (search.value!==lastQuery) change(true)}
  search.oninput=event=>{if (!composing && !event.isComposing && search.value!==lastQuery) change(true)}
  search.onkeydown=event=>{
    if (event.key==='Enter' && !composing && !event.isComposing) {event.preventDefault(); search.blur()}
  }
  for (const input of [period,mood,kind,from,to]) input.onchange=()=>change()
  render()
  function dispose(){
    if (!alive) return
    alive=false
    index?.clear()
    rows=[]
    state={}
    query=lastQuery=''
    read=onQuery=onState=null
    limit=batch
    clearFilters()
    list.replaceChildren()
    wrap.replaceChildren()
    wrap.remove()
  }
  dispose.focus=()=>{if (alive) search.focus()}
  dispose.update=next=>{
    if (!alive) return
    index?.clear()
    index=null
    rows=next
    render()
  }
  dispose.getState=snapshot
  return dispose
}
