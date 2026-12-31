import {faces} from './journal.js'
import {mediaType} from './storage.js'
import {mountBuddy} from './buddy.js'
const MOODS = ['平静', '开心', '期待', '难过', '紧张', '疲惫']
const MOOD_GROUPS = [
  /平静|安心|安稳|放松|踏实|惬意|松了?一?口气/,
  /开心|高兴|快乐|愉快|喜悦|兴奋|幸福|喜欢|顺利|惊喜|美滋滋|\bhappy\b/i,
  /期待|希望|盼望|盼着|憧憬|迫不及待/,
  /难过|伤心|失落|委屈|想哭|沮丧|低落|心酸|孤单|\b(?:sad|unhappy)\b/i,
  /紧张|焦虑|担心|忐忑|不安|心慌|发愁|压力山大/,
  /疲惫|疲倦|累(?!计|积|加|次|及)|困倦|疲劳|筋疲力尽|精疲力尽|\btired\b/i,
]
const FEELINGS = new RegExp(MOOD_GROUPS.map(group => group.source).join('|'), 'gi')

export function analyzeMood(value, fallback = 0) {
  const scores = Array(MOODS.length).fill(0)
  let last = 0
  const parts = String(value || '').split(/但是|不过|然而|但|[。！？；\n]/)
  parts.forEach((part, i) => {
    for (const match of part.matchAll(FEELINGS)) {
      let mood = MOOD_GROUPS.findIndex((group) => group.test(match[0]))
      const prefix = part.slice(Math.max(0, match.index - 32), match.index)
      if (
        /(?:不|没|未|并非|毫无|没有|不再|一点也不|not\s+)(?:是|太|那么|怎么|觉得|感觉|会|再|很|特别|really\s+)*$/i.test(
          prefix,
        )
      ) {
        mood = mood === 1 ? 3 : 0
      }
      scores[mood] += i === parts.length - 1 ? 2 : 1
      last = mood
    }
  })
  const max = Math.max(...scores)
  if (!max) return fallback
  return scores[last] === max ? last : scores.indexOf(max)
}

// Calendar days are local. Parsing 'YYYY-MM-DD' as a timestamp would move a
// late-night entry to the previous day in time zones west of Greenwich.
export function composeEntryTime(entryDate, now = Date.now()) {
  if (entryDate == null) return now
  if (typeof entryDate !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(entryDate)) return NaN
  const [y, m, d] = entryDate.split('-').map(Number)
  const local = new Date(now)
  if (local.getFullYear() === y && local.getMonth() === m - 1 && local.getDate() === d) return now
  local.setFullYear(y, m - 1, d)
  if (local.getFullYear() !== y || local.getMonth() !== m - 1 || local.getDate() !== d)
    return NaN
  return +local >= 0 && +local <= now ? +local : NaN
}

function validLetterId(id) {
  if (typeof id !== 'string') return false
  if (/^month\/\d{4}-(?:0[1-9]|1[0-2])$/.test(id)) return true
  if (!/^week\/\d{4}-\d\d-\d\d$/.test(id)) return false
  const day = id.slice(5)
  const date = new Date(day + 'T00:00:00Z')
  return Number.isFinite(+date) && date.toISOString().startsWith(day)
}

// Keep the key we opened, even when the author converts a diary to a capsule.
// This way converting one draft can never replace a different unfinished one.
export function composeDraftKey({account, record, followUp, entryDate, startSealed, prompt, letterId, inline, resumeSlot, gardenSource}) {
  if (resumeSlot) {
    const key = JSON.stringify([account, resumeSlot])
    if (!pendingSlot(account, key)) throw Error('草稿已失效')
    return key
  }
  let slot = 'new'
  if (record) slot = ['new','moment'].includes(record.id) ? 'record/' + record.id : record.id
  else if (inline === true) slot = followUp ? 'follow/' + followUp.id : 'moment'
  else if (entryDate != null) slot = 'day/' + entryDate
  else if (followUp) slot = 'follow/' + followUp.id
  else if (startSealed) slot = 'capsule/new'
  else if (gardenSource==='gift'||gardenSource==='plant') slot='garden/'+gardenSource
  else if (validLetterId(letterId)) slot = 'letter/' + letterId
  else if (typeof prompt === 'string' && prompt.trim()) slot = 'letter/reply'
  return JSON.stringify([account, slot])
}

const questions = [
  '今天，有哪一刻你想按下暂停？',
  '今天，谁的话让你印象很深？',
  '今天有什么事和想象中不一样？',
  '今天，有什么小事让你松了口气？',
  '今天的路上，你注意到了什么？',
  '今天最想和谁多待一会儿？',
  '今天，哪句话想说却没说？',
  '今天吃到的哪一口最难忘？',
  '今天的你，想被怎样照顾？',
  '今天，哪个声音让你停了一下？',
  '今天，哪件事想再做一次？',
  '今天，哪一刻需要勇气？',
  '今天，有什么事让你有点在意？',
  '今天的风、光或气味，你还记得吗？',
]

export function writingPrompt(time = Date.now(), offset = 0, past = false) {
  const d = new Date(time)
  const day = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000
  const question = questions[(day + offset) % questions.length]
  return past ? question.replace('今天', '那天') : question
}

export function summarizeText(value) {
  const sentences = String(value || '')
    .split(/[。！？!?；\n]+/)
    .map((s) => s.trim())
    .filter(Boolean)
  if (!sentences.length) return ''
  const selected =
    sentences.find((line) =>
      /因为|终于|第一次|决定|收到|完成|见到|发现|学会|原来|没想到/.test(line),
    ) || sentences[0]
  const chars = Array.from(selected)
  return chars.length > 45 ? chars.slice(0, 44).join('') + '…' : selected
}

let draftDB
let draftWrites = Promise.resolve()
const finishingAudio = new Map()
function openDrafts() {
  if (!draftDB)
    draftDB = new Promise((resolve, reject) => {
      const req = indexedDB.open('echo-diary-drafts', 1)
      req.onupgradeneeded = () => req.result.createObjectStore('drafts')
      req.onerror = () => reject(req.error)
      req.onsuccess = () => {
        const db = req.result
        db.onversionchange = () => { db.close(); draftDB = null }
        db.onclose = () => { draftDB = null }
        resolve(db)
      }
    }).catch((error) => {
      draftDB = null
      throw error
    })
  return draftDB
}
const draftVersion = data => data?.draftVersion || data?.noteID || null
async function draftOperation(method, key, value, revision) {
  const db = await openDrafts()
  return new Promise((resolve, reject) => {
    const reading = method === 'get' || method === 'getKey'
    const tx = db.transaction(
      'drafts',
      reading ? 'readonly' : 'readwrite',
    )
    const store = tx.objectStore('drafts')
    const req = method === 'getKey' ? store.getKey(key) : store.get(key)
    let conflict = false
    if (!reading) req.onsuccess = () => {
      // Independent tabs can open the same draft. A stale edit or a late
      // post-save cleanup must not overwrite the other tab's newer text.
      if (draftVersion(req.result) !== revision.value) { conflict = true; return }
      if (method === 'put') store.put(value, key)
      else store.delete(key)
    }
    tx.oncomplete = () => {
      if (conflict) return resolve(false)
      if (reading) return resolve(req.result)
      revision.value = draftVersion(value)
      resolve(true)
    }
    tx.onabort = tx.onerror = () => reject(tx.error || req.error)
  })
}
function mutateDraft(method, key, value, revision) {
  const operation = draftWrites.then(() => draftOperation(method, key, value, revision))
  draftWrites = operation.catch(() => {})
  return operation
}

// The home screen only needs keys. Do not read anyone's draft text or blobs
// until the writer explicitly opens the list. Saved entries edited in-place
// keep their own slot, accessible from the original entry.
export function pendingSlot(account, key) {
  try {
    const parts = JSON.parse(key)
    if (!Array.isArray(parts) || parts.length !== 2 || parts[0] !== account) return
    const slot = parts[1]
    if (typeof slot !== 'string') return
    if (slot==='garden/gift'||slot==='garden/plant')return slot
    if (/^(new|moment|capsule\/new|letter\/reply|day\/\d{4}-\d\d-\d\d|follow\/[\w-]{1,80})$/.test(slot)) return slot
    if (slot.startsWith('letter/') && validLetterId(slot.slice(7))) return slot
  } catch {}
}

function draftLabel(slot, sealed) {
  if (sealed) return '时间胶囊'
  if (slot === 'moment') return '随手记'
  if (slot === 'garden/gift') return '收花的这一刻'
  if (slot === 'garden/plant') return '花园日记'
  if (slot.startsWith('day/')) return slot.slice(4) + ' 补记'
  if (slot.startsWith('follow/')) return '日记后续'
  if (slot.startsWith('letter/week/')) return slot.slice(12) + ' 周信回信'
  if (slot.startsWith('letter/month/')) return slot.slice(13) + ' 月信回信'
  return slot === 'letter/reply' ? '给自己的回信' : '日记'
}
export async function pendingDrafts(account, withPreviews = false) {
  await draftWrites
  const db = await openDrafts()
  const prefix = '[' + JSON.stringify(account) + ','
  const keys = await new Promise((resolve, reject) => {
    const request = db.transaction('drafts').objectStore('drafts').getAllKeys(
      IDBKeyRange.bound(prefix, prefix + '\uffff'))
    request.onsuccess = () => resolve(request.result.filter(key => pendingSlot(account,key)))
    request.onerror = () => reject(request.error)
  })
  if (!withPreviews) return keys.length
  const drafts = await Promise.all(keys.map(async key => {
    const draft = await draftOperation('get', key)
    if (!draft) return
    const slot = pendingSlot(account,key)
    return {
      slot, version:draftVersion(draft), time:draft.updatedAt || 0, sealed:!!draft.sealed,
      label: draftLabel(slot,draft.sealed),
      hint: draft.sealed ? '还未封存' : Array.from(draft.content || '').slice(0,32).join('') || '附有影音',
    }
  }))
  return drafts.filter(Boolean).sort((a,b) => b.time - a.time)
}

export function dropDraft(account, {slot, version}) {
  const key = JSON.stringify([account,slot])
  if (!pendingSlot(account,key)) throw Error('草稿已失效')
  return mutateDraft('delete',key,null,{value:version})
}

function node(tag, className, text = '') {
  const element = document.createElement(tag)
  element.className = className
  element.textContent = text
  return element
}
function makeButton(className, text, onClick) {
  const button = node('button', className, text)
  button.type = 'button'
  button.onclick = onClick
  return button
}
function localDateTime(value) {
  const date = new Date(value)
  return new Date(value - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16)
}

export function capsuleOpenTime(duration, customDate, now = Date.now()) {
  if (duration === 'test') return now + 15000
  if (duration === 'custom') return new Date(customDate).getTime()
  const date = new Date(now)
  if (duration === '6m' || duration === '1y') {
    const day = date.getDate()
    date.setDate(1)
    date.setMonth(date.getMonth() + (duration === '6m' ? 6 : 12))
    const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
    date.setDate(Math.min(day, lastDay))
  } else if (['1', '7', '30'].includes(duration)) {
    date.setDate(date.getDate() + Number(duration))
  } else return NaN
  return date.getTime()
}

function monitorInputVolume(stream, meter, onLevel) {
  let context, source, interval
  const dispose = () => {
    clearInterval(interval)
    source?.disconnect()
    if (context && context.state !== 'closed') context.close().catch(() => {})
    meter.hidden = true
    meter.value = 0
    onLevel?.(0)
  }
  try {
    if (!window.AudioContext) return dispose
    context = new AudioContext()
    source = context.createMediaStreamSource(stream)
    const analyser = context.createAnalyser()
    analyser.fftSize = 512
    source.connect(analyser)
    const wave = new Float32Array(analyser.fftSize)
    const started = context
    context
      .resume()
      .then(() => {
        if (started.state !== 'running' || !stream.active) return
        meter.hidden = false
        interval = setInterval(() => {
          analyser.getFloatTimeDomainData(wave)
          let energy = 0
          for (const sample of wave) energy += sample * sample
          const rms = Math.sqrt(energy / wave.length)
          meter.value = Math.min(
            1,
            Math.max(0, (20 * Math.log10(Math.max(rms, 0.001)) + 60) / 60),
          )
          onLevel?.(meter.value)
        }, 120)
      })
      .catch(dispose)
  } catch {
    dispose()
  }
  return dispose
}

export function mountComposer(root, options) {
  const {
    account,
    record,
    onSave,
    onDelete,
    onCancel,
    transcribe,
  } = options
  const inline = options.inline === true
  const key = composeDraftKey(options)
  const revision = { value: null }
  const entryDate = record ? undefined : options.entryDate ??
    (options.resumeSlot?.startsWith('day/') ? options.resumeSlot.slice(4) : undefined)
  const backfill = entryDate != null
  const entryTime = composeEntryTime(entryDate)
  const invalidDate = !Number.isFinite(entryTime)
  const allowCapsule = !inline && !record && !backfill
  const canPrompt = !inline && !record && !options.followUp && !invalidDate
  const reply = typeof options.prompt === 'string' ? options.prompt.trim() : ''
  const isLetter = !!reply || validLetterId(options.letterId) || options.resumeSlot?.startsWith('letter/')
  const firstPrompt = reply || (!backfill && typeof options.inspiration === 'string' ? options.inspiration.trim() : '')
  let promptIndex = 0
  let promptHidden = false
  let content = record?.content || ''
  let attachments = [...(record?.media || [])]
  const initialMood = inline && Number.isInteger(options.initialMood) && MOODS[options.initialMood]
    ? options.initialMood : null
  let manualMood = Number.isInteger(record?.mood) ? record.mood : null
  let summary = record?.summary || ''
  let sealed = allowCapsule && Boolean(options.startSealed)
  let restoring = true
  let concealed = false
  let sealedDraft = false
  let writing = 0
  let renderedMode
  let busy = false
  let dirty = false
  let draftConflict = false
  let copyID = null
  let quickID = options.quick?.id
  let quickRevision = options.quick?.revision
  // A draft can safely extend only the exact quick mood it started from.
  const saveAsNew = () => draftConflict || !!copyID || !!(options.quick &&
    (options.quick.id !== quickID || options.quick.revision !== quickRevision))
  let lastDraftWrite = Promise.resolve()
  let alive = true
  let capturing = false
  let timer
  let saveDraftTimer
  let recorder
  let finishAudio
  let recognition
  let stream
  let startedAt
  let recordingStatus = ''
  let stopMeter
  let duration = '30'
  let customDate = ''
  let noteID = record?.id || crypto.randomUUID()
  const mediaURLs = new Set()
  const shell=node('section','echo-composer ' + (inline ? 'inline-composer' : 'full-compose'))
  const mic = node('button','compose-mic')
  mic.type='button'
  let hold=null, cancelArmed=false, discard=false, beforeHold='', beforeSummary=''
  const buddyHost=node('div','compose-buddy')
  const buddy = inline ? null : mountBuddy(buddyHost)
  let quietSince=null
  // 按住期间的姿态：上滑取消区 > 连续 1.5 秒很安静 > 正在听。
  function holdPose() {
    if(!hold) return
    buddy?.setState(cancelArmed ? 'cancel' : quietSince!==null && Date.now()-quietSince>=1500 ? 'waiting' : 'listening')
  }
  function onLevel(level) {
    buddy?.setLevel(level)
    if(!hold || !capturing) return
    if(level>=0.25) quietSince=null
    else quietSince??=Date.now()
    holdPose()
  }
  function clearDenied() {
    if(buddy?.element.dataset.state==='denied') {buddy.say('');buddy.setState('idle')}
    if (inline && !capturing) voiceLabel.textContent = ''
  }
  function beginHold(key,y) {
    if(hold || busy || capturing || concealed) return
    persistDraft()
    hold={key,y};cancelArmed=false;discard=false;beforeHold=content;beforeSummary=summary
    quietSince=null;buddy?.say('');buddy?.setState('listening')
    startRecording()
  }
  function endHold(cancel) {
    if(!hold) return
    hold=null;cancelArmed=false;discard=cancel;quietSince=null
    buddy?.setState(cancel ? 'cancel' : 'done', cancel ? 600 : 900)
    if(cancel && capturing) {content=beforeHold;summary=beforeSummary;update()}
    stopRecording()
  }
  mic.onpointerdown=e=>{
    if(!e.isPrimary || e.button!==0 || busy || hold) return
    e.preventDefault();mic.setPointerCapture(e.pointerId);beginHold(e.pointerId,e.clientY)
  }
  mic.onpointermove=e=>{
    if(hold?.key!==e.pointerId) return
    cancelArmed=hold.y-e.clientY>=56
    holdPose()
    if(capturing) updateClock()
  }
  mic.onpointerup=e=>{if(hold?.key===e.pointerId) endHold(hold.y-e.clientY>=56)}
  mic.onpointercancel=mic.onlostpointercapture=e=>{if(hold?.key===e.pointerId) endHold(cancelArmed)}
  mic.onkeydown=e=>{if([' ','Enter'].includes(e.key)){e.preventDefault();if(!e.repeat) beginHold(e.key,0)}}
  mic.onkeyup=e=>{if(hold?.key===e.key){e.preventDefault();endHold(false)}}
  mic.oncontextmenu=e=>e.preventDefault()
  const interrupt=()=>endHold(cancelArmed)
  window.addEventListener('blur',interrupt)
  const micIcon = node('span', 'mic-glyph')
  micIcon.setAttribute('aria-hidden', 'true')
  mic.append(micIcon)
  const voiceLabel = node('p', 'voice-label', inline ? '' : '按住说话，松手结束，上滑取消')
  if (inline) mic.append(node('span','inline-mic-text','按住说'))
  const voice = node('div', 'voice-controls')
  const meter = node('meter', 'compose-level')
  meter.setAttribute('aria-label', '麦克风输入音量')
  meter.min = 0
  meter.max = 1
  meter.value = 0
  meter.hidden = true
  voice.append(mic, voiceLabel, meter)
  const dateStamp = node('time', 'compose-date')
  dateStamp.hidden = !backfill
  if (backfill) {
    if (invalidDate) dateStamp.textContent = '只能补写今天或过去的日期，请回到日历重选。'
    else {
      dateStamp.dateTime = entryDate
      dateStamp.textContent = '补写 · ' + new Date(entryTime).toLocaleDateString('zh-CN', {
        year: 'numeric', month: 'long', day: 'numeric', weekday: 'short',
      })
    }
  }
  const prompt = node('div','compose-prompt')
  const question = node('span','compose-question')
  question.setAttribute('aria-live','polite')
  function setQuestion() {
    if (canPrompt) question.textContent = firstPrompt && promptIndex === 0 ? firstPrompt :
      writingPrompt(entryTime, promptIndex - (firstPrompt ? 1 : 0), backfill)
  }
  const swap = makeButton('compose-link prompt-next', '换一题', () => {
    const previous = question.textContent
    promptIndex++
    setQuestion()
    if (previous === question.textContent) { promptIndex++; setQuestion() }
    if (content || attachments.length) touch()
  })
  function togglePrompt() {
    promptHidden = !promptHidden
    if (content || attachments.length) touch()
    update()
    if (promptHidden) showPrompt.focus()
    else swap.focus()
  }
  const hidePrompt = makeButton('compose-link prompt-hide', '×', togglePrompt)
  hidePrompt.setAttribute('aria-label','收起灵感问题')
  const showPrompt = makeButton('compose-link prompt-show', '找灵感', togglePrompt)
  setQuestion()
  prompt.append(question, swap, hidePrompt)
  const words = node('textarea', 'compose-words')
  words.rows = inline ? 2 : 3
  const uploadLabel = node('label', 'attachment-label', inline ? '附件' : '＋ 附件')
  if (inline) {
    const icon = node('span', 'inline-photo')
    icon.setAttribute('aria-hidden','true')
    icon.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="9" r="1.6"/><path d="m3 17 5-4 3 2 5-5 5 5"/></svg>'
    uploadLabel.prepend(icon)
  }
  const upload = node('input', 'attachment-input')
  upload.type = 'file'
  upload.multiple = true
  upload.accept = 'image/*,video/*,audio/*'
  upload.setAttribute('aria-label', '添加图片、视频或音频')
  uploadLabel.append(upload)
  const mediaList = node('div', 'compose-media')
  const review = node('div', 'compose-review')
  const moodLabel=node(inline ? 'label' : 'div','compose-mood')
  const moodHint=node('span','compose-mood-hint')
  const choices=node('div','mood-choices')
  const moodSelect=node('select','inline-mood-select')
  const moodButtons=inline ? [] : MOODS.map((name,i)=>{
    const b=makeButton('mood-option','',()=>setMood(i))
    b.append(node('b','',faces[i]),node('span','',name));b.setAttribute('aria-label',name)
    choices.append(b);return b
  })
  if (inline) {
    moodSelect.setAttribute('aria-label','调整这条记录的心情')
    MOODS.forEach((name,i)=>moodSelect.add(new Option(faces[i]+' '+name, String(i))))
    moodSelect.onchange = () => setMood(Number(moodSelect.value))
  }
  moodLabel.append(moodHint, inline ? moodSelect : choices)
  const delay = node('select', '')
  for (const [id, label] of [
    ['1', '明天'],
    ['7', '7 天后'],
    ['30', '30 天后'],
    ['6m', '半年后'],
    ['1y', '一年后'],
    ['custom', '指定时间'],
    ['test', '15 秒后'],
  ])
    delay.add(new Option(label, id))
  const delayLabel = node('label', 'capsule-delay', '打开时间')
  delay.setAttribute('aria-label', '打开时间')
  const customInput = node('input', 'custom-due')
  customInput.type = 'datetime-local'
  customInput.setAttribute('aria-label', '指定打开时间')
  delayLabel.append(delay)
  const saveButton = makeButton(
    'compose-save',
    record ? '保存修改' : '立即记录',
    () => save(sealed),
  )
  const switchMode = makeButton('compose-link', '封存成胶囊', () => {
    if (!allowCapsule || (options.resumeSlot === 'moment' && !sealed)) return
    sealed = !sealed
    touch()
    update()
    if (sealed) delay.focus()
  })
  switchMode.hidden = !allowCapsule
  const actions = node('div', 'compose-actions')
  const tools=node('div','compose-tools')
  const draftState=node('small','compose-draft-state')
  tools.append(uploadLabel, switchMode, showPrompt, draftState)
  actions.append(saveButton)
  review.append(moodLabel, delayLabel, customInput, actions)
  const status = node('p', 'compose-status')
  status.setAttribute('role', 'status')
  const extra = node('div', 'compose-edit-actions')
  if (record && onCancel)
    extra.append(makeButton('compose-link', '返回', onCancel))
  if (record && onDelete)
    extra.append(
      makeButton('compose-link delete-note', '删除这条记录', async () => {
        if (busy || capturing || !window.confirm('删除这条记录及其附件？'))
          return
        busy = true
        update()
        try {
          await onDelete(record.id)
          await discardDraft()
        } catch (error) {
          status.textContent = error.message || '删除失败，请重试'
        } finally {
          busy = false
          if (alive) update()
        }
      }),
    )
  if (inline) {
    tools.replaceChildren(uploadLabel, mic, saveButton)
    review.replaceChildren(moodLabel, draftState)
    shell.append(words, mediaList, review, tools, voice, status)
    words.onclick = () => { if (concealed) focusEditor() }
    words.onkeydown = event => {
      if (concealed && ['Enter',' '].includes(event.key)) {
        event.preventDefault()
        focusEditor()
      }
    }
  } else {
    shell.append(dateStamp, buddyHost, voice, prompt, words, tools, mediaList, review, extra, status)
  }
  root.replaceChildren(shell)

  function snapshot() {
    return {
      updatedAt: Date.now(),
      draftVersion: crypto.randomUUID(),
      content,
      media: attachments,
      manualMood,
      sealed,
      duration,
      customDate,
      summary,
      noteID,
      copyID,
      quickID,
      quickRevision,
      promptIndex,
      promptHidden,
      question: question.textContent,
      opening: options.getOpening?.(),
    }
  }
  function persistDraft() {
    clearTimeout(saveDraftTimer)
    if (!dirty || draftConflict || invalidDate || concealed) return lastDraftWrite
    dirty = false
    writing++
    const data = !record && !content.trim() && !attachments.length ? null : snapshot()
    const write = mutateDraft(data ? 'put' : 'delete', key, data, revision)
    lastDraftWrite = write.then(saved => {
      if (!saved) {
        draftConflict = true
        if (!alive) return
        if (!record) noteID = crypto.randomUUID()
        draftState.textContent = '未存草稿'
        status.textContent = record ? '其他页面已修改这份草稿，请保留文字后重新打开。' :
          '其他页面已修改这份草稿。本页可另存一条，不会覆盖它。'
        update()
      } else if (alive && !dirty) draftState.textContent = data ? '草稿已存' : ''
    }).catch(() => {
      if (alive) {
        dirty = true
        draftState.textContent = '未存草稿'
        status.textContent = '此设备未能保存草稿，请先保存记录。'
      }
    }).finally(() => { writing--; emitState() })
    return lastDraftWrite
  }
  function touch() {
    const immediate = !saveDraftTimer && !attachments.length
    dirty = true
    if (!draftConflict) {
      draftState.textContent = '保存中…'
      status.textContent = ''
    }
    clearTimeout(saveDraftTimer)
    // Save a first sentence/paste straight away, then coalesce fast keystrokes.
    if (immediate) persistDraft()
    saveDraftTimer = setTimeout(() => {
      saveDraftTimer = undefined
      persistDraft()
    }, 160)
  }
  async function discardDraft() {
    dirty = false
    clearTimeout(saveDraftTimer)
    if (!draftConflict) {
      const removed = await mutateDraft('delete', key, null, revision).catch(() => {})
      // Another tab may have changed the draft while this entry was saving.
      // Keep that copy behind the home screen's explicit resume action.
      if (removed === false) draftConflict = true
    }
  }
  const hasInput = () => alive && !concealed && Boolean(content.trim() || attachments.length)
  const currentMood = (inferred = analyzeMood(content, null)) =>
    manualMood ?? inferred ?? (hasInput() ? 0 : null)
  function setMood(index) {
    if (!alive || busy || capturing || concealed || (index !== null &&
        (!Number.isInteger(index) || index < 0 || index >= MOODS.length))) return false
    if (manualMood === index) return true
    manualMood = index
    if (hasInput()) touch()
    update()
    return true
  }
  function emitState(mood) {
    if (!inline || restoring || !alive) return
    if (mood === undefined) mood = currentMood()
    options.onState?.({
      text: concealed ? '' : content,
      mood: concealed ? null : mood,
      media: concealed ? [] : [...attachments],
      capturing, busy, dirty: dirty || writing > 0, concealed,
      manual: !concealed && manualMood !== null,
      sealed: sealed || sealedDraft,
    })
  }
  function update() {
    const inferred = analyzeMood(content, null)
    const mood = currentMood(inferred)
    const hasContent = hasInput()
    buddy?.setMood(mood)
    if (inline) {
      moodSelect.value = String(mood ?? 0)
      moodSelect.disabled = busy || capturing || concealed
      moodHint.textContent = manualMood !== null ? '心情' : inferred === null ? '默认' : '建议'
      // The home screen may rotate its question and placeholder independently.
      if (concealed) words.placeholder = '有未写完的内容，点击继续'
      else if (!words.placeholder || shell.classList.contains('concealed'))
        words.placeholder = options.getOpening?.()?.placeholder || options.placeholder || '此刻想记下什么？'
      words.setAttribute('aria-label', concealed ? '有未写完的内容，点击继续' : '记录此刻')
      shell.classList.toggle('concealed', concealed)
      uploadLabel.classList.toggle('is-disabled', busy || capturing || concealed)
    } else {
      moodHint.textContent = manualMood !== null || !hasContent
        ? backfill ? '那天是什么心情？' : '此刻是什么心情？'
        : inferred === null ? '默认平静，轻点可以调整' : '可能是「' + MOODS[mood] + '」，也可以换一个'
    }
    for (const [i,b] of moodButtons.entries()) b.setAttribute('aria-pressed',String(i===mood))
    if (words.value !== content) words.value = content
    words.readOnly = busy || capturing || concealed
    const offerPrompt = canPrompt && !sealed && (!content.trim() || isLetter || !!firstPrompt)
    prompt.hidden = !offerPrompt || promptHidden
    showPrompt.hidden = !offerPrompt || !promptHidden
    mic.disabled = concealed || (busy && !hold)
    mic.classList.toggle('listening', capturing)
    mic.setAttribute('aria-label', '按住说话，松手结束，上滑取消')
    mic.setAttribute('aria-pressed', String(capturing))
    upload.disabled = busy || capturing || concealed
    // Avoid moving the held microphone when a live transcript first appears.
    if (!inline || !capturing) review.hidden = inline ? !hasContent : capturing
    switchMode.hidden = !allowCapsule || (options.resumeSlot === 'moment' && !sealed)
    const mode = sealed ? 'capsule' : 'diary'
    if (!inline && renderedMode !== mode) {
      renderedMode = mode
      options.onModeChange?.(mode)
      words.placeholder = sealed ? '想对未来的自己说些什么？' : '从一句话开始，想写什么都可以…'
      words.setAttribute('aria-label', sealed ? '写给未来的自己的信' : '日记正文')
      switchMode.textContent = sealed ? '改为普通日记' : '封存成胶囊'
    }
    const saveAsCopy = saveAsNew()
    saveButton.textContent = inline ? (saveAsCopy ? '另存' : '记下')
      : record ? '保存修改' : saveAsCopy ? (sealed ? '另存为新胶囊' : '另存为新日记')
      : sealed ? '确认封存' : backfill ? '保存补记' : '立即记录'
    saveButton.disabled = busy || capturing || !hasContent || invalidDate || (draftConflict && !!record)
    delayLabel.hidden = !sealed
    customInput.hidden = !sealed || duration !== 'custom'
    if (!customInput.hidden) customInput.min = localDateTime(Date.now() + 60000)
    delay.value = duration
    customInput.value = customDate
    for (const e of [
      switchMode,
      swap,
      hidePrompt,
      showPrompt,
      delay,
      customInput,
      ...moodButtons,
      ...extra.children,
    ])
      e.disabled = busy || capturing
    emitState(mood)
  }
  function updateMedia() {
    for (const url of mediaURLs) URL.revokeObjectURL(url)
    mediaURLs.clear()
    mediaList.replaceChildren()
    attachments.forEach((item, index) => {
      const row = node('div', 'attachment-preview')
      const kind = item.type?.split('/')[0]
      const label =
        item.name ||
        { audio: '语音', image: '图片', video: '视频' }[kind] ||
        '附件'
      let src = item.url
      if (item.blob instanceof Blob) {
        src = URL.createObjectURL(item.blob)
        mediaURLs.add(src)
      }
      if (src && ['audio', 'image', 'video'].includes(kind)) {
        const preview = node(kind === 'image' ? 'img' : kind, '')
        preview.src = src
        if (kind === 'image') preview.alt = label
        else {
          preview.controls = true
          preview.preload = 'metadata'
        }
        row.append(preview)
      }
      const title = node('span', 'attachment-name', label)
      row.append(title)
      if (kind === 'audio' && transcribe) {
        row.append(
          makeButton('compose-link', '转成文字', async () => {
            if (busy || capturing) return
            busy = true
            status.textContent = '正在转写…'
            update()
            try {
              const blob =
                item.blob ??
                (await fetch(item.url).then((r) => {
                  if (!r.ok) throw Error()
                  return r.blob()
                }))
              const result = await transcribe(blob)
              if (!alive) return
              if (!result?.trim()) throw Error()
              content = [content, result.trim()].filter(Boolean).join('\n')
              summary = ''
              touch()
              status.textContent = '转写已添加，可修改文字。'
            } catch {
              status.textContent = '转写暂不可用，录音仍保存在草稿中。'
            } finally {
              busy = false
              if (alive) update()
            }
          }),
        )
      }
      const remove = makeButton('compose-link remove-media', '移除', () => {
        if (busy || capturing) return
        attachments = attachments.filter((_, i) => i !== index)
        touch()
        updateMedia()
        update()
      })
      remove.setAttribute('aria-label', '移除' + label)
      row.append(remove)
      mediaList.append(row)
    })
  }
  words.oninput = () => {
    if (concealed || busy || capturing) { words.value = content; return }
    clearDenied()
    content = words.value
    summary = ''
    touch()
    update()
  }
  words.onblur = persistDraft
  upload.onchange = () => {
    const files = Array.from(upload.files || [])
    upload.value = ''
    if (concealed || busy || capturing || !files.length) return
    const accepted = []
    for (const file of files) {
      const type = mediaType(file.type, file.name)
      if (type && file.size > 0) {
        const blob = type === file.type ? file : file.slice(0, file.size, type)
        accepted.push({blob, type, name:file.name})
      }
    }
    if (accepted.length) {
      clearDenied()
      attachments.push(...accepted)
      touch()
      updateMedia()
      update()
    }
    const skipped = files.length - accepted.length
    if (skipped) status.textContent = '已跳过 '+skipped+' 个文件，请选择非空的图片、音频或视频。'
  }
  delay.onchange = () => {
    duration = delay.value
    if (duration === 'custom' && !customDate)
      customDate = localDateTime(Date.now() + 86400000)
    touch()
    update()
  }
  customInput.oninput = () => {
    customDate = customInput.value
    touch()
  }

  function updateClock() {
    const seconds = Math.floor((Date.now() - startedAt) / 1000)
    voiceLabel.textContent = `${cancelArmed ? '松手取消本段' : recordingStatus} · ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
  }
  function releaseTracks() {
    stopMeter?.()
    stopMeter = null
    stream?.getTracks().forEach((track) => track.stop())
    stream = null
  }
  function stopRecording() {
    if (!capturing || busy) return
    busy = true
    // MediaRecorder delivers the last chunk asynchronously. A quick close and
    // reopen should wait for this draft only, not block all other diaries.
    const pending = new Promise(resolve => {
      finishAudio = () => {
        if (finishingAudio.get(key) === pending) finishingAudio.delete(key)
        resolve()
      }
    })
    finishingAudio.set(key, pending)
    update()
    try {
      recognition?.stop()
    } catch {}
    if (recorder?.state === 'recording') recorder.stop()
  }
  async function startRecording() {
    if (busy || capturing) return
    busy = true
    update()
    voiceLabel.textContent = '正在准备麦克风…'
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
        throw Error()
      const acquired = await navigator.mediaDevices.getUserMedia({
        audio: true,
      })
      if (!alive || !hold) {
        busy=false
        if(alive) {voiceLabel.textContent='麦克风已就绪，再按住说话。';update()}
        acquired.getTracks().forEach((track) => track.stop())
        return
      }
      stream = acquired
      const instance = new MediaRecorder(stream)
      const chunks = []
      recorder = instance
      instance.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data)
      }
      instance.onstop = () => {
        clearInterval(timer)
        releaseTracks()
        capturing = false
        hold = null
        busy = false
        try {
          recognition?.abort()
        } catch {}
        recognition = null
        recorder = null
        const type = instance.mimeType || chunks[0]?.type || 'audio/webm'
        if (chunks.length && !discard)
          attachments = [
            ...attachments,
            { name: '我的录音', type, blob: new Blob(chunks, { type }) },
          ]
        if (!discard && (chunks.length || content !== beforeHold)) {
          dirty = true
          persistDraft()
        }
        finishAudio?.()
        finishAudio = null
        if (!alive) return
        voiceLabel.textContent = discard ? '本段已取消' : chunks.length
          ? '录音已保留，可按住继续录'
          : '未取得录音，请重试'
        updateMedia()
        update()
      }
      instance.onerror = () => {
        if (alive) status.textContent = '录音中断，请检查麦克风后重试。'
      }
      instance.start(500)
      stopMeter = monitorInputVolume(stream, meter, onLevel)
      startedAt = Date.now()
      capturing = true
      busy = false
      recordingStatus = '录音中，松手结束，上滑取消'
      // Installed editions keep audio on the device. The browser speech API may upload it.
      const localOnly = !!document.querySelector('meta[name="echo-offline"]')
      const API = !localOnly && (window.SpeechRecognition || window.webkitSpeechRecognition)
      if (API) {
        try {
          const speech = new API()
          recognition = speech
          speech.lang = options.lang === 'en' ? 'en-US' : 'zh-CN'
          speech.continuous = true
          speech.interimResults = true
          let before = content
          let canRestart = true
          speech.onstart = () => {
            before = content
          }
          speech.onresult = (event) => {
            if (!alive || discard || recognition !== speech) return
            content =
              before +
              (before ? '\n' : '') +
              Array.from(event.results, (item) => item[0].transcript).join('')
            summary = ''
            // An interim transcript may still be cancelled by an upward swipe.
            // Commit the transcript and recording together in onstop.
            update()
          }
          speech.onerror = (event) => {
            if (!alive || !capturing) return
            if (event.error === 'no-speech') return
            canRestart = false
            recordingStatus = '录音中，实时转写暂不可用'
            updateClock()
          }
          // Browsers may finish a recognition session at a pause while the microphone still records.
          speech.onend = () => {
            if (
              !canRestart ||
              !alive ||
              busy ||
              !capturing ||
              recognition !== speech
            )
              return
            try {
              speech.start()
            } catch {
              recordingStatus = '录音中，实时转写已结束'
              updateClock()
            }
          }
          speech.start()
        } catch {
          recordingStatus = '录音中，实时转写暂不可用'
        }
      } else if (!localOnly) recordingStatus = '录音中，此浏览器不支持实时转写'
      updateClock()
      timer = setInterval(updateClock, 500)
      update()
    } catch {
      releaseTracks()
      busy = false
      capturing = false
      recorder = null
      if (alive) {
        if(hold) {hold=null;cancelArmed=false}
        buddy?.setState('denied');buddy?.say('写给我也行')
        words.hidden=false;voiceLabel.textContent = '麦克风不可用，可以写下这段话。'
        update()
      }
    }
  }
  async function save(asCapsule) {
    if (busy || capturing || !hasInput() ||
        (draftConflict && record) || (asCapsule && !allowCapsule)) return
    const mood = currentMood() ?? 0
    const time = record?.time ?? composeEntryTime(entryDate)
    if (!Number.isFinite(time)) {
      status.textContent = '请回到日历，选择今天或过去的日期。'
      return
    }
    let openAt = record?.openAt || 0
    if (asCapsule) {
      openAt = capsuleOpenTime(duration, customDate)
      if (!Number.isFinite(openAt) || openAt <= Date.now()) {
        status.textContent = '请选择未来的打开时间'
        if (duration === 'custom') customInput.focus()
        return
      }
    }
    busy = true
    update()
    status.textContent = '正在保存…'
    try {
      if (!draftConflict) {
        // Recheck the stored version if another window changed it after the
        // last autosave. On conflict a second, explicit tap saves a new copy.
        dirty = true
        await persistDraft()
        if (!alive || draftConflict) return
      }
      const trimmed = content.trim()
      let cleanup
      const committed = () => cleanup ??= discardDraft()
      await onSave({
        ...record,
        id: copyID ?? noteID,
        account,
        time,
        content: trimmed,
        media: attachments,
        mood,
        summary: summary || summarizeText(trimmed),
        openAt,
        seen: record?.seen || false,
      }, {
        saveAsNew: saveAsNew(),
        // 保存成功后由调用方在换成日记卡之前等这一下小跳。
        celebrate: () => {
          const cleared = committed()
          if (!alive || inline) return cleared
          buddy.setState('saved')
          return Promise.all([cleared, new Promise((resolve) => setTimeout(resolve, buddy.motionMs(450)))])
        },
      })
      await committed()
      if (alive) {
        content = ''
        attachments = []
        manualMood = null
        summary = ''
        sealed = allowCapsule && Boolean(options.startSealed)
        if (inline && draftConflict) concealed = true
        draftConflict = false
        copyID = null
        draftState.textContent = ''
        noteID = crypto.randomUUID()
        buddy?.setMood(null)
        if (inline) voiceLabel.textContent = ''
        status.textContent = inline ? '' : asCapsule ? '胶囊已封存' : '记录已保存'
        updateMedia()
      }
    } catch (error) {
      if (!record && (error?.status === 409 || (options.quick && error?.status === 404))) {
        // Never submit a second creation until the writer explicitly chooses
        // to save a copy. A lost response can look like a duplicate, too.
        copyID = crypto.randomUUID()
        status.textContent = options.quick
          ? '这条心情在别处已变更。可另存一条，不会覆盖它。'
          : '这份草稿已保存过。要保留这次修改，可以另存一份。'
      } else status.textContent = error?.message || '保存失败，草稿已保留，可重试。'
    } finally {
      busy = false
      if (alive) update()
    }
  }
  function leavePage() {
    interrupt()
    if (capturing && !discard && content !== beforeHold) dirty = true
    persistDraft()
  }
  const onVisibility = () => { if (document.hidden) leavePage() }
  window.addEventListener('pagehide', leavePage)
  document.addEventListener('visibilitychange', onVisibility)
  function restore(draft) {
    revision.value = draftVersion(draft)
    content = draft.content || ''
    summary = draft.summary || ''
    manualMood = Number.isInteger(draft.manualMood) && MOODS[draft.manualMood] ? draft.manualMood : null
    duration = draft.duration || '30'
    customDate = draft.customDate || ''
    noteID = record?.id || draft.noteID || noteID
    copyID = draft.copyID || null
    quickID = draft.quickID
    quickRevision = draft.quickRevision
    sealed = allowCapsule && Boolean(draft.sealed)
    attachments = draft.media || []
    if (Number.isSafeInteger(draft.promptIndex) && draft.promptIndex >= 0) promptIndex = draft.promptIndex
    promptHidden = Boolean(draft.promptHidden)
    if (inline && draft.opening) options.restoreOpening?.(draft.opening)
    if (canPrompt && typeof draft.question === 'string' && draft.question) question.textContent = draft.question
    else setQuestion()
    draftState.textContent = sealed ? '已恢复胶囊草稿' : isLetter ? '已恢复回信草稿' : '已恢复草稿'
    if (options.quick && saveAsNew()) status.textContent = '这份草稿将与刚才的心情分开保存。'
  }

  // An idle home screen displays only the existence of a draft. Fetch its
  // current content, including media, only after the author asks to continue.
  async function focusEditor() {
    if (restoring) await ready
    if (!alive || busy || capturing) return false
    if (concealed) {
      busy = true
      update()
      try {
        await draftWrites
        const draft = await draftOperation('get', key)
        if (!alive) return false
        sealedDraft = Boolean(draft?.sealed)
        if (sealedDraft) {
          status.textContent = '这是待封存的胶囊，请到草稿箱继续写。'
          return false
        }
        concealed = false
        status.textContent = ''
        if (draft) restore(draft)
        else {
          revision.value = null
          manualMood = initialMood
        }
      } catch {
        status.textContent = '暂时无法读取草稿，请再试一次。'
        return false
      } finally {
        busy = false
        if (alive) { updateMedia(); update() }
      }
    }
    words.focus()
    return true
  }
  busy = true
  update()
  const ready = Promise.resolve(finishingAudio.get(key))
    .then(() => draftWrites)
    .then(() => draftOperation(inline ? 'getKey' : 'get', key))
    .then((draft) => {
      if (!alive) return
      if (inline && draft) concealed = true
      else if (draft) restore(draft)
      else if (!record) manualMood = initialMood
    })
    .catch(() => {
      if (alive) status.textContent = '此浏览器暂时无法自动保存草稿。'
    })
    .finally(() => {
      busy = false
      restoring = false
      if (alive) {
        updateMedia()
        update()
      }
    })
  return {
    ready,
    focus: focusEditor,
    setMood,
    hasInput,
    isConcealed: () => alive && concealed,
    isActive: () => alive && (capturing || !!hold || (busy && !restoring) ||
      hasInput() || document.activeElement === words),
    async flush() {
      interrupt()
      await finishingAudio.get(key)
      await persistDraft()
      return !dirty && !draftConflict
    },
    isRecording: () => capturing || (busy && !restoring),
    destroy() {
      if (!alive) return
      interrupt();window.removeEventListener('blur',interrupt)
      alive = false
      clearInterval(timer)
      persistDraft()
      window.removeEventListener('pagehide', leavePage)
      document.removeEventListener('visibilitychange', onVisibility)
      try {
        recognition?.abort()
      } catch {}
      if (recorder?.state === 'recording') recorder.stop()
      releaseTracks()
      for (const url of mediaURLs) URL.revokeObjectURL(url)
      mediaURLs.clear()
      buddy?.destroy()
    },
  }
}
