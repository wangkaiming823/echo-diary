import { inJournal, isGuestExample, moods } from './storage.js'

const endings = [
  '下次遇见这样安静的一刻，想多停一会儿吗？',
  '要是能把快乐多留一小会儿，你会选哪一刻？',
  '等你盼着的那一天来了，我还想听听后来的故事。',
  '有些日子很难写下去。你愿意写多少，我就陪你读多少。',
  '如果现在还绷着一根弦，就让这封信陪你歇一会儿。',
  '这页就写到这里吧。留一点空白，给你慢慢休息。',
]
const monthOf = date => date.getFullYear() * 12 + date.getMonth()
const stamp = time => {
  const date = new Date(time)
  return (date.getMonth() + 1) + ' 月 ' + date.getDate() + ' 日'
}

// Keep examples out of the whole archive as soon as there is any personal diary.
export function letterArchive(rows, now = new Date()) {
  const available = rows.filter(row => !row.openAt && inJournal(row) &&
    Number.isFinite(row.time) && row.time <= +now && Number.isInteger(row.mood) && moods[row.mood])
  const personal = available.filter(row => !isGuestExample(row))
  const entries = (personal.length ? personal : available).sort((a,b) => a.time - b.time)
  const months = new Set([monthOf(now)])
  for (const row of entries) months.add(monthOf(new Date(row.time)))
  return { entries, months: [...months].sort((a,b) => b-a), now, sample: !personal.length && !!entries.length }
}

// Reuse a short verbatim sentence. Do not complete a thought by guessing.
function excerpt(row) {
  const content = row.content?.trim()
  if (!content || /去世|离世|分手|自杀|自残|家暴|病危|别再提|别再问|不想再提|密码|验证码|\d{7,}|https?:|@/.test(content)) return ''
  return content.split(/(?<=[。！？!?])|\n/u).map(s => s.trim())
    .find(s => s.length >= 3 && s.length <= 42) || ''
}

export function readLetter(archive, { month = null, plus = false, memory = false } = {}) {
  const { entries, now } = archive
  const monthly = month !== null && plus && archive.months.includes(month)
  const start = monthly ? new Date(Math.floor(month/12), month%12, 1)
    : new Date(now.getFullYear(), now.getMonth(), now.getDate()-6)
  const end = monthly ? new Date(start.getFullYear(), start.getMonth()+1, 1) : null
  const records = entries.filter(row => row.time >= +start && (!end || row.time < +end))
  const range = monthly ? start.getFullYear() + ' 年 ' + (start.getMonth()+1) + ' 月'
    : stamp(start) + ' — ' + stamp(now)
  if (!records.length) return { range, monthly, count:0, lines:[], sources:[] }

  const days = new Set(records.map(row => new Date(row.time).toDateString()))
  const last = records.at(-1)
  const first = records[0]
  const period = monthly ? (start.getMonth()+1) + ' 月' : '这七天'
  const lines = [days.size === 1
    ? '我收到了你在 ' + stamp(first.time) + ' 留下的 ' + records.length + ' 条日记。'
    : period + '，你在 ' + days.size + ' 个日子里写下了 ' + records.length + ' 条日记。']
  const sources = [last]
  const picked = memory && records.reverse().find(row => excerpt(row))
  const quote = picked ? excerpt(picked) : ''
  if (picked) {
    // Link two entries only when both mention the very same activity.
    const themes = quote.match(/跑步|散步|看书|读书|画画|做饭|爬山|出差|面试|排练|摄影|游泳|练琴|写作|羽毛球|旅行|露营/g) || []
    const firstQuote = excerpt(first)
    const theme = themes.find(word => firstQuote.includes(word))
    if (theme && stamp(first.time) !== stamp(picked.time)) {
      lines.push(stamp(first.time) + '，你提到过「' + theme + '」。到了 ' + stamp(picked.time) + '，它又出现在你的日记里。')
    } else {
      lines.push(days.size === 1 ? '想把这句话念给你听。' : stamp(picked.time) + '，你写下了这句话。')
    }
    if (picked !== last) sources.unshift(picked)
  } else if (first.mood !== last.mood) {
    lines.push('第一条写下了「' + moods[first.mood] + '」，最后一条是「' + moods[last.mood] + '」。两种心情，都留在这里了。')
  } else {
    lines.push('我把最后一条日记里的「' + moods[last.mood] + '」盖在了信角。')
  }
  if (sources[0] !== first) sources.unshift(first)
  return {
    range, monthly, count:records.length, mood:last.mood, lines, quote, ending:endings[last.mood],
    sources:sources.map(row => {
      const date = stamp(row.time)
      const sameDay = sources.some(other => other !== row && stamp(other.time) === date)
      const clock = sameDay ? ' ' + new Date(row.time).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}) : ''
      return { id:row.id, date:date+clock, mood:row.mood }
    }),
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
  mark.setAttribute('aria-hidden','true')
  mark.innerHTML = `<svg viewBox="0 0 54 36" fill="none">
    <circle cx="37" cy="11" r="8" fill="#ffc65e"/>
    <path d="M12 29a8 8 0 0 1 0-16 11 11 0 0 1 21 1 8 8 0 1 1 2 15Z" fill="#fffef6"/>
    <path d="M18 18v1m9-1v1m-7 3q2.5 3 5 0" stroke="#4b6258" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M33 25q5-3 10 0t10 0m-20 4q5-3 10 0t10 0m-20 4q5-3 10 0t10 0" stroke="#736448" opacity=".54"/>
  </svg>`
  mark.append(node('span','',moods[mood]))
  return mark
}

export function mountLetters(root, { rows, plus, onPlus, onDetail, memory, monthly:startMonthly=false }) {
  const archive = letterArchive(rows)
  const box = node('section','lt-box')
  const tabs = node('div','lt-tabs')
  const weekly = button('近 7 天', () => render(null))
  const monthly = button(plus ? '每月来信' : '每月来信 · Plus', () => {
    if (plus) render(archive.months[0])
    else onPlus()
  })
  tabs.append(weekly, monthly)
  const content = node('div','lt-content')
  content.setAttribute('aria-live','polite')
  box.append(tabs,content)
  root.replaceChildren(box)

  function render(month) {
    const letter = readLetter(archive, { month, plus, memory })
    weekly.setAttribute('aria-pressed',String(!letter.monthly))
    monthly.setAttribute('aria-pressed',String(letter.monthly))
    content.replaceChildren()
    const range = node('div','lt-range')
    const label = node('span','',letter.range)
    if (letter.monthly) {
      const i = archive.months.indexOf(month)
      for (const step of [1,-1]) {
        const target = archive.months[i+step]
        const jump = button(step > 0 ? '‹' : '›', () => render(target))
        jump.setAttribute('aria-label',step > 0 ? '上一封月信' : '下一封月信')
        jump.disabled = target === undefined
        range.append(jump)
      }
      range.firstChild.after(label)
    } else range.append(label)
    const paper = node('article','lt-paper')
    content.append(range,paper)
    if (!letter.count) {
      paper.append(node('h3','','给未来的你'),
        node('p','','这里还没有这个时段的日记。写下一个瞬间，小云朵就能给你回信了。'))
      return
    }
    const top = node('header','lt-heading')
    top.append(node('h3','','写给你'),postage(letter.mood))
    paper.append(top, ...letter.lines.map(line => node('p','',line)))
    if (letter.quote) paper.append(node('blockquote','',letter.quote))
    paper.append(node('p','',letter.ending), node('footer','','小云朵'))
    const links = node('div','lt-sources')
    links.append(node('small','',archive.sample ? '回看示例日记' : '回看原日记'))
    for (const item of letter.sources) {
      const source = archive.entries.find(row => row.id === item.id)
      const link = button(item.date + ' ›',() => onDetail(source))
      link.setAttribute('aria-label',item.date + ' ' + moods[item.mood] + '的日记')
      links.append(link)
    }
    content.append(links)
  }
  render(startMonthly && plus ? archive.months[0] : null)
}
