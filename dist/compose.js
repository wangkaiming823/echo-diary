import {faces} from './journal.js'
import {mountBuddy} from './buddy.js'
const MOODS = ['平静', '开心', '期待', '难过', '紧张', '疲惫']
const FEELINGS =
  /开心|高兴|快乐|愉快|喜悦|兴奋|幸福|喜欢|顺利|happy|期待|希望|盼望|盼着|难过|伤心|失落|委屈|想哭|沮丧|sad|紧张|焦虑|担心|忐忑|不安|疲惫|疲倦|累|困倦|疲劳|tired|平静|安心|安稳|放松|踏实/gi
const MOOD_GROUPS = [
  /平静|安心|安稳|放松|踏实/,
  /开心|高兴|快乐|愉快|喜悦|兴奋|幸福|喜欢|顺利|happy/i,
  /期待|希望|盼/,
  /难过|伤心|失落|委屈|想哭|沮丧|sad/i,
  /紧张|焦虑|担心|忐忑|不安/,
  /疲惫|疲倦|累|困倦|疲劳|tired/i,
]

export function analyzeMood(value) {
  const scores = Array(MOODS.length).fill(0)
  let last = 0
  const parts = String(value || '').split(/但是|不过|然而|但|[。！？；\n]/)
  parts.forEach((part, i) => {
    for (const match of part.matchAll(FEELINGS)) {
      let mood = MOOD_GROUPS.findIndex((group) => group.test(match[0]))
      const prefix = part.slice(0, match.index)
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
  return scores[last] === max ? last : scores.indexOf(max)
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
function openDrafts() {
  if (!draftDB)
    draftDB = new Promise((resolve, reject) => {
      const req = indexedDB.open('echo-diary-drafts', 1)
      req.onupgradeneeded = () => req.result.createObjectStore('drafts')
      req.onerror = () => reject(req.error)
      req.onsuccess = () => resolve(req.result)
    }).catch((error) => {
      draftDB = null
      throw error
    })
  return draftDB
}
async function draftOperation(method, key, value) {
  const db = await openDrafts()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(
      'drafts',
      method === 'get' ? 'readonly' : 'readwrite',
    )
    const store = tx.objectStore('drafts')
    const req = method === 'put' ? store.put(value, key) : store[method](key)
    tx.oncomplete = () => resolve(req.result)
    tx.onabort = tx.onerror = () => reject(tx.error || req.error)
  })
}
function mutateDraft(method, key, value) {
  const operation = draftWrites.then(() => draftOperation(method, key, value))
  draftWrites = operation.catch(() => {})
  return operation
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
  const key = JSON.stringify([account, record?.id || (options.followUp ? 'follow/' + options.followUp.id : 'new')])
  let content = record?.content || ''
  let attachments = [...(record?.media || [])]
  let manualMood = Number.isInteger(record?.mood) ? record.mood : null
  let summary = record?.summary || ''
  let sealed = Boolean(options.startSealed)
  let renderedMode
  let busy = false
  let dirty = false
  let alive = true
  let capturing = false
  let timer
  let saveDraftTimer
  let recorder
  let recognition
  let stream
  let startedAt
  let recordingStatus = ''
  let stopMeter
  let duration = '30'
  let customDate = ''
  let noteID = record?.id || crypto.randomUUID()
  const mediaURLs = new Set()
  const shell=node('section','echo-composer full-compose')
  const mic = node('button','compose-mic')
  mic.type='button'
  let hold=null, cancelArmed=false, discard=false, beforeHold='', beforeSummary=''
  const buddyHost=node('div','compose-buddy')
  const buddy=mountBuddy(buddyHost)
  buddy.setMood(manualMood)
  let quietSince=null
  // 按住期间的姿态：上滑取消区 > 连续 1.5 秒很安静 > 正在听。
  function holdPose() {
    if(!hold) return
    buddy.setState(cancelArmed ? 'cancel' : quietSince!==null && Date.now()-quietSince>=1500 ? 'waiting' : 'listening')
  }
  function onLevel(level) {
    buddy.setLevel(level)
    if(!hold || !capturing) return
    if(level>=0.25) quietSince=null
    else quietSince??=Date.now()
    holdPose()
  }
  function clearDenied() {
    if(buddy.element.dataset.state==='denied') {buddy.say('');buddy.setState('idle')}
  }
  function beginHold(key,y) {
    if(hold || busy || capturing) return
    hold={key,y};cancelArmed=false;discard=false;beforeHold=content;beforeSummary=summary
    quietSince=null;buddy.say('');buddy.setState('listening')
    startRecording()
  }
  function endHold(cancel) {
    if(!hold) return
    hold=null;cancelArmed=false;discard=cancel;quietSince=null
    buddy.setState(cancel ? 'cancel' : 'done', cancel ? 600 : 900)
    if(cancel && capturing) {content=beforeHold;summary=beforeSummary;touch();update()}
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
  mic.onpointercancel=mic.onlostpointercapture=e=>{if(hold?.key===e.pointerId) endHold(true)}
  mic.onkeydown=e=>{if([' ','Enter'].includes(e.key)){e.preventDefault();if(!e.repeat) beginHold(e.key,0)}}
  mic.onkeyup=e=>{if(hold?.key===e.key){e.preventDefault();endHold(false)}}
  mic.oncontextmenu=e=>e.preventDefault()
  const interrupt=()=>endHold(true)
  window.addEventListener('blur',interrupt)
  const micIcon = node('span', 'mic-glyph')
  micIcon.setAttribute('aria-hidden', 'true')
  mic.append(micIcon)
  const voiceLabel = node('p', 'voice-label', '按住说话，松手结束，上滑取消')
  const voice = node('div', 'voice-controls')
  const meter = node('meter', 'compose-level')
  meter.setAttribute('aria-label', '麦克风输入音量')
  meter.min = 0
  meter.max = 1
  meter.value = 0
  meter.hidden = true
  voice.append(mic, voiceLabel, meter)
  const words = node('textarea', 'compose-words')
  const uploadLabel = node('label', 'attachment-label', '＋ 图片、视频或音频')
  const upload = node('input', 'attachment-input')
  upload.type = 'file'
  upload.multiple = true
  upload.accept = 'image/*,video/*,audio/*'
  uploadLabel.append(upload)
  const mediaList = node('div', 'compose-media')
  const review = node('div', 'compose-review')
  const moodLabel=node('div','compose-mood','此刻是什么心情？')
  const choices=node('div','mood-choices')
  const moodButtons=MOODS.map((name,i)=>{
    const b=makeButton('mood-option','',()=>{manualMood=i;buddy.setMood(i);touch();update()})
    b.append(node('b','',faces[i]),node('span','',name));b.setAttribute('aria-label',name)
    choices.append(b);return b
  })
  moodLabel.append(choices)
  const delay = node('select', '')
  for (const [id, label] of [
    ['1', '明天'],
    ['7', '7 天后'],
    ['30', '30 天后'],
    ['6m', '半年后'],
    ['1y', '一年后'],
    ['custom', '指定时间'],
    ['test', '15 秒后（体验）'],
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
    sealed = !sealed
    touch()
    update()
    if (sealed) delay.focus()
  })
  switchMode.hidden = Boolean(record)
  const actions = node('div', 'compose-actions')
  const extras=node('details','compose-extras')
  extras.append(node('summary','','添加附件'), uploadLabel)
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
  const fallback=makeButton('compose-link','用文字记录',()=>{words.hidden=false;words.focus()})
  words.hidden=!record?.content
  shell.append(buddyHost, voice, fallback, words, mediaList, extras, switchMode, review, extra, status)
  root.replaceChildren(shell)

  function snapshot() {
    return {
      content,
      media: attachments,
      manualMood,
      sealed,
      duration,
      customDate,
      summary,
      noteID,
    }
  }
  function persistDraft() {
    clearTimeout(saveDraftTimer)
    if (!dirty) return
    dirty = false
    const data = snapshot()
    const method = !record && !content && !attachments.length ? 'delete' : 'put'
    mutateDraft(method, key, data).catch(() => {
      if (alive) status.textContent = '草稿未能保存在此设备，请先保存记录。'
    })
  }
  function touch() {
    dirty = true
    clearTimeout(saveDraftTimer)
    saveDraftTimer = setTimeout(persistDraft, 160)
  }
  async function discardDraft() {
    dirty = false
    clearTimeout(saveDraftTimer)
    await mutateDraft('delete', key).catch(() => {})
  }
  function update() {
    for (const [i,b] of moodButtons.entries()) b.setAttribute('aria-pressed',String(i===manualMood))
    if(content) words.hidden=false
    words.value = content
    words.readOnly = busy || capturing
    const hasContent = Boolean(content.trim() || attachments.length)
    mic.disabled = busy && !hold
    mic.classList.toggle('listening', capturing)
    mic.setAttribute('aria-label', '按住说话，松手结束，上滑取消')
    mic.setAttribute('aria-pressed', String(capturing))
    upload.disabled = busy || capturing
    review.hidden = capturing || (!sealed && !hasContent)
    const mode = sealed ? 'capsule' : 'diary'
    if (renderedMode !== mode) {
      renderedMode = mode
      options.onModeChange?.(mode)
      words.placeholder = sealed ? '想对未来的自己说些什么？' : '此刻，发生了什么？'
      words.setAttribute('aria-label', sealed ? '写给未来的自己的信' : '日记正文')
      switchMode.textContent = sealed ? '改为普通日记' : '封存成胶囊'
      saveButton.textContent = record ? '保存修改' : sealed ? '确认封存' : '立即记录'
    }
    saveButton.disabled = busy || capturing || !hasContent
    delayLabel.hidden = !sealed
    customInput.hidden = !sealed || duration !== 'custom'
    if (!customInput.hidden) customInput.min = localDateTime(Date.now() + 60000)
    delay.value = duration
    customInput.value = customDate
    for (const e of [
      switchMode,
      delay,
      customInput,
      ...moodButtons,
      ...extra.children,
    ])
      e.disabled = busy || capturing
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
    clearDenied()
    content = words.value
    summary = ''
    touch()
    update()
  }
  upload.onchange = () => {
    const files = Array.from(upload.files || [])
    upload.value = ''
    attachments = [
      ...attachments,
      ...files.map((f) => ({
        blob: f,
        type: f.type || 'application/octet-stream',
        name: f.name,
      })),
    ]
    touch()
    updateMedia()
    update()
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
    if (!capturing) return
    busy = true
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
        if (!alive) return
        voiceLabel.textContent = discard ? '本段已取消' : chunks.length
          ? '录音已保留，可按住继续录'
          : '未取得录音，请重试'
        touch()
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
      const API = window.SpeechRecognition || window.webkitSpeechRecognition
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
            touch()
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
      } else recordingStatus = '录音中，此浏览器不支持实时转写'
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
        buddy.setState('denied');buddy.say('写给我也行')
        words.hidden=false;voiceLabel.textContent = '麦克风不可用，可以写下这段话。'
        update()
      }
    }
  }
  async function save(asCapsule) {
    if (busy || capturing || (!content.trim() && !attachments.length)) return
    if (manualMood===null) {status.textContent='选一个最贴近此刻的心情。';moodButtons[0].focus();return}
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
    persistDraft()
    try {
      const trimmed = content.trim()
      await onSave({
        ...record,
        id: noteID,
        account,
        time: record?.time ?? Date.now(),
        content: trimmed,
        media: attachments,
        mood: manualMood,
        summary: summary || summarizeText(trimmed),
        openAt,
        seen: record?.seen || false,
      }, {
        // 保存成功后由调用方在换成日记卡之前等这一下小跳。
        celebrate: () => {
          if (!alive) return
          buddy.setState('saved')
          return new Promise((resolve) => setTimeout(resolve, buddy.motionMs(450)))
        },
      })
      await discardDraft()
      if (alive) {
        content = ''
        attachments = []
        manualMood = null
        summary = ''
        sealed = false
        noteID = crypto.randomUUID()
        buddy.setMood(null)
        status.textContent = asCapsule ? '胶囊已封存' : '记录已保存'
        updateMedia()
      }
    } catch (error) {
      status.textContent = error?.message || '保存失败，草稿已保留，可重试。'
    } finally {
      busy = false
      if (alive) update()
    }
  }
  function onVisibility() {
    if (document.hidden) {interrupt();persistDraft()}
  }
  window.addEventListener('pagehide', persistDraft)
  document.addEventListener('visibilitychange', onVisibility)
  busy = true
  update()
  const ready = draftWrites
    .then(() => draftOperation('get', key))
    .then((draft) => {
      if (!alive || !draft) return
      ;({ content, manualMood, sealed, duration, customDate, summary, noteID } =
        draft)
      if (options.startSealed) sealed = true
      attachments = draft.media || []
      buddy.setMood(manualMood)
      status.textContent = '已恢复本设备上的草稿'
    })
    .catch(() => {
      if (alive) status.textContent = '此浏览器暂时无法自动保存草稿。'
    })
    .finally(() => {
      busy = false
      if (alive) {
        updateMedia()
        update()
      }
    })
  return {
    ready,
    isRecording: () => capturing || busy,
    destroy() {
      if (!alive) return
      interrupt();window.removeEventListener('blur',interrupt)
      alive = false
      clearInterval(timer)
      persistDraft()
      window.removeEventListener('pagehide', persistDraft)
      document.removeEventListener('visibilitychange', onVisibility)
      try {
        recognition?.abort()
      } catch {}
      if (recorder?.state === 'recording') recorder.stop()
      releaseTracks()
      for (const url of mediaURLs) URL.revokeObjectURL(url)
      mediaURLs.clear()
      buddy.destroy()
    },
  }
}
