import { promisesFor, pendingStories, lifeInsights, chooseMemory, journalForMemory, memoryCandidates } from './memory.js'
import {createHighlightHistory,extractedFields} from './journal.js'
import {showToday} from './today.js'
import {dailyOpening, isMoment, isMoodOnly, motifFor, returnInvitation, postOnThisDay} from './moments.js'
import {postage, mountAlbum, mountReceipt} from './stamps.js'
import {openMomentPrint} from './moment-print.js'
import { clubState, updateClub, mountWardrobe } from './club.js'
import { favoritesFor, bookmark } from './collection.js'
import { claimStamp, rewardState, mountRewards } from './rewards.js'
import { mountLetters } from './letters.js'
import { mountBuddy, setCloudLook } from './buddy.js'
import { localEnrichment } from './enrichment.js'
import { enrich } from './enrich-client.js'
import { summarizeOnDevice } from './local-ai.js'
import { mountComposer, summarizeText, pendingDrafts, dropDraft } from './compose.js'
import { appendRecordMedia, capsuleDeliveryMessage, mountEcho, mountCalendar, openEchoCapsule, setCapsuleBadge } from './reflection.js'
import { mountProfile } from './profile.js'
import { mountDiscover } from './discover.js'
import { participation } from './participation.js'
import { pulseControls, watchQuestion } from './participation-view.js'
import {
  api,
  DiaryStore,
  blobData,
  dueCapsules,
  inJournal,
  isGuestExample,
  sampleLibrary,
  moods,
  openRecord,
} from './storage.js'

const el = (id) => document.getElementById(id)
const labels = {
  today: '今天',
  echo: '回声',
  add: '留下这一刻',
  calendar: '心情日历',
  profile: '我的',
  edit: '编辑记录',
}
let highlightHistory, favorites
let showingExamples = false
let session,
  store,
  rows = [],
  page =
    new URLSearchParams(location.search).get('tab') === 'echo'
      ? 'echo'
      : 'today'
let panel,
  editing,
  wake,
  fetchVersion = 0,
  toastTimer,
  refreshOpenCards,
  beforeDismiss,
  disposers = []
const offline = !!document.querySelector('meta[name=echo-offline]')
const publicWeb=!offline && location.origin==='https://echo-diary-steel.vercel.app'
const metrics=participation({enabled:publicWeb})
const privacy=publicWeb ? pulseControls(metrics,modal,tell) : null
let discoverView
let localName = localStorage.getItem('echo-account') || (offline ? '我的日记' : '访客')
let signedOut = localStorage.getItem('echo-signed-out') === 'yes'
const announcedDue = new Set()
const refinedSnapshots = new WeakMap()
const cloudScope = () => 'cloud/' + (session?.user?.id || session?.user?.name)
const scope = () => (store?.cloud ? cloudScope() : 'device/' + localName)
const prefKey = () => 'echo-pref-' + (store?.cloud ? cloudScope() : localName)
function readFollowState(key) {
  try {
    const state = JSON.parse(localStorage.getItem(key))
    if (state && typeof state === "object") return state
  } catch {}
  return {}
}
function finishFollowUp(plan) {
  const key = 'echo-follow/' + scope()
  const {recent = []} = readFollowState(key)
  if (plan.kind==='appointment') promisesFor(localStorage,scope()).change(plan.id,0)
  if (plan.name) recent.push({name:plan.name, until:Date.now()+7*86400000})
  localStorage.setItem(key, JSON.stringify({
    date:new Date().toLocaleDateString('sv-SE'), id:plan.id, done:true, recent,
  }))
}
function prefs() {
  try {
    return JSON.parse(localStorage.getItem(prefKey()) || '{}')
  } catch {
    return {}
  }
}
function elem(tag, value, className) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (value !== undefined) node.textContent = value
  return node
}
function button(label, fn) {
  const b = elem('button', label)
  b.type = 'button'
  b.onclick = () => Promise.resolve().then(fn).catch(problem)
  return b
}
function tell(message) {
  el('toast').textContent = message
  el('toast').hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (el('toast').hidden = true), 3600)
}
function problem(error) {
  tell(error?.message || '暂时无法完成，请重试')
}
function cleanDialog() {
  beforeDismiss = null
  el('modal').querySelector('.unsaved-warning')?.remove()
  el('modal').classList.remove('receipt-dialog','moment-receipt','find-dialog')
  refreshOpenCards = null
  for (const dispose of disposers) dispose()
  disposers = []
}
function modal(title) {
  cleanDialog()
  el('modal').scrollTop=0
  el('mb').replaceChildren()
  el('mt').textContent = title
  if (!el('modal').open) el('modal').showModal()
  return el('mb')
}
async function dismissDialog() {
  const dialog = el('modal')
  const check = beforeDismiss
  if (!check) return dialog.close()
  if (dialog.querySelector('.unsaved-warning')) return
  const saved = await check()
  if (!dialog.open || check !== beforeDismiss) return
  if (saved) return dialog.close()
  if (dialog.querySelector('.unsaved-warning')) return
  const warning = elem('div',undefined,'unsaved-warning')
  warning.setAttribute('role','alert')
  const keep = button('继续编辑', () => warning.remove())
  warning.append(elem('span','还有修改没有保存。'), keep, button('放弃修改', () => dialog.close()))
  el('mb').before(warning)
  keep.focus()
}
el('close').onclick = dismissDialog
el('modal').addEventListener('cancel', event => {
  if (!beforeDismiss) return
  event.preventDefault()
  dismissDialog()
})
el('modal').addEventListener('close', () => {
  if (el('modal').open) return
  cleanDialog()
  el('mb').replaceChildren()
  showPending()
})
const club = () => clubState(localStorage,scope())
function applyLook() {
  if (store) setCloudLook(club().look.id)
  else setCloudLook('classic')
}
function openLetters(period) {
  const area = modal('小云朵来信')
  mountLetters(area, {
    rows, memory:prefs().memory !== false, period,
    onDetail(row, currentPeriod) {
      const current = rows.find(r => r.id === row.id && !r.openAt && inJournal(r))
      if (current) detail(current, false, currentPeriod)
      else openLetters(currentPeriod)
    },
    onReply:(prompt,letterId) => openComposer({prompt,letterId}),
    onWriteToday:() => openComposer(),
  })
}
function earnCloud() {
  try {
    claimStamp(localStorage, scope())
    updateRewardLabel()
  } catch { /* A full storage quota must never discard a saved entry. */ }
}
function updateRewardLabel(){
  const button=el('checkIn')
  button.hidden=page!=='today'||!store
  if(button.hidden) return
  const state=rewardState(localStorage,scope())
  button.textContent=state.complete?'集齐啦':state.checked?'已收集':'集云朵'
  button.dataset.done=String(state.checked||state.complete)
}
function openCheckIn(){
  if (!store) return
  const account=scope()
  const area=modal('云朵收集册')
  disposers.push(mountRewards(area,{
    get:()=>rewardState(localStorage,account),
    claim:()=>{
      const next=claimStamp(localStorage,account)
      updateRewardLabel()
      if(page==='profile') panel?.update?.(rows)
      return next
    },
    wear:wearLook,
    wardrobe:openWardrobe,
  }))
}
el('checkIn').onclick=openCheckIn
el('discover').onclick=()=>openDiscover('search')
el('weekShortcut').onclick=()=>openDiscover('week')
function openDiscover(tab='search',saved) {
  if (!store || showingExamples) return
  const active=store
  const area=modal('发现')
  el('modal').classList.add('find-dialog')
  discoverView=mountDiscover(area,{
    tab, saved, weekly:publicWeb, rows, account:active.cloud?undefined:active.name,
    read(row,state) {
      if (store!==active) return
      const entry=rows.find(item=>item.id===row.id && inJournal(item) && !isGuestExample(item))
      if (!entry || (entry.openAt && !entry.seen)) return
      if (entry.openAt) return openDiary(entry)
      detail(entry,false,null,false,state)
    },
    write(question) {
      if (store===active) openComposer({inspiration:question})
    },
  })
  disposers.push(()=>{discoverView?.(); discoverView=null})
}
window.addEventListener('storage',event=>{
  if (!store) return
  if (event.key===favorites.key) {
    updateMarks()
    return
  }
  if (event.key!==rewardState(localStorage,scope()).key && event.key!==club().key) return
  updateRewardLabel()
  applyLook()
  if(page==='profile') panel?.update?.(rows)
})
function wearLook(id){
    try {
      updateClub(localStorage,scope(),id)
      applyLook()
      el('modal').close()
      tell('小云朵换好啦')
    } catch (error) { problem(error) }
}
function openWardrobe() {
  const area = modal('云朵衣橱')
  disposers.push(mountWardrobe(area,club(),wearLook,openCheckIn))
}
function updateMarks() {
  const ids = favorites.read()
  for (const element of document.querySelectorAll('[data-bookmark]')) {
    const active = ids.has(element.dataset.bookmark)
    element.setAttribute('aria-pressed', String(active))
    element.setAttribute('aria-label', active ? '取消收藏' : '收藏这条记录')
  }
  if (page === 'profile' || page === 'echo') panel?.update?.(rows)
}
function toggleMark(row) {
  if (!rows.some(r=>r.id===row.id && inJournal(r)) || showingExamples) return
  try {
    favorites.toggle(row)
    updateMarks()
  } catch { tell('收藏未保存，请检查浏览器存储空间。') }
}

function todayActions(active) {
  let saving=false
  // Keep only the ID. A reload can resume the same quick note, never the
  // text or attachments of an already completed, deleted or sealed entry.
  const marker='echo-quick/'+scope()
  let stampId=localStorage.getItem(marker)
  function mark(id) {
    stampId=id
    try {
      if(id) localStorage.setItem(marker,id)
      else localStorage.removeItem(marker)
    } catch {}
  }
  let offset=0
  return (past) => {
    const saved=rows.find(row=>row.id===stampId && !row.openAt && isMoodOnly(row) &&
      new Date(row.time).toDateString()===new Date().toDateString())
    return {
      saved, letters:()=>openLetters(), wardrobe:openWardrobe,
      album:()=>openAlbum(past), past,
      inspire(next) { return dailyOpening(new Date(), next ? ++offset : offset) },
      writer:(slot,options)=>editor(slot,'add',active,{
        ...options,inline:true,quick:saved,initialMood:saved?.mood,
      }),
      capsule:()=>openComposer({mode:'capsule'}),
      async quick(mood) {
        if (saving || store!==active) return
        saving=true
        try {
          const row={ id:crypto.randomUUID(), time:Date.now(), mood, content:'此刻的心情是'+moods[mood]+'。', openAt:0, seen:false, media:[] }
          const meta=localEnrichment(row.content)
          const added=saved ? await active.patch(saved,{mood,content:row.content,...meta})
            : await active.save({...row,...meta})
          if(store!==active) return
          if(!saved) earnCloud()
          mark(added.id)
          fetchVersion++
          rows=[added,...rows.filter(r=>r.id!==added.id)].sort((a,b)=>b.time-a.time)
          syncUI()
        } catch (error) { problem(error) }
        finally { saving=false }
      },
      async undo() {
        if (saving || store!==active || !saved || saved.id!==stampId) return
        saving=true
        try {
          await active.remove(saved)
          if (store!==active) return
          mark(null)
          forget(saved.id)
          fetchVersion++
          rows=rows.filter(r=>r.id!==saved.id)
          syncUI()
          tell('已撤销这次心情记录')
        } catch(error) { problem(error) }
        finally { saving=false }
      },
    }
  }
}

function appearance() {
  applyLook()
  const p = prefs()
  document.documentElement.style.fontSize = String(p.size || 16) + 'px'
  document.documentElement.style.fontFamily =
    p.font || '"PingFang SC", sans-serif'
  document.documentElement.style.setProperty('--accent', p.theme || '#667e6a')
  document.querySelectorAll('[data-tab] span').forEach((span) => {
    const key = span.parentElement.dataset.tab
    span.textContent = (
      p.lang === 'en'
        ? {
            today: 'Today',
            echo: 'Echo',
            calendar: 'Calendar',
            profile: 'Profile',
          }
        : { today: '今天', echo: '回声', calendar: '日历', profile: '我的' }
    )[key]
  })
}
function openAlbum(past) {
  const area=modal('我的邮票册')
  const current=past && rows.find(r=>r.id===past.row.id && r.content===past.row.content && isMoment(r))
  const memory=current && prefs().memory!==false ? {row:current,label:past.label} : null
  mountAlbum(area, rows, {
    past:memory,
    reply:row=>openComposer({followUp:{
      id:row.id,kind:'sequel',question:'再读到那一天的自己，今天想对那时的你说什么？',
    }}),
    read:row=>detail(row,false,null,memory||true),
    write:opening=>openComposer({inspiration:opening.question}),
  })
}
function originButton(row) {
  const sourceId = localStorage.getItem('echo-origin/' + scope() + '/' + row.id)
  const source = sourceId && rows.find(item => item.id === sourceId && !item.openAt && inJournal(item))
  if (source) {
    const previous = new Date(row.time)
    previous.setDate(previous.getDate() - 1)
    const label = previous.toDateString() === new Date(source.time).toDateString()
      ? '回看前一天的日记' : '回看当时的日记'
    return button(label, () => detail(source))
  }
}
function printMoment(row) {
  const current=rows.find(r=>r.id===row.id && isMoment(r))
  if (current) openMomentPrint({row:current,motif:motifFor(current)})
}
function showReceipt(row,added=false) {
  const active=store
  let questionDate
  const area=modal(added?'又多记了一句':'记下来了')
  el('modal').classList.add('receipt-dialog','moment-receipt')
  disposers.push(mountReceipt(area,row,{
    added, album:()=>openAlbum(), origin:originButton(row),
    print:()=>printMoment(row),
    read:()=>detail(sourceForEdit(row)),
    bookmark:bookmark(row,favorites.read(),toggleMark),
    media:appendRecordMedia,
    memory:prefs().memory!==false,
    guard:fn=>{beforeDismiss=fn},
    defer(enabled) {
      if (active!==store || !rows.some(item=>item.id===row.id && isMoment(item))) throw Error('这篇日记已经更新，请重新打开。')
      promisesFor(localStorage,scope()).change(row.id,enabled?1:0,new Date(),enabled)
      panel?.refreshIdle?.()
    },
    async append(more) {
      const previous=sourceForEdit(row)
      const content=[previous.content?.trim(),more].filter(Boolean).join('\n')
      const card=area.querySelector('.moment-letter')
      await saveEntry(active,{content},previous,changes=>active.patch(previous,changes),updated=>{
        if (questionDate) metrics.added(questionDate)
        if(card?.isConnected && el('modal').open && active===store) showReceipt(updated,true)
      })
    },
  }))
  const input=area.querySelector('.reply-form textarea')
  if (input && metrics.choice()===true)
    disposers.push(watchQuestion(input,()=>{questionDate=metrics.asked()}))
}
function detail(row, receipt=false, letterPeriod, fromAlbum=false, fromSearch) {
  if (!inJournal(row)) return
  if (row.openAt) return openDiary(row)
  if (receipt && isMoment(row)) return showReceipt(row)
  const area=modal(isGuestExample(row) ? '示例日记' : receipt?'刚记下的日记':'日记卡')
  if (fromSearch) {
    const back=button('‹ 回到搜索',()=>openDiscover('search',fromSearch))
    back.className='back-to-letter'
    area.append(back)
  }
  if (fromAlbum) {
    const back=button('‹ 回到邮票册',()=>openAlbum(fromAlbum===true ? null : fromAlbum))
    back.className='back-to-letter'
    area.append(back)
  }
  if (letterPeriod) {
    const back = button('‹ 回到来信', () => openLetters(letterPeriod))
    back.className = 'back-to-letter'
    area.append(back)
  }
  el('modal').classList.add('receipt-dialog')
  renderCard(area,row,updated=>detail(updated,receipt,letterPeriod,fromAlbum,fromSearch))
  refreshOpenCards = updated => {
    if (updated.id === row.id && !area.querySelector('textarea')) detail(updated, receipt, letterPeriod, fromAlbum, fromSearch)
  }
}
function noteDateline(row) {
  const header = elem('header', undefined, 'note-dateline')
  const date = new Date(row.time)
  const time = elem('time', undefined, 'note-date')
  if (Number.isFinite(date.getTime())) time.dateTime = date.toISOString()
  const meta = elem('span', undefined, 'note-date-meta')
  meta.append(
    elem('span', date.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long' })),
    elem('span', date.toLocaleDateString('zh-CN', { weekday: 'long' }) + ' · ' +
      date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })),
  )
  time.append(elem('strong', String(date.getDate()).padStart(2, '0'), 'note-day'), meta)

  const stamp = elem('div', undefined, 'note-stamp')
  if (isMoment(row)) stamp.append(postage(motifFor(row)))
  else {
    const cloud = elem('span', undefined, 'note-cloud')
    cloud.setAttribute('aria-hidden', 'true')
    const buddy = mountBuddy(cloud)
    buddy.setMood(row.mood)
    disposers.push(buddy.destroy)
    stamp.append(cloud)
  }
  stamp.append(elem('span', moods[row.mood], 'note-mood'))
  header.append(time, stamp)
  if (!isGuestExample(row)) header.append(bookmark(row,favorites.read(),toggleMark))
  return header
}

function noteBody(row) {
  const content = row.content || ''
  const body = elem('div', undefined, 'note-content')
  const fields = row.fields ?? extractedFields(content)
  if (!content) return body

  const quotes = fields.flatMap(([, lines]) => lines)
  const wording = text => text.replace(/[\s。！？!?；;，,、.]/gu, '')
  if (!fields.length || (fields.length === 1 && wording(quotes.join('')) === wording(content))) {
    // A short entry is the note itself. Keep its spacing and punctuation intact.
    if (fields.length && fields[0][0] !== '记下的事')
      body.append(elem('h4', fields[0][0], 'note-section-label'))
    const concise = Array.from(content).length <= 48 && !content.includes('\n')
    body.append(elem('p', content, concise ? 'note-lead' : 'note-text'))
    return body
  }

  const comparable = text => text.trim().replace(/[。！？!?；;，,、.]+$/u, '').trim()
  if (row.summary && !quotes.some(line => comparable(line) === comparable(row.summary)))
    body.append(elem('h3', row.summary, 'note-title'))

  const groups = elem('div', undefined, 'note-fields')
  for (const [label, lines] of fields) {
    const section = elem('section', undefined, 'note-field')
    section.append(elem('h4', label), elem('p', lines.join('\n')))
    groups.append(section)
  }
  body.append(groups)
  return body
}

function checkInControl(row) {
  const plans=promisesFor(localStorage,scope())
  const wrap=elem('label',undefined,'note-promise')
  const select=elem('select')
  function render(){
    const planned=plans.read().find(v=>v.id===row.id)
    const label=planned ? new Date(planned.at).toLocaleDateString('zh-CN',{month:'long',day:'numeric'})+' 起回访' : '选时间'
    select.replaceChildren(new Option(label,'',true,true))
    for (const n of [1,3,7]) select.add(new Option(n===1?'明天':n+' 天后',n))
    if (planned) select.add(new Option('取消约定','0'))
  }
  render()
  select.onchange=()=>{
    if (select.value==='') return
    try {
      plans.change(row.id, Number(select.value))
      panel?.update?.(rows)
    } catch { tell('约定未保存，请检查设备存储空间') }
    render()
  }
  wrap.append(elem('span','让小云朵再问问我'),select)
  return wrap
}

function renderCard(parent, row, onEdit) {
  const active = store
  const area = elem('article', undefined, 'diary-note')
  parent.append(area)
  const body = noteBody(row)
  area.append(noteDateline(row), body)
  if (isGuestExample(row)) return
  const origin=originButton(row)
  if (origin) area.append(origin)
  if (isMoment(row)) {
    const print=button('做成明信片',()=>printMoment(row))
    print.className='note-print'
    area.append(print)
  }
  if (row.themes?.length) {
    const tags = elem('ul', undefined, 'note-themes')
    tags.setAttribute('aria-label', '主题')
    for (const theme of row.themes) tags.append(elem('li', '#' + theme))
    area.append(tags)
  }
  disposers.push(appendRecordMedia(area, row))
  if (body.querySelector('.note-fields')) {
    const original = elem('details', undefined, 'note-original')
    original.append(elem('summary', '查看完整原文'), elem('p', row.content))
    area.append(original)
  }

  if (!row.openAt) {
    if (prefs().memory!==false) area.append(checkInControl(row))
    const later = rows.filter(r => !r.openAt && inJournal(r) &&
      localStorage.getItem('echo-origin/' + scope() + '/' + r.id) === row.id)
    for (const sequel of later) {
      const card = button('', () => detail(sequel))
      card.className = 'book-link'
      card.append(elem('strong','后来'), elem('span',sequel.summary || sequel.content || '影音记录'))
      area.append(card)
    }
  }
  const actions = elem('footer', undefined, 'note-actions')
  const edit = button(row.content ? '编辑原文' : '补写文字', editText)
  edit.className = 'note-edit'
  const settings = button('心情与附件', () => {
    editing = sourceForEdit(row)
    el('modal').close()
    navigate('edit')
  })
  settings.className = 'note-settings'
  const sequel = button('写后续', () => openComposer({followUp:{
    id:row.id, kind:'sequel',
    question:'后来怎么样了？',
  }}))
  sequel.className = 'note-sequel'
  actions.append(edit, sequel, settings)
  area.append(actions)
  body.onclick = () => {
    if (window.getSelection()?.isCollapsed !== false) editText()
  }

  function editText() {
    if (area.querySelector('textarea')) return
    const form = elem('section', undefined, 'note-editor')
    const input = elem('textarea')
    input.setAttribute('aria-label', '编辑日记原文')
    input.rows = 4
    input.value = row.content || ''
    const unchanged = () => input.value === (row.content || '')
    beforeDismiss = unchanged
    const cancel = button('取消', () => {
      if (beforeDismiss === unchanged) beforeDismiss = null
      el('modal').querySelector('.unsaved-warning')?.remove()
      form.remove()
      body.hidden = false
      actions.hidden = false
      edit.focus()
    })
    const save = button('保存修改', async () => {
      const content = input.value.trim()
      if (!content && !row.media?.length) return tell('请留下一句话再保存。')
      if (content === row.content) { cancel.click(); return }
      save.disabled = cancel.disabled = true
      try {
        const previous = sourceForEdit(row)
        await saveEntry(active, {content}, previous,
          changes => active.patch(previous, changes),
          updated => { if (form.isConnected && el('modal').open) onEdit(updated) })
      } finally { save.disabled = cancel.disabled = false }
    })
    const controls = elem('div', undefined, 'note-editor-actions')
    controls.append(save, cancel)
    form.append(input, controls)
    body.after(form)
    body.hidden = true
    actions.hidden = true
    input.focus()
  }
}
// A background title update can advance the revision while the author is typing.
function sourceForEdit(row) {
  return refinedSnapshots.get(row) || row
}

function enrichmentOptions(active) {
  const settings = prefs()
  if (active.cloud && session?.enrichEnabled && settings.enrich) {
    return { request: (content, signal) => api('ai/enrich', 'POST', {content}, signal) }
  }
  return { suggestTitle: aiHeadline(active) }
}

async function saveEntry(active, row, previous, persist, display) {
  const changed = row.content !== previous?.content || !previous?.fields
  const fallback = changed ? localEnrichment(row.content || '') : null
  const options = enrichmentOptions(active)
  const canRefine = !!(fallback && row.content && (options.request || options.suggestTitle))
  // Sealed records cannot be patched or read until their opening date.
  const sealing = (row.openAt ?? previous?.openAt) > Date.now()
  const metadata = canRefine && sealing ? await enrich(row, options, fallback) : fallback
  if (store !== active) throw Error('账号已切换，请重新保存')
  const saved = await persist({...row, ...metadata})
  if (store !== active) return
  if (!previous) earnCloud()
  fetchVersion++
  rows = [saved, ...rows.filter(item => item.id !== saved.id)].sort((a,b) => b.time-a.time)
  syncUI()
  await display(saved)
  if (store !== active || !canRefine || sealing || !openRecord(saved)) return
  // The author can already read the receipt or continue editing during inference.
  enrich(saved, options, fallback).then(async result => {
    if (result === fallback || store !== active) return
    const updated = await active.patchEnrichment(saved, result, () => store === active)
    if (!updated || store !== active) return
    if (!active.cloud || updated.revision === saved.revision + 1) refinedSnapshots.set(saved, updated)
    const current = rows.find(item => item.id === updated.id)
    if (!current || current.content !== saved.content || current.revision > updated.revision) return
    fetchVersion++
    rows = rows.map(item => item.id === updated.id ? updated : item)
    syncUI()
    if (el('modal').open) refreshOpenCards?.(updated)
  }).catch(() => { /* The saved record retains its local fields. */ })
}
function capsuleActions(active) {
  async function patch(row, changes) {
    if (store !== active) throw Error('账号已切换，请重新打开胶囊')
    const saved = await active.patch(row, changes)
    if (store === active) {
      fetchVersion++
      rows = rows.map((entry) => (entry.id === saved.id ? saved : entry))
      syncUI()
    }
    return saved
  }
  return {
    isOpen: openRecord,
    onDetail: detail,
    onDeleteSealed: async (row) => {
      if (store !== active) throw Error('账号已切换，请重新打开胶囊')
      const current = rows.find(item => item.id === row.id)
      if (!current || openRecord(current)) throw Error('胶囊状态已更新，请重新打开')
      await active.remove(current)
      if (store !== active) return
      fetchVersion++
      rows = rows.filter(item => item.id !== current.id)
      syncUI()
      tell('胶囊已删除')
    },
    onOpen: async (row) => {
      const current = rows.find((entry) => entry.id === row.id)
      if (!current || !openRecord(current)) throw Error('胶囊仍在封存')
      return current.seen ? current : patch(current, { seen: true })
    },
    onReply: (row, text) => patch(row, { response: text }),
  }
}
function openDiary(row) {
  if (!row.openAt) return detail(row)
  if (el('modal').open) el('modal').close()
  return openEchoCapsule(row, capsuleActions(store))
}
function forget(id) {
  try {
    favorites.forget(id)
    promisesFor(localStorage,scope()).change(id,0)
    localStorage.removeItem('echo-origin/'+scope()+'/'+id)
  } catch {}
}
function syncUI() {
  discoverView?.update(rows)
  armTimer()
  const due = dueCapsules(rows)
  const count = due.length
  setCapsuleBadge(el('badge'), count)
  panel?.update?.(rows, due)
  if (!document.hidden && due.some(r => !announcedDue.has(r.id))) {
    for (const row of due) announcedDue.add(row.id)
    tell(capsuleDeliveryMessage(count))
  }
}
function syncReminders() {
  globalThis.echoDevice?.schedule(store && prefs().notify ? rows : []).catch(() => tell('系统提醒未更新，请检查通知权限'))
}
function armTimer() {
  syncReminders()
  clearTimeout(wake)
  const next = Math.min(
    ...rows.filter((r) => !openRecord(r)).map((r) => r.openAt),
  )
  if (!Number.isFinite(next)) return
  wake = setTimeout(
    async () => {
      try {
        if (store.cloud) await refresh()
        else syncUI()
        const due = dueCapsules(rows)
        if (due.length) {
          if (
            prefs().notify &&
            !(store.cloud && session?.pushKey) &&
            'Notification' in window &&
            Notification.permission === 'granted'
          ) {
            const registration =
              await navigator.serviceWorker?.getRegistration()
            await registration?.showNotification('回声日记', {
              body: '有一颗胶囊到时间了',
              tag: 'echo-due',
            })
          }
        }
      } catch (error) {
        problem(error)
        wake = setTimeout(() => refresh().catch(problem), 15000)
      }
    },
    Math.min(2147483000, Math.max(1200, next - Date.now() + 150)),
  )
}
async function refresh() {
  const active = store,
    version = ++fetchVersion
  if (!active) return
  const updated = await active.list()
  if (store !== active || version !== fetchVersion) return
  rows = updated
  syncUI()
}
function applySession() {
  globalThis.echoDevice?.schedule([]).catch(problem)
  announcedDue.clear()
  fetchVersion++
  clearTimeout(wake)
  panel?.destroy?.()
  panel = null
  if (el('modal').open) el('modal').close()
  editing = null
  rows = []
  store =
    session?.user && localStorage.getItem('echo-mode') !== 'local'
      ? new DiaryStore(session.user.name, true)
      : signedOut
        ? null
        : new DiaryStore(localName, false)
  highlightHistory = store && createHighlightHistory(scope(), localStorage)
  favorites = store && favoritesFor(localStorage, scope())
}
function enterLocal(name) {
  localStorage.setItem('echo-mode', 'local')
  localName = name.trim() || '访客'
  localStorage.setItem('echo-account', localName)
  signedOut = false
  localStorage.removeItem('echo-signed-out')
  applySession()
  navigate('today')
  refresh().catch(problem)
}
function localSwitch() {
  const area = modal('本机账号'),
    form = elem('form'),
    input = elem('input')
  input.value = localName
  input.placeholder = '账号名称'
  input.setAttribute('aria-label', '本机账号名称')
  input.maxLength = 48
  input.required = true
  form.append(input, elem('button', '进入'))
  form.onsubmit = async (e) => {
    e.preventDefault()
    try {
      await disconnectPush()
      enterLocal(input.value)
    } catch (error) {
      problem(error)
    }
  }
  area.append(form)
}
async function cloudAuth() {
  if (!session) {
    tell('此地址仅支持本机日记，启动项目服务后可使用云账号')
    return
  }
  if (store?.cloud) await disconnectPush()
  if (session.user && !store?.cloud) {
    localStorage.removeItem('echo-mode')
    signedOut = false
    applySession()
    navigate('profile')
    await refresh()
    return
  }
  if (session.authType === 'sites') {
    location.assign(
      session.user
        ? '/signout-with-chatgpt?return_to=%2F'
        : '/signin-with-chatgpt?return_to=%2F',
    )
    return
  }
  const area = modal('云账号'),
    form = elem('form'),
    name = elem('input'),
    password = elem('input'),
    message = elem('p')
  form.className = 'auth'
  name.autocomplete = 'username'
  name.required = true
  name.maxLength = 48
  password.type = 'password'
  password.autocomplete = 'current-password'
  password.required = true
  const label = (title, input) => {
    const l = elem('label', title)
    l.append(input)
    return l
  }
  const login = elem('button', '登录'),
    register = elem('button', '注册并登录')
  register.value = 'register'
  form.append(
    label('账号名称', name),
    label('密码', password),
    login,
    register,
    message,
  )
  area.append(form)
  form.onsubmit = async (e) => {
    e.preventDefault()
    login.disabled = register.disabled = true
    try {
      const endpoint = e.submitter === register ? 'register' : 'login'
      const next = await api(endpoint, 'POST', {
        name: name.value.trim(),
        password: password.value,
      })
      localStorage.removeItem('echo-mode')
      session = next
      signedOut = false
      localStorage.removeItem('echo-signed-out')
      applySession()
      navigate('profile')
      await refresh()
    } catch (error) {
      message.textContent = error.message
    } finally {
      login.disabled = register.disabled = false
    }
  }
}
async function disconnectPush() {
  if (!store?.cloud) return
  const registration = await navigator.serviceWorker?.getRegistration()
  const subscription = await registration?.pushManager?.getSubscription()
  if (subscription) {
    await api('push', 'DELETE', { endpoint: subscription.endpoint })
    await subscription.unsubscribe()
  }
  localStorage.setItem(prefKey(), JSON.stringify({ ...prefs(), notify: false }))
}
async function logout() {
  await disconnectPush()
  if (session?.user && session.authType === 'sites') {
    location.assign('/signout-with-chatgpt?return_to=%2F')
    return
  }
  if (session?.user) {
    await api('logout', 'POST', {})
    session = { ...session, user: null }
  }
  signedOut = true
  localStorage.setItem('echo-signed-out', 'yes')
  localStorage.removeItem('echo-mode')
  applySession()
  navigate('today')
}
async function notifications(enable) {
  if (globalThis.echoDevice) return globalThis.echoDevice.permission(enable)
  if (!('Notification' in window))
    throw Error('当前浏览器不支持系统通知，回声标签会提醒你')
  const registration = await navigator.serviceWorker?.getRegistration() || await navigator.serviceWorker?.register('./sw.js')
  if (!enable) {
    const sub = await registration?.pushManager?.getSubscription()
    if (sub) {
      if (store.cloud) await api('push', 'DELETE', { endpoint: sub.endpoint })
      await sub.unsubscribe()
    }
    return false
  }
  if ((await Notification.requestPermission()) !== 'granted')
    throw Error('尚未取得通知权限')
  if (store.cloud && session.pushKey) {
    if (!registration?.pushManager) throw Error('当前浏览器不支持后台推送')
    const ready = await navigator.serviceWorker.ready
    const raw = atob(session.pushKey.replace(/-/g, '+').replace(/_/g, '/'))
    const key = Uint8Array.from(raw, (c) => c.charCodeAt(0))
    let sub = await ready.pushManager.getSubscription()
    if (
      sub &&
      (!sub.options.applicationServerKey ||
        String(new Uint8Array(sub.options.applicationServerKey)) !==
          String(key))
    ) {
      await sub.unsubscribe()
      sub = null
    }
    sub ||= await ready.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: key,
    })
    await api('push', 'POST', { subscription: sub.toJSON() })
  } else tell('页面打开时会提醒胶囊到期')
  return true
}
async function showPending() {
  const home = document.querySelector('#view .today-page')
  if (!home || !store) return
  const account = scope()
  const count = await pendingDrafts(account).catch(() => 0)
  if (!home.isConnected || account !== scope()) return
  home.querySelector('.draft-portal')?.remove()
  if (!count) return
  const portal = button(count + ' 篇草稿 · 继续写  ›', showDrafts)
  portal.className = 'draft-portal'
  home.querySelector('.week-mail').before(portal)
}

async function showDrafts() {
  const account = scope()
  const area = modal('草稿箱')
  const list = elem('div',undefined,'draft-shelf')
  area.append(list)
  const drafts = await pendingDrafts(account,true)
  if (!list.isConnected || account !== scope()) return
  if (!drafts.length) return el('modal').close()
  for (const item of drafts) {
    const row = elem('div')
    const open = button('', () => {
      const slot = item.slot
      if (!item.sealed && panel?.resume?.(slot)) return
      const parent = slot.startsWith('follow/') && rows.find(r=>r.id === slot.slice(7) && !r.openAt)
      openComposer({
        resumeSlot:slot,
        entryDate:slot.startsWith('day/') ? slot.slice(4) : undefined,
        followUp:parent ? {id:parent.id,kind:'sequel',question:'后来怎么样了？'} : undefined,
        prompt:slot.startsWith('letter/') ? '想对那时的自己说点什么？' : undefined,
      })
    })
    open.append(elem('strong',item.label),elem('span',item.hint))
    const remove = button('删除', () => {
      row.replaceChildren(elem('span','删除这篇草稿和附件？'),
        button('取消',showDrafts),button('确认删除',async () => {
          if (!await dropDraft(account,item)) {
            row.replaceChildren(elem('span','别处刚更新了这篇草稿，已保留。'),button('刷新',showDrafts))
            return
          }
          if (row.isConnected && account === scope()) {
            panel?.refreshIdle?.()
            showDrafts()
          }
        }))
    })
    row.append(open,remove)
    list.append(row)
  }
  list.append(elem('small','草稿只保存在这台设备上，不会出现在分享卡和备份里。'))
}
function openComposer({ mode = 'diary', followUp, entryDate, prompt, inspiration, resumeSlot, letterId } = {}) {
  if (showingExamples) navigate('echo')
  const title = (mode) => mode === 'capsule' ? '写给未来的自己' : entryDate ? '补写日记' : followUp?.kind === 'sequel' ? '写下后续' : followUp ? '告诉小云朵' : prompt ? '给小云朵回信' : '记一条心情'
  const area = modal(title(mode))
  el('modal').classList.add('voice-sheet')
  const composer = editor(area, 'add', store, {
    followUp, entryDate, prompt, inspiration, resumeSlot, letterId,
    startSealed: mode === 'capsule',
    onModeChange(next) {
      el('mt').textContent = title(next)
    },
  })
  beforeDismiss = composer.flush
  if (followUp) area.prepend(elem('p', followUp.question, 'follow-context'))
  area.scrollTop = 0
  disposers.push(() => {
    composer.destroy()
    el('modal').classList.remove('voice-sheet')
  })
}
function navigate(target, {examples = false, filter = 'all', mode} = {}) {
  if (target === 'add' && store) return openComposer()
  page = target
  showingExamples = target === 'echo' && examples && !!store
  el('discover').parentElement.hidden=!store || showingExamples
  el('weekShortcut').hidden=!publicWeb
  updateRewardLabel()
  panel?.destroy?.()
  panel = null
  appearance()
  const root = el('view')
  root.replaceChildren()
  el('title').textContent = labels[target]
  const stamp=el('homeDate')
  stamp.hidden=target!=='today'||!store
  stamp.textContent=new Date().toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'long'})
  for (const b of document.querySelectorAll('[data-tab]')) {
    if (b.dataset.tab === target) b.setAttribute('aria-current', 'page')
    else b.removeAttribute('aria-current')
  }
  root.closest('main').scrollTop = 0
  if (!store) {
    el('badge').hidden = true
    root.append(
      ...(offline || !session ? [] : [button('登录云账号', cloudAuth)]),
      button('进入本机日记', localSwitch),
    )
    return
  }
  const active = store
  const summarize = aiHeadline(active)
  const titles = new Map()
  const shared = {
    titleFor(row) {
      if (!summarize || !row.content || (row.fields && row.summary)) return
      const previous = titles.get(row.id)
      if (previous?.content === row.content) return previous.title
      const title = summarize(row.content)
      titles.set(row.id,{content:row.content,title})
      return title
    },
    highlightHistory, favorites, onMark:toggleMark,
    initialFilter:filter, initialMode:mode,
    onExamples:()=>navigate('echo', {examples:true}),
    rows,
    ...capsuleActions(active),
    onComposeCapsule: () => openComposer({ mode: 'capsule' }),
    onCompose: ()=>navigate('add'),
    onDay: (title, records, date)=>{
      function showDay() {
        const earlier = date.toDateString() !== new Date().toDateString()
        const area=modal(date.getFullYear() === new Date().getFullYear() ? title : date.getFullYear()+' 年 '+title)
        const intro=elem('div',undefined,'day-intro')
        intro.append(elem('span',records.length ? '这天记了 '+records.length+' 条' : '这天还没有记录'),
          button(earlier?'补写这一天':'写一篇日记', () => openComposer({
            entryDate: earlier ? date.toLocaleDateString('sv-SE') : undefined,
          })))
        area.append(intro)
        refreshOpenCards = updated => {
          if (records.some(item=>item.id===updated.id) && !area.querySelector('textarea')) showDay()
        }
        for(const original of records) {
          const row=rows.find(r=>r.id===original.id)
          if (!row || !inJournal(row)) continue
          if (row.openAt) {
            const card = elem('article')
            card.className = 'entry'
            card.append(elem('small', `${moods[row.mood]} · 时间胶囊`),
              elem('p', row.summary || summarizeText(row.content) || '一份影音记录'),
              button('重读胶囊', () => openDiary(row)))
            area.append(card)
          } else renderCard(area, row, showDay)
        }
      }
      showDay()
    },
  }
  if (target==='today') {
    const actions=todayActions(active)
    let screen, timer, request
    const key = 'echo-follow/' + scope()
    function update(data,force=false) {
      if(force!==true && screen?.editor.isActive()) return
      screen?.destroy()
      screen=null
      request?.abort()
      request = null
      clearTimeout(timer)
      const now = new Date()
      updateRewardLabel()
      el('homeDate').textContent=now.toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'long'})
      const date = now.toLocaleDateString('sv-SE')
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()+1)
      const enabled = prefs().memory !== false
      const journal = enabled ? journalForMemory(data) : []
      const answered = new Set(journal.map(r=>localStorage.getItem('echo-origin/'+scope()+'/'+r.id)).filter(Boolean))
      const appointments=promisesFor(localStorage,scope())
      const planned=new Set(appointments.read().map(v=>v.id))
      const pendingPlans=pendingStories(journal,now,answered)
      const appointment=enabled && returnInvitation(appointments.due(data,now),pendingPlans)
      const stories=pendingPlans.filter(item=>!planned.has(item.id))
      const plan = stories[0]
      const insights = lifeInsights(journal,now).slice(0,4)
      let insight = insights[0]
      const showSources = sources => {
        const area = modal('以前的记录')
        for (const source of sources) {
          const stamp = new Date(source.time).toLocaleDateString('zh-CN')
          const link = button(stamp + '　' + source.content.slice(0,55), () => {
            const original=rows.find(r=>r.id===source.id && !r.openAt && inJournal(r))
            if (original) detail(original)
          })
          link.className = 'memory-source'
          area.append(link)
        }
      }
      const saved = readFollowState(key)
      const state = saved.date === date || (!saved.date && saved.id === plan?.id) ? saved : {}
      const recent = (saved.recent || []).filter(item => item.until > +now)
      const muted = recent.map(item => item.name)
      const memories = memoryCandidates(journal, now, muted).slice(0, 5)
      const choices = appointment ? [appointment] : [
        ...stories.filter(item=>!muted.includes(item.name)),
        ...memories.filter(item=>!planned.has(item.id) && !answered.has(item.id) && !stories.some(story=>story.name===item.name))
      ]
      const pending = !state.done && !(state.until > +now)
      const current = choices.find(item => item.id === state.id && item.name === state.name)
      const past=enabled && postOnThisDay(journal,now,{
        favorites:favorites.read(),
        skip:new Set([...answered,...planned,...choices.map(v=>v.id),saved.id]),
      })
      let shown
      const show = selected => {
        if(screen?.editor.isActive()) return
        shown = selected
        screen?.destroy()
        const followUp = selected && {
          ...selected,
          later: () => {
            localStorage.setItem(key, JSON.stringify({...readFollowState(key), until:Date.now()+3600000}))
            update(rows)
            tell('一小时后再来看看，今天内有效')
          },
          skip: () => { finishFollowUp(selected); update(rows) },
          recall: () => {
            const only=selected.sources.length===1 && rows.find(r=>r.id===selected.id && !r.openAt && inJournal(r))
            if (only) detail(only)
            else showSources(selected.sources)
          },
        }
        screen = showToday(root, data, followUp,
          insight && { ...insight, open:()=>showSources(insight.sources) }, actions(past))
        privacy?.invite(root.querySelector('.today-page'))
        showPending()
      }
      const display = selected => {
        if (selected) localStorage.setItem(key,JSON.stringify({date,id:selected.id,name:selected.name,recent}))
        show(selected)
      }
      if (!pending || !choices.length) show(null)
      else if (appointment || current || choices[0].kind === 'pending' || !globalThis.LanguageModel) display(current || choices[0])
      else {
        show(null)
        request = new AbortController()
        const signal = request.signal
        const timeout = setTimeout(() => { if (!signal.aborted) { request.abort(); display(choices[0]) } }, 2000)
        chooseMemory(choices, signal).then(selected => {
          clearTimeout(timeout)
          if (!signal.aborted) display(selected === false ? null : selected || choices[0])
        })
      }
      if (insights.length>1 && globalThis.LanguageModel) {
        request ??= new AbortController()
        const {signal}=request
        chooseMemory(insights,signal,true).then(result=>{
          if (!signal.aborted && result && result!==insight) {
            insight=result
            show(shown)
          }
        })
      }
      const shift = [5,9,16,19,24].find(hour => hour > now.getHours())
      const sceneChange = +new Date(now.getFullYear(),now.getMonth(),now.getDate(),shift)
      const next = Math.min(sceneChange, !state.done && state.until > now ? Math.min(midnight, state.until) : +midnight)
      timer = setTimeout(() => update(rows), Math.max(100, next - Date.now()))
    }
    update(rows)
    panel = {
      update, complete:()=>update(rows,true), refreshIdle:()=>update(rows),
      isRecording:()=>screen?.editor.isRecording(),
      resume(slot) {
        if(slot!==(screen.followId?'follow/'+screen.followId:'moment')) return false
        el('modal').close()
        screen.editor.focus()
        return true
      },
      destroy() { request?.abort(); clearTimeout(timer); screen?.destroy() },
    }
  } else if (showingExamples) {
    // Keep the tour entirely in memory. Nothing in it reaches the personal
    // timeline, calendar, reminders, enrichment, bookmarks or backups.
    const samples = sampleLibrary()
    const tour = mountEcho(root, {
      rows:samples, examples:true, initialMode:'feed',
      onExitExamples:()=>navigate('echo'),
      onDetail:row=>detail(row),
      onOpen:row=>{
        row.seen = true
        tour.update(samples)
        return row
      },
    })
    panel = { destroy:tour.destroy }
  } else if (target === 'echo') panel = mountEcho(root, shared)
  else if (target === 'calendar') panel = mountCalendar(root, shared)
  else if (target === 'profile')
    panel = mountProfile(root, {
      rows,
      scope:scope(),
      store,
      session,
      prefs: prefs(),
      offline:offline || !session,
      accountLabel: store.name,
      loginHref:
        session?.authType === 'sites' && !session.user
          ? '/signin-with-chatgpt?return_to=%2F%3Fcloud%3D1'
          : null,
      switchHref:
        session?.authType === 'sites' && store.cloud
          ? '/signout-with-chatgpt?return_to=%2F'
          : null,
      logoutHref:
        session?.authType === 'sites' && store.cloud
          ? '/signout-with-chatgpt?return_to=%2F'
          : null,
      beforeSignOut: disconnectPush,
      onError: problem,
      club, favorites, onCheckIn:openCheckIn,
      privacy,
      onExamples:shared.onExamples,
      onCollection:kind=>{
        if (kind==='days') navigate('calendar')
        else navigate('echo', {mode:kind==='capsules'?'capsules':'feed', filter:kind==='saved'?'saved':'all'})
      },
      shareOptions: shared,
      onLocalSwitch: localSwitch,
      onAuth: cloudAuth,
      onLogout: logout,
      notify: notifications,
      onRestore: refresh,
      savePrefs: async (patch) => {
        localStorage.setItem(
          prefKey(),
          JSON.stringify({ ...prefs(), ...patch }),
        )
        if ('notify' in patch) syncReminders()
        appearance()
      },
    })
  else panel=editor(root,target,active)
}
function aiHeadline(active) {
  const settings = prefs()
  if (active.cloud && session?.aiEnabled && settings.ai)
    return async (content, signal) => (await api('ai/summary','POST',{content},signal)).summary
  if (settings.localAiLanguage)
    return (content, signal) => summarizeOnDevice(content, settings.localAiLanguage, signal)
}
function editor(root,target,active,composerOptions = {}) {
    const record = target === 'edit' ? editing : null
    const externalAI = !!(store.cloud && session.aiEnabled && prefs().ai)
    return mountComposer(root, {
      account: scope(),
      mode: target,
      ...composerOptions,
      record,
      lang: prefs().lang,
      onCancel: () => navigate('echo'),
      transcribe: externalAI
        ? async (blob) =>
            (
              await api('ai/transcribe', 'POST', {
                type: blob.type,
                data: await blobData(blob),
              })
            ).text
        : undefined,
      onSave: async (row, hooks) => {
        const quick = !hooks?.saveAsNew && composerOptions.quick
        const base = record || quick
        const previous = base && sourceForEdit(base)
        if (quick) row={...row,id:previous.id,time:previous.time}
        const edited = previous && previous.content === row.content
          ? {...row, summary:previous.summary, fields:previous.fields, themes:previous.themes}
          : row
        await saveEntry(active, previous ? {...edited, revision:previous.revision} : edited, previous,
          changes => active.save(changes, !!previous), async saved => {
            if (!record && isMoment(saved)) metrics.write()
            if (composerOptions.followUp && !saved.openAt && store === active) {
              const id = composerOptions.followUp.id
              try {
                localStorage.setItem('echo-origin/' + scope() + '/' + saved.id, id)
                if (composerOptions.followUp.kind === 'sequel') promisesFor(localStorage,scope()).change(id,0)
                else finishFollowUp(composerOptions.followUp)
              } catch { tell('日记已保存，本机未能记住关联') }
              panel?.update?.(rows)
            }
            await hooks?.celebrate?.()
            if (store !== active) return
            if (composerOptions.inline) panel?.complete?.()
            else if (composerOptions.resumeSlot) panel?.refreshIdle?.()
            if (target==='edit') navigate('calendar')
            if(openRecord(saved)) detail(saved,!record)
            else {
              el('modal').close()
              if (page !== 'echo') navigate('echo')
              panel.revealCapsule(saved.id)
              tell('胶囊已封存')
            }
          })
      },
      onDelete: async () => {
        await active.remove(sourceForEdit(record))
        if(store!==active) return
        forget(record.id)
        rows = rows.filter((r) => r.id !== record.id)
        navigate('echo')
        syncUI()
      },
    })
}
document.querySelectorAll('[data-tab]').forEach(
  (b) =>
    (b.onclick = () => {
      if (panel?.isRecording?.()) {
        tell('请先完成当前录入')
        return
      }
      navigate(b.dataset.tab)
    }),
)
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && store) { updateRewardLabel(); applyLook(); refresh().catch(problem) }
})
setInterval(() => {
  if (!document.hidden && store?.cloud && ['echo', 'calendar'].includes(page))
    refresh().catch(problem)
}, 45000)
function enableOfflineReading() {
  const loopback = ['localhost','127.0.0.1','[::1]'].includes(location.hostname)
  if (offline || session || !window.isSecureContext ||
      (!loopback && location.hostname !== 'echo-diary-steel.vercel.app')) return
  for (const [rel,href] of [['manifest','/manifest.webmanifest'],['apple-touch-icon','/icon-192.png']]) {
    const link = elem('link')
    link.rel = rel
    link.href = href
    document.head.append(link)
  }
  navigator.serviceWorker?.register(loopback ? '/sw.js?shell=1' : '/sw.js',
    {updateViaCache:'none'}).catch(()=>{})
}
async function initialize() {
  session = offline || location.hostname === 'echo-diary-steel.vercel.app' ? null : await api('session').catch(() => null)
  enableOfflineReading()
  if (
    session?.user &&
    new URLSearchParams(location.search).get('cloud') === '1'
  ) {
    localStorage.removeItem('echo-mode')
    localStorage.removeItem('echo-signed-out')
    signedOut = false
    history.replaceState(null, '', location.pathname)
  }
  applySession()
  navigate(page)
  await refresh()
  const tab=new URLSearchParams(location.search).get('tab')
  if (store && !el('modal').open && (tab==='search' || (publicWeb && tab==='weekly')))
    openDiscover(tab==='weekly'?'week':'search')
}
initialize().catch(problem)
