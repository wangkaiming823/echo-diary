import {flowerSvg} from './botany.js'
import {visitorSvg,visitorNames} from './visitors.js'
import {choiceIcon} from './seeds.js'

// Draw the same hillside in the small writing scene and behind the flower beds.
// The clock, costume and time of day are applied through the existing sky styles.
function trees(x,y,scale=1) {
  return `<g transform="translate(${x} ${y}) scale(${scale})">
    <path d="M0 0v-26m14 26v-17" stroke="var(--wood)" stroke-width="3"/>
    <path d="M0-51c-7 0-13 30-9 38C-7-6 6-5 9-12 13-20 7-51 0-51" fill="var(--tree)"/>
    <path d="M0-51c-7 0-13 30-9 38Q-6-7-1-8Q-6-27 0-51" fill="#fff5b3" opacity=".35"/>
    <path d="M14-33C7-33 3-8 8-6q6 5 12 0c5-3-1-27-6-27" fill="var(--bush)"/>
  </g>`
}

const mill=`<g transform="translate(54 91)">
  <path d="M-11 -5 12 -5 17 33Q1 37-17 33Z" fill="var(--wall)"/>
  <path d="M11 -5 17 33Q14 35 7 35L2 -5Z" fill="#9f6961" opacity=".34"/>
  <path d="M-15-3Q-9-20 0-22 10-18 15-4Q2 2-15-3" fill="#ba6449"/>
  <path d="M-14-5Q-7-20 0-20L-4-5Z" fill="#ec9764"/>
  <path d="M-2 35V25a5 5 0 0 1 10 0v10Z" fill="#885746"/>
  <path d="M-9 10v6h5v-6Zm12-3v5h5V7Z" fill="var(--window)" stroke="#946650" stroke-width="1.1"/>
  <g class="wind-sails" fill="var(--sail)" stroke="#8a644e" stroke-width="1.1" stroke-linejoin="round">
    ${[0,90,180,270].map(r=>`<path transform="rotate(${r+28})" d="M0 0V-29L-7-28-4-9H0M-1-23h-5M-1-17h-4"/>`).join('')}
  </g>
  <circle r="3.6" fill="#74503b"/><circle r="1.4" fill="#ffdf99"/>
</g>`
const flake = 'M0 -6 Q1 -1 5 0 Q1 1 0 6 Q-1 1 -5 0 Q-1 -1 0 -6Z'
const fence=`<g fill="var(--fence)" transform="translate(254 122) rotate(-6)">
  <path d="M0 0H111V4H0Zm0 10H111v4H0Z"/>
  ${[1,23,45,67,89].map(x=>`<path transform="translate(${x} -6)" d="M0 30V3L3 0 6 3V31Z"/>`).join('')}
</g>`

export const landscape=`<svg class="garden-hills" viewBox="0 0 360 196" preserveAspectRatio="none" aria-hidden="true">
  <g class="sky-day">
    <g transform="translate(254 62)"><circle r="29" fill="#fffad1" opacity=".44"/><circle r="21" fill="#ffda83"/><circle r="18" fill="#ffe998"/></g>
    <g fill="#fffcf2" opacity=".85" class="puffs">
      <path d="M63 66Q61 57 74 57C81 39 101 43 106 55Q120 54 121 66Z"/>
      <path d="M265 81Q266 72 277 72C283 50 306 54 308 69Q325 69 324 81Z"/>
      <path d="M10 41Q16 31 26 35Q33 21 48 32Q62 30 65 41Z"/>
    </g>
    <path d="M94 33q7-6 13 1 3-8 11-7m4 16q5-4 8 0 2-6 7-4" fill="none" stroke="#79968d" stroke-width="2.1" stroke-linecap="round"/>
  </g>
  <g class="sky-night" fill="#ffefbe">
    <g transform="translate(255 60)"><circle r="30" fill="#fff4b1" opacity=".12"/><path d="M10-20A22 22 0 1 0 20 10 23 23 0 0 1 10-20"/></g>
    <g class="starlight">
    ${[[95,48,1],[29,60,.5],[117,24,.6],[319,57,.8],[297,84,.6],[190,22,.45],[68,32,.6],[226,49,.42],[86,90,.46],[336,24,.5]].map(([x,y,s])=>`<path transform="translate(${x} ${y}) scale(${s})" d="${flake}"/>`).join('')}
    </g>
    <path d="M10 10h2v2h-2zM105 65h3v3h-3zM219 17h2v2h-2zM284 63h2v2h-2zM332 69h2v2h-2zM82 56h2v2h-2zM241 81h2v2h-2zM36 44h2v2h-2z"/>
  </g>
  <path fill="var(--hill0,#d1e3c2)" d="M0 100Q53 117 105 93T213 98T360 67V196H0Z"/>
  <path fill="var(--hill1,#adcdb2)" d="M0 109Q55 84 172 115T360 87V196H0Z"/>
  ${trees(320,122,.92)}${trees(291,121,.6)}${trees(6,123,.77)}
  ${mill}
  <path fill="var(--tree)" d="M0 125Q8 99 28 114T53 123T83 116Q98 105 116 120V149H0Z"/>
  <path fill="var(--bush)" d="M0 113q10-13 25 4 20-3 23 11 16-11 35 7H0ZM267 125q11-21 31-7 21-23 32-2 11-17 30-11v25Z"/>
  <path fill="var(--hill2,#8db897)" d="M0 125Q69 116 139 137T360 115V196H0Z"/>
  ${fence}
  <path fill="var(--bank)" d="M0 139Q132 175 218 145T360 139V196H0Z"/>
  <path d="M147 136Q221 146 177 153T172 196H243Q162 170 198 158T147 136" fill="var(--hill3,#f8e8bf)" opacity=".85"/>
  <g fill="var(--fleck)">
    ${Array.from({length:35},(_,i)=>`<ellipse cx="${(i*71+3)%360}" cy="${133+i*17%53}" rx="${1+(i%3)}" ry="1.1"/>`).join('')}
  </g>
  <path d="M6 196v-38q13-9 18 4 1-23 23-16 15 2 12 18 25-12 30 16 23-9 23 16M353 196v-43q-10-15-27-2-17-18-31 4-19-8-30 9-16-4-26 14-17-1-21 18" fill="var(--tree)"/>
  <path d="M0 196v-47q12 5 13 19 16-21 36 1 25-4 27 14 14-9 26 13ZM360 196v-50q-20-2-22 19-16-13-25 5-19-1-23 15-21-15-35 11" fill="var(--bush)"/>
  <g fill="#fff2cf">
    ${[[16,143],[32,157],[52,151],[41,162],[16,175],[82,175],[9,166],[318,146],[351,150],[319,176],[299,163],[345,161],[273,176],[342,178]].map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="${i%3+1.4}"/>`).join('')}
  </g>
</svg>`

export function flowerImage({mood,variant,full}) {
  return `<svg viewBox="0 0 100 128" aria-hidden="true" class="garden-plant">${flowerSvg(mood,variant,full)}</svg>`
}

const stalks=[[27,14,15],[7,10,14],[71,13,12],[94,9,12],[20,20,11],[65,15,10],[35,10,10],[14,7,12]]
const sprout=`<svg viewBox="0 0 46 46" aria-hidden="true"><path d="M23 43Q24 26 18 22" stroke="#48755b" stroke-width="3" fill="none"/><path d="M23 30Q3 30 3 12Q23 13 23 30" fill="#74a05d"/><path d="M22 26Q20 6 43 5Q42 25 22 26" fill="#a9c771"/><path stroke="#507b57" stroke-width="1.8" fill="none" stroke-linecap="round" d="M22 29 11 20M22 31Q23 22 34 14"/></svg>`

export function mountLandscape(scene, buddy, actions) {
  const gate=scene.querySelector('#gardenGate')
  const {flowers,hasLetter,welcome}=actions
  const past=hasLetter&&actions.past
  const plot=scene.querySelector('.garden-front')
  const character=scene.querySelector('#todayBuddy')
  const icon=scene.querySelector('.cloud-token')
  const rain=scene.querySelector('.cloud-rain')
  const visitor=scene.querySelector('.mail-guest')
  const beds=past?stalks.filter(([x])=>x>=26):stalks
  plot.innerHTML=beds.map(([x,b,w],i)=>{
    const plant=flowers[i]
    if(!plant && (i!==0 || past || welcome))return ''
    return `<span class="front-stem" style="left:${x}%;bottom:${b}%;width:${w}%">${plant?flowerImage(plant):sprout}</span>`
  }).join('')
  gate.onclick=()=>actions.garden()
  gate.setAttribute('aria-label','我的花园'+(flowers.length?'，'+flowers.length+' 株':''))
  if (welcome) {
    visitor.hidden=false
    visitor.setAttribute('aria-label','拆开小云朵的见面礼')
    visitor.innerHTML=visitorSvg(0)+'<span>见面礼</span>'
    visitor.onclick=actions.welcome
  } else if (past) {
    visitor.hidden=false
    visitor.setAttribute('aria-label',visitorNames[past.kind]+'捎来了'+past.label+'的日记')
    visitor.innerHTML=visitorSvg(past.kind)+'<span>有封信</span>'
    visitor.onclick=()=>actions.visit()
  }
  const preview=document.createElement('span')
  preview.className='live-stem'
  plot.append(preview)
  let end, showing
  function previewMood(mood,concealed){
    // An in-progress plant is only a visual cue. It never goes into a bed,
    // survives a hidden draft or becomes available to the bouquet picker.
    visitor.hidden=!!(concealed||mood!=null||(!welcome&&!past))
    if (showing===mood)return
    showing=mood
    scene.classList.toggle('planting',mood!=null)
    preview.innerHTML=mood==null?'':flowerImage({mood,variant:1,full:false})
  }
  function shower(choice) {
    clearTimeout(end)
    if(choice)icon.innerHTML=choiceIcon(choice)
    buddy.setState('saved',690)
    scene.classList.remove('sprinkling')
    // The splash never changes the selected mood, text or recording state.
    rain.replaceChildren()
    const colors=['#ffdf82','#ffae9c','#f8fff1','#c0e0f1','#dfc2f6']
    for(let i=0;i<19;i++) {
      const drop=document.createElement('i')
      drop.style.cssText=`left:${3+(i*37)%94}%;--delay:${(i*113)%510}ms;--sway:${i%2?18:-17}px;color:${colors[i%5]}`
      rain.append(drop)
    }
    void rain.offsetWidth
    scene.classList.add('sprinkling')
    end=setTimeout(()=>{scene.classList.remove('sprinkling');rain.replaceChildren()},1850)
  }
  character.onclick=()=>shower()
  return {shower, previewMood, clear:()=>icon.replaceChildren(), destroy:()=>clearTimeout(end)}
}
