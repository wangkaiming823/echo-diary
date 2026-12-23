import {recurringTopics} from './threads.js'
import {displayReply,fiction,inferenceError} from './companion-ai.js'
import {isPrivateMoment} from './memory.js'
import {isMoment, motifFor} from './moments.js'
import {postage} from './stamps.js'
import {localTitle} from './enrichment.js'

const periods = new Map([['7','近7天'], ['30','近30天'], ['year','近一年'], ['all','全部']])
const day = ms => {
  const d = new Date(ms)
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000
}
const date = (ms, now) => {
  const d = new Date(ms)
  const year = d.getFullYear() === now.getFullYear() ? '' : d.getFullYear()+'年'
  return year + (d.getMonth()+1)+'月'+d.getDate()+'日'
}
const clock = ms => new Date(ms).toTimeString().slice(0,5)
const quote = (row, snippet) => snippet && row.content.includes(snippet) ? snippet : ''

// In a comparison, highlight a real reversal over a generic "it ended".
// This only changes the highlighted span. It cannot resolve a plan, search
// outside the selected dates, or manufacture an outcome.
function turningPoint(row,thread,first) {
  const original=quote(row,thread.outcome)
  if (!original || !quote(first,thread.worry) || !/(?:结束了|完毕|完成了|讲完了|面完了|考完了|唱完了)$/u.test(original))return original
  const parts=row.content.split(/[。，；！？,!?\n]/u).map(part=>part.trim()).filter(Boolean)
  const index=parts.indexOf(original)
  const next=parts[index+1]
  return index>=0 && next && !/如果|要是|万一|假如|希望|可能|也许|说不定|会不会|能不能|还在等|不确定|就好了/u.test(next) &&
    /(?:担心|最怕|没想到|结果|居然|意外|竟然|原来|最后).{0,18}(?:没(?:有)?(?:被问|问到|发生|出现|忘词|唱错)|不再紧张|没那么可怕|真(?:的)?发生了|还是忘词了)/u.test(next)
    ? next : original
}

function firstDay(period, now) {
  if (period === 'all') return -Infinity
  const start = new Date(now)
  start.setHours(0,0,0,0)
  if (period === 'year') {
    // The interval starts the day after the previous anniversary (including leap years).
    start.setFullYear(start.getFullYear()-1)
    if (start.getMonth() === now.getMonth()) start.setDate(start.getDate()+1)
  } else start.setDate(start.getDate()+1-Number(period))
  return +start
}

// Slice the original rows, then rebuild excerpts and people. A date filter must
// also apply to what we offer the model, including earlier parts of a thread.
export function reviewWindow(index, period = '30', now = new Date()) {
  const start = firstDay(period, now)
  const visible = new Map()
  const threads = []
  for (const thread of index.threads) {
    const sources = []
    for (const row of thread.sources) {
      if (row.time < start || row.time > +now || !Number.isFinite(row.time) ||
          row.id == null || visible.has(row.id) || row.hidden || row.draft || row.example ||
          row.deleted || row.private || row.capsule || row.sealed || row.saved === false ||
          typeof row.content !== 'string' || !row.content.trim() || !isMoment(row) ||
          isPrivateMoment(row.content)) continue
      visible.set(row.id, row)
      sources.push(row)
    }
    if (!sources.length) continue
    const first = sources[0], last = sources.at(-1)
    const whole = thread.sources.length === sources.length
    const topic = whole || sources.some(r => r.content.includes(thread.topic))
      ? thread.topic : localTitle(first.content)
    threads.push({
      id:first.id, time:first.time, topic,
      text:quote(first, thread.text) || first.content.trim(),
      due:whole ? thread.due : null,
      status:whole ? thread.status : sources.length > 1 ? 'continued' : 'noted',
      worry:quote(first, thread.worry),
      outcome:sources.length > 1 ? turningPoint(last,thread,first) : '',
      people:(thread.people || []).filter(name => sources.some(r => r.content.includes(name))),
      sources,
    })
  }
  const people = []
  for (const {name, sources} of index.people) {
    const rows = sources.map(row => visible.get(row.id)).filter(row => row?.content.includes(name))
    if (rows.length) people.push({name, sources:rows})
  }
  people.sort((a,b) => b.sources.length - a.sources.length || b.sources.at(-1).time - a.sources.at(-1).time)
  return {threads, people, total:visible.size, days:new Set(Array.from(visible.values(), r => day(r.time))).size}
}

// Provide no handles to the storage rows, attachments, account or past replies.
export function reviewContext(threads) {
  return threads.map(({id,time,topic,text,due,status,worry,outcome,people,sources}) => ({
    id,time,topic,text,due,status,worry,outcome,people:[...people],
    sources:sources.map(({id,time,content,mood}) => ({id,time,content,mood})),
  }))
}

function el(tag, cls, text) {
  const item = document.createElement(tag)
  if (cls) item.className = cls
  if (text !== undefined) item.textContent = text
  return item
}
function action(cls, text, fn, label) {
  const item = el('button', cls, text)
  item.type = 'button'
  item.onclick = fn
  if (label) item.setAttribute('aria-label', label)
  return item
}

// Display a continuous passage, with explicit clipping at either end. Do not
// rewrite, paraphrase or strip negation from the user's words.
function passage(row, focus) {
  const text = row.content.trim()
  if (text.length <= 92) return text
  const at = focus ? text.indexOf(focus.trim()) : 0
  const start = Math.max(0, at - 20)
  const end = Math.min(text.length, Math.max(start+88, at+Math.min(focus?.length || 0, 100)))
  const excerpt = text.slice(start,end).replace(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/gu,'')
  return (start ? '…' : '') + excerpt + (end < text.length ? '…' : '')
}

function excerpt(row, focus, emphasis) {
  const text = passage(row,focus)
  const item = el('span','life-passage',text)
  // Only underline a verbatim worry or outcome, never a generated phrase.
  const at = text.indexOf(emphasis)
  if (at >= 0 && emphasis.length >= 3 && emphasis.length <= 24 && text.length > emphasis.length+2) {
    item.replaceChildren(text.slice(0,at), el('mark','',emphasis), text.slice(at+emphasis.length))
  }
  return item
}

export function mountLifeReview(root, {
  index, now = new Date(), read, continueStory, reflect, aiAvailable,
  aiMode, generate, openSettings, tryStory, state = {},
}) {
  const dialog = root.closest('dialog')
  dialog?.classList.add('life-dialog')
  const page = el('div','life-review')
  const tabs = el('div','life-tabs')
  tabs.setAttribute('role','group')
  tabs.setAttribute('aria-label','复盘时间')
  const body = el('div','life-body')
  let period = periods.has(state.period) ? state.period : '30'
  let data = reviewWindow(index, period, now)
  if (!state.period && !data.total) {
    period = 'all'
    data = reviewWindow(index, period, now)
  }
  let story = state.story || 0, expanded = !!state.expanded, more = state.more || 0
  let byPerson = !!state.byPerson
  let topic = state.topic || ''
  let person = state.person ?? -1, personMore = state.personMore || 0
  let request
  const snapshot = () => ({period, story, expanded, more, person, personMore, byPerson, topic, scroll:page.scrollTop})
  const open = row => read(row, snapshot())
  const stop = () => {
    request?.abort()
    request = null
  }

  function timeline(host, stories, caption) {
    if (story < 0 || story >= stories.length) story = 0
    const thread = stories[story], rows = thread.sources
    caption.textContent = topic?'反复写起的事':byPerson?'写到这个人的日子':rows.length > 1 ? '当时与后来' : '翻回这一页'
    const first = rows[0], last = rows.at(-1)
    const gap = day(last.time) - day(first.time)
    const sheet = el('article','life-sheet')
    const heading = el('header','life-heading')
    const dateTitle = rows.length === 1 &&
      (!thread.topic || first.content.trim().replace(/[。！？!?]+$/u,'') === thread.topic ||
      (thread.topic.length > 6 && first.content.trim().startsWith(thread.topic)))
    const label = rows.length === 1 ? '日记摘录' : gap ? '相隔 '+gap+' 天' : '同一天'
    const name = el('div')
    name.append(el('small','life-label', label), el('h3','',dateTitle ? date(first.time,now) : thread.topic))
    heading.append(name, postage(motifFor(first)))
    sheet.append(heading)
    const line = el('div','life-line')
    rows.forEach((row,i) => {
      const middle = i > 0 && i < rows.length-1
      if (middle && i === 1) {
        const toggle = action('life-toggle', expanded ? '收起中间的日记' : '中间还有 '+(rows.length-2)+' 篇  ﹢', () => {
          expanded = !expanded
          timeline(host, stories, caption)
          host.querySelector('.life-toggle').focus({preventScroll:true})
        })
        toggle.setAttribute('aria-expanded', String(expanded))
        line.append(toggle)
      }
      if (middle && !expanded) return
      const entry = action('life-entry','', () => open(row))
      const when = el('span','life-when')
      const marker = rows.length === 1 || middle ? '' : byPerson || topic ? i===0?'最早':'最近' : i === 0 ? '当时' : '后来'
      if (marker) when.append(el('b','',marker))
      const time = dateTitle ? clock(row.time) : date(row.time,now) + (!gap || middle ? '  '+clock(row.time) : '')
      when.append(el('span','',time), el('span','life-read','原文 ›'))
      const focus = row === first ? thread.worry : row === last ? thread.outcome : ''
      entry.append(when, excerpt(row,focus || (row === first && thread.text),focus))
      line.append(entry)
    })
    sheet.append(line)
    const foot = el('footer','life-foot')
    foot.append(action('life-write','写后续', () => continueStory(thread,snapshot())))
    if(byPerson||topic)foot.append(action('life-write','返回全部故事',()=>{
      topic=''
      stop()
      byPerson=false
      expanded=false
      render()
      page.scrollTop=0
    }))
    if (stories.length > 1) {
      const pager = el('div','life-pager')
      function move(step) {
        story = (story+step+stories.length) % stories.length
        expanded = false
        stop()
        timeline(host, stories, caption)
        const old=body.querySelector('.life-ai')
        if(old)old.replaceWith(assistant(stories))
        const buttons = host.querySelectorAll('.life-pager button')
        buttons[step > 0 ? 1 : 0].focus({preventScroll:true})
        page.scrollTop = 0
      }
      pager.append(action('','‹',() => move(-1),'上一件事'),
        el('span','', (story+1)+' / '+stories.length), action('','›',() => move(1),'下一件事'))
      foot.append(pager)
    }
    sheet.append(foot)
    host.replaceChildren(sheet)
  }

  function assistant(stories) {
    const box = el('section','life-ai')
    const panel = el('div','life-ai-panel')
    panel.setAttribute('aria-live','polite')
    const ready = aiAvailable && aiMode !== 'off' && typeof generate === 'function'
    if (!ready && !openSettings) return
    const title = ready ? '和小云朵一起复盘' : '小云朵的记忆设置'
    const help = !ready ? '查看这台设备的生成选项' :
      byPerson || topic ? (aiMode==='device'?'本机对照最早和最近两篇':'对照最早和最近两篇，先确认片段') :
      aiMode === 'device' ? '本机生成，只读这件事' : '只聊这件事，先确认片段'
    const lead = action('life-ai-button','', () => ready ? run() : openSettings(snapshot()))
    const label = el('span')
    label.append(el('strong','',title), el('small','',help))
    const icon = el('span','life-cloud')
    icon.setAttribute('aria-hidden','true')
    lead.append(icon, label, el('span','life-arrow','›'))
    async function run() {
      if (request) return
      const controller = new AbortController()
      request = controller
      lead.hidden = true
      panel.replaceChildren(el('span','', '小云朵正在回读…'),
        action('life-cancel','取消', () => {
          stop()
          panel.replaceChildren()
          lead.hidden = false
        }))
      try {
        const reply = await generate(reviewContext([stories[story]]), controller.signal)
        if (controller.signal.aborted) return
        if (typeof reply !== 'string' || !reply.trim()) throw new Error()
        const response=el('p')
        displayReply(response,reply.trim())
        const question=reply.trim().split('\n').at(-1)
        panel.replaceChildren(el('strong','', '小云朵的复盘'),response)
        panel.append(el('small','',(aiMode==='device'?'本机':'云端')+' AI · 只在本次显示'))
        if(question.endsWith('？'))panel.append(action('life-write','写下我的回答',()=>
          continueStory(stories[story],snapshot(),question)))
      } catch (error) {
        if (controller.signal.aborted) return
        panel.replaceChildren()
        if(inferenceError(error))panel.append(el('small','',inferenceError(error)))
        lead.hidden = false
      } finally {
        if (request === controller) request = null
      }
    }
    box.append(lead,panel)
    return box
  }

  function unfinished(threads) {
    if (!threads.length) return
    const area = el('section','life-list')
    area.append(el('h3','', '未完待续'))
    const list = el('div')
    function show() {
      list.replaceChildren()
      for (const thread of threads.slice(0,2+more)) {
        const row = thread.sources.at(-1)
        const item = el('div','life-task')
        const view = action('life-task-text','', () => open(row))
        view.append(el('small','', date(row.time,now)), el('span','', passage(row,thread.worry)))
        item.append(view, action('life-write','写后续', () => continueStory(thread,snapshot())))
        list.append(item)
      }
      if (threads.length > 2+more) list.append(action('life-more','再看几件  ↓', () => {more += 4; show()}))
    }
    show()
    area.append(list)
    body.append(area)
  }

  function themes(topics) {
    if(!topics.length)return
    const area=el('section','life-list life-topics')
    const names=el('div','life-names')
    const add=item=>{
      const choice=action('',item.name+' · '+item.days+'天',()=>{
        stop()
        story=0
        expanded=byPerson=false
        topic=item.name
        render()
        page.scrollTop=0
      },'回看写到'+item.name+'的 '+item.days+' 天')
      names.append(choice)
      return choice
    }
    topics.slice(0,4).forEach(add)
    if(topics.length>4){
      const more=action('','更多',()=>{
        more.remove()
        const first=add(topics[4])
        topics.slice(5).forEach(add)
        first.focus({preventScroll:true})
      })
      names.append(more)
    }
    area.append(el('h3','', '反复写起的事'),names)
    body.append(area)
  }

  function people() {
    if (!data.people.length) return
    const area = el('section','life-list')
    const names = el('div','life-names'), items = el('div','life-mentioned')
    const choices = data.people.map(({name,sources},i) => {
      const choice = action('',name+' · '+sources.length+'篇', () => {
        person = person === i ? -1 : i
        personMore = 0
        select()
      })
      names.append(choice)
      return choice
    })
    if (choices.length > 5 && person < 5) {
      const others = choices.slice(5)
      for (const button of others) button.hidden = true
      const reveal = action('','还有 '+others.length+' 人', () => {
        for (const button of others) button.hidden = false
        reveal.remove()
        others[0].focus({preventScroll:true})
      })
      names.append(reveal)
    }
    function select() {
      choices.forEach((button,i) => button.setAttribute('aria-expanded',String(i === person)))
      items.replaceChildren()
      const who = data.people[person]
      if (!who) return
      if(who.sources.length>1){
        const first=who.sources[0],last=who.sources.at(-1)
        const span=day(last.time)-day(first.time)
        const together=action('life-person','',()=>{
          stop()
          story=0
          byPerson=true
          expanded=false
          render()
          page.scrollTop=0
        })
        together.append(el('strong','', '回看写到'+who.name+'的日子'),
          el('small','',(span?'相隔 '+span+' 天':'同一天')+' · '+who.sources.length+' 篇  ›'))
        items.append(together)
      }
      const limit = 3+personMore
      for (const row of who.sources.slice(-limit).reverse()) {
        const item = action('life-task-text','',() => open(row))
        item.append(el('small','', date(row.time,now)), el('span','',passage(row,who.name)))
        items.append(item)
      }
      if (who.sources.length > limit) items.append(action('life-more','更早的日记  ↓', () => {
        personMore += 5
        select()
      }))
    }
    select()
    area.append(el('h3','', '日记里的人'), names, items)
    body.append(area)
  }

  function empty() {
    if (period !== 'all') {
      body.append(el('p','life-empty','这段时间还没有可以复盘的日记。'),
        action('life-reflect','看看全部日记', () => choose('all')))
      return
    }
    tabs.hidden = true
    const sample = el('article','life-sheet life-demo')
    const head = el('header','life-heading')
    const name = el('div')
    name.append(el('small','life-label','虚构示例'), el('h3','', '第一次上台'))
    head.append(name, postage('flower'))
    sample.append(head)
    const line = el('div','life-line')
    for (const [when, text] of [['当时',fiction[0]],['第二天',fiction[1]]]) {
      const entry = el('div','life-entry')
      entry.append(el('b','life-when',when), el('span','life-passage',text))
      line.append(entry)
    }
    sample.append(line)
    if(tryStory)sample.append(action('try-cloud','用这段故事体验小云朵',tryStory))
    body.append(el('p','life-intro','写下一件惦记的事，再给它写个后续。两次的原话会在这里相遇。'), sample,
      action('life-reflect','写一件惦记的事', () => reflect('最近，有什么事一直挂在心上？',snapshot())))
  }

  function render() {
    for (const tab of tabs.children) tab.setAttribute('aria-pressed',String(tab.dataset.period === period))
    body.replaceChildren()
    if (!data.total) return empty()
    const topics=recurringTopics(data.threads)
    const who=byPerson?data.people[person]:topics.find(t=>t.name===topic)
    if(who?.sources.length>1){
      // A name is a reading filter. It does not merge the entries or decide
      // those people or events are identical.
      const first=who.sources[0]
      const stories=[{id:first.id,time:first.time,topic:who.name,people:[who.name],sources:who.sources}]
      const caption=el('div','life-info')
      const host=el('div','life-story')
      body.append(caption,host)
      timeline(host,stories,caption)
      const summary=assistant(stories)
      if(summary)body.append(summary)
      body.append(el('p','life-person-hint',topic?'按话题回看 · 共写了 '+who.days+' 天，日记仍各自保留。':'只按名字回看，原来的日记关联保持不变。'))
      return
    }
    byPerson=false
    topic=''
    const stories = data.threads.filter(t => t.sources.length > 1)
    const pending = data.threads.filter(t => t.sources.length === 1 && t.status === 'pending')
    // Keep unlinked notes discoverable even if no one or no plan was mentioned.
    if (!stories.length && pending.length) stories.push(pending.shift())
    stories.push(...data.threads.filter(t => t.sources.length === 1 && t.status !== 'pending'))
    const host = el('div','life-story')
    host.setAttribute('aria-live','polite')
    const info = el('div','life-info')
    const caption = el('span')
    info.append(caption,
      el('small','', '写了 '+data.days+' 天 · '+data.total+' 篇'))
    body.append(info,host)
    timeline(host, stories, caption)
    const summary=assistant(stories)
    if(summary)body.append(summary)
    themes(topics)
    unfinished(pending)
    people()
    body.append(action('life-reflect','给未来的自己留一句话', () =>
      reflect('再读到这段日子时，你希望自己还记得什么？',snapshot())))
  }
  function choose(value) {
    if (period === value) return
    stop()
    period = value
    topic=''
    byPerson=false
    story = more = personMore = 0
    expanded = false
    person = -1
    data = reviewWindow(index, period, now)
    render()
    page.scrollTop = 0
  }
  for (const [value,label] of periods) {
    const button = action('',label, () => choose(value))
    button.dataset.period = value
    tabs.append(button)
  }
  page.append(tabs,body)
  root.replaceChildren(page)
  render()
  page.scrollTop = state.scroll || 0
  return () => {
    stop()
    page.remove()
    dialog?.classList.remove('life-dialog')
  }
}
