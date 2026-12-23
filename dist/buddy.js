// 小云朵只呈现当前心情，录音时随音量轻轻起伏。
// 颜色复制自 reflection.js 的 moods（那份文件不导出这组颜色），顺序与 storage.js 的 moods 一致：
// 平静、开心、期待、难过、紧张、疲惫。
const COLORS = ['#aed6d9', '#f5d783', '#b9d6a9', '#b4c2e6', '#c7b5d8', '#d9d1bd']
const NEUTRAL = '#f6f2e7'
export const cloudLooks = [
  { id: 'classic', name: '原味云朵' },
  { id: 'sprout', name: '小芽' },
  { id: 'night', name: '星星睡帽' },
  { id: 'bloom', name: '春日花冠' },
  { id: 'cat', name: '橘猫耳朵', days: 1 },
  { id: 'bear', name: '蜂蜜小熊', days: 10 },
]

export function setCloudLook(id) {
  document.documentElement.dataset.cloudLook =
    cloudLooks.some(look => look.id === id) ? id : 'classic'
}

function flower(x, y, color) {
  return `<path fill="${color}" d="M${x-3} ${y-3} c0-6 7-6 7 0 c6-2 7 5 2 6 c2 5-4 8-6 3 c-4 5-9 0-6-4 c-5-2-2-8 3-5Z"/>
    <circle cx="${x}" cy="${y}" r="2.6" fill="#ffcb62" stroke-width="1.2"/>`
}

const LOOKS = `<g class="bd-accessories">
  <g class="bd-sprout">
    <ellipse cx="70" cy="27" rx="6" ry="2.2" fill="#486452" opacity=".13" stroke="none"/>
    <path d="M70 26Q68 20 72 14" fill="none" stroke-width="2.6"/>
    <path fill="#8fc789" d="M70 20Q56 22 53 9Q68 6 70 20Z"/>
    <path fill="#beda82" d="M71 17Q69 4 88 4Q86 19 71 17Z"/>
    <path d="M62 14L69 19M71 17L79 11" stroke-width="1.4" fill="none"/>
  </g>
  <g class="bd-night">
    <path fill="#7782b6" d="M43 32C51 0 103-11 110 29Q103 18 93 22L90 27Q68 16 43 35Z"/>
    <path fill="#5f6a9e" stroke="none" d="M80 22Q94 10 103 20Q95 18 92 23L90 29Z"/>
    <path stroke-width="1.5" fill="none" d="M84 20Q90 14 97 15"/>
    <path fill="#fff6dc" d="M39 37C41 19 73 9 93 22C98 26 94 34 89 32C70 22 54 29 47 41C44 45 38 43 39 37Z"/>
    <circle cx="110" cy="29" r="7.5" fill="#fff6dc"/>
    <path fill="#ffdb84" stroke-width="1.4" d="M53 20L58 21L61 17L63 22L68 23L64 27L64 32L59 29L54 31L55 25Z"/>
    <path fill="#ffe7a4" stroke="none" d="M79 5L80.4 9L84 10L80.4 11.5L79 15L77.6 11.5L74 10L77.6 9Z"/>
    <g stroke="none" fill="#fff9ea">
      <circle cx="68" cy="14" r="1.5"/><circle cx="92" cy="10" r="1.5"/>
      <circle cx="108" cy="27" r="2.8" fill="#fff"/>
    </g>
  </g>
  <g class="bd-bloom" stroke-width="1.65">
    <path fill="#97bf89" d="M45 45Q35 42 33 31Q43 30 47 36Q44 28 49 19Q57 22 58 29Q55 20 58 12Q66 13 70 24Q74 13 83 12Q86 20 82 28Q85 21 92 19Q96 28 94 34Q100 28 108 30Q105 42 95 44Q71 19 45 45Z"/>
    ${flower(46,40,'#fff7e3')}
    ${flower(94,39,'#fff7e3')}
    ${flower(56,29,'#f5a4a6')}
    ${flower(84,28,'#f5a4a6')}
    ${flower(70,24,'#fff7e3')}
  </g>
  <g class="bd-cat">
    <path fill="#f6ad62" d="M34 45Q25 13 33 9Q38 6 56 23Q70 18 84 23Q102 6 107 9Q115 13 106 45L96 48Q90 36 79 36Q73 36 70 40Q67 36 61 36Q50 36 44 48Z"/>
    <path fill="#f69789" stroke-width="1.45" d="M38 35Q33 15 38 18L48 27Q43 29 38 35ZM102 35Q107 15 102 18L92 27Q97 29 102 35Z"/>
    <path fill="#bd692f" stroke="none" d="M60 23L64 22Q66 35 60 23ZM67 21H73Q70 42 67 21ZM76 22L80 23Q74 35 76 22Z"/>
    <path fill="none" stroke-width="1.7" d="M42 76L32 73M41 80L30 81M98 76L108 73M99 80L110 81"/>
  </g>
  <g class="bd-bear">
    <g fill="#c7854d" stroke-width="2.3">
      <circle cx="44" cy="25" r="15"/><circle cx="96" cy="25" r="15"/>
    </g>
    <g fill="#ffe1ab" stroke-width="1.4">
      <circle cx="44" cy="25" r="8"/><circle cx="96" cy="25" r="8"/>
    </g>
    <path fill="#e6ac67" d="M37 45Q41 17 70 17Q99 17 103 45L96 47Q89 32 70 32Q51 32 44 47Z"/>
    <path fill="#ffcd4e" stroke-width="1.65" d="M50 25Q68 9 90 24Q91 30 86 30Q80 29 81 37Q81 44 76 43Q72 43 72 37Q72 31 67 32Q56 36 56 29Q49 32 50 25Z"/>
    <path fill="none" stroke="#fff7ce" stroke-width="2.2" d="M62 23Q67 21 71 22"/>
    <g stroke-width="1.6">
      <path fill="#fffdf1" d="M98 37Q94 25 101 27Q105 28 102 34Q112 29 109 36Q107 40 98 37Z"/>
      <path fill="#ffdc63" d="M94 35C102 31 110 40 106 45C101 51 89 46 90 40Q90 37 94 35Z"/>
      <path fill="none" stroke-width="3" d="M101 36L97 46"/>
      <circle cx="94" cy="40" r="1.2" stroke="none" fill="var(--bd-ink)"/>
    </g>
  </g>
</g>`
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
// 同一条轮廓叠底色和柔光，换心情时只需更新底色。渐变仅在本实例内引用。
const silhouette = 'M42 42C46 29 56 22 70 22S95 30 98 42C115 43 125 61 118 77C119 90 110 99 97 99H44C31 99 22 90 23 77C16 61 26 43 42 42Z'
let nextBuddy = 0
const eye = x => `<g class="bd-eye">
  <ellipse cx="${x}" cy="70" rx="4.2" ry="5.4"/>
  <circle cx="${x-1.1}" cy="68.2" r="1.35" fill="#fffef7"/>
  <path d="M${x+.4} 73.5q1.4-.2 1.8-1.6" stroke="#fff" stroke-opacity=".33" stroke-linecap="round" fill="none"/>
</g>`
const paw = (side,x) => `<g class="bd-paw bd-paw-${side}">
  <circle cx="${x}" cy="98" r="7.2"/>
  <path d="M${x-4.4} 96q1.3-3.3 4.8-3" stroke="#fff" stroke-opacity=".36" stroke-width="1.8" stroke-linecap="round" fill="none"/>
</g>`

function buddySvg() {
  const light = 'echo-buddy-light-' + ++nextBuddy
  return `<svg class="bd-svg" viewBox="0 0 140 124" aria-hidden="true" focusable="false">
  <defs>
    <radialGradient id="${light}" cx=".4" cy=".3" r=".75">
      <stop stop-color="#fffdf3" stop-opacity=".46"/>
      <stop offset=".63" stop-color="#fffdf3" stop-opacity=".12"/>
      <stop offset="1" stop-color="#746051" stop-opacity=".26"/>
    </radialGradient>
    <radialGradient id="${light}-soft">
      <stop stop-color="#fffdf3" stop-opacity=".42"/>
      <stop offset="1" stop-color="#fffdf3" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <ellipse class="bd-shadow" cx="70" cy="116" rx="32" ry="4.4"/>
  <g class="bd-float"><g class="bd-tilt"><g class="bd-squash">
    <path class="bd-body" d="${silhouette}"/>
    <path d="${silhouette}" fill="url(#${light})" stroke="var(--bd-ink)" stroke-width="2.25" stroke-linejoin="round"/>
    <g fill="url(#${light}-soft)">
      <ellipse cx="62" cy="39" rx="18" ry="11" transform="rotate(-24)"/>
      <ellipse cx="37" cy="58" rx="13" ry="8" transform="rotate(-42)"/>
      <ellipse cx="104" cy="56" rx="11" ry="7" transform="rotate(38)"/>
    </g>
    <g fill="none" stroke-linecap="round">
      <path d="M24 67Q29 90 46 91Q69 94 94 91Q111 89 117 67Q120 97 97 98H44Q20 97 24 67Z" fill="#7e6250" opacity=".09"/>
      <path class="bd-stitch" d="M45 46C52 20 88 20 95 46Q119 49 113 76Q112 94 96 94H45Q28 94 28 76Q21 49 45 46Z" stroke="#6e6559" stroke-dasharray="2.15 3.45" stroke-width="1.15" opacity=".38"/>
    </g>
    ${LOOKS}
    <g class="bd-cheek">
      <ellipse cx="48" cy="80" rx="6" ry="3.5"/><ellipse cx="92" cy="80" rx="6" ry="3.5"/>
      <path d="M46 81l1.2-2M49 81l1.2-2M90 81l1.2-2M93 81l1.2-2" stroke="#fff3e4" stroke-width="1.3" stroke-linecap="round"/>
    </g>
    <g class="bd-eyes">
      ${eye(58)}${eye(82)}
      <path class="bd-grin" d="M53 71q5-9 10 0m14 0q5-9 10 0"/>
      <path class="bd-doze" d="M53 70q4 4 9 0m16 0q4 4 9 0"/>
    </g>
    <path class="bd-brows" d="M53 62q3 .5 6-2.5m22 0q3 3 6 2.5"/>
    <path class="bd-mouth" d="${MOUTHS.neutral}"/>
    <g class="bd-pen">
      <rect x="101" y="52" width="7" height="27" rx="2"/>
      <path d="M101 79 L104.5 88 L108 79 Z"/>
    </g>
    ${paw('l',50)}${paw('r',90)}
  </g></g></g>
</svg>`
}

const reducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

export function mountBuddy(container) {
  const root = document.createElement('div')
  root.className = 'buddy'
  root.dataset.state = 'idle'
  root.dataset.mood = 'neutral'
  root.innerHTML = buddySvg()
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
