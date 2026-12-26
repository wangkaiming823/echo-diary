// 小信使在首页和花园中可以同时出现，图形无需引用页面中的渐变或 ID。
export const visitorNames = ['橘子猫', '垂耳兔', '小蓝鸟']

const both = art => art + '<g transform="translate(120 0) scale(-1 1)">' + art + '</g>'
const eyes = (x,y) => `<g class="post-eyes" stroke="none" fill="#403f38">${both(`
  <ellipse cx="${x}" cy="${y}" rx="4.4" ry="5.6"/>
  <circle fill="#fffdf5" cx="${x-1.2}" cy="${y-1.9}" r="1.5"/>
  <path fill="none" stroke="#a89378" stroke-width="1.15" d="M${x} ${y+3.7}q1.6-.2 2-1.5"/>`)}</g>`
const cheeks = both(`<ellipse fill="#f5a593" stroke="none" cx="33" cy="53" rx="8" ry="4.1"/>
  <path fill="none" stroke="#ffdbbe" stroke-width="1.4" d="M30 54l1-2m3 2 1-2"/>`)

const letter = `<g transform="rotate(-6 60 81)" stroke="#705840" stroke-width="2">
  <rect x="36" y="66" width="48" height="30" rx="4" fill="#f5deba"/>
  <path fill="#fff1d1" stroke="#d6a97d" stroke-width="1.4" d="M38 94l21-17 23 17"/>
  <path fill="#fff9e6" d="M37 69Q37 66 41 66H79Q83 66 83 69L63 83Q60 85 57 83Z"/>
  <path fill="#e96051" stroke="#a34f3a" stroke-width="1.3" d="M60 79C54 72 48 81 60 88C72 81 66 72 60 79Z"/>
  <path fill="none" stroke="#ffc1a4" stroke-width="1.6" d="M55.5 80l1-1"/>
</g>`

function paws(mail) {
  return both(`<g transform="translate(${mail ? '36 79' : '47 79'}) rotate(${mail ? 20 : 36})">
      <ellipse rx="9.2" ry="7.2" fill="#f0d8b8" stroke-width="2.1"/>
      <ellipse cx="-.5" cy="-1.1" rx="7.9" ry="5" stroke="none" fill="#fff8e6"/>
      <path fill="none" stroke="#ba9475" stroke-width="1.35" d="M5 3l2 1M2 4l1 2"/>
    </g>`)
}
const feet = both(`<ellipse cx="41" cy="96" rx="11.5" ry="7.5" fill="#f2dcbc"/>
  <ellipse cx="41" cy="94.8" rx="9.8" ry="5.3" fill="#fff8e7" stroke="none"/>
  <path stroke="#c89e7f" stroke-width="1.6" d="M38 99l-.5 2m5-2v2"/>`)

function cat(mail) {
  return `<g stroke="#5f4938">
    <path fill="#f2ad5c" d="M75 89Q99 92 101 77C102 72 98 67 103 63C115 56 122 80 109 92Q100 103 78 100Z"/>
    <path fill="#fff1d7" stroke="none" d="M103 77C103 71 100 67 104 64Q113 60 114 74Q109 71 103 77"/>
    <path fill="none" stroke="#c57438" stroke-width="3.8" d="M112 81l-6-1m1 10-5-4m-5 9-3-6"/>
    <path fill="#f6ad59" d="M39 56Q29 62 28 83Q25 101 60 100Q94 101 92 83Q91 62 81 56Z"/>
    <ellipse fill="#fff0d3" cx="60" cy="83" rx="21" ry="15" stroke="none"/>
    ${feet}
    <path fill="#508a79" d="M28 58Q60 55 92 58Q84 71 60 78Q36 71 28 58Z"/>
    <g transform="rotate(-4 60 41)">
      <path fill="#f9b665" d="M16 37Q13 6 22 5Q30 4 45 17Q60 13 74 17Q91 2 98 6Q104 9 103 37C115 66 82 69 60 69C39 69 5 66 16 37Z"/>
      ${both(`<path fill="#f5927f" stroke="#ad6445" stroke-width="1.6" d="M23 29Q20 9 26 14L36 21Q29 23 23 29Z"/>
      <path fill="#cb7135" stroke="none" d="M18 37Q39 39 16 43ZM16 47Q35 45 17 52Z"/>`)}
      <path fill="#cf7536" stroke="none" d="M47 18Q53 33 53 17ZM56 16Q60 42 64 16ZM67 17Q67 33 73 18Z"/>
      <path fill="none" stroke="#ffda95" stroke-width="3.7" d="M31 31Q35 27 40 26m6-2h.4"/>
      <path fill="#ffe2b3" stroke="none" d="M20 57Q58 69 100 56Q92 67 60 67Q29 67 20 57"/>
      <path fill="#fff4de" stroke="none" d="M19 55C27 43 42 56 54 38Q60 30 66 38C78 56 91 43 101 55Q95 66 60 66Q28 66 19 55Z"/>
      ${cheeks}${eyes(42,43)}
      <path fill="#b45e46" stroke-width="1.7" d="M56 49Q60 47 64 49Q60 56 56 49Z"/>
      <path fill="none" stroke-width="2" d="M53 54Q56 59 60 53Q64 59 67 54"/>
      ${both('<path fill="none" stroke-width="2.1" d="M22 52L7 49M22 57L9 61"/>')}
    </g>
    ${mail ? letter : ''}${paws(mail)}
  </g>`
}

function rabbit(mail) {
  return `<g stroke="#665243">
    <path fill="#f3debf" d="M36 54Q26 71 29 85Q31 101 60 100Q92 101 91 85Q94 71 84 54Z"/>
    <ellipse cx="59" cy="82" rx="23" ry="16" fill="#fff8e4" stroke="none"/>
    ${feet}
    <path fill="#e58870" d="M30 57Q61 64 90 57Q93 73 60 75Q28 73 30 57Z"/>
    <g transform="rotate(4 60 41)">
      ${both(`<path fill="#e8bf93" d="M37 15C13 4 0 34 5 56C8 70 22 65 27 51Z"/>
        <path fill="#e39d85" stroke="none" d="M22 25Q2 54 15 58Q21 59 25 41Z"/>`)}
      <path fill="#fff6e4" d="M21 42C20 19 39 7 60 8Q99 8 99 42C103 62 86 69 60 69C33 69 16 62 21 42Z"/>
      <path fill="#f1dabc" stroke="none" d="M22 45Q31 67 64 64Q92 63 98 44Q100 67 60 67Q18 67 22 45Z"/>
      <path fill="none" stroke="#fffef6" stroke-width="4" d="M36 23Q43 16 56 15"/>
      ${cheeks}${eyes(43,42)}
      <path fill="#e7917d" stroke-width="1.6" d="M56 47Q60 45 64 47Q60 54 56 47Z"/>
      <path fill="none" stroke-width="2" d="M55 54Q60 53 60 50Q60 53 65 54"/>
      <path fill="#85aa76" stroke-width="1.8" d="M83 19Q82 6 96 6Q97 17 83 19Z"/>
      <path fill="#ffce66" stroke-width="1.9" d="M75 14C69 5 81 1 83 11C90 5 97 16 88 19C97 24 89 32 82 25C78 34 68 27 73 21C63 20 66 10 75 14Z"/>
      <circle cx="80" cy="18" r="4.4" fill="#fffcdd" stroke-width="1.5"/>
    </g>
    ${mail ? letter : ''}${paws(mail)}
  </g>`
}

function bird(mail) {
  return `<g stroke="#384c50">
    ${both('<path fill="#f1b45c" d="M48 89Q53 99 44 102C30 107 23 98 39 93Z"/>')}
    <path fill="#80b3c7" d="M19 57Q17 23 50 16C44 9 50 1 62 13C66 0 82 3 72 16Q106 21 102 58C115 87 87 97 60 97Q4 98 19 57Z"/>
    <path fill="#5c8ea7" stroke="none" d="M22 53Q14 86 59 89Q106 94 100 48C113 82 93 95 60 95Q6 96 22 53Z"/>
    <path fill="#fff3d7" stroke="none" d="M26 51Q25 24 48 31Q58 34 60 46Q72 18 91 37Q97 45 94 60Q100 89 61 94Q19 92 26 51Z"/>
    <path fill="none" stroke="#b3d6da" stroke-width="3.6" d="M34 30Q41 24 47 24M53 23h2"/>
    ${cheeks}${eyes(42,44)}
    <path fill="#f7b14a" stroke-width="2" d="M50 52Q60 41 70 52Q60 65 50 52Z"/>
    <path fill="none" stroke="#99623c" stroke-width="1.4" d="M53 52Q60 55 67 52"/>
    <path fill="none" stroke="#e2bb82" stroke-width="2" d="M47 68q4 5 8 0m4 8q4 5 8 0m1-10q4 5 8 0"/>
    ${mail ? letter : ''}
    ${both(`<g transform="rotate(${mail ? -18 : 14} 22 60)">
      <path fill="#689db8" d="M18 53Q9 62 12 78Q15 91 23 84Q32 91 33 78Q34 61 18 53Z"/>
      <path fill="none" stroke="#b5d5d8" stroke-width="3" d="M17 75l1 4m5-7 2 5"/>
    </g>`)}
  </g>`
}

const visitors = [cat, rabbit, bird]
export function visitorSvg(kind = 0, mail = true) {
  const paint = Number.isInteger(kind) && visitors[kind] || cat
  return `<svg viewBox="0 0 120 110" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round">
    <ellipse cx="60" cy="100" rx="43" ry="6.2" fill="#2d4136" opacity=".2"/>
    ${paint(mail)}
  </svg>`
}
