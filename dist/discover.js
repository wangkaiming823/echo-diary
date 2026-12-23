import {mountLookup} from './lookup.js'
import {postage} from './stamps.js'

const styles={'生活':'table','文娱':'night','自然':'flower','运动':'walk','科技':'letter'}
const day=t=>new Date(t+28800000).toISOString().slice(0,10)
const brief=date=>date.slice(5).replace('-','.')
const localTime=t=>new Date(t+28800000).toISOString().slice(11,16)
const word=s=>String(s).normalize('NFKC').trim().toLowerCase()
const cacheKey='echo-public-topics-1'
const el=(tag,cls,txt)=>{
  const node=document.createElement(tag)
  if (cls) node.className=cls
  if (txt!==undefined) node.textContent=txt
  return node
}
function button(label,cls,action) {
  const b=el('button',cls,label)
  b.type='button'
  b.onclick=action
  return b
}
function external(url,label,cls) {
  const a=el('a',cls,label+' ↗')
  a.href=url
  a.target='_blank'
  a.rel='noreferrer noopener'
  a.referrerPolicy='no-referrer'
  return a
}
function urlFor(url,allowed) {
  try {
    const dest=new URL(url)
    if (dest.protocol==='https:' && !dest.username && !dest.password &&
        !dest.port && allowed.includes(dest.hostname)) return dest.href
  } catch {}
}
// An offline copy contains public topic data only. Limit it to the current
// seven Beijing calendar dates, even over midnight or a stale CDN response.
export function weeklyPicks(data,now=Date.now()) {
  const first=day(now-6*86400000), end=day(now)
  if (!Number.isFinite(data?.updatedAt) || data.updatedAt>now+600000 ||
      data.updatedAt<now-36*3600000 || !Array.isArray(data.items)) return
  const sourceUrl=urlFor(data.sourceUrl,['github.com','doc.wikimedia.org'])
  if (!sourceUrl || !['微博热搜归档','中文维基百科热门阅读'].includes(data.source)) return
  const items=[]
  for(const row of data.items.slice(0,30)) {
    const url=urlFor(row?.url,['s.weibo.com','zh.wikipedia.org'])
    if (!url || !Object.hasOwn(styles,row.category) || typeof row.title!=='string' ||
        !row.title.trim() || row.title.length>64 || typeof row.prompt!=='string' ||
        !row.prompt.trim() || row.prompt.length>100 ||
        !/^\d{4}-\d{2}-\d{2}$/.test(row.date) || row.date<first || row.date>end) continue
    items.push({title:row.title,category:row.category,prompt:row.prompt,date:row.date,url})
  }
  if (items.length) return {items,sourceUrl,source:data.source,updatedAt:data.updatedAt}
}
function cachedPicks() {
  try {
    const raw=localStorage.getItem(cacheKey)
    if (!raw) return
    const data=weeklyPicks(JSON.parse(raw))
    if (!data) localStorage.removeItem(cacheKey)
    return data
  } catch {}
}
function topicCard(item,write,featured) {
  const card=el('article','topic-card'+(featured?' first-pick':''))
  card.dataset.kind=item.category
  const meta=el('div','topic-meta')
  const date=el('time','',brief(item.date))
  date.dateTime=item.date
  meta.append(el('span','',item.category),date,external(item.url,'原话题','topic-link'))
  const title=el('h3','',item.title)
  const question=el('p','',item.prompt)
  const writeButton=button('写几句','topic-write',()=>write(item.prompt))
  writeButton.setAttribute('aria-label','写几句 · '+item.title)
  if (featured) {
    const header=el('div','topic-heading')
    header.append(postage(styles[item.category]),title)
    card.append(meta,header)
  } else card.append(meta,title)
  card.append(question,writeButton)
  return card
}

function mountWeek(root,write) {
  const host=el('section','lookup topic-week')
  host.setAttribute('aria-label','本周热点')
  const search=el('div','lookup-bar')
  const input=el('input','lookup-input')
  input.type='search'
  input.maxLength=80
  input.placeholder='在本周热点里搜一搜'
  input.setAttribute('aria-label','搜索本周热点')
  input.autocomplete='off'
  input.spellcheck=false
  input.setAttribute('autocorrect','off')
  input.enterKeyHint='search'
  input.onkeydown=event=>{if (event.key==='Enter' && !event.isComposing) input.blur()}
  const clear=button('×','lookup-clear',()=>{input.value='';render();input.focus()})
  clear.setAttribute('aria-label','清空热点关键词')
  clear.hidden=true
  search.append(el('span','lens'),input,clear)
  const kinds=el('div','topic-kinds')
  const info=el('div','topic-info')
  const intro=el('small','topic-intro','近 7 天的公开话题，推荐不使用日记或搜索词。')
  const status=el('div','topic-status')
  status.setAttribute('role','status')
  const list=el('div','topic-list')
  const tail=el('small','topic-tail','按上榜日期、名次和持续天数筛选，再交替展示各类话题。点击「原话题」会前往外部网站。')
  tail.hidden=true
  host.append(search,kinds,info,intro,status,list,tail)
  root.append(host)
  let current='全部',limit=6,source,disposed=false,controller
  function render() {
    if (disposed) return
    clear.hidden=!input.value
    if (!source) return
    const words=word(input.value).split(/\s+/u)
    const items=source.items.filter(row=>(current==='全部'||row.category===current) &&
      words.every(w=>word(row.title+' '+row.prompt+' '+row.category).includes(w)))
    for(const b of kinds.children) b.setAttribute('aria-pressed',String(current===b.textContent))
    list.replaceChildren()
    if (!items.length) {
      const empty=el('div','topic-no-match')
      empty.append(el('p','','这组话题里没有找到。'),
        button('看看全部话题','lookup-reset',()=>{current='全部';input.value='';render()}))
      list.append(empty)
    }
    items.slice(0,limit).forEach((item,i)=>list.append(topicCard(item,write,i===0)))
    if (items.length>limit) list.append(button('再看一些','lookup-more',()=>{
      limit+=6
      render()
    }))
    tail.hidden=!items.length
  }
  input.oninput=()=>{limit=6; render()}
  function show(data,offline) {
    source=data
    const stamp=brief(day(data.updatedAt))+' '+localTime(data.updatedAt)
    info.replaceChildren(external(data.sourceUrl,data.source,'topic-link'),el('span','',stamp+(offline?' 缓存':' 更新')))
    kinds.replaceChildren()
    const names=['全部',...new Set(data.items.map(row=>row.category))]
    if (!names.includes(current)) current='全部'
    for (const name of names) kinds.append(button(name,'',()=>{current=name;limit=6;render()}))
    status.replaceChildren()
    if (offline) status.append('目前显示上次获取的话题。',button('重试','lookup-reset',request))
    render()
  }
  async function request() {
    if (disposed || controller) return
    status.replaceChildren('正在整理这周的话题…')
    controller=new AbortController()
    const timer=setTimeout(()=>controller?.abort(),11000)
    try {
      // Constant GET, deliberately independent of both search boxes.
      const result=await fetch('/api/week',{
        credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:controller.signal,
      })
      if (!result.ok) throw Error()
      const data=weeklyPicks(await result.json())
      if (!data) throw Error()
      if (disposed) return
      try {localStorage.setItem(cacheKey,JSON.stringify(data))} catch {}
      show(data,false)
    } catch {
      if (disposed) return
      const cache=cachedPicks()
      if (cache) show(cache,true)
      else {
        source=null
        info.replaceChildren()
        kinds.replaceChildren()
        list.replaceChildren()
        tail.hidden=true
        status.replaceChildren(el('p','','暂时没取到本周热点。本机日记仍可搜索。'),
          button('重新获取','lookup-reset',request))
      }
    } finally {clearTimeout(timer);controller=null}
  }
  const cache=cachedPicks()
  if (cache && day(cache.updatedAt)===day(Date.now()) && Date.now()-cache.updatedAt<1800000)
    show(cache,!navigator.onLine)
  else request()
  return ()=>{disposed=true; controller?.abort();input.value='';host.remove()}
}

export function mountDiscover(root,{tab,saved,weekly,rows,account,read,write}) {
  const frame=root.closest('dialog')
  const nav=el('div','find-tabs')
  const search=button('搜日记','',()=>change('search'))
  const week=button('本周热点','',()=>change('week'))
  nav.append(search,week)
  nav.hidden=!weekly
  const area=el('div','find-pane')
  const local=el('div'), publicArea=el('div')
  area.append(local,publicArea)
  root.append(nav,area)
  const lookup=mountLookup(local,{rows,account,state:saved?.filters,read:(row,filters)=>read(row,{filters,scroll:area.scrollTop})})
  let closeWeek,active
  const positions={search:saved?.scroll||0,week:0}
  function change(name) {
    if (active) positions[active]=area.scrollTop
    active=name
    const own=name==='search'
    search.setAttribute('aria-pressed',String(own))
    week.setAttribute('aria-pressed',String(!own))
    local.hidden=!own
    publicArea.hidden=own
    if (!own && !closeWeek) closeWeek=mountWeek(publicArea,write)
    if (frame) frame.scrollTop=0
    area.scrollTop=positions[name]
    if (own && !saved) lookup.focus()
    saved=null
  }
  change(tab==='week' && weekly?'week':'search')
  function close(){
    lookup()
    closeWeek?.()
    nav.remove()
    area.remove()
  }
  close.update=lookup.update
  return close
}
