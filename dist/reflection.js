import qrcode from './vendor/qrcode.js'

const moods = [
  { name: '平静', face: '☺', color: '#aed6d9' },
  { name: '开心', face: '☻', color: '#f5d783' },
  { name: '期待', face: '◡', color: '#b9d6a9' },
  { name: '难过', face: '☹', color: '#b4c2e6' },
  { name: '紧张', face: '⊗', color: '#c7b5d8' },
  { name: '疲惫', face: '−', color: '#d9d1bd' },
]
const moodOf = (row) => moods[Number(row.mood)] || moods[0]
const timeOf = (row) => new Date(row.time).getTime()
const dateKey = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const shortDay = (date) => `${date.getMonth() + 1} 月 ${date.getDate()} 日`
const shiftDay = (date, count) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + count)
const monday = (date) => shiftDay(date, -((date.getDay() + 6) % 7))
const sameDay = (a, b) => dateKey(a) === dateKey(b)
const defaultOpen = (row) =>
  !row.locked && (!row.openAt || Date.now() >= row.openAt)
const sortNew = (rows) => [...rows].sort((a, b) => timeOf(b) - timeOf(a))
const summary = (row) =>
  row.summary ||
  (row.content || '')
    .trim()
    .split(/[。！？\n]/u)
    .find(Boolean)
    ?.slice(0, 52) ||
  '一份影音记录'

function el(tag, content, cls) {
  const node = document.createElement(tag)
  if (content !== undefined) node.textContent = content
  if (cls) node.className = cls
  return node
}
function action(label, fn, cls) {
  const button = el('button', label, cls)
  button.type = 'button'
  button.addEventListener('click', fn)
  return button
}
function buttonGroup(options, current, change) {
  const group = el('div', undefined, 'rf-tabs')
  for (const [key, label] of options) {
    const btn = action(label, () => change(key))
    btn.setAttribute('aria-pressed', String(current === key))
    group.append(btn)
  }
  return group
}
function modal(title) {
  const box = el('dialog', undefined, 'rf-dialog')
  const heading = el('header')
  heading.append(
    el('h2', title),
    action('关闭', () => box.close()),
  )
  box.setAttribute('aria-label', title)
  box.append(heading)
  document.body.append(box)
  box.addEventListener('close', () => box.remove(), { once: true })
  box.showModal()
  return box
}
function tabTitle(row) {
  const date = new Date(row.time),
    today = new Date()
  return sameDay(date, today)
    ? '今天'
    : sameDay(date, shiftDay(today, -1))
      ? '昨天'
      : shortDay(date)
}
function diaryButton(row, click) {
  const mood = moodOf(row),
    button = action('', click, 'rf-feedcard')
  button.style.setProperty('--mood', mood.color)
  const top = el('span', undefined, 'rf-card-top')
  top.append(
    el('span', `${mood.face}  ${mood.name}`),
    el(
      'time',
      new Date(row.time).toLocaleTimeString('zh-CN', {
        hour: '2-digit',
        minute: '2-digit',
      }),
    ),
  )
  button.append(top, el('strong', summary(row)))
  return button
}

// The same buttons and bodies stay in the field across data refreshes.
function capsuleField(container, activate) {
  let bodies = [],
    animation = 0,
    previous = 0,
    width = 0,
    height = 0
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value))
  function constrain(body) {
    const { r } = body
    if (body.x < r || body.x > width - r) body.vx *= -0.8
    if (body.y < r || body.y > height - r) body.vy *= -0.8
    body.x = clamp(body.x, r, width - r)
    body.y = clamp(body.y, r, height - r)
  }
  function resolve(a, b) {
    const dx = b.x - a.x || 0.001,
      dy = b.y - a.y,
      dist = Math.hypot(dx, dy)
    const overlap = a.r + b.r - dist - 2
    if (overlap <= 0 || (a.held && b.held)) return
    const nx = dx / dist,
      ny = dy / dist
    const share = a.held ? 0 : b.held ? 1 : 0.5
    a.x -= nx * overlap * share
    a.y -= ny * overlap * share
    b.x += nx * overlap * (1 - share)
    b.y += ny * overlap * (1 - share)
    const speed = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny
    if (speed > 0) {
      if (!a.held) {
        a.vx -= speed * nx
        a.vy -= speed * ny
      }
      if (!b.held) {
        b.vx += speed * nx
        b.vy += speed * ny
      }
    }
  }
  function layout(dt = 0, clock = 0) {
    for (const [i, b] of bodies.entries()) {
      if (!b.held && dt) {
        b.vx +=
          Math.sin(clock * 0.00045 + i * 4) * dt * 6 +
          (width / 2 - b.x) * dt * 0.08
        b.vy +=
          Math.cos(clock * 0.00035 + i * 2) * dt * 5 +
          (height * 0.64 - b.y) * dt * 0.08
        b.vx = clamp(b.vx, -70, 70) * Math.exp(-dt * 0.65)
        b.vy = clamp(b.vy, -70, 70) * Math.exp(-dt * 0.65)
        b.x += b.vx * dt
        b.y += b.vy * dt
      }
    }
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < bodies.length; i++) {
        for (let j = i + 1; j < bodies.length; j++)
          resolve(bodies[i], bodies[j])
        constrain(bodies[i])
      }
    }
    for (const b of bodies)
      b.node.style.transform = `translate(${b.x - b.r}px, ${b.y - b.r}px)`
  }
  function tick(now) {
    animation = 0
    layout(Math.min(0.035, (now - previous) / 1000), now)
    previous = now
    if (!document.hidden && !reduced.matches && bodies.length)
      animation = requestAnimationFrame(tick)
  }
  function start() {
    cancelAnimationFrame(animation)
    previous = performance.now()
    layout()
    if (!reduced.matches && !document.hidden && bodies.length)
      animation = requestAnimationFrame(tick)
  }
  function resize() {
    width = container.clientWidth
    height = container.clientHeight
    if (!width || !height) return
    const totalArea = bodies.reduce(
      (sum, b) => sum + Math.PI * b.base * b.base,
      0,
    )
    const scale = Math.min(
      1,
      Math.sqrt((width * height * 0.51) / Math.max(1, totalArea)),
    )
    for (const b of bodies) {
      b.r = Math.max(15, Math.min(width / 2, height / 2, b.base * scale))
      b.node.style.width = b.node.style.height = `${b.r * 2}px`
    }
    layout()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(container)
  document.addEventListener('visibilitychange', start)
  reduced.addEventListener('change', start)
  function make(row, i) {
    const node = el('button', undefined, 'rf-capsule')
    node.type = 'button'
    const face = el('b'),
      stamp = el('small')
    node.append(face, stamp)
    container.append(node)
    const body = {
      node,
      row,
      face,
      stamp,
      base: 40,
      r: 36,
      x: (0.13 + ((i * 0.618) % 0.73)) * (container.clientWidth || 320),
      y: (0.18 + ((i * 0.41) % 0.6)) * (container.clientHeight || 360),
      vx: 5,
      vy: 4,
      held: false,
    }
    let handle = null,
      moved = false
    node.addEventListener('pointerdown', (ev) => {
      if (handle || ev.button !== 0) return
      node.setPointerCapture(ev.pointerId)
      body.held = true
      moved = false
      handle = {
        id: ev.pointerId,
        x: ev.clientX,
        y: ev.clientY,
        bx: body.x,
        by: body.y,
      }
    })
    node.addEventListener('pointermove', (ev) => {
      if (handle?.id !== ev.pointerId) return
      const dx = ev.clientX - handle.x,
        dy = ev.clientY - handle.y
      if (Math.hypot(dx, dy) > 5) moved = true
      body.x = handle.bx + dx
      body.y = handle.by + dy
      body.vx = 0
      body.vy = 0
      layout()
    })
    node.addEventListener('lostpointercapture', () => {
      handle = null
      body.held = false
    })
    node.onclick = (ev) => {
      if (ev.detail === 0 || !moved) activate(body.row)
      moved = false
    }
    return body
  }
  return {
    update(rows, isOpen) {
      const existing = new Map(bodies.map((b) => [b.row.id, b]))
      bodies = rows.map((row, i) => {
        const b = existing.get(row.id) || make(row, i)
        existing.delete(row.id)
        b.row = row
        const length = Number(
          row.size ??
            row.length ??
            row.contentLength ??
            row.content?.length ??
            20,
        )
        const mood = moodOf(row)
        b.base =
          34 +
          Math.min(20, Math.sqrt(Math.max(0, length)) * 2) +
          [0, 4, 2, 1, 3, 0][moods.indexOf(mood)]
        b.face.textContent = mood.face
        b.stamp.textContent = isOpen(row)
          ? '拆开'
          : shortDay(new Date(row.openAt))
        b.node.style.setProperty('--mood', mood.color)
        b.node.dataset.shape = String(moods.indexOf(mood) % 3)
        b.node.setAttribute(
          'aria-label',
          isOpen(row)
            ? `${mood.name}胶囊，可打开`
            : `${mood.name}胶囊，${shortDay(new Date(row.openAt))}打开`,
        )
        return b
      })
      for (const b of existing.values()) b.node.remove()
      resize()
      start()
    },
    destroy() {
      cancelAnimationFrame(animation)
      observer.disconnect()
      document.removeEventListener('visibilitychange', start)
      reduced.removeEventListener('change', start)
    },
  }
}

export function mountEcho(root, options = {}) {
  let rows = options.rows || [],
    mode = options.initialMode || 'feed',
    page = 0,
    field,
    dialog,
    destroyed = false
  const isOpen = options.isOpen || defaultOpen
  const tabs = el('div'),
    notice = el('div'),
    area = el('div')
  root.replaceChildren(tabs, notice, area)
  let pool, pages
  function newDialog(title) {
    dialog?.close()
    dialog = modal(title)
    return dialog
  }
  async function openCapsule(row) {
    if (!isOpen(row)) {
      newDialog('封存中').append(
        el(
          'p',
          `这颗胶囊将在 ${new Date(row.openAt).toLocaleString('zh-CN')} 打开。`,
        ),
      )
      return
    }
    const box = newDialog('来自过去的回声')
    try {
      const fresh = await options.onOpen?.(row)
      if (!box.open || destroyed) return
      const record = fresh?.id ? fresh : row
      if (!isOpen(record)) {
        box.append(el('p', '胶囊仍在封存中。'))
        return
      }
      const note = el('section', undefined, 'rf-note')
      note.style.setProperty('--mood', moodOf(record).color)
      note.append(
        el('small', `${shortDay(new Date(record.time))} · 当时的我`),
        el('p', record.content || summary(record)),
      )
      if (options.onDetail)
        note.append(
          action('查看或编辑完整记录', () => {
            box.close()
            options.onDetail(record)
          }),
        )
      box.append(note)
      const label = el('label', '现在的我'),
        input = el('textarea')
      input.value = record.reply || ''
      input.maxLength = 2000
      input.placeholder = '今天想对那时的自己说什么？'
      label.append(input)
      box.append(label)
      const status = el('p', undefined, 'rf-muted')
      status.setAttribute('role', 'status')
      if (options.onReply) {
        const save = action(
          '保存回应',
          async () => {
            save.disabled = true
            try {
              await options.onReply(record, input.value.trim())
              box.close()
            } catch {
              status.textContent = '回应未保存，请重试。'
              save.disabled = false
            }
          },
          'rf-primary',
        )
        box.append(save, status)
      } else input.readOnly = true
    } catch {
      if (box.open) box.append(el('p', '暂时无法打开，请重试。'))
    }
  }
  function detail(row) {
    if (row.openAt) openCapsule(row)
    else if (options.onDetail) options.onDetail(row)
    else newDialog(tabTitle(row)).append(el('p', row.content || summary(row)))
  }
  function refresh() {
    const available = sortNew(rows.filter(isOpen))
    const due = available.filter((r) => r.openAt && !r.seen)
    notice.replaceChildren()
    if (due.length)
      notice.append(
        action(
          `✉　${due.length} 颗胶囊到时间了`,
          () => openCapsule(due[0]),
          'rf-notice',
        ),
      )
    if (mode === 'feed') {
      const list = document.createDocumentFragment()
      let prev = ''
      for (const r of available) {
        const key = dateKey(new Date(r.time))
        if (key !== prev) {
          list.append(el('h3', tabTitle(r), 'rf-date'))
          prev = key
        }
        list.append(diaryButton(r, () => detail(r)))
      }
      if (!available.length)
        list.append(el('p', '写下第一篇日记后，就能在这里回看。', 'rf-empty'))
      area.replaceChildren(list)
      return
    }
    const capsules = sortNew(rows.filter((r) => r.openAt))
    page = Math.max(0, Math.min(page, Math.ceil(capsules.length / 32) - 1))
    field.update(capsules.slice(page * 32, (page + 1) * 32), isOpen)
    pool.hidden = !capsules.length
    pages.replaceChildren()
    if (!capsules.length) {
      pages.append(el('p', '封存一段心情，让未来的自己来拆。', 'rf-empty'))
      return
    }
    if (capsules.length > 32) {
      const change = (n) => {
        page += n
        refresh()
      }
      const a = action('上一组', () => change(-1)),
        b = action('下一组', () => change(1))
      a.disabled = !page
      b.disabled = (page + 1) * 32 >= capsules.length
      pages.append(
        a,
        el('span', `${page + 1} / ${Math.ceil(capsules.length / 32)}`),
        b,
      )
    }
  }
  function layout() {
    field?.destroy()
    field = null
    area.replaceChildren()
    tabs.replaceChildren(
      buttonGroup(
        [
          ['feed', '日记'],
          ['capsules', '胶囊'],
        ],
        mode,
        (next) => {
          if (next !== mode) {
            mode = next
            layout()
          }
        },
      ),
    )
    if (mode === 'capsules') {
      pool = el('div', undefined, 'rf-pool')
      pages = el('div', undefined, 'rf-pager')
      area.append(pool, pages)
      field = capsuleField(pool, openCapsule)
    }
    refresh()
  }
  layout()
  return {
    update(next) {
      rows = next
      refresh()
    },
    destroy() {
      destroyed = true
      field?.destroy()
      dialog?.close()
    },
  }
}

// Latest entry breaks a tie between the most frequent moods in the selected range.
function tally(rows) {
  const counts = new Map()
  for (const row of sortNew(rows)) {
    const mood = moodOf(row)
    counts.set(mood, (counts.get(mood) || 0) + 1)
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])
}
function monthDays(year, month) {
  return Array.from(
    { length: new Date(year, month + 1, 0).getDate() },
    (_, i) => new Date(year, month, i + 1),
  )
}
function daysInWeek(date) {
  const start = monday(date)
  return Array.from({ length: 7 }, (_, i) => shiftDay(start, i))
}
function gridFor(days, grouped, open, compact = false, week = false) {
  const grid = el('div', undefined, `rf-grid${compact ? ' rf-mini' : ''}`)
  for (const w of '一二三四五六日') grid.append(el('small', w))
  if (!week)
    for (let i = 0; i < (days[0].getDay() + 6) % 7; i++) grid.append(el('span'))
  for (const date of days) {
    const rows = grouped.get(dateKey(date)) || [],
      primary = tally(rows)[0]?.[0]
    const b = action('', () => open(date, rows))
    b.append(el('span', String(date.getDate())))
    const face = el('i', primary?.face || '·')
    face.style.setProperty('--mood', primary?.color || '#eeeae3')
    b.append(face)
    if (sameDay(date, new Date())) b.setAttribute('aria-current', 'date')
    b.setAttribute(
      'aria-label',
      `${shortDay(date)}，${rows.length} 条记录${primary ? '，主要情绪' + primary.name : ''}`,
    )
    grid.append(b)
  }
  return grid
}
function distribution(rows) {
  const list = el('div', undefined, 'rf-distribution')
  for (const [mood, count] of tally(rows)) {
    const tag = el('span', `${mood.name} ${count} 次`)
    tag.style.setProperty('--mood', mood.color)
    list.append(tag)
  }
  return list
}
export function mountCalendar(root, options = {}) {
  let rows = options.rows || [],
    cursor = new Date(),
    period = 'month',
    dialog
  const isOpen = options.isOpen || defaultOpen
  function showDate(date, records) {
    dialog?.close()
    dialog = modal(shortDay(date))
    dialog.append(distribution(records))
    for (const row of records) {
      dialog.append(
        diaryButton(row, () => {
          dialog.close()
          if (options.onDetail) options.onDetail(row)
          else {
            dialog = modal(shortDay(date))
            dialog.append(el('p', row.content || summary(row)))
          }
        }),
      )
    }
    if (!records.length)
      dialog.append(el('p', '当天还没有已打开的记录。', 'rf-empty'))
  }
  function render() {
    const grouped = new Map()
    for (const r of sortNew(rows.filter(isOpen))) {
      const key = dateKey(new Date(r.time))
      if (!grouped.has(key)) grouped.set(key, [])
      grouped.get(key).push(r)
    }
    const week = daysInWeek(cursor),
      year = cursor.getFullYear(),
      month = cursor.getMonth()
    const wrap = el('section', undefined, 'rf-calendar')
    wrap.append(
      buttonGroup(
        [
          ['week', '周'],
          ['month', '月'],
          ['year', '年'],
        ],
        period,
        (next) => {
          period = next
          render()
        },
      ),
    )
    const range = el('header', undefined, 'rf-range')
    const move = (dir) => {
      cursor =
        period === 'year'
          ? new Date(year + dir, month, 1)
          : period === 'month'
            ? new Date(year, month + dir, 1)
            : shiftDay(cursor, dir * 7)
      render()
    }
    const prev = action('‹', () => move(-1)),
      next = action('›', () => move(1))
    prev.setAttribute('aria-label', '上一时段')
    next.setAttribute('aria-label', '下一时段')
    const title =
      period === 'year'
        ? `${year} 年`
        : period === 'month'
          ? `${year} 年 ${month + 1} 月`
          : `${shortDay(week[0])} — ${shortDay(week[6])}`
    range.append(prev, el('strong', title), next)
    wrap.append(range)
    let groups = []
    if (period === 'year') {
      const yearGrid = el('div', undefined, 'rf-year')
      for (let m = 0; m < 12; m++) {
        const days = monthDays(year, m),
          section = el('section')
        section.append(
          el('h3', `${m + 1} 月`),
          gridFor(days, grouped, showDate, true),
        )
        yearGrid.append(section)
        groups.push({
          label: `${m + 1}月`,
          items: days.flatMap((d) => grouped.get(dateKey(d)) || []),
        })
      }
      wrap.append(yearGrid)
    } else {
      const days = period === 'week' ? week : monthDays(year, month)
      wrap.append(gridFor(days, grouped, showDate, false, period === 'week'))
      groups = days.map((d) => ({
        label: `${d.getDate()}日`,
        items: grouped.get(dateKey(d)) || [],
      }))
    }
    const rangeRows = groups.flatMap((g) => g.items),
      high = Math.max(1, ...groups.map((g) => g.items.length))
    const chart = el('section', undefined, 'rf-chart')
    chart.append(
      el('h3', '记录的节奏'),
      el('p', '柱高是记录数，颜色是这段时间最常出现的心情。', 'rf-muted'),
    )
    const bars = el('div', undefined, 'rf-bars')
    for (const group of groups) {
      const count = group.items.length,
        mood = tally(group.items)[0]?.[0]
      const slot = el('div', undefined, 'rf-bar-slot'),
        b = el('div', undefined, 'rf-bar')
      b.style.height = `${count ? 48 + (96 * count) / high : 6}px`
      if (mood) {
        const dot = el('i', mood.face)
        dot.style.setProperty('--mood', mood.color)
        b.append(dot, el('b', String(count)))
      } else b.classList.add('rf-bar-empty')
      slot.setAttribute(
        'aria-label',
        `${group.label} ${count} 条${mood ? '，' + mood.name : ''}`,
      )
      slot.append(b, el('small', group.label))
      bars.append(slot)
    }
    chart.append(bars, distribution(rangeRows))
    wrap.append(chart)
    const weekRows = week.flatMap((d) => grouped.get(dateKey(d)) || []),
      weekDays = week.filter((d) => grouped.has(dateKey(d))).length
    const report = el('section', undefined, 'rf-weekreport')
    report.append(
      el('h3', '这一周的回声'),
      el('small', `${shortDay(week[0])} — ${shortDay(week[6])}`),
    )
    if (weekRows.length) {
      report.append(
        el(
          'p',
          `你在 ${weekDays} 天里留下了 ${weekRows.length} 条记录，${tally(weekRows)[0][0].name}出现得最多。`,
        ),
        distribution(weekRows),
      )
    } else report.append(el('p', '这一周还没有已打开的记录。'))
    wrap.append(report)
    root.replaceChildren(wrap)
  }
  render()
  return {
    update(next) {
      rows = next
      render()
    },
    destroy() {
      dialog?.close()
    },
  }
}

const palettes = {
  paper: {
    name: '燕麦纸',
    background: '#f3ecdf',
    ink: '#494738',
    accent: '#777a51',
    light: '#fbf7ee',
  },
  berry: {
    name: '莓果粉',
    background: '#f1dce1',
    ink: '#573948',
    accent: '#986373',
    light: '#fff2f1',
  },
  dusk: {
    name: '暮色蓝',
    background: '#dbe6f0',
    ink: '#304657',
    accent: '#59778f',
    light: '#f0f5f9',
  },
}
function qrStamp(c, value, x, y) {
  const qr = qrcode(0, 'M')
  qr.addData(value, 'Byte')
  qr.make()
  const n = qr.getModuleCount(),
    unit = Math.max(1, Math.floor(150 / (n + 8))),
    size = (n + 8) * unit
  c.fillStyle = '#fff'
  c.fillRect(x, y, size, size)
  c.fillStyle = '#2a322e'
  for (let r = 0; r < n; r++)
    for (let col = 0; col < n; col++)
      if (qr.isDark(r, col))
        c.fillRect(x + (col + 4) * unit, y + (r + 4) * unit, unit, unit)
}
function rounded(c, x, y, w, h, r, color) {
  c.fillStyle = color
  c.beginPath()
  c.roundRect(x, y, w, h, r)
  c.fill()
}
function wrapLine(c, value, width, limit = 2) {
  const lines = []
  let part = ''
  for (const char of value) {
    if (c.measureText(part + char).width > width) {
      lines.push(part)
      part = ''
    }
    part += char
  }
  if (part) lines.push(part)
  return lines.length > limit
    ? [...lines.slice(0, limit - 1), lines[limit - 1].slice(0, -1) + '…']
    : lines
}
function drawCard(canvas, rows, from, to, theme, quote, href) {
  const c = canvas.getContext('2d'),
    palette = palettes[theme]
  canvas.width = 900
  canvas.height = 1200
  c.fillStyle = palette.background
  c.fillRect(0, 0, 900, 1200)
  rounded(c, 38, 38, 824, 1124, 36, palette.light)
  c.fillStyle = palette.accent
  c.font = '500 25px sans-serif'
  c.fillText('回 声 日 记', 88, 122)
  c.fillStyle = palette.ink
  c.font = 'bold 60px serif'
  c.fillText('心情收集册', 82, 240)
  c.font = '25px sans-serif'
  c.fillText(
    `${from.replaceAll('-', '.')}   —   ${to.replaceAll('-', '.')}`,
    88,
    303,
  )
  const colors = tally(rows)
  const specimens = rows.slice(0, 24)
  specimens.forEach((row, i) => {
    const x = 145 + (i % 6) * 121,
      y = 421 + Math.floor(i / 6) * 83,
      mood = moodOf(row)
    c.save()
    c.translate(x, y)
    c.rotate(Math.sin(i + 1) * 0.16)
    rounded(c, -41, -32, 82, 64, 30, mood.color)
    c.textAlign = 'center'
    c.fillStyle = palette.ink
    c.font = '31px sans-serif'
    c.fillText(mood.face, 0, 11)
    c.restore()
  })
  c.fillStyle = palette.ink
  c.font = 'bold 32px sans-serif'
  c.fillText(`${rows.length} 个时刻 · ${colors.length} 种心情`, 88, 755)
  c.font = '30px serif'
  const line = quote || '把这一刻，留给未来的自己。'
  wrapLine(c, line.replace(/\s+/g, ' '), 710).forEach((str, i) =>
    c.fillText(str, 88, 830 + i * 42),
  )
  c.strokeStyle = palette.background
  c.beginPath()
  c.moveTo(88, 934)
  c.lineTo(812, 934)
  c.stroke()
  qrStamp(c, href, 86, 970)
  c.fillStyle = palette.ink
  c.font = 'bold 27px sans-serif'
  c.fillText('你的今天，是什么颜色？', 275, 1027)
  c.fillStyle = palette.accent
  c.font = '22px sans-serif'
  c.fillText('扫码，记录自己的心情', 275, 1079)
}
function control(label, field) {
  const box = el('label', label)
  box.append(field)
  return box
}
function publicShareUrl(candidate) {
  const fallback =
    'https://echo-capsule-diary-261211.wangkaiming823.chatgpt.site/'
  try {
    const url = new URL(candidate || location.origin)
    if (
      url.protocol === 'https:' &&
      !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    )
      return url.origin + '/'
  } catch {}
  return fallback
}
export function mountShare(root, options = {}) {
  let rows = options.rows || [],
    file = null,
    generation = 0,
    dialog = null,
    refreshPreview = null
  const isOpen = options.isOpen || defaultOpen
  function launch() {
    const box = modal('导出心情卡片')
    dialog = box
    const url = publicShareUrl(options.shareUrl)
    const picker = el('section', undefined, 'rf-card-options')
    const from = el('input'),
      to = el('input')
    from.type = to.type = 'date'
    from.value = dateKey(shiftDay(new Date(), -6))
    to.value = dateKey(new Date())
    const dates = el('div', undefined, 'rf-card-dates')
    dates.append(control('开始日期', from), control('结束日期', to))
    const theme = el('select')
    for (const [id, p] of Object.entries(palettes)) {
      const opt = el('option', p.name)
      opt.value = id
      theme.append(opt)
    }
    const hide = el('input')
    hide.type = 'checkbox'
    hide.checked = true
    const privacy = el('label', undefined, 'rf-check')
    privacy.append(hide, document.createTextNode('隐藏日记原文'))
    const quote = el('textarea')
    quote.maxLength = 100
    quote.rows = 2
    const quoteLabel = control('卡片上的一句话', quote)
    quoteLabel.hidden = true
    const canvas = el('canvas')
    canvas.setAttribute('aria-label', '即将分享的心情卡片预览')
    canvas.className = 'rf-preview'
    const status = el('p', undefined, 'rf-muted')
    status.setAttribute('role', 'status')
    function download() {
      if (!file) return
      const a = el('a')
      const src = URL.createObjectURL(file)
      a.href = src
      a.download = file.name
      a.click()
      setTimeout(() => URL.revokeObjectURL(src), 10000)
    }
    const save = action('保存图片', download),
      share = action(
        '分享卡片',
        async () => {
          if (!file) return
          if (!navigator.canShare?.({ files: [file] })) {
            download()
            status.textContent = '图片已准备下载，可以转发给朋友。'
            return
          }
          try {
            await navigator.share({ files: [file], title: '我的心情收集册' })
          } catch (err) {
            if (err.name !== 'AbortError')
              status.textContent = '系统分享暂不可用，可以保存图片后转发。'
          }
        },
        'rf-primary',
      )
    function paint(autoQuote) {
      const version = ++generation
      file = null
      save.disabled = share.disabled = true
      quoteLabel.hidden = hide.checked
      const valid = from.value && to.value && from.value <= to.value
      const chosen = valid
        ? sortNew(
            rows.filter((r) => {
              const key = dateKey(new Date(r.time))
              return isOpen(r) && key >= from.value && key <= to.value
            }),
          )
        : []
      status.textContent = valid
        ? chosen.length
          ? ''
          : '所选日期没有可导出的记录。'
        : '请选择有效的起止日期。'
      canvas.hidden = !chosen.length
      if (autoQuote)
        quote.value =
          chosen
            .find((r) => r.content?.trim())
            ?.content.trim()
            .slice(0, 100) || ''
      if (!chosen.length) return
      drawCard(
        canvas,
        chosen,
        from.value,
        to.value,
        theme.value,
        hide.checked ? '' : quote.value,
        url,
      )
      canvas.toBlob((blob) => {
        if (version !== generation || !box.open) return
        if (!blob) {
          status.textContent = '图片生成失败，请重试。'
          return
        }
        file = new File([blob], `回声-${from.value}-${to.value}.png`, {
          type: 'image/png',
        })
        save.disabled = share.disabled = false
      }, 'image/png')
    }
    for (const input of [from, to]) input.onchange = () => paint(true)
    theme.onchange = () => paint(false)
    hide.onchange = () => paint(false)
    quote.oninput = () => paint(false)
    const actions = el('div', undefined, 'rf-actions')
    actions.append(save, share)
    picker.append(dates, control('卡片主题', theme), privacy, quoteLabel)
    box.append(picker, canvas, status, actions)
    box.addEventListener(
      'close',
      () => {
        generation++
        file = null
      },
      { once: true },
    )
    refreshPreview = () => paint(true)
    paint(true)
  }
  root.replaceChildren(action('导出心情卡片', launch, 'rf-export'))
  return {
    update(next) {
      rows = next
      if (dialog?.open) refreshPreview?.()
    },
    destroy() {
      generation++
      file = null
      dialog?.close()
    },
  }
}
