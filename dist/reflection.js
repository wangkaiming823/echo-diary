import {faces,stamp} from './journal.js'
import {renderCollection} from './collection.js'
import {dueCapsules, inJournal, openRecord} from './storage.js'
import qrcode from './vendor/qrcode.js'

const moods = [
  { name: '平静', face: faces[0], color: '#aed6d9' },
  { name: '开心', face: faces[1], color: '#f5d783' },
  { name: '期待', face: faces[2], color: '#b9d6a9' },
  { name: '难过', face: faces[3], color: '#b4c2e6' },
  { name: '紧张', face: faces[4], color: '#c7b5d8' },
  { name: '疲惫', face: faces[5], color: '#d9d1bd' },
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

function sealedStamp(openAt, now) {
  const seconds = Math.ceil((openAt - now) / 1000)
  if (seconds <= 0) return '等待解锁'
  if (seconds <= 60) return `${seconds} 秒后拆开`
  const days = date => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000
  const remaining = days(new Date(openAt)) - days(new Date(now))
  return remaining ? `${remaining} 天后拆开` : '今天拆开'
}

function replyExcerpt(record) {
  const chars = Array.from((record.reply ?? record.response ?? '').trim().replace(/\s+/g, ' '))
  return chars.length > 9 ? chars.slice(0, 8).join('') + '…' : chars.join('')
}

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
      Math.max(1, Math.min(1.5, width / 460)),
      Math.sqrt((width * height * 0.51) / Math.max(1, totalArea)),
    )
    for (const b of bodies) {
      b.r = 0.85 * Math.min(width / 2, height / 2, b.base * scale)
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
          stamp = row.seen ? replyExcerpt(row) || '已拆开' : '拆开'
          label = `${mood.name}胶囊，可${row.seen ? '重读' : '打开'}`
        } else {
          state = 'sealed'
          stamp = sealedStamp(row.openAt, Date.now())
          label = `${mood.name}胶囊，${new Date(row.openAt).toLocaleString('zh-CN')} 打开`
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
        b.node.title = row.seen && (row.reply ?? row.response) ? '回信：' + stamp : label
        return b
      })
      for (const b of existing.values()) b.node.remove()
      if (!bodies.some(b => b.held)) {
        const focus = document.activeElement
        for (const [i, b] of bodies.entries()) {
          const before = container.children[i]
          if (before !== b.node) container.insertBefore(b.node, before)
        }
        if (container.contains(focus) && document.activeElement !== focus)
          focus.focus({preventScroll: true})
      }
      if (resizeNeeded) resize()
    },
    showArrival(id) {
      const body = bodies.find(b => b.row.id === id)
      if (!body) return
      body.node.classList.add('rf-arriving')
      body.node.addEventListener('animationend', () => body.node.classList.remove('rf-arriving'), {once: true})
    },
    updateCountdowns() {
      const now = Date.now()
      const midnight = shiftDay(new Date(now), 1).getTime()
      let next = Infinity
      for (const b of bodies) {
        if (b.node.dataset.state !== 'sealed') continue
        const remaining = b.row.openAt - now
        const text = sealedStamp(b.row.openAt, now)
        if (b.stamp.textContent !== text) b.stamp.textContent = text
        if (remaining <= 0) continue
        const delay = remaining <= 60000 ? (remaining % 1000 || 1000) : remaining - 60000
        next = Math.min(next, delay, midnight - now)
      }
      return next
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

export function appendRecordMedia(parent, record) {
  const urls = []
  for (const file of record.media || []) {
    const kind = file.type?.split('/')[0]
    if (!file.blob || !['image', 'audio', 'video'].includes(kind)) continue
    const figure = el('figure', undefined, 'rf-attachment')
    const media = el(kind === 'image' ? 'img' : kind)
    const label = file.name || {image: '照片', audio: '原声', video: '视频'}[kind]
    const url = URL.createObjectURL(file.blob)
    urls.push(url)
    media.src = url
    if (kind === 'image') media.alt = label
    else {
      media.controls = true
      media.preload = 'metadata'
      media.setAttribute('aria-label', label)
    }
    figure.append(media, el('figcaption', label))
    parent.append(figure)
  }
  return () => urls.forEach(url => URL.revokeObjectURL(url))
}

// Confirm separately so that cancelling preserves an unsaved reply and an
// unopened capsule can be discarded without ever loading its private contents.
function capsuleDelete(box, options, getRecord, state) {
  if (!options.onDeleteCapsule) return null
  return action('删除这颗胶囊', () => {
    const row = getRecord()
    const confirm = el('dialog', undefined, 'rf-delete-confirm')
    confirm.setAttribute('aria-label', '删除这颗胶囊？')
    const status = el('p')
    status.setAttribute('role', 'status')
    const cancel = action('取消', () => confirm.close())
    const remove = action('确认删除', async () => {
      if (!box.open || remove.disabled) return
      cancel.disabled = remove.disabled = true
      status.textContent = '正在删除…'
      try {
        await options.onDeleteCapsule(row, state)
        confirm.close()
        box.close()
      } catch (error) {
        cancel.disabled = false
        status.textContent = error?.message || '删除失败，请重新打开胶囊。'
        cancel.focus()
      }
    }, 'rf-delete-submit')
    const buttons = el('div')
    buttons.append(cancel, remove)
    confirm.append(el('h2', '删除这颗胶囊？'),
      el('p', state === 'opened' ? '信件、附件和回信将一起删除，无法恢复。' :
        '信件和附件会直接删除，不会拆开，且无法恢复。'),status,buttons)
    const dismiss = () => confirm.close()
    box.addEventListener('close',dismiss)
    confirm.oncancel = event => { if (cancel.disabled) event.preventDefault() }
    confirm.onclose = () => {
      box.removeEventListener('close',dismiss)
      confirm.remove()
    }
    document.body.append(confirm)
    confirm.showModal()
    cancel.focus()
  }, 'rf-delete')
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
  )
  if (record.content) past.append(el('p', record.content, 'rf-letter-body'))
  box.addEventListener('close', appendRecordMedia(past, record), {once: true})

  const present = el('section', undefined, 'rf-present')
  const responseHeading = el('h3', '给当时的自己回一句')
  const response = el('div', undefined, 'rf-response')
  const status = el('p', undefined, 'rf-reply-status')
  const remove = capsuleDelete(box, options, () => record, 'opened')
  status.setAttribute('role', 'status')
  present.append(responseHeading, response, status)
  let savedText = record.reply ?? record.response ?? ''
  function renderReply(editing, focus = false) {
    response.replaceChildren()
    if (!editing) {
      if (savedText) response.append(el('p', savedText, 'rf-letter-body'))
      if (options.onReply) {
        const edit = action('编辑回信', () => {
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
    input.setAttribute('aria-label', '给当时的自己回一句')
    input.value = savedText
    const save = action('保存回信', async () => {
      const text = input.value.trim()
      if (save.disabled) return
      save.disabled = true
      if (remove) remove.disabled = true
      input.readOnly = true
      status.textContent = '正在保存…'
      try {
        const updated = await options.onReply(record, text)
        if (!box.open) return
        record = updated || { ...record, reply: text }
        savedText = record.reply ?? record.response ?? text
        renderReply(!savedText, true)
        status.textContent = '回信已保存'
      } catch (error) {
        if (!box.open) return
        input.readOnly = false
        save.disabled = false
        status.textContent = error?.message || '回信未保存，请重试。'
      } finally {
        if (remove) remove.disabled = false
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
  letter.append(past)
  if (savedText || options.onReply) letter.append(present)
  if (remove) letter.append(remove)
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
  const isOpen = options.isOpen || openRecord
  if (!isOpen(row)) {
    const box = newDialog('封存中')
    box.dataset.sealedId = row.id
    box.append(
      el(
        'p',
        `这颗胶囊将在 ${new Date(row.openAt).toLocaleString('zh-CN')} 打开。`,
      ),
    )
    const remove = capsuleDelete(box, options, () => row, 'sealed')
    if (remove) box.append(remove)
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

export {dueCapsules}

export function mountCapsules(area, options, openCapsule) {
  const isOpen = options.isOpen || openRecord
  let page = 0, clock
  let rows = options.rows || []
  const pool = el('div', undefined, 'rf-pool')
  const pages = el('div', undefined, 'rf-pager')
  const hint = el('p', undefined, 'rf-field-hint')
  const footer = el('div', undefined, 'rf-field-footer')
  footer.append(hint)
  if (options.onComposeCapsule) {
    const write = action('写给未来的自己', options.onComposeCapsule, 'rf-compose-capsule')
    const envelope = el('span', undefined, 'rf-envelope')
    envelope.setAttribute('aria-hidden', 'true')
    write.prepend(envelope)
    footer.append(write)
  }
  area.append(pool, footer, pages)
  const field = capsuleField(pool, row =>
    row === emptyCapsule ? options.onComposeCapsule() : openCapsule(row))
  function updateCountdowns() {
    clearTimeout(clock)
    if (document.hidden) return
    const next = field.updateCountdowns()
    if (Number.isFinite(next)) clock = setTimeout(updateCountdowns, Math.max(20, next))
  }
  document.addEventListener('visibilitychange', updateCountdowns)
  function refresh(revealId) {
    const due = dueCapsules(rows, isOpen)
    const capsules = [...due, ...sortNew(rows.filter(r => r.openAt && (r.seen || !isOpen(r))))]
    if (revealId) page = Math.max(0, Math.floor(capsules.findIndex(r => r.id === revealId) / 32))
    page = Math.max(0, Math.min(page, Math.ceil(capsules.length / 32) - 1))
    const preview = !capsules.length && Boolean(options.onComposeCapsule)
    pool.hidden = !capsules.length && !preview
    field.update(
      preview ? [emptyCapsule] : capsules.slice(page * 32, (page + 1) * 32),
      isOpen,
    )
    if (revealId) field.showArrival(revealId)
    updateCountdowns()
    hint.hidden = pool.hidden
    const instruction = preview
      ? '轻点胶囊，写第一封信。'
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
  refresh()
  return {
    update(next) { rows = next; refresh() },
    revealCapsule(id) { refresh(id) },
    destroy() {
      clearTimeout(clock)
      document.removeEventListener('visibilitychange', updateCountdowns)
      field.destroy()
    },
  }
}

export function setCapsuleBadge(badge, count) {
  badge.textContent = count > 999 ? '999+' : String(count)
  badge.hidden = count === 0
}

export function capsuleDeliveryMessage(count) {
  const quantity = '零一两三四五六七八九十'[count] ?? count
  return `有${quantity}颗胶囊可以拆了`
}

export function mountEcho(root, options = {}) {
  let rows = options.rows || []
  let mode
  let panel, dialog
  const tabs = el('div', undefined, 'rf-tabs echo-tabs')
  tabs.setAttribute('role', 'group')
  tabs.setAttribute('aria-label', '回声视图')
  const area = el('section')
  const collection = {filter: options.initialFilter || 'all', mood:'', limit:10}
  const calendar = {}
  const choices = options.examples ? [['feed','日记'],['capsules','胶囊']] :
    [['feed','日记'],['calendar','日历'],['capsules','胶囊']]
  const controls = new Map()
  for (const [key,label] of choices) {
    const button = action(label, () => select(key))
    button.dataset.mode = key
    controls.set(key,button)
    tabs.append(button)
  }
  const capsules = controls.get('capsules')
  const badge = el('em', '', 'echo-due-count')
  capsules.append(badge)
  badge.setAttribute('aria-hidden', 'true')
  const isOpen = options.isOpen || openRecord
  let firstDue
  const notice = action('', () => openCapsule(firstDue), 'rf-notice')
  root.replaceChildren(tabs, notice, area)
  if (options.examples) {
    const demo = el('div',undefined,'book-demo')
    demo.append(el('span','示例日记 · 仅供浏览'), action('回到我的日记', options.onExitExamples))
    root.prepend(demo)
  }

  function newDialog(title) {
    dialog?.close()
    dialog = modal(title)
    return dialog
  }
  function openCapsule(row) {
    return openEchoCapsule(row, options, newDialog)
  }
  function showReady(row) {
    const box = newDialog('胶囊到时间了')
    box.dataset.readyId = row.id
    const open = action('拆开胶囊', () => openCapsule(row), 'rf-primary')
    box.append(el('p', '写于 ' + new Date(row.time).toLocaleString('zh-CN'), 'rf-muted'), open)
    const remove = capsuleDelete(box, options, () => row, 'ready')
    if (remove) box.append(remove)
    open.focus()
  }
  function inspectCapsule(row) {
    // The arrival banner opens the oldest letter directly. In the field the
    // author can instead choose a specific unopened letter to discard.
    if (options.onDeleteCapsule && !row.seen && isOpen(row)) showReady(row)
    else openCapsule(row)
  }
  function detail(row) {
    if (row.openAt) openCapsule(row)
    else options.onDetail?.(row)
  }
  function select(next) {
    if (!controls.has(next)) return
    if (mode === next) return
    options.onModeChange?.(next)
    render(next)
  }
  function render(next, due = dueCapsules(rows, isOpen)) {
    const count = due.length
    firstDue = due[0]
    notice.hidden = !count
    if (count) notice.textContent = `✉　${options.examples ? "示例 · " : ""}${capsuleDeliveryMessage(count)}`
    if (dialog?.open && dialog.dataset.sealedId) {
      const current = rows.find(row => row.id === dialog.dataset.sealedId)
      if (!current) dialog.close()
      else if (isOpen(current)) showReady(current)
    } else if (dialog?.open && dialog.dataset.readyId) {
      const current = rows.find(row => row.id === dialog.dataset.readyId)
      if (!current || current.seen || !isOpen(current)) dialog.close()
    }
    setCapsuleBadge(badge, count)
    capsules.setAttribute('aria-label', count ? `胶囊，${count} 颗到期未拆` : '胶囊')
    if (mode !== next) {
      panel?.destroy()
      panel = null
      area.replaceChildren()
      mode = next
      for (const [key,button] of controls) button.setAttribute('aria-pressed',String(key === mode))
      if (mode === 'capsules') {
        panel = mountCapsules(area, {...options, rows}, inspectCapsule)
        return
      }
      if (mode === 'calendar') {
        panel = mountCalendar(area, {...options, rows}, calendar)
        return
      }
    }
    if (mode !== 'feed') return panel.update(rows)
    panel?.destroy()
    panel = {destroy:renderCollection(area,rows,{...options,stamp},collection,detail)}
  }
  // A delivery is announced above the diary. Never move the reader to another view.
  render(controls.has(options.initialMode) ? options.initialMode : 'feed')
  return {
    select,
    revealCapsule(id) {
      select('capsules')
      panel.revealCapsule(id)
    },
    update(next, due) {
      rows = next
      render(mode,due)
    },
    destroy() { panel?.destroy(); dialog?.close() },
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
function calendarTitle(days, week) {
  const start = days[0], end = days.at(-1)
  if (!week) return `${start.getFullYear()} 年 ${start.getMonth() + 1} 月`
  const stamp = date => dateKey(date).replaceAll('-', '.')
  const sameYear = start.getFullYear() === end.getFullYear()
  return stamp(start) + ' – ' + (sameYear ? stamp(end).slice(5) : stamp(end))
}

// The grid, chart and summary must share the same local dates and visibility rules.
export function calendarPeriod(rows, cursor, period, now = new Date(), isOpen = openRecord) {
  const week = period === 'week'
  const dates = week ? daysInWeek(cursor) : monthDays(cursor.getFullYear(), cursor.getMonth())
  const groups = dates.map(date => ({
    date,
    key: dateKey(date),
    today: sameDay(date, now),
    future: date > now,
    items: [],
  }))
  const byDay = new Map(groups.map(group => [group.key, group]))
  for (const row of rows) {
    const group = byDay.get(dateKey(new Date(row.time)))
    if (group && !group.future && isOpen(row) && (!row.openAt || row.seen)) group.items.push(row)
  }
  for (const group of groups) {
    group.items.sort((a, b) => timeOf(b) - timeOf(a))
    group.mood = group.items.length ? moodOf(group.items[0]) : null
  }
  return {
    title: calendarTitle(dates, week),
    groups,
    entries: groups.flatMap(group => group.items),
    activeDays: groups.filter(group => group.items.length).length,
  }
}

function gridFor(groups, showDate) {
  const grid = el('div', undefined, 'rf-grid')
  for (const w of '一二三四五六日') grid.append(el('small', w))
  for (let i = 0; i < (groups[0].date.getDay() + 6) % 7; i++) grid.append(el('span'))
  for (const group of groups) {
    const { date, key, items, mood, future, today } = group
    const day = action('', () => showDate(group))
    day.dataset.day = key
    day.disabled = future
    day.append(el('span', String(date.getDate())))
    const face = el('i', future ? '' : '＋')
    if (mood) face.innerHTML = stamp(moods.indexOf(mood))
    else face.className = 'rf-unmarked'
    day.append(face)
    if (items.length > 1) {
      const count = el('b', items.length > 9 ? '9+' : String(items.length), 'rf-day-count')
      count.setAttribute('aria-hidden', 'true')
      day.append(count)
    }
    if (today) day.setAttribute('aria-current', 'date')
    const state = mood ? `${items.length} 条记录，最近心情${mood.name}` :
      future ? '尚未到来' : today ? '记下今天' : '补写日记'
    day.setAttribute('aria-label', `${date.getFullYear()} 年 ${shortDay(date)}，${state}`)
    grid.append(day)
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

function calendarReport({ groups, entries, activeDays }, state) {
  if (!entries.length) return el('p', '点日期，可以补写那一天。', 'rf-calendar-hint')
  const month = groups.length > 7
  const report = el('details', undefined, 'rf-chart rf-weekreport')
  report.open = !!state.expanded
  report.ontoggle = () => { if (report.isConnected) state.expanded = report.open }
  const header = el('summary')
  header.append(el('strong', '心情分布'),el('span', `${activeDays} 天 · ${entries.length} 条记录`))
  report.append(header)

  const bars = el('div', undefined, month ? 'rf-bars rf-bars-dense' : 'rf-bars')
  const high = Math.max(...groups.map(group => group.items.length))
  // Each date has an accessible button immediately above the decorative chart.
  bars.setAttribute('aria-hidden', 'true')
  for (const group of groups) {
    const { date, key, mood, items, future } = group
    const day = date.getDate()
    const slot = el('div', undefined, 'rf-bar-slot')
    slot.dataset.day = key
    const bar = el('div', undefined, 'rf-bar')
    if (!mood) bar.classList.add(future ? 'rf-bar-future' : 'rf-bar-empty')
    else {
      bar.style.setProperty('--mood', mood.color)
      const ratio = items.length / high
      if (month) {
        bar.style.height = `${Math.max(5, ratio * 88)}px`
        for (const [feeling, count] of tally(items)) {
          const slice = el('span')
          slice.style.background = feeling.color
          slice.style.flex = String(count)
          bar.append(slice)
        }
      } else {
        bar.style.height = `${48 + ratio * 76}px`
        const face = el('i')
        face.innerHTML = stamp(moods.indexOf(mood))
        bar.append(face, el('b', String(items.length)))
      }
    }
    const show = !month || day === 1 || day === groups.length || (day % 5 === 0 && day <= groups.length - 3)
    slot.append(bar, el('small', show ? String(day) : ''))
    bars.append(slot)
  }
  report.append(bars, distribution(entries))
  return report
}

export function mountCalendar(root, options = {}, state = {}) {
  let rows = options.rows || [], dialog, midnight
  // Keep just the chosen dates and controls when switching views, never old entries.
  let {period = 'month', cursor, selected} = state
  const isOpen = options.isOpen || openRecord
  function markSelection() {
    const today = root.querySelector('.rf-go-today')
    today.hidden = today.disabled = !cursor || sameDay(cursor, new Date())
    for (const node of root.querySelectorAll('[data-day]')) {
      const active = node.dataset.day === selected
      node.classList.toggle('rf-picked', active)
      if (node.tagName === 'BUTTON') node.setAttribute('aria-pressed', String(active))
    }
  }
  function showDate({ date, key, items: records, future }) {
    if (future || date > new Date()) return
    cursor = date
    selected = key
    markSelection()
    dialog?.close()
    if (options.onDay) return options.onDay(shortDay(date), records, new Date(date))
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
    if (!records.length) dialog.append(el('p', '当天还没有已打开的记录。', 'rf-empty'))
  }
  function render() {
    const now = new Date()
    clearTimeout(midnight)
    midnight = setTimeout(render, shiftDay(now, 1) - now + 100)
    if (cursor && cursor > now) cursor = null
    if (!cursor && selected) selected = dateKey(now)
    const anchor = cursor || now
    const data = calendarPeriod(rows, anchor, period, now, isOpen)
    const wrap = el('section', undefined, 'rf-calendar')
    const tools = el('div', undefined, 'rf-calendar-tools')
    const tabs = buttonGroup([['week', '周'], ['month', '月']], period, next => {
      period = next
      render()
    })
    tabs.setAttribute('role', 'group')
    tabs.setAttribute('aria-label', '日历视图')
    const today = action('今', () => {
      cursor = null
      selected = dateKey(new Date())
      render()
    }, 'rf-go-today')
    today.setAttribute('aria-label','回今天')
    today.title = '回今天'

    const range = el('header', undefined, 'rf-range')
    const move = dir => {
      const next = period === 'month'
        ? new Date(anchor.getFullYear(), anchor.getMonth() + dir, 1)
        : shiftDay(anchor, dir * 7)
      const now = new Date()
      cursor = next > now ? null : next
      selected = null
      render()
    }
    const prev = action('‹', () => move(-1))
    const next = action('›', () => move(1))
    prev.setAttribute('aria-label', period === 'month' ? '上个月' : '上一周')
    next.setAttribute('aria-label', period === 'month' ? '下个月' : '下一周')
    next.disabled = data.groups.some(group => group.today)
    const title = el('strong', data.title)
    title.setAttribute('aria-live', 'polite')
    range.append(prev, title, next)
    tools.append(range,today,tabs)
    wrap.append(tools,gridFor(data.groups,showDate),calendarReport(data,state))
    // Keep keyboard navigation in place across refreshes and period changes.
    const controls = '.rf-calendar-tools button'
    const focus = root.querySelector('button:focus')
    const day = focus?.dataset.day
    const control = focus ? [...root.querySelectorAll(controls)].indexOf(focus) : -1
    root.replaceChildren(wrap)
    markSelection()
    if (focus) {
      const target = day ? wrap.querySelector(`.rf-grid [data-day="${day}"]`) : wrap.querySelectorAll(controls)[control]
      const restore = target?.disabled ? wrap.querySelector('[aria-current="date"]') : target
      restore?.focus({ preventScroll: true })
    }
  }
  render()
  return {
    update(next) {
      rows = next
      render()
    },
    destroy() {
      Object.assign(state,{period,cursor,selected})
      clearTimeout(midnight)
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
  stars: {
    name: '星夜',
    illustrated: true,
    background: '#131c36',
    ink: '#fff8e8',
    accent: '#ffdfab',
    light: '#415786',
    title: '星夜收集册',
    message: '有些微光，隔了很久才照亮我。',
    paint: starlight,
  },
  sakura: {
    name: '花信',
    illustrated: true,
    background: '#f6c9c0',
    ink: '#5a3439',
    accent: '#954651',
    light: '#fffbf2',
    title: '一笺春色',
    message: '原来，一些寻常的日子也会开花。',
    paint: blossoms,
  },
}

export function canExportTheme(id) {
  return Object.hasOwn(palettes, id)
}

export function shareCardRows(rows, from, to) {
  return sortNew(rows.filter(row => {
    if (!inJournal(row)) return false
    const key = dateKey(new Date(row.time))
    return key >= from && key <= to
  }))
}

function circle(c, x, y, r, color) {
  c.beginPath()
  c.arc(x, y, r, 0, 2 * Math.PI)
  c.fillStyle = color
  c.fill()
}

// Deterministic artwork keeps the preview identical to the saved card.
function starlight(c) {
  const sky = c.createLinearGradient(0, 38, 0, 1162)
  sky.addColorStop(0, '#1e2e55')
  sky.addColorStop(.46, '#4f6299')
  sky.addColorStop(.64, '#35456d')
  sky.addColorStop(1, '#1b2949')
  c.fillStyle = sky
  c.fillRect(38, 38, 824, 1124)
  const glow = c.createRadialGradient(704, 188, 20, 704, 188, 151)
  glow.addColorStop(0, '#ffe7aa51')
  glow.addColorStop(1, '#ffefba00')
  circle(c, 704, 188, 151, glow)
  for (let i = 0; i < 110; i++) {
    const x = 56 + (i * 317) % 787, y = 60 + (i * i * 7 + i * 71) % 628
    if (x > 450 || y > 330) circle(c, x, y, 1 + i % 3 * .6, '#fff2d495')
  }
  c.fillStyle = '#ffe6ad'
  c.beginPath()
  c.arc(703, 183, 61, -.5 * Math.PI, .98, true)
  c.bezierCurveTo(671, 240, 654, 155, 703, 122)
  c.fill()
  for (const [x,y,r] of [[576,171,10],[780,120,7],[624,298,8],[810,378,11],[510,264,6]]) {
    c.beginPath()
    c.moveTo(x, y-r*1.5)
    c.lineTo(x+r*.27, y-r*.27)
    c.lineTo(x+r,y)
    c.lineTo(x+r*.27,y+r*.27)
    c.lineTo(x,y+r*1.5)
    c.lineTo(x-r*.27,y+r*.27)
    c.lineTo(x-r,y)
    c.lineTo(x-r*.27,y-r*.27)
    c.fill()
  }
  c.fillStyle = '#9395c44d'
  c.beginPath()
  c.moveTo(38, 574)
  c.bezierCurveTo(316, 677, 606, 764, 862, 525)
  c.lineTo(862, 727)
  c.lineTo(38, 727)
  c.fill()
  c.fillStyle = '#263959'
  c.beginPath()
  c.moveTo(38, 645)
  c.bezierCurveTo(391, 727, 616, 610, 862, 700)
  c.lineTo(862, 1162)
  c.lineTo(38, 1162)
  c.fill()
}

function blossoms(c) {
  const wash = c.createLinearGradient(100, 960, 690, 40)
  wash.addColorStop(0, '#fffaf3')
  wash.addColorStop(.65, '#fff3e7')
  wash.addColorStop(1, '#ffddd6')
  c.fillStyle = wash
  c.fillRect(38, 38, 824, 1124)
  circle(c, 707, 197, 108, '#f5ad9a57')
  c.strokeStyle = '#9c5251'
  c.lineCap = 'round'
  for (const [x,y,w] of [[570,221,5],[702,290,3],[631,108,3]]) {
    c.lineWidth = w
    c.beginPath()
    c.moveTo(868,83)
    c.quadraticCurveTo(764,175,x,y)
    c.stroke()
  }
  function petal(color) {
    c.fillStyle = color
    c.beginPath()
    c.moveTo(0,0)
    c.bezierCurveTo(-43,-30,-14,-60,0,-39)
    c.bezierCurveTo(17,-62,39,-26,0,0)
    c.fill()
  }
  for (const [x,y,s] of [[584,217,.66],[630,198,1],[679,129,.72],[734,179,1.15],[711,269,.65],[819,118,1.03],[785,216,.66],[813,1090,.96],[769,1116,.58]]) {
    c.save()
    c.translate(x,y)
    c.scale(s,s)
    c.rotate(x)
    for (let i=0;i<5;i++) {
      c.rotate(Math.PI*2/5)
      petal(['#f3a1a0','#dc707c','#ffece3'][Math.round(s*10)%3])
    }
    circle(c,0,0,7,'#da935f')
    for(let i=0;i<8;i++) {
      c.rotate(Math.PI/4)
      circle(c,0,11,2,'#fff4cd')
    }
    c.restore()
  }
  for (const [x,y,angle] of [[548,139,-.9],[667,322,1.2],[787,376,.8],[82,559,-.5],[804,795,1.4],[736,1088,-1]]) {
    c.save()
    c.translate(x,y)
    c.scale(.54,.54)
    c.rotate(angle)
    petal('#ec93879e')
    c.restore()
  }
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
function drawCard(canvas, rows, from, to, theme, quote) {
  const c = canvas.getContext('2d'),
    palette = palettes[theme]
  canvas.width = 900
  canvas.height = 1200
  c.fillStyle = palette.background
  c.fillRect(0, 0, 900, 1200)
  rounded(c, 38, 38, 824, 1124, 36, palette.light)
  if (palette.paint) {
    c.save()
    c.clip()
    palette.paint(c)
    c.restore()
  }
  c.fillStyle = palette.accent
  c.font = '500 25px sans-serif'
  c.fillText('回 声 日 记', 88, 122)
  c.fillStyle = palette.ink
  c.font = 'bold 60px serif'
  c.fillText(palette.title || '心情收集册', 82, 240)
  c.font = '25px sans-serif'
  c.fillText(
    `${from.replaceAll('-', '.')}   —   ${to.replaceAll('-', '.')}`,
    88,
    303,
  )
  const colors = tally(rows)
  const specimens = rows.slice(0, 24)
  specimens.forEach((row, i) => {
    const x = 145 + (i % 6) * 121 + (palette.illustrated ? Math.max(0,6-specimens.length)*60.5 : 0),
      y = 421 + Math.floor(i / 6) * 83 + (palette.illustrated ? (4-Math.ceil(specimens.length/6))*32 : 0),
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
  const line = quote || palette.message || '把这一刻，留给未来的自己。'
  wrapLine(c, line.replace(/\s+/g, ' '), 710).forEach((str, i) =>
    c.fillText(str, 88, 830 + i * 42),
  )
  c.strokeStyle = palette.background
  c.beginPath()
  c.moveTo(88, 934)
  c.lineTo(812, 934)
  c.stroke()
  qrStamp(c, 'https://echo-diary-steel.vercel.app/', 86, 970)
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
export function mountShare(root, options = {}) {
  let rows = options.rows || [],
    file = null,
    generation = 0,
    dialog = null,
    refreshPreview = null
  function launch(previous) {
    const box = modal('导出心情卡片')
    dialog = box
    const picker = el('section', undefined, 'rf-card-options')
    const from = el('input'),
      to = el('input')
    from.type = to.type = 'date'
    from.value = previous?.from || dateKey(shiftDay(new Date(), -6))
    to.value = previous?.to || dateKey(new Date())
    const dates = el('div', undefined, 'rf-card-dates')
    dates.append(control('开始日期', from), control('结束日期', to))
    let theme = canExportTheme(previous?.theme) ? previous.theme : 'paper'
    const themes = el('div', undefined, 'rf-themes')
    themes.setAttribute('role','group')
    themes.setAttribute('aria-label','卡片主题')
    for (const [id, p] of Object.entries(palettes)) {
      const opt = action('', () => {
        theme = id
        for (const button of themes.children)
          button.setAttribute('aria-pressed',String(opt === button))
        paint(false)
      })
      opt.setAttribute('aria-label',p.name)
      opt.setAttribute('aria-pressed',String(id === theme))
      const swatch = el('i',p.illustrated ? '✦' : '')
      swatch.style.background = p.background
      swatch.style.color = p.ink
      opt.append(swatch,el('span',p.name))
      themes.append(opt)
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
      if (globalThis.echoDevice)
        return globalThis.echoDevice.share(file, file.name).catch(() => {
          status.textContent = '分享已取消或未完成。'
        })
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
          if (globalThis.echoDevice) return download()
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
      const chosen = valid ? shareCardRows(rows,from.value,to.value) : []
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
      if (!chosen.length) {
        canvas.width = 0
        return
      }
      drawCard(
        canvas,
        chosen,
        from.value,
        to.value,
        theme,
        hide.checked ? '' : quote.value,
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
    for (const input of [from, to]) input.onchange = () => {
      hide.checked = true
      paint(true)
    }
    hide.onchange = () => paint(false)
    quote.oninput = () => paint(false)
    const actions = el('div', undefined, 'rf-actions')
    actions.append(save, share)
    picker.append(dates, themes, privacy, quoteLabel)
    box.append(picker, canvas, status, actions)
    box.addEventListener(
      'close',
      () => {
        if (box !== dialog) return
        generation++
        file = null
        refreshPreview = null
        dialog = null
      },
      { once: true },
    )
    refreshPreview = () => {
      hide.checked = true
      paint(true)
    }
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
