// For a signed placement, replace null with {name, copy, href}.
// Only public text and a direct HTTPS landing page. No ad SDK or diary context.
const placement = null
const dismissedKey = 'echo-sponsor-dismissed-v1'
let dismissed = false

export function sponsorLink(value) {
  if (!value || typeof value !== 'object') return null
  const {name, copy, href} = value
  if (![name, copy, href].every(field => typeof field === 'string' && field.trim())) return null
  try {
    const url = new URL(href)
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return null
    return {name: name.trim(), copy: copy.trim(), href: url.href}
  } catch {
    return null
  }
}

export function mountSponsor(root, {onPlus} = {}) {
  try { dismissed ||= sessionStorage.getItem(dismissedKey) === '1' } catch {}
  if (dismissed) return () => {}

  const sponsor = document.querySelector('meta[name=echo-offline]') ? null : sponsorLink(placement)
  const card = document.createElement('aside')
  card.className = 'sponsor-card'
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
  } else if (onPlus) {
    link.type = 'button'
    link.onclick = () => onPlus()
  }
  link.append(label, name, copy)
  const hide = document.createElement('button')
  hide.className = 'sponsor-hide'
  hide.type = 'button'
  hide.setAttribute('aria-label', '本次关闭广告')
  hide.textContent = '×'
  const dispose = () => card.remove()
  hide.onclick = () => {
    dismissed = true
    try { sessionStorage.setItem(dismissedKey, '1') } catch {}
    dispose()
  }
  card.append(link, hide)
  root.append(card)
  return dispose
}
