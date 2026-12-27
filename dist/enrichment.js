const fieldLabels = ['记下的事', '当时的感受', '接下来的打算']
const emotion = /开心|高兴|快乐|幸福|惊喜|期待|难过|伤心|失落|紧张|焦虑|担心|累|疲惫|委屈|害怕|放松|安心|平静/u
const moodQualifiers = /今天|昨天|现在|当时|此刻|一下子|我的心情|我|心里|心情|真的|觉得|感觉|其实|有点儿?|还是|一点儿?[也都]?|根本|并|没[有能]?|不是|不|太|那么|很|挺|特别|非常|好/gu
const intention = /^(?:我|我们)?(?:打算|计划|准备明天|接下来|明天(?:要|想|打算|准备)|下次(?:要|想|打算))/u
const negatedPrefix = /(?:不|没|没有|未|并非|毫无|\bnot\s+)(?:是|太|那么|怎么|觉得|感觉|会|再|很|特别|really\s+)*$/iu

function feelingClause(clause, whole = false) {
  const match = emotion.exec(clause.slice(0, 48))
  if (!match || clause.slice(0, match.index).replace(moodQualifiers, '').trim()) return false
  return !whole || /^[了呀啊吧。！？!?；;\s]*$/u.test(clause.slice(match.index + match[0].length))
}

// Keep literal clauses, including their polarity, when the model is unavailable.
export function extractedFields(content) {
  const groups = new Map(fieldLabels.map(label => [label, []]))
  const sentences = content.match(/[^。！？!?；;\n]+[。！？!?；;]?/gu) || []
  for (const sentence of sentences) {
    const clauses = []
    // Preserve punctuation without requiring lookbehind in older iOS WebViews.
    const pieces = sentence.replace(/[，,]/gu,'$&\n')
      .split(/\n|(?=接下来|明天打算|我打算|我觉得|我感觉|心里觉得)/u).filter(Boolean)
    for (const piece of pieces) {
      // Keep the complement of a negation together: 不是我打算休息。
      if (clauses.length && negatedPrefix.test(clauses.at(-1).slice(-40))) clauses[clauses.length - 1] += piece
      else clauses.push(piece)
    }
    for (const part of clauses) {
      const clause = part.trim().replace(/[，,]$/u, '')
      if (!clause) continue
      let label = fieldLabels[0]
      if (intention.test(clause)) label = fieldLabels[2]
      else if (feelingClause(clause) || /^(?:我(?:真的|有点|很|挺)?(?:觉得|感觉)|心里|感觉)/u.test(clause)) label = fieldLabels[1]
      groups.get(label).push(clause)
    }
  }
  return [...groups].filter(([, quotes]) => quotes.length)
}

const aliases = [
  ['跑步', /跑步|夜跑|晨跑|慢跑|长跑|跑(?:完|了)?\s*[零一二两三四五六七八九十百千万\d.]+\s*(?:公里|千米|km)|\b(?:running|jogging)\b/iu],
  ['答辩', /(?:论文|毕业|开题)?答辩/u],
  ['摄影', /摄影|拍照/u],
  ['爬山', /爬山|登山/u],
  ['小猫', /猫咪|小猫|橘猫|猫猫|流浪猫/u],
  ['日落', /日落|夕阳|晚霞/u],
]
const keywords = '项目 同事 开会 汇报 面试 上班 方案 复习 论文 考试 课程 读书 学校 朋友 家人 爸爸 妈妈 同学 聚会 伴侣 攀岩 剑道 散步 健身 游泳 训练 做饭 咖啡 早餐 午餐 晚餐 烘焙 蛋糕 画画 写作 练琴 音乐 写歌 旅行 公园 海边 露营 烤红薯 烤地瓜 面包 奶茶 火锅 饺子 小狗 骑车 单车 看展 音乐会 书店 电影院 鲜花 下雨 外婆 外公 爷爷 奶奶'.split(' ')
const broadThemes = new Set('工作 生活 学习 关系 运动 创作 出行 日常 日常生活 情绪 心情 事情 记录 其他 work life mood feelings daily other'.split(' '))
const commonWords = new Set(('今天 昨天 明天 时候 自己 一个 下班 买到 最后 上次 那一 这段 时候 后来 想到 那时 记得 今天下午 那种 一下 一点 事情 感觉 觉得 真的 特别 非常 有点 还是 但是 因为 所以 然后 终于 可以 现在 这次 最近 我们 他们 大家 已经 好像 开心 平静 难过 紧张 疲惫 期待 高兴 喜欢 不过 一起 第一次 开始 结束 之后 之前 上午 下午 晚上 早上 打算 准备 希望 其实 这样 那个 这个 还有 有些 知道 看到 听到 让我 也是 起来 出去 一直 一件 可能 好多 ' +
  '也不 都不 没有 一点儿 根本 不是 今天晚上 心里 心情 觉得 那么 这么 真的 比较 心中 一点点 一些 一种 到了 一样 因此 的确 只是 给了 做了 又是 虽然 已有 更加 本来 本年度 收到 正在 要去 想去 打了 练了 练习 有了 ' +
  'an and are as at be been but by did do for from got had has have he her here him his how in is it its me my of on or our she so some that the their them then there they this to was we were when which who will with you your felt feel happy sad today yesterday tomorrow practiced practice').split(' '))
const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh-CN', {granularity: 'word'}) : null

function canonicalTheme(value) {
  if (typeof value !== 'string') return ''
  const theme = value.trim().normalize('NFKC')
  if (!theme || [...theme].length > 32 || /[\r\n]/u.test(theme) ||
      !/[\p{L}\p{N}]/u.test(theme) || broadThemes.has(theme.toLowerCase())) return ''
  return aliases.find(([, pattern]) => theme.match(pattern)?.[0] === theme)?.[0] ?? theme
}

export function localThemes(content) {
  const matches = []
  for (const [theme, pattern] of aliases) {
    const match = pattern.exec(content)
    if (match) matches.push({theme, index: match.index})
  }
  for (const theme of keywords) {
    const index = content.indexOf(theme)
    if (index >= 0) matches.push({theme, index})
  }
  if (matches.length) return matches.sort((a, b) => a.index - b.index).slice(0, 3).map(item => item.theme)
  // For a topic outside the dictionary (e.g. 小提琴), reuse the journal's word segmentation.
  const terms = new Set()
  if (segmenter) {
    for (const {segment, isWordLike} of segmenter.segment(content.toLowerCase())) {
      if (!isWordLike || segment.length < 2 || !/\p{L}/u.test(segment) ||
          commonWords.has(segment) || feelingClause(segment) || negatedPrefix.test(segment)) continue
      const term = canonicalTheme(segment)
      if (term) terms.add(term)
      if (terms.size === 3) break
    }
  }
  return [...terms]
}

// A literal substring can still reverse meaning, e.g. extracting 开心 from 不开心.
function quoteIndex(content, quote, from = 0) {
  let index = content.indexOf(quote, from)
  while (index >= 0 && negatedPrefix.test(content.slice(Math.max(0, index - 40), index))) {
    index = content.indexOf(quote, index + 1)
  }
  return index
}

export function normalizeTitle(content, value) {
  if (typeof content !== 'string' || typeof value !== 'string') return ''
  const title = value.trim()
  if (!title || [...title].length > 15 || /[\r\n]/u.test(title) ||
      quoteIndex(content, title) < 0) return ''
  return title
}

export function localTitle(content) {
  const first = content.trim().split(/[。！？!?；;\n]/u).find(part => part.trim()) || content.trim()
  // Prefer one complete thought over a fragment of the next clause. Keep the
  // original wording, including negation. Do not turn feelings into events.
  if ([...first.trim()].length > 15) {
    const parts = first.split(/[，,]/u).map(s => s.trim())
    const candidates = parts.filter(part => [...part].length >= 4 && normalizeTitle(first, part))
    const event = candidates.find(part => !feelingClause(part, true)
      && !/^(?:但|却|也|虽然|不过|因为|所以|然后|其实|今天$)/u.test(part))
    if (event || candidates.length) return event || candidates[0]
  }
  return [...first.trim()].slice(0, 15).join('')
}

export function localEnrichment(content) {
  return {fields: extractedFields(content), themes: localThemes(content), summary: localTitle(content)}
}

export function normalizeMetadata(content, fields, themes) {
  if (typeof content !== 'string') return null
  const result = {}
  if (fields !== undefined) {
    if (!Array.isArray(fields) || fields.length > fieldLabels.length) return null
    const groups = new Map()
    let length = 0
    for (const group of fields) {
      if (!Array.isArray(group) || group.length !== 2) return null
      const [label, quotes] = group
      if (!fieldLabels.includes(label) || groups.has(label) || !Array.isArray(quotes)) return null
      const lines = []
      let from = 0
      for (const value of quotes) {
        if (typeof value !== 'string' || !value.trim()) return null
        const quote = value.trim()
        length += quote.length
        if (length > content.length) return null
        const index = quoteIndex(content, quote, from)
        if (index < 0) return null
        from = index + quote.length
        lines.push(quote)
      }
      groups.set(label, lines)
    }
    result.fields = fieldLabels.filter(label => groups.get(label)?.length).map(label => [label, groups.get(label)])
  }
  if (themes !== undefined) {
    if (!Array.isArray(themes) || themes.length > 3) return null
    const normalized = themes.map(canonicalTheme)
    if (normalized.includes('')) return null
    result.themes = [...new Set(normalized)]
  }
  return result
}

export function normalizeEnrichment(content, raw) {
  if (!raw || !Array.isArray(raw.fields) || !Array.isArray(raw.themes)) return null
  const metadata = normalizeMetadata(content, raw.fields, raw.themes)
  const summary = normalizeTitle(content, raw.summary)
  if (!summary || !metadata?.fields.length || !metadata.themes.length) return null
  for (const [label, lines] of metadata.fields) {
    if (label !== fieldLabels[1] && lines.some(line => feelingClause(line, true))) return null
  }
  return {...metadata, summary}
}

export function mergeRecordPatch(current, patch) {
  if (patch.content !== undefined && patch.content !== current.content) {
    const { fields, themes, summary, ...base } = current
    return { ...base, ...patch }
  }
  return { ...current, ...patch }
}

export function sameEnrichmentSource(current, source) {
  return !!current && !!source && current.time === source.time && current.content === source.content &&
    (current.summary || '') === (source.summary || '')
}
