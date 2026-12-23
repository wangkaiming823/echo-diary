import { inJournal, isGuestExample, moods } from './storage.js'

const endings = [
  '愿你还能遇见一些不必赶时间的片刻。',
  '哪天想再读一遍，这份开心一直在这里。',
  '等有了下文，再来告诉我吧。',
  '不用急着把心情整理好。写到这里也很好。',
  '不用马上给出答案，慢慢来就好。',
  '要是现在想歇一歇，信就读到这里吧。',
]
const monthOf = date => date.getFullYear() * 12 + date.getMonth()
const stamp = date => (date.getMonth() + 1) + '月' + date.getDate() + '日'
const dayOf = date => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000
const shift = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)

// Each week ends on the same weekday as today. Count local dates, not 24-hour
// durations, so changing clocks never double-counts or loses an entry.
export function letterArchive(rows, now = new Date()) {
  const available = rows.filter(row => !row.openAt && inJournal(row) &&
    Number.isFinite(row.time) && new Date(row.time) <= now && Number.isInteger(row.mood) && moods[row.mood])
  const personal = available.filter(row => !isGuestExample(row))
  const entries = (personal.length ? personal : available).sort((a,b) => a.time - b.time)
  const months = new Set([monthOf(now)])
  const start = shift(now,-6)
  const weeks = new Set([+start])
  const today = dayOf(now)
  for (const row of entries) {
    const date = new Date(row.time)
    months.add(monthOf(date))
    weeks.add(+shift(start, -7 * Math.floor((today - dayOf(date)) / 7)))
  }
  return {
    entries, now, sample: !personal.length && !!entries.length,
    months: [...months].sort((a,b) => b-a), weeks: [...weeks].sort((a,b) => b-a),
  }
}

function weekLabel(start, now) {
  const end = shift(start,6)
  const crossYear = start.getFullYear() !== end.getFullYear()
  if (!crossYear && start.getFullYear() === now.getFullYear()) return stamp(start) + ' — ' + stamp(end)
  const calendar = date => date.getFullYear() + '.' + (date.getMonth()+1) + '.' + date.getDate()
  return calendar(start) + ' — ' + calendar(end)
}

const sensitive = /去世|过世|葬礼|离世|分手|离婚|绝交|自杀|自残|家暴|虐待|性侵|病危|癌症|别再提|别再问|不想再提|密码|验证码|身份证|手机号|银行卡|\d{7,}|https?:|@/iu
const quickStamp = /^此刻的心情是(?:平静|开心|期待|难过|紧张|疲惫)。?$/u
const topics = /跑步|散步|看书|读书|画画|做饭|爬山|出差|面试|排练|摄影|游泳|练琴|写作|羽毛球|旅行|露营|烘焙|骑车|陶艺|演出|咖啡|公园|书店|音乐会|夜跑|搬家|小提琴|遛狗/gu

// Keep quotes verbatim. Prefer two mentions of the same literal activity on
// separate dates, wherever in the period they occur, over guessing a story.
function pickExcerpt(records) {
  let latest, recurring
  const mentions = new Map()
  for (const row of records) {
    const content = typeof row.content === 'string' && row.content.trim()
    if (!content || quickStamp.test(content) || sensitive.test(content)) continue
    const sentence = content.split(/(?<=[。！？!?])|\n/u).map(s => s.trim())
      .find(s => s.length >= 3 && s.length <= 42 && !quickStamp.test(s))
    if (!sentence) continue
    latest = { row, sentence }
    for (const name of sentence.match(topics) || []) {
      const previous = mentions.get(name)
      if (!previous) mentions.set(name,row)
      else if (dayOf(new Date(previous.time)) !== dayOf(new Date(row.time))) {
        recurring = { ...latest, previous, name }
        break
      }
    }
  }
  return recurring || latest
}

function sourceLabel(row, sources) {
  const date = new Date(row.time)
  const sameDay = sources.some(other => other !== row && dayOf(new Date(other.time)) === dayOf(date))
  const clock = sameDay ? ' ' + date.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false}) : ''
  return { id:row.id, date:stamp(date)+clock, mood:row.mood }
}

export function readLetter(archive, { month = null, week = null, memory = false } = {}) {
  const { entries, now } = archive
  const monthly = archive.months.includes(month)
  const start = monthly ? new Date(Math.floor(month/12), month%12, 1)
    : new Date(archive.weeks.includes(week) ? week : archive.weeks[0])
  const end = monthly ? new Date(start.getFullYear(), start.getMonth()+1, 1) : shift(start,7)
  const records = entries.filter(row => row.time >= +start && row.time < +end)
  const range = monthly ? start.getFullYear() + ' 年 ' + (start.getMonth()+1) + ' 月' : weekLabel(start, now)
  if (!records.length)
    return { range, monthly, count:0, lines:[], sources:[], prompt:'今天，有哪个小小的瞬间想记下来？' }

  const days = new Set(records.map(row => dayOf(new Date(row.time))))
  const first = records[0], last = records.at(-1)
  const when = row => stamp(new Date(row.time))
  const period = monthly ? (start.getMonth()+1) + ' 月' : '这七天'
  const lines = [days.size === 1
    ? when(first) + '，你留下了 ' + records.length + ' 个瞬间。'
    : period + '，你在 ' + days.size + ' 天里记下了 ' + records.length + ' 个瞬间。']
  const picked = memory && pickExcerpt(records)
  const subject = picked ? picked.row : last
  const sources = new Set([subject])
  if (picked) {
    const {row, previous, name} = picked
    if (previous) {
      sources.add(previous)
      lines.push(when(previous) + '，你提到过「' + name + '」。' + when(row) + '，你又写到了它。')
    } else {
      sources.add(first)
      lines.push(days.size === 1 ? '想把这句话念给你听。' : '还记得 ' + when(row) + ' 写的这句话吗？')
    }
  } else {
    sources.add(first)
    const variety = new Set(records.map(row => row.mood)).size
    if (variety === 1) {
      lines.push(records.length === 1 ? '那一刻，你选了「' + moods[last.mood] + '」。' :
        '每一枚印章都是「' + moods[last.mood] + '」，我把最后一枚贴在了信角。')
    } else if (first.mood !== last.mood) {
      lines.push('最早的一条是「' + moods[first.mood] + '」，最近的一条是「' + moods[last.mood] + '」。')
    } else {
      lines.push('你留下了 ' + variety + ' 种心情。最近的一枚印章是「' + moods[last.mood] + '」。')
    }
  }
  const ordered = records.filter(row => sources.has(row))
  // The reply becomes a new diary, so never carry a private sentence into its prompt.
  const prompt = archive.sample ? '如果写封信给今天的自己，你想说什么？'
    : '读完 ' + range + ' 的来信，想对那时的自己说些什么？'
  return {
    range, monthly, count:records.length, mood:subject.mood, lines, quote:picked?.sentence || '',
    ending:endings[subject.mood], sources:ordered.map(row => sourceLabel(row,ordered)), prompt,
  }
}

function node(tag, cls, value) {
  const element = document.createElement(tag)
  element.className = cls
  if (value !== undefined) element.textContent = value
  return element
}

function button(label, run, cls='') {
  const element = node('button', cls, label)
  element.type = 'button'
  element.onclick = run
  return element
}

function postage(mood) {
  const mark = node('div', 'lt-stamp')
  mark.dataset.mood = mood
  const mouths = ['M20 22q2.5 2 5 0','M19 21q3.5 6 7 0Z','M21 23a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0','M20 23q2.5-2 5 0','M20 23q1.25-2 2.5 0t2.5 0','M21 22h3']
  mark.setAttribute('aria-label','那一刻的心情是' + moods[mood])
  mark.setAttribute('role','img')
  mark.innerHTML = `<svg viewBox="0 0 54 36" fill="none">
    <circle cx="37" cy="11" r="8" fill="#ffc65e"/>
    <path d="M12 29a8 8 0 0 1 0-16 11 11 0 0 1 21 1 8 8 0 1 1 2 15Z" fill="#fffef6"/>
    <path d="M18 18v1m9-1v1 ${mouths[mood]}" stroke="#4b6258" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M33 25q5-3 10 0t10 0m-20 4q5-3 10 0t10 0m-20 4q5-3 10 0t10 0" stroke="#736448" opacity=".54"/>
  </svg>`
  mark.append(node('span','',moods[mood]))
  return mark
}

export function mountLetters(root, { rows, onDetail, onReply, memory, monthly = false, period }) {
  const archive = letterArchive(rows)
  const box = node('section','lt-box')
  const tabs = node('div','lt-tabs')
  tabs.setAttribute('role','group')
  tabs.setAttribute('aria-label','来信周期')
  const weeklyTab = button('每周来信', () => render(false))
  const monthlyTab = button('每月来信', () => render(true))
  tabs.append(weeklyTab, monthlyTab)
  const range = node('div','lt-range')
  const older = button('‹', () => move(1))
  const label = node('span','')
  label.setAttribute('aria-live','polite')
  const newer = button('›', () => move(-1))
  range.append(older, label, newer)
  const content = node('div','lt-content')
  box.append(tabs,range,content)
  root.replaceChildren(box)

  let month = archive.months.includes(period?.month) ? period.month : archive.months[0]
  let week = archive.weeks.includes(period?.week) ? period.week : archive.weeks[0]
  function move(step) {
    const choices = monthly ? archive.months : archive.weeks
    const target = choices[choices.indexOf(monthly ? month : week) + step]
    if (target === undefined) return
    if (monthly) month = target
    else week = target
    render(monthly)
  }

  function render(showMonth) {
    monthly = showMonth
    const selection = monthly ? {month} : {week}
    const letter = readLetter(archive, {...selection, memory})
    weeklyTab.setAttribute('aria-pressed',String(!monthly))
    monthlyTab.setAttribute('aria-pressed',String(monthly))
    const periods = monthly ? archive.months : archive.weeks
    const index = periods.indexOf(monthly ? month : week)
    older.disabled = index === periods.length - 1
    newer.disabled = index === 0
    older.setAttribute('aria-label',monthly ? '上一封月信' : '上一封周信')
    newer.setAttribute('aria-label',monthly ? '下一封月信' : '下一封周信')
    label.textContent = letter.range
    const paper = node('article','lt-paper')
    content.replaceChildren(paper)
    if (!letter.count) {
      paper.append(node('h3','','写给你'), node('p','',
        '这段日子还没有日记。' + (older.disabled ? '先记下一种心情，我就能给你写信了。' : '往前翻翻，看看上次写给你的信吧。')))
    } else {
      const top = node('header','lt-heading')
      top.append(node('h3','', archive.sample ? '写给你 · 示例' : '写给你'),postage(letter.mood))
      paper.append(top, ...letter.lines.map(line => node('p','',line)))
      if (letter.quote) paper.append(node('blockquote','',letter.quote))
      paper.append(node('p','',letter.ending))
    }
    paper.append(node('footer','','小云朵'))
    if (onDetail && letter.sources.length) {
      const links = node('div','lt-sources')
      links.append(node('small','',archive.sample ? '示例日记' : '回看原文'))
      for (const item of letter.sources) {
        const source = archive.entries.find(row => row.id === item.id)
        const compact = item.date.replace(/^(\d+)月(\d+)日/u, '$1/$2')
        const link = button(compact + ' ›',() => onDetail(source, selection))
        link.setAttribute('aria-label',item.date + ' ' + moods[item.mood] + '的日记')
        links.append(link)
      }
      content.append(links)
    }
    if (onReply) content.append(button(letter.count ? '给自己写回信' : '记下今天',
      () => onReply(letter.prompt),'lt-reply'))
  }
  render(period ? archive.months.includes(period.month) : monthly)
}
