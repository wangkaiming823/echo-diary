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

const emptyCapsule = { id: Symbol('empty capsule'), mood: 0 }

// The same buttons and bodies stay in the field across data refreshes.
function capsuleField(container, activate) {
  let bodies = [],
    animation = 0,
    previous = 0,
    width = 0,
    height = 0,
    destroyed = false
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value))
  function squash(body, speed, axis) {
    if (reduced.matches || speed <= 12) return
    const impact = axis * Math.min(speed, 320) * 0.007
    body.spring = clamp(body.spring - impact, -2.4, 2.4)
  }
  function constrain(body) {
    const { r } = body
    if ((body.x < r && body.vx < 0) || (body.x > width - r && body.vx > 0))
      squash(body, Math.abs(body.vx), 1)
    if ((body.y < r && body.vy < 0) || (body.y > height - r && body.vy > 0))
      squash(body, Math.abs(body.vy), -1)
    if (body.x < r) body.vx = Math.abs(body.vx) * 0.92
    if (body.x > width - r) body.vx = -Math.abs(body.vx) * 0.92
    if (body.y < r) body.vy = Math.abs(body.vy) * 0.92
    if (body.y > height - r) body.vy = -Math.abs(body.vy) * 0.92
    body.x = clamp(body.x, r, width - r)
    body.y = clamp(body.y, r, height - r)
  }
  function resolve(a, b) {
    const dx = b.x - a.x,
      dy = b.y - a.y,
      dist = Math.hypot(dx, dy)
    const overlap = a.r + b.r - dist
    if (overlap <= 0 || (a.held && b.held)) return
    const nx = dist ? dx / dist : 1,
      ny = dist ? dy / dist : 0
    // Mass follows visible area; a held capsule follows the pointer exactly.
    const inverseA = a.held ? 0 : 1 / (a.r * a.r)
    const inverseB = b.held ? 0 : 1 / (b.r * b.r)
    const share = inverseA / (inverseA + inverseB)
    a.x -= nx * overlap * share
    a.y -= ny * overlap * share
    b.x += nx * overlap * (1 - share)
    b.y += ny * overlap * (1 - share)
    const speed = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny
    if (speed > 0) {
      const impulse = speed * 1.88
      squash(a, speed, nx * nx - ny * ny)
      squash(b, speed, nx * nx - ny * ny)
      a.vx -= impulse * share * nx
      a.vy -= impulse * share * ny
      b.vx += impulse * (1 - share) * nx
      b.vy += impulse * (1 - share) * ny
    }
  }
  function layout(dt = 0, clock = 0) {
    if (!width || !height) return
    for (const b of bodies) {
      if (!b.held && dt) {
        // After a throw or collision, ease back to a gentle cruising speed.
        const speed = Math.hypot(b.vx, b.vy)
        const heading = speed > 0.1 ? Math.atan2(b.vy, b.vx) : b.phase
        const course = heading + Math.sin(clock * 0.00055 + b.phase) * dt * 0.2
        const nextSpeed =
          b.cruise + (Math.min(speed, 420) - b.cruise) * Math.exp(-dt * 0.9)
        b.vx = Math.cos(course) * nextSpeed
        b.vy = Math.sin(course) * nextSpeed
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
    for (const b of bodies) {
      b.node.style.transform = `translate3d(${b.x - b.r}px, ${b.y - b.r}px, 0)`
      if (reduced.matches) continue
      const lean = clamp(b.vx / 12, -9, 9)
      b.lean += (lean - b.lean) * (1 - Math.exp(-9 * dt))
      b.spring -= (125 * b.squeeze + 10 * b.spring) * dt
      b.squeeze = clamp(b.squeeze + b.spring * dt, -0.13, 0.13)
      b.skin.style.transform =
        `rotate(${b.lean.toFixed(2)}deg) scale(${(1 + b.squeeze).toFixed(4)}, ${(1 - b.squeeze).toFixed(4)})`
    }
  }
  function tick(now) {
    layout(Math.min(0.035, (now - previous) / 1000), now)
    previous = now
    animation = requestAnimationFrame(tick)
  }
  function syncAnimation() {
    const visible = width && height && !document.hidden
    if (destroyed || !visible || reduced.matches || !bodies.length) {
      cancelAnimationFrame(animation)
      animation = 0
      if (reduced.matches) {
        for (const b of bodies) {
          b.lean = b.squeeze = b.spring = 0
          b.skin.style.transform = 'none'
        }
      }
    } else if (!animation) {
      previous = performance.now()
      animation = requestAnimationFrame(tick)
    }
  }
  function resize() {
    const oldWidth = width,
      oldHeight = height
    width = container.clientWidth
    height = container.clientHeight
    if (!width || !height) {
      syncAnimation()
      return
    }
    const totalArea = bodies.reduce(
      (sum, b) => sum + Math.PI * b.base * b.base,
      0,
    )
    const scale = Math.min(
      1,
      Math.sqrt((width * height * 0.51) / Math.max(1, totalArea)),
    )
    for (const b of bodies) {
      b.r = Math.min(width / 2, height / 2, b.base * scale)
      b.node.style.width = b.node.style.height = `${b.r * 2}px`
      if (b.x === null) {
        b.x = b.r + Math.random() * (width - 2 * b.r)
        b.y = b.r + Math.random() * (height - 2 * b.r)
      } else if (!b.held && oldWidth && oldHeight) {
        b.x *= width / oldWidth
        b.y *= height / oldHeight
      }
    }
    layout()
    syncAnimation()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(container)
  document.addEventListener('visibilitychange', syncAnimation)
  reduced.addEventListener('change', syncAnimation)
  function make(row) {
    const node = el('button', undefined, 'rf-capsule')
    node.type = 'button'
    const skin = el('span', undefined, 'rf-skin'),
      face = el('span', undefined, 'rf-face'),
      stamp = el('small')
    face.append(
      el('i', undefined, 'rf-eye'),
      el('i', undefined, 'rf-eye'),
      el('i', undefined, 'rf-mouth'),
    )
    skin.setAttribute('aria-hidden', 'true')
    skin.append(face, stamp)
    node.append(skin)
    container.append(node)
    const phase = Math.random() * 2 * Math.PI
    const cruise = 27 + Math.random() * 18
    const body = {
      node,
      row,
      skin,
      stamp,
      base: 40,
      r: 36,
      phase,
      cruise,
      x: null,
      y: null,
      vx: Math.cos(phase) * cruise,
      vy: Math.sin(phase) * cruise,
      lean: 0,
      spring: 0,
      squeeze: 0,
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
        time: ev.timeStamp,
      }
    })
    node.addEventListener('pointermove', (ev) => {
      if (handle?.id !== ev.pointerId) return
      const dx = ev.clientX - handle.x,
        dy = ev.clientY - handle.y
      if (!moved && Math.hypot(dx, dy) < 5) return
      moved = true
      body.node.dataset.dragging = 'true'
      const toX = clamp(handle.bx + dx, body.r, width - body.r)
      const toY = clamp(handle.by + dy, body.r, height - body.r)
      const travelX = toX - body.x,
        travelY = toY - body.y
      const elapsed = Math.max(0.008, (ev.timeStamp - handle.time) / 1000)
      handle.time = ev.timeStamp
      body.vx = clamp(travelX / elapsed, -300, 300)
      body.vy = clamp(travelY / elapsed, -300, 300)
      // Sweep the held body through fast pointer moves so it cannot skip neighbours.
      const steps = Math.max(
        1,
        Math.ceil(Math.hypot(travelX, travelY) / body.r),
      )
      for (let step = 0; step < steps; step++) {
        body.x += travelX / steps
        body.y += travelY / steps
        for (const other of bodies) {
          if (body !== other) resolve(body, other)
        }
      }
      layout()
    })
    function release(ev) {
      if (handle?.id !== ev.pointerId) return
      const cancelled = ev.type !== 'pointerup'
      if (cancelled) moved = true
      if (moved && (cancelled || ev.timeStamp - handle.time > 100)) {
        body.vx = 0
        body.vy = 0
      }
      handle = null
      body.held = false
      delete body.node.dataset.dragging
    }
    node.addEventListener('pointerup', release)
    node.addEventListener('pointercancel', release)
    node.addEventListener('lostpointercapture', release)
    node.onclick = (ev) => {
      if (ev.detail === 0 || !moved) activate(body.row)
      moved = false
    }
    return body
  }
  return {
    update(rows, isOpen) {
      const existing = new Map(bodies.map((b) => [b.row.id, b]))
      let resizeNeeded = bodies.length !== rows.length
      bodies = rows.map((row) => {
        const b = existing.get(row.id) || make(row)
        if (!existing.has(row.id)) resizeNeeded = true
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
        const moodIndex = moods.indexOf(mood)
        const base = row === emptyCapsule
          ? 83
          : 47 +
            Math.min(26, Math.sqrt(Math.max(0, length)) * 2.6) +
            [0, 4, 2, 1, 3, 0][moodIndex]
        if (b.base !== base) resizeNeeded = true
        b.base = base
        let state, stamp, label
        if (row === emptyCapsule) {
          state = 'preview'
          stamp = '写一颗胶囊'
          label = '写第一颗胶囊'
        } else if (isOpen(row)) {
          state = row.seen ? 'opened' : 'ready'
          stamp = row.seen ? '重读' : '拆开'
          label = `${mood.name}胶囊，可${row.seen ? '重读' : '打开'}`
        } else {
          state = 'sealed'
          stamp = shortDay(new Date(row.openAt))
          label = `${mood.name}胶囊，${stamp}打开`
        }
        if (b.stamp.textContent !== stamp) b.stamp.textContent = stamp
        if (b.node.dataset.mood !== String(moodIndex)) {
          b.node.dataset.mood = String(moodIndex)
          b.node.style.setProperty('--mood', mood.color)
          b.node.dataset.shape = String(moodIndex % 3)
        }
        if (b.node.dataset.state !== state) b.node.dataset.state = state
        if (b.node.getAttribute('aria-label') !== label)
          b.node.setAttribute('aria-label', label)
        return b
      })
      for (const b of existing.values()) b.node.remove()
      if (resizeNeeded) resize()
    },
    destroy() {
      destroyed = true
      syncAnimation()
      observer.disconnect()
      document.removeEventListener('visibilitychange', syncAnimation)
      reduced.removeEventListener('change', syncAnimation)
    },
  }
}

function showLetter(box, record, firstOpening, options) {
  const mood = moodOf(record)
  const frame = el('div', undefined, 'rf-letter-frame')
  frame.style.setProperty('--mood', mood.color)
  const letter = el('div', undefined, 'rf-letter')
  const past = el('section', undefined, 'rf-past')
  const heading = el('div', undefined, 'rf-letter-heading')
  const date = new Date(record.time)
  heading.append(el('h3', '当时的我'))
  if (Number.isFinite(date.getTime())) {
    const stamp = el('time', date.toLocaleDateString('zh-CN'))
    stamp.dateTime = date.toISOString()
    heading.append(stamp)
  }
  past.append(
    heading,
    el('small', mood.name, 'rf-letter-mood'),
    el('p', record.content || summary(record), 'rf-letter-body'),
  )
  if (options.onDetail)
    past.append(action('查看完整记录', () => {
      box.close()
      options.onDetail(record)
    }, 'rf-letter-link'))

  const present = el('section', undefined, 'rf-present')
  const responseHeading = el('h3', '现在的我')
  const response = el('div', undefined, 'rf-response')
  const status = el('p', undefined, 'rf-reply-status')
  status.setAttribute('role', 'status')
  present.append(responseHeading, response, status)
  let savedText = record.reply ?? record.response ?? ''
  function renderReply(editing, focus = false) {
    response.replaceChildren()
    if (!editing) {
      if (savedText) response.append(el('p', savedText, 'rf-letter-body'))
      if (options.onReply) {
        const edit = action('编辑回应', () => {
          status.textContent = ''
          renderReply(true, true)
        }, 'rf-letter-link')
        response.append(edit)
        if (focus) edit.focus()
      }
      return
    }
    const input = el('textarea')
    input.maxLength = 2000
    input.rows = 3
    input.placeholder = '今天想对那时的自己说什么？'
    input.setAttribute('aria-label', '现在的我')
    input.value = savedText
    const save = action('保存回应', async () => {
      const text = input.value.trim()
      if (save.disabled) return
      save.disabled = true
      input.readOnly = true
      status.textContent = '正在保存…'
      try {
        const updated = await options.onReply(record, text)
        if (!box.open) return
        record = updated || { ...record, reply: text }
        savedText = record.reply ?? record.response ?? text
        renderReply(!savedText, true)
        status.textContent = '回应已保存'
      } catch (error) {
        if (!box.open) return
        input.readOnly = false
        save.disabled = false
        status.textContent = error?.message || '回应未保存，请重试。'
      }
    }, 'rf-primary')
    save.disabled = true
    input.addEventListener('input', () => {
      save.disabled = input.value.trim() === savedText
      status.textContent = ''
    })
    response.append(input, save)
    if (focus) input.focus()
  }
  renderReply(!savedText && Boolean(options.onReply))
  letter.append(past, present)
  frame.append(letter)
  box.append(frame)
  if (
    !firstOpening ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) return

  const seal = el('div', undefined, 'rf-unseal')
  seal.setAttribute('aria-hidden', 'true')
  const capsule = el('div', undefined, 'rf-unseal-capsule')
  capsule.append(
    el('i', undefined, 'rf-unseal-paper'),
    el('i', undefined, 'rf-unseal-left'),
    el('i', undefined, 'rf-unseal-right'),
  )
  seal.append(capsule)
  frame.append(seal)
  letter.inert = true
  // A cancelled animation (for example after Escape) settles here as well.
  const animations = seal.getAnimations?.() || []
  Promise.allSettled(animations.map((animation) => animation.finished)).then(() => {
    seal.remove()
    letter.inert = false
  })
}

export async function openEchoCapsule(row, options, newDialog = modal) {
  const isOpen = options.isOpen || defaultOpen
  if (!isOpen(row)) {
    newDialog('封存中').append(
      el(
        'p',
        `这颗胶囊将在 ${new Date(row.openAt).toLocaleString('zh-CN')} 打开。`,
      ),
    )
    return
  }
  const firstOpening = !row.seen
  const box = newDialog('来自过去的回声')
  const busy = el('p', '正在打开胶囊…', 'rf-muted')
  busy.setAttribute('role', 'status')
  box.append(busy)
  try {
    const fresh = await options.onOpen?.(row)
    if (!box.open) return
    const record = fresh?.id ? fresh : row
    if (!isOpen(record)) {
      busy.textContent = '胶囊仍在封存中。'
      return
    }
    showLetter(box, record, firstOpening, options)
    busy.remove()
  } catch {
    if (box.open) busy.textContent = '暂时无法打开，请重试。'
  }
}

export function mountEcho(root, options = {}) {
  let rows = options.rows || [],
    mode = options.initialMode || 'feed',
    page = 0,
    field,
    dialog
  const isOpen = options.isOpen || defaultOpen
  const tabs = el('div'),
    notice = el('div'),
    area = el('div')
  root.replaceChildren(tabs, notice, area)
  let pool, pages, hint
  function newDialog(title) {
    dialog?.close()
    dialog = modal(title)
    return dialog
  }
  const openCapsule = (row) => openEchoCapsule(row, options, newDialog)
  let firstDue
  const dueButton = action('', () => openCapsule(firstDue), 'rf-notice')
  notice.append(dueButton)
  function detail(row) {
    if (row.openAt) openCapsule(row)
    else if (options.onDetail) options.onDetail(row)
    else newDialog(tabTitle(row)).append(el('p', row.content || summary(row)))
  }
  function refresh() {
    const available = sortNew(rows.filter(isOpen))
    const due = available.filter((r) => r.openAt && !r.seen)
    firstDue = due[0]
    notice.hidden = !due.length
    const dueLabel = `✉　${due.length} 颗胶囊到时间了`
    if (dueButton.textContent !== dueLabel) dueButton.textContent = dueLabel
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
    const preview = !capsules.length && Boolean(options.onCompose)
    pool.hidden = !capsules.length && !preview
    field.update(
      preview ? [emptyCapsule] : capsules.slice(page * 32, (page + 1) * 32),
      isOpen,
    )
    hint.hidden = pool.hidden
    const instruction = preview
      ? '拖动试试，轻点写下第一颗胶囊。'
      : '拖动胶囊，轻点查看。'
    if (hint.textContent !== instruction) hint.textContent = instruction
    pages.replaceChildren()
    if (!capsules.length) {
      if (!preview)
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
            options.onModeChange?.(next)
            layout()
          }
        },
      ),
    )
    if (mode === 'capsules') {
      pool = el('div', undefined, 'rf-pool')
      pages = el('div', undefined, 'rf-pager')
      hint = el('p', undefined, 'rf-field-hint')
      area.append(pool, hint, pages)
      field = capsuleField(pool, (row) =>
        row === emptyCapsule ? options.onCompose() : openCapsule(row),
      )
      area.after(notice)
    } else area.before(notice)
    refresh()
  }
  layout()
  return {
    update(next) {
      rows = next
      refresh()
    },
    destroy() {
      field?.destroy()
      dialog?.close()
    },
  }
}
