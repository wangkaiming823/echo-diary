// Availability is checked for the actual input/output language, before any model is created.
const names = { zh: '中文', en: '英文' }

function summaryOptions(language) {
  return {
    type: 'headline',
    length: 'short',
    format: 'plain-text',
    expectedInputLanguages: [language],
    outputLanguage: language,
  }
}

export async function modelStatus(language) {
  if (!globalThis.Summarizer || !Object.hasOwn(names, language))
    return 'unavailable'
  try {
    return await globalThis.Summarizer.availability(summaryOptions(language))
  } catch {
    return 'unavailable'
  }
}

export async function summarizeOnDevice(content, language, requestSignal) {
  const input = content.trim()
  if (input.length < 12 || !Object.hasOwn(names, language)) return ''
  if ((language === 'zh') !== /\p{Script=Han}/u.test(input)) return ''
  if ((await modelStatus(language)) !== 'available') return ''
  let session
  try {
    const signal = requestSignal || AbortSignal.timeout(12000)
    session = await globalThis.Summarizer.create({
      ...summaryOptions(language),
      signal,
    })
    const result = await session.summarize(input, { signal })
    return result.trim().slice(0, 120)
  } catch {
    return ''
  } finally {
    session?.destroy()
  }
}

export function localAISetting(settings, prefs, savePrefs) {
  const box = document.createElement('div')
  const control = document.createElement('button')
  const message = document.createElement('p')
  const pending = new AbortController()
  control.type = 'button'
  control.hidden = true
  message.setAttribute('role', 'status')
  box.append(control, message)
  settings.append(box)
  let enabled = prefs.localAiLanguage || ''
  let language
  let availability
  const preferred = prefs.lang === 'en' ? ['en', 'zh'] : ['zh', 'en']

  function render() {
    if (enabled) {
      control.textContent = '关闭本机 AI 摘要'
      message.textContent =
        availability === 'available'
          ? names[enabled] + '日记可在这台设备生成标题。'
          : '本机模型当前不可用，日记将使用本地摘句。'
    } else {
      const title = names[language] + '日记 AI 摘要'
      control.textContent =
        availability === 'available'
          ? '启用本机' + title
          : '下载模型并启用' + title
      message.textContent =
        availability === 'available'
          ? '日记文字在本机处理。'
          : '浏览器需要联网下载模型，可能占用较多空间。日记文字在本机处理。'
    }
    control.hidden = false
  }

  async function detect() {
    if (enabled && !Object.hasOwn(names, enabled)) enabled = ''
    const languages = enabled ? [enabled] : preferred
    const states = await Promise.all(languages.map(modelStatus))
    if (pending.signal.aborted) return
    const index = states.findIndex((s) =>
      ['available', 'downloadable', 'downloading'].includes(s),
    )
    if (index < 0 && !enabled) {
      box.remove()
      return
    }
    language = languages[Math.max(0, index)]
    availability = states[Math.max(0, index)]
    render()
  }

  control.onclick = async () => {
    control.disabled = true
    let session
    try {
      if (enabled) {
        await savePrefs({ localAiLanguage: '' })
        enabled = ''
        await detect()
      } else {
        message.textContent =
          availability === 'available'
            ? '正在准备本机模型…'
            : '正在准备下载，请保持此页面打开…'
        // A direct click supplies activation for Chrome to start a model download.
        session = await globalThis.Summarizer.create({
          ...summaryOptions(language),
          signal: pending.signal,
          monitor(monitor) {
            monitor.addEventListener('downloadprogress', (e) => {
              if (!pending.signal.aborted)
                message.textContent =
                  '本机模型下载 ' + Math.round(100 * e.loaded) + '%'
            })
          },
        })
        if (pending.signal.aborted) return
        await savePrefs({ localAiLanguage: language })
        enabled = language
        availability = 'available'
        render()
      }
    } catch {
      if (!pending.signal.aborted)
        message.textContent = '未能启用这项设置，日记仍可正常保存。'
    } finally {
      session?.destroy()
      control.disabled = false
    }
  }
  detect()
  return () => pending.abort()
}
