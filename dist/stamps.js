import {shortQuote,dateLabel} from './companion-memory.js'
import {motifs, vignette} from './vignettes.js'
import {dailyOpening, motifFor, stampNames, collectMoments} from './moments.js'
import {moods} from './storage.js'
import {mountBuddy} from './buddy.js'

const node = (tag, cls, text) => {
  const el = document.createElement(tag)
  if (cls) el.className=cls
  if (text !== undefined) el.textContent=text
  return el
}
const action = (label, cls, handler) => {
  const b=node('button',cls,label)
  b.type='button'
  b.onclick=handler
  return b
}
export function postage(id) {
  const stamp = node('span','postage')
  stamp.dataset.motif=id
  stamp.setAttribute('aria-hidden','true')
  stamp.innerHTML = vignette(id)
  return stamp
}
export function mountAlbum(area, rows, {read, write, past, reply}) {
  const groups = collectMoments(rows)
  const grid = node('div','album-grid')
  const info = node('div','album-group')
  const title = node('p','album-title',groups.size ?
    '已收集 '+groups.size+' 种 · 点击邮票翻阅日记' :
    '挑一枚喜欢的邮票，从一个问题开始写。')
  const items = new Map()
  function choose(id) {
    for (const [key,item] of items) item.setAttribute('aria-pressed', String(key===id))
    const records = groups.get(id) || []
    const opening = dailyOpening(new Date(),0,id)
    const heading = node('div','album-caption')
    heading.append(node('strong','',stampNames[id]),action('从这里写起 ›','album-start',()=>write(opening)))
    info.replaceChildren(heading)
    if (!records.length) info.append(node('p','',opening.question))
    let index=0
    const more = action('再看几篇','album-start',moreRows)
    function moreRows() {
      more.remove()
      for (const row of records.slice(index,index+8)) {
        const date = new Date(row.time).toLocaleDateString('zh-CN',{month:'short',day:'numeric'})
        const link = action('','album-entry',()=>read(row))
        link.append(node('time','',date),node('span','',row.summary || row.content || '一份影音记录'),node('span','','›'))
        info.append(link)
      }
      index+=8
      if (index<records.length) info.append(more)
    }
    moreRows()
  }
  for (const id of motifs) {
    const count=groups.get(id)?.length || 0
    const item=action('','album-tile',()=>choose(id))
    item.classList.toggle('waiting', !count)
    item.append(postage(id),node('span','',stampNames[id]+(count?' · '+count:'')))
    items.set(id,item)
    grid.append(item)
  }
  area.replaceChildren(title,grid,info,node('small','album-about',
    '每篇日记按文字和心情配一枚插画。单点心情、胶囊和示例不计入。'))
  if (past) {
    const card=node('aside','album-memory')
    const excerpt=action('','album-excerpt',()=>read(past.row))
    const copy=node('span')
    copy.append(node('strong','',past.label+'，你写下了'),node('span','',past.row.content))
    excerpt.append(postage(motifFor(past.row)),copy)
    card.append(excerpt,action('写下今天的后续 ›','album-answer',()=>reply(past.row)))
    area.prepend(card)
  }
  choose(groups.keys().next().value || dailyOpening().id)
}

export function mountReceipt(area, row, options) {
  const id = motifFor(row)
  const page = node('article','diary-note moment-letter')
  const date = new Date(row.time)
  const post = action('','moment-stamp',options.album)
  post.setAttribute('aria-label','查看我的邮票册，'+stampNames[id])
  post.append(postage(id))
  const head = node('header','moment-head')
  const label = node('div','moment-date')
  label.append(node('time','',date.toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'short'})),
    node('span','',date.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false})+'  ·  '+moods[row.mood]))
  head.append(post,label,options.bookmark)
  page.append(head)
  if (row.content) {
    const text = node('p','moment-original',row.content)
    page.append(text)
    if (Array.from(row.content).length>85 || row.content.split('\n').length>4) {
      text.classList.add('fold')
      const full=action('展开原文','moment-full',()=>{
        full.textContent=text.classList.toggle('fold')?'展开原文':'收起原文'
      })
      page.append(full)
    }
  }
  const release = options.media(page,row)
  const foot = node('footer','moment-actions')
  foot.append(action('查看日记','moment-detail',options.read),action('做成明信片','moment-print-btn',options.print))
  if (options.origin) page.append(options.origin)
  area.append(page)
  let buddy,stop,pending
  if (options.added) {
    const saved = node('p','reply-complete','补充的内容已写进原来的日记。')
    saved.setAttribute('role','status')
    area.append(saved)
  }
  if (options.memory) {
    const wrap = node('section',options.added?'reply-box continued':'reply-box')
    const question = node('div','reply-lead')
    const face = node('span','reply-friend')
    buddy = mountBuddy(face)
    buddy.setMood(row.mood)
    const copy = node('div')
    const prior=options.previous
    const jump=prior&&action(dateLabel(prior.time)+' · 你曾写下  ›','prior-open',()=>options.readPrior(prior))
    if(jump) {
      copy.append(jump,node('p','prior-quote',shortQuote(prior.content,53)))
    } else {
      copy.append(node('span','','小云朵'))
    }
    question.append(face,copy)
    const answer=node('div','receipt-answer')
    stop=options.ai?.(answer)
    const form = node('div','reply-form')
    const input = node('textarea')
    input.rows=1
    input.placeholder=options.single?'再添一句，多开一朵…':'再添一句，写进这篇日记…'
    input.setAttribute('aria-label','补充到同一篇日记')
    const status = node('div','reply-status')
    status.setAttribute('role','status')
    const send = action('补上','reply-add',async()=>{
      const more = input.value.trim()
      if (!more || send.disabled) return
      send.disabled=true
      input.readOnly=true
      status.textContent='正在保存…'
      try {
        await options.append(more)
      } catch (error) {
        status.textContent=error.message || '这句话没能保存，原日记还在。请再试一次。'
        input.readOnly=false
        send.disabled=false
      }
    })
    let deferred=false
    const later = action('明天再问我','reply-later',()=>{
      try {
        options.defer(!deferred)
        deferred=!deferred
        form.hidden=deferred
        later.textContent=deferred ? '撤销' : '明天再问我'
        status.textContent=deferred ? '明天打开「今天」，我们接着聊。' : ''
        later.setAttribute('aria-label',deferred ? '撤销明天的约定' : '明天再问我')
        pending?.abort()
        if (deferred&&options.prepare) {
          const controller=pending=new AbortController()
          status.textContent='已经约好。正在准备明天的问题…'
          options.prepare(controller.signal).then(saved=>{
            if(controller.signal.aborted)return
            status.textContent=saved?'明天见。小云朵已把追问留在本机。':'已约好，明天会带回这段原话。'
          }).catch(()=>{
            if(!controller.signal.aborted)status.textContent='已约好，明天会带回这段原话。'
          })
        }
      } catch {
        status.textContent='约定没能保存，日记还在。'
      }
    })
    input.oninput = () => {
      input.style.height='auto'
      input.style.height=Math.min(122, input.scrollHeight+2)+'px'
      send.disabled=!input.value.trim()
      const editing=!!input.value.trim()
      later.hidden=editing
      for(const b of [post,...foot.children,options.origin,jump,options.bloom]) if (b) b.disabled=editing
      status.textContent=''
    }
    options.guard(()=>!input.value.trim())
    send.disabled=true
    form.append(input,send)
    const followActions=node('div','reply-options')
    followActions.append(status,later)
    if(!jump) {
      copy.append(answer)
      if(!answer.children.length) {
        copy.querySelector('span').textContent='接着记'
        face.hidden=true
      }
      wrap.append(question,form,followActions)
    } else wrap.append(question,answer,form,followActions)
    area.append(wrap)
  }
  area.append(foot)
  return () => { pending?.abort();stop?.();release();buddy?.destroy() }
}
