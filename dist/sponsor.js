// Signed placements only: {name, copy, href, startsAt, endsAt}.
// Use ISO timestamps with an explicit offset, e.g. 2027-01-01T00:00:00+08:00.
// Public text and a direct HTTPS landing page only. No SDK or diary context.
const placements = []
const dismissedKey = 'echo-sponsor-dismissed-v1'
let dismissed = false

function validText(value, limit) {
  return typeof value === 'string' && value.trim() && [...value.trim()].length <= limit &&
    !/[\p{Cc}\p{Bidi_Control}\u2028\u2029]/u.test(value)
}

export function sponsorLink(value) {
  if (!value || typeof value !== 'object') return null
  const {name, copy, href} = value
  if (!validText(name, 16) || !validText(copy, 42) || !validText(href, 512)) return null
  if (!/^https:\/\/[^/:@?#]+(?:\/[^?#]*)?$/i.test(href) || /[\s\\]/.test(href)) return null
  try {
    const url = new URL(href)
    if (!url.hostname.includes('.') || /\.(?:\d+|localhost|local)$/i.test(url.hostname)) return null
    if (!validText(decodeURIComponent(url.pathname), 512)) return null
    return {name: name.trim(), copy: copy.trim(), href: url.href}
  } catch {
    return null
  }
}

function timestamp(value) {
  const iso = /^(\d{4}-\d\d-\d\d)T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00))$/
  if (typeof value !== 'string' || !iso.test(value)) return NaN
  const time = Date.parse(value)
  // Some browsers normalize impossible dates such as February 30 to March.
  const date = value.slice(0, 10)
  return Number.isFinite(time) && new Date(date).toISOString().startsWith(date) ? time : NaN
}

// Reject the whole schedule on invalid dates, creatives or conflicting bookings.
export function sponsorSchedule(entries) {
  if (!Array.isArray(entries)) return []
  const slots = []
  for (const entry of entries) {
    const sponsor = sponsorLink(entry)
    if (!sponsor) return []
    const start = timestamp(entry.startsAt)
    const end = timestamp(entry.endsAt)
    if (!(start < end)) return []
    slots.push({start, end, sponsor})
  }
  slots.sort((a, b) => a.start - b.start)
  return slots.some((slot, i) => i && slot.start < slots[i-1].end) ? [] : slots
}

function message(slot, onPlus, refresh) {
  const sponsor = slot?.sponsor
  const label = document.createElement('small')
  label.textContent = sponsor ? '广告 · 品牌赞助' : '广告 · 自有推广'
  const name = document.createElement('strong')
  name.textContent = sponsor?.name || '回声 Plus'
  const copy = document.createElement('span')
  copy.textContent = sponsor?.copy || '读一封月信，给小云朵换件新衣。'
  const link = document.createElement(sponsor ? 'a' : onPlus ? 'button' : 'div')
  link.className = 'sponsor-message'
  if (sponsor) {
    link.href = sponsor.href
    link.target = '_blank'
    link.rel = 'noopener noreferrer sponsored'
    link.referrerPolicy = 'no-referrer'
    link.onclick = event => {
      // Background tabs may wake up before the expiry timer runs.
      const now = Date.now()
      if (now < slot.start || now >= slot.end || navigator.onLine === false) {
        event.preventDefault()
        refresh()
      }
    }
  } else if (onPlus) {
    link.type = 'button'
    link.onclick = () => onPlus()
  }
  link.append(label, name, copy)
  return link
}

export function mountSponsor(root, {onPlus, campaigns = placements} = {}) {
  try { dismissed ||= sessionStorage.getItem(dismissedKey) === '1' } catch {}
  if (dismissed) return () => {}

  const slots = document.querySelector('meta[name=echo-offline]') ? [] : sponsorSchedule(campaigns)
  const card = document.createElement('aside')
  card.className = 'sponsor-card'
  const hide = document.createElement('button')
  hide.className = 'sponsor-hide'
  hide.type = 'button'
  hide.setAttribute('aria-label', '本次关闭广告')
  hide.textContent = '×'

  let timer, current, disposed = false
  const events = ['pageshow', 'online', 'offline']
  function refresh() {
    if (disposed) return
    clearTimeout(timer)
    const now = Date.now()
    const next = slots.find(slot => slot.end > now)
    const active = next && next.start <= now && navigator.onLine !== false ? next : null
    if (current !== active) {
      current = active
      card.replaceChildren(message(active, onPlus, refresh), hide)
    }
    if (next) {
      const boundary = next.start > now ? next.start : next.end
      timer = setTimeout(refresh, Math.min(boundary - now, 2147483647))
    }
  }
  function dispose() {
    if (disposed) return
    disposed = true
    clearTimeout(timer)
    if (slots.length) {
      document.removeEventListener('visibilitychange', refresh)
      for (const type of events) window.removeEventListener(type, refresh)
    }
    card.remove()
  }
  hide.onclick = () => {
    dismissed = true
    try { sessionStorage.setItem(dismissedKey, '1') } catch {}
    dispose()
  }
  if (slots.length) {
    document.addEventListener('visibilitychange', refresh)
    for (const type of events) window.addEventListener(type, refresh)
  }
  refresh()
  root.append(card)
  return dispose
}
