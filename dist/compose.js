const MOODS = ['平静', '开心', '期待', '难过', '紧张', '疲惫']
const TOY_POSES = [0, 1, 2, 5, 4, 7]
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

function monitorInputVolume(stream, meter) {
  let context, source, interval
  const dispose = () => {
    clearInterval(interval)
    source?.disconnect()
    if (context && context.state !== 'closed') context.close().catch(() => {})
    meter.hidden = true
    meter.value = 0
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
    mode = 'today',
    record,
    onSave,
    onDelete,
    onCancel,
    transcribe,
    smartSummary,
  } = options
  const home = mode === 'today'
  const key = JSON.stringify([account, record?.id || 'new'])
  let content = record?.content || ''
  let attachments = [...(record?.media || [])]
  let manualMood = Number.isInteger(record?.mood) ? record.mood : null
  let summary = record?.summary || ''
  let sealed = false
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
  let duration = '7'
  let customDate = ''
  let noteID = record?.id || crypto.randomUUID()
  const mediaURLs = new Set()
  const shell = node(
    'section',
    'echo-composer' + (home ? ' today-compose' : ' full-compose'),
  )
  const character = node('div', 'echo-plush')
  character.setAttribute('role', 'img')
  const intro = node('div', 'compose-intro')
  intro.append(character)
  const mic = makeButton('compose-mic', '', () =>
    capturing ? stopRecording() : startRecording(),
  )
  const micIcon = node('span', 'mic-glyph')
  micIcon.setAttribute('aria-hidden', 'true')
  mic.append(micIcon)
  const voiceLabel = node('p', 'voice-label', '点一下，说说今天')
  const voice = node('div', 'voice-controls')
  const meter = node('meter', 'compose-level')
  meter.setAttribute('aria-label', '麦克风输入音量')
  meter.min = 0
  meter.max = 1
  meter.value = 0
  meter.hidden = true
  voice.append(mic, voiceLabel, meter)
  const words = node('textarea', 'compose-words')
  words.placeholder = home
    ? '说的话会出现在这里，也可以打字…'
    : '此刻，发生了什么？'
  words.setAttribute('aria-label', '日记正文')
  const uploadLabel = node('label', 'attachment-label', '＋ 图片、视频或音频')
  const upload = node('input', 'attachment-input')
  upload.type = 'file'
  upload.multiple = true
  upload.accept = 'image/*,video/*,audio/*'
  uploadLabel.append(upload)
  const mediaList = node('div', 'compose-media')
  const review = node('div', 'compose-review')
  const moodLabel = node('label', 'compose-mood', '此刻的心情')
  const moodPicker = node('select', '')
  moodPicker.add(new Option('自动识别', 'auto'))
  MOODS.forEach((mood, i) => moodPicker.add(new Option(mood, String(i))))
  moodLabel.append(moodPicker)
  const delay = node('select', '')
  for (const [id, label] of [
    ['1', '明天'],
    ['7', '7 天后'],
    ['30', '30 天后'],
    ['custom', '指定时间'],
    ['test', '15 秒后（体验）'],
  ])
    delay.add(new Option(label, id))
  const delayLabel = node('label', 'capsule-delay', '打开时间')
  const customInput = node('input', 'custom-due')
  customInput.type = 'datetime-local'
  customInput.setAttribute('aria-label', '指定打开时间')
  delayLabel.append(delay, customInput)
  const saveButton = makeButton(
    'compose-save',
    record ? '保存修改' : '立即记录',
    () => save(false),
  )
  const sealButton = makeButton('compose-seal', '封存胶囊', () => {
    if (sealed) return save(true)
    sealed = true
    touch()
    update()
    delay.focus()
  })
  const cancelSeal = makeButton('compose-link', '取消封存', () => {
    sealed = false
    touch()
    update()
  })
  const actions = node('div', 'compose-actions')
  actions.append(saveButton, sealButton, cancelSeal)
  review.append(moodLabel, delayLabel, actions)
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
  if (home) shell.append(intro, voice, words)
  else shell.append(words, uploadLabel, voice)
  shell.append(mediaList, review, extra, status)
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
    const activeMood = manualMood ?? analyzeMood(content)
    const pose = TOY_POSES[activeMood]
    character.style.backgroundPosition = `${((pose % 4) * 100) / 3}% ${Math.floor(pose / 4) * 100}%`
    character.setAttribute('aria-label', `芽芽兔，${MOODS[activeMood]}`)
    moodPicker.options[0].text = `自动 · ${MOODS[analyzeMood(content)]}`
    moodPicker.value = manualMood === null ? 'auto' : String(manualMood)
    words.value = content
    words.readOnly = busy || capturing
    const hasContent = Boolean(content.trim() || attachments.length)
    mic.disabled = busy
    mic.classList.toggle('listening', capturing)
    mic.setAttribute('aria-label', capturing ? '结束录音' : '开始录音')
    mic.setAttribute('aria-pressed', String(capturing))
    upload.disabled = busy || capturing
    review.hidden = !hasContent || capturing
    saveButton.hidden = sealed
    sealButton.hidden = Boolean(record)
    cancelSeal.hidden = !sealed
    sealButton.textContent = sealed ? '确认封存' : '封存胶囊'
    delayLabel.hidden = !sealed
    customInput.hidden = duration !== 'custom'
    delay.value = duration
    customInput.value = customDate
    for (const e of [
      saveButton,
      sealButton,
      cancelSeal,
      delay,
      customInput,
      moodPicker,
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
  moodPicker.onchange = () => {
    manualMood = moodPicker.value === 'auto' ? null : Number(moodPicker.value)
    touch()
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
    voiceLabel.textContent = `${recordingStatus} · ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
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
      if (!alive) {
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
        if (chunks.length)
          attachments = [
            ...attachments,
            { name: '我的录音', type, blob: new Blob(chunks, { type }) },
          ]
        if (!alive) return
        voiceLabel.textContent = chunks.length
          ? '录音已保留，再点可继续录'
          : '未取得录音，请重试'
        touch()
        updateMedia()
        update()
      }
      instance.onerror = () => {
        if (alive) status.textContent = '录音中断，请检查麦克风后重试。'
      }
      instance.start(500)
      stopMeter = monitorInputVolume(stream, meter)
      startedAt = Date.now()
      capturing = true
      busy = false
      recordingStatus = '录音中，再点结束'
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
            if (!alive || recognition !== speech) return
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
        voiceLabel.textContent = '无法开启麦克风，可以打字或在＋页上传音频'
        update()
      }
    }
  }
  async function save(asCapsule) {
    if (busy || capturing || (!content.trim() && !attachments.length)) return
    let openAt = record?.openAt || 0
    if (asCapsule) {
      openAt =
        duration === 'custom'
          ? new Date(customDate).getTime()
          : Date.now() +
            (duration === 'test' ? 15000 : Number(duration) * 86400000)
      if (!Number.isFinite(openAt) || openAt <= Date.now()) {
        status.textContent = '请选择未来的打开时间'
        return
      }
    }
    busy = true
    update()
    status.textContent = '正在保存…'
    persistDraft()
    try {
      const trimmed = content.trim()
      let caption = summary || summarizeText(trimmed)
      if (smartSummary && trimmed && !summary) {
        try {
          caption = (await smartSummary(trimmed))?.trim() || caption
        } catch {
          /* Local caption is available offline. */
        }
      }
      await onSave({
        ...record,
        id: noteID,
        account,
        time: record?.time ?? Date.now(),
        content: trimmed,
        media: attachments,
        mood: manualMood ?? analyzeMood(trimmed),
        summary: caption,
        openAt,
        seen: record?.seen || false,
      })
      await discardDraft()
      if (alive) {
        content = ''
        attachments = []
        manualMood = null
        summary = ''
        sealed = false
        noteID = crypto.randomUUID()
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
    if (document.hidden) persistDraft()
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
      attachments = draft.media || []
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
    },
  }
}
