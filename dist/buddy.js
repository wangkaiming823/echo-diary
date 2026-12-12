// 陪伴云朵：只做陪伴，不说安慰或评价的话；心情只来自用户手选。
// 颜色复制自 reflection.js 的 moods（那份文件不导出这组颜色），顺序与 storage.js 的 moods 一致：
// 平静、开心、期待、难过、紧张、疲惫。
const COLORS = ['#aed6d9', '#f5d783', '#b9d6a9', '#b4c2e6', '#c7b5d8', '#d9d1bd']
const NEUTRAL = '#f6f2e7'
const MOUTHS = {
  neutral: 'M64 82 Q70 85 76 82',
  0: 'M63 81 Q70 86 77 81',
  1: 'M61 79 Q70 91 79 79',
  2: 'M66 82 a4 4.5 0 1 0 8 0 a4 4.5 0 1 0 -8 0',
  3: 'M63 86 Q70 79 77 86',
  4: 'M61 84 q3 -3 6 0 t6 0 t6 0',
  5: 'M64 84 L76 84',
}
const STATES = new Set(['idle', 'listening', 'waiting', 'cancel', 'done', 'saved', 'denied'])
const SVG = `<svg class="bd-svg" viewBox="0 0 140 124" aria-hidden="true" focusable="false">
  <ellipse class="bd-shadow" cx="70" cy="116" rx="34" ry="5"/>
  <g class="bd-float"><g class="bd-tilt"><g class="bd-squash">
    <g class="bd-outline">
      <circle cx="45" cy="66" r="24"/><circle cx="70" cy="52" r="30"/><circle cx="96" cy="66" r="24"/>
      <rect x="24" y="62" width="94" height="36" rx="18"/>
    </g>
    <g class="bd-body">
      <circle cx="45" cy="66" r="24"/><circle cx="70" cy="52" r="30"/><circle cx="96" cy="66" r="24"/>
      <rect x="24" y="62" width="94" height="36" rx="18"/>
    </g>
    <g class="bd-eyes">
      <ellipse class="bd-eye" cx="58" cy="70" rx="4.2" ry="5.6"/>
      <ellipse class="bd-eye" cx="82" cy="70" rx="4.2" ry="5.6"/>
    </g>
    <ellipse class="bd-cheek" cx="48" cy="80" rx="5.5" ry="3.2"/>
    <ellipse class="bd-cheek" cx="92" cy="80" rx="5.5" ry="3.2"/>
    <path class="bd-mouth" d="${MOUTHS.neutral}"/>
    <g class="bd-pen">
      <rect x="101" y="52" width="7" height="27" rx="2"/>
      <path d="M101 79 L104.5 88 L108 79 Z"/>
    </g>
    <circle class="bd-paw bd-paw-l" cx="50" cy="98" r="7"/>
    <circle class="bd-paw bd-paw-r" cx="90" cy="98" r="7"/>
  </g></g></g>
</svg>`

const reducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

export function mountBuddy(container) {
  const root = document.createElement('div')
  root.className = 'buddy'
  root.dataset.state = 'idle'
  root.dataset.mood = 'neutral'
  root.innerHTML = SVG
  const bubble = document.createElement('p')
  bubble.className = 'bd-bubble'
  bubble.hidden = true
  root.prepend(bubble)
  const mouth = root.querySelector('.bd-mouth')
  // 两只眼睛共用一个随机起点，让每次打开时眨眼的时刻不一样。
  root.style.setProperty('--blink-delay', `${-(Math.random() * 5).toFixed(2)}s`)
  root.style.setProperty('--bd-fill', NEUTRAL)
  root.style.setProperty('--level', '0')
  container.append(root)

  let settle = 0
  let frame = 0
  let target = 0
  let current = 0

  function tick() {
    current += (target - current) * 0.3
    if (Math.abs(target - current) < 0.005) current = target
    root.style.setProperty('--level', current.toFixed(3))
    frame = current === target ? 0 : requestAnimationFrame(tick)
  }
  function setLevel(value) {
    target = Math.min(1, Math.max(0, Number(value) || 0))
    if (reducedMotion()) {
      target = current = 0
      root.style.setProperty('--level', '0')
      return
    }
    if (!frame) frame = requestAnimationFrame(tick)
  }
  function setState(state, settleMs = 0) {
    if (!STATES.has(state)) return
    clearTimeout(settle)
    if (root.dataset.state === state && (state === 'done' || state === 'saved')) {
      // 重新触发一次性的点头 / 小跳。
      root.dataset.state = 'idle'
      void root.offsetWidth
    }
    root.dataset.state = state
    if (state !== 'listening' && state !== 'waiting') setLevel(0)
    if (settleMs > 0) settle = setTimeout(() => setState('idle'), settleMs)
  }
  function setMood(mood) {
    const known = Number.isInteger(mood) && mood >= 0 && mood < COLORS.length
    root.dataset.mood = known ? String(mood) : 'neutral'
    root.style.setProperty('--bd-fill', known ? COLORS[mood] : NEUTRAL)
    mouth.setAttribute('d', MOUTHS[known ? mood : 'neutral'])
  }
  function say(text) {
    bubble.textContent = text || ''
    bubble.hidden = !text
  }
  return {
    element: root,
    setState,
    setMood,
    setLevel,
    say,
    // 动画时长：减少动态效果时为 0，供调用方在切换界面前等待。
    motionMs: (ms) => (reducedMotion() ? 0 : ms),
    destroy() {
      clearTimeout(settle)
      cancelAnimationFrame(frame)
      frame = 0
      root.remove()
    },
  }
}
