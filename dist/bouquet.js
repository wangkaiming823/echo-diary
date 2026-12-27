import {flowerSvg, flowerNames} from './botany.js'

const wishes = [
  ['想起你', '看见花开，就想到了你。'],
  ['谢谢你', '谢谢你，一直听我说。'],
  ['给自己', '这一束，留给自己。'],
  ['只留花', ''],
]

// Hand-place the heads, from the back of the bunch to the front. Stems fan
// out from one point under the bow, even for an asymmetric pair of flowers.
const arrangements = [
  [[507,344,5.6]],
  [[418,315,4.5],[661,457,4.75]],
  [[532,262,4.25],[695,464,4.15],[364,496,4.25]],
  [[436,258,3.9],[725,325,3.8],[298,488,3.65],[567,540,4.15]],
  [[508,276,3.95],[770,358,3.65],[274,397,3.55],[640,561,3.8],[375,547,3.5]],
  [[410,248,3.6],[661,267,3.45],[238,438,3.4],[810,472,3.35],[468,490,3.7],[650,584,3.2]],
  [[514,233,3.3],[754,302,3.35],[306,337,3.35],[528,445,3.4],[790,538,3.4],[304,554,3.3],[534,650,3.1]],
  [[418,239,3.3],[655,234,3.2],[229,410,3.05],[833,413,3.15],[424,449,3.2],[653,453,3.3],[401,588,3],[610,632,3.2]],
  [[524,231,3.2],[301,282,3.15],[747,278,3.1],[219,478,3.0],[857,461,3.1],[424,405,3.1],[649,432,3.15],[389,608,2.95],[590,641,3.14]],
]
const path = (fill,d) => `<path fill="${fill}" d="${d}"/>`
const ink = (stroke,w,d) => `<path fill="none" stroke="${stroke}" stroke-width="${w}" d="${d}"/>`
const at = (x,y,rotation,scale,art) =>
  `<g transform="translate(${x} ${y}) rotate(${rotation}) scale(${scale})">${art}</g>`
const dot = (color,x,y,r) => `<circle fill="${color}" cx="${x}" cy="${y}" r="${r}"/>`
const repeat = (n,paint) => Array.from({length:n},(_,i)=>paint(i)).join('')

function leaves(dark,light) {
  const leaf = path(dark,'M0 0C-18-32-18-72-2-90Q30-50 0 0') +
    path(light,'M-2-90Q30-50 0 0Q2-46-2-90') +
    ink('#c9d6a2',1.6,'M0 0Q4-34-2-78M1-26L-9-47M1-39L10-59')
  return ink(dark,4,'M0 0Q-37-169 6-298') +
    at(-15,-85,-48,.96,leaf) + at(-16,-110,43,1.18,leaf) +
    at(-16,-151,-33,1.08,leaf) + at(-14,-176,50,1,leaf) +
    at(-10,-213,-25,.81,leaf) + at(-5,-237,49,.79,leaf) +
    at(4,-289,10,.78,leaf)
}

function sprig(berry) {
  const bloom=dot('#ffe9b8',0,0,14)+dot(berry,0,0,11)+dot('#fff9da',-4,-4,3.8)
  return ink('#74814b',3,'M0 0Q-25-121 12-215M-7-90L-63-165M-6-76L50-155M-38-132L-43-187M-3-132L41-193') +
    [[11,-215],[-63,-165],[50,-155],[-43,-187],[41,-193],[-24,-115]]
      .map(([x,y],i)=>at(x,y,0,i%2 ? .75 : 1,bloom)).join('')
}

function paper(scale) {
  const rear = path('#d59262','M524 950L103 552L278 460L377 362L579 456L774 364L890 502L964 584L610 960Z') +
    path('#fff1cb','M536 939L121 578L165 435L345 477L482 377L793 518L895 431L930 616L605 900Z') +
    path('#edd3a2','M520 926L150 496L413 517L611 438L886 576L629 905Z')
  const front =
    path('#bb7846','M461 908L397 1095L527 1081L607 1112L697 1080L597 897Z') +
    path('#ffc887','M516 930L449 1098L519 1087L603 1111L563 918Z') +
    path('#ffdfa4','M462 888L541 930L483 1115L379 1097Z') +
    path('#db955d','M565 904L619 1099L692 1071L609 895Z') +
    path('#d58d56','M476 923L91 555Q285 609 540 737L599 925Z') +
    path('#ffda98','M93 554Q215 601 369 661L533 904L462 935Z') +
    path('#f6ba77','M462 935L91 555Q160 608 261 661Z') +
    path('#ffebbf','M95 552L338 582L502 792Q302 617 95 552Z') +
    path('#af673d','M460 923L598 935L939 548L737 658L659 657Z') +
    path('#ffdf9f','M414 872Q627 679 731 593Q868 607 967 539L615 928L465 948Z') +
    path('#e3a66c','M546 916L790 684L967 539L615 928Z') +
    path('#f9c786','M420 882Q624 768 819 654L532 916L461 941Z') +
    path('#fff0be','M623 685L730 575L967 539Q780 592 623 685Z') +
    ink('#fff0c9',4,'M449 857L723 626M156 597L427 869M568 962L593 1082') +
    repeat(8,i=>repeat(3,j=>dot('#fff4ca',560+i*21+j*18,798-i*15+j*16,3.6)))
  const fold = art => `<g transform="translate(540 0) scale(${scale} 1) translate(-540 0)">${art}</g>`
  // Lower the lip of the wrapping so the front row stays in view.
  return [fold(rear),fold(`<g transform="translate(0 910) scale(1 .83) translate(0 -910)">${front}</g>`)]
}

function ribbon() {
  return path('#923d34','M-111-28Q-1 0 92-31L82 16Q12 49-83 22Z') +
    path('#a33b36','M-5-3C-105 43-200-123-245-49C-310 62-100 58-5-3M8 7C136-14 208-76 213-4C221 85 86 23 8 7') +
    path('#c44436','M-18-10C-195 11-130 126-280 113L-255 143L-275 166C-112 190-140 23-3 22Z') +
    path('#e06045','M18-11C113 35 101 201 217 178L208 143L250 154C103 109 187 34 19-23Z') +
    path('#ea6852','M-6-4C-93-76-253-146-252-42Q-252-14-234-8C-237-64-97-2-8 16Z') +
    path('#d84935','M9-19C155-157 250-68 204 29C208-46 86-35 11 3Z') +
    path('#f3805d','M8-20Q127-126 184-82Q121-94 8-20M35 5Q166-60 195 4Q155-39 35 5') +
    path('#8d382e','M-24-20Q-10-47 20-34Q44-12 20 22Q-28 39-24-20') +
    path('#ea6346','M-25-21Q-12-40 17-32Q3-21 15 28Q3 34-21 25Q-27 6-25-21') +
    ink('#ffb487',5,'M-31-9Q-192-101-226-63M-14 9Q-22-19 1-23M55-37L92-55M112 41Q153 118 184 128')
}

const butterfly =
  path('#d86939','M1-7C-29-61-86-56-63-13C-61-9-53-6-46-4Q-67 28-38 30Q-12 35 1-7M3-4C5-66 58-82 48-39Q46-22 30-19C65-5 42 32 3-4') +
  path('#ffbd55','M-3-9Q-81-13-54-35Q-38-43-3-9M9-15Q12-43 41-53Q43-29 9-15M-13 0Q-28 29-41 20Q-55 3-13 0M17-9Q45-14 41 8Q32 14 17-9') +
  ink('#754337',7,'M-5-23L6 12') + ink('#754337',2,'M-4-23Q-14-36-24-37M-4-23Q-3-32 2-39') +
  dot('#fff5c8',-38,-24,5) + dot('#fff5c8',31,-37,4)

function illustration(flowers) {
  const n=flowers.length
  const scale=[.80,.86,.93][n-1] || 1
  const [rear,front]=paper(scale)
  const green=leaves('#356957','#568461')
  const sage=leaves('#6c925d','#96ac64')
  const cream=sprig('#fffcdf')
  const yellow=sprig('#f4ac33')
  const foliage = `<g transform="translate(540 0) scale(${scale} 1) translate(-540 0)">` +
    ink('#638458',4,'M500 592L548 806M540 587L513 804M446 660L526 782M664 681L565 768M401 622L471 753M696 623L569 782') +
    at(500,592,-27,1.11,sage) + at(540,587,26,1.12,green) +
    at(446,660,-52,.97,green) + at(664,681,45,1.03,sage) +
    at(401,622,-31,1.19,cream) + at(696,623,36,1.05,yellow) +
    at(673,526,11,1.07,cream) + at(417,518,-18,1.14,yellow) +
    at(532,768,-59,.83,sage) + at(564,757,62,.8,green) + '</g>'
  const plants=flowers.map(({mood,variant,full},i)=>{
    const [x,y,s]=arrangements[n-1][i]
    const tilt=Math.atan2(x-540,900-y)*180/Math.PI
    // The flower drawing leans slightly either side of its stem.
    const center=variant%2?55:45
    return at(x,y,tilt,s,`<g transform="translate(-${center} -40)">${flowerSvg(mood,variant,full)}</g>`)
  }).join('')
  const sparks=[[173,254,1.2],[925,373,.8],[801,960,1],[168,808,.76],[307,1036,.6],[748,151,.6]]
    .map(([x,y,s])=>at(x,y,0,s,path('#d99a3b','M0-18Q0-2 15 0Q0 1 0 20Q-3 1-15 0Q-1 0 0-18'))).join('')
  const stems=arrangements[n-1].map(([x,y])=>ink('#608153',11,`M${x} ${y}L540 910`)).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1440" stroke-linecap="round" stroke-linejoin="round">
    <clipPath id="wrap"><path transform="translate(540 0) scale(${scale} 1) translate(-540 0)" d="M-160 0H1240V591L954 617L590 931H492L110 617H-160Z"/></clipPath>
    ${sparks}${rear}<g clip-path="url(#wrap)">${stems}${foliage}${plants}</g>
    ${front}${at(540,904,-6,scale,ribbon())}${at(884,174,22,1,butterfly)}
  </svg>`
}

// Rasterise local vector art once. No photograph, text, date, entry ID or
// account information crosses into the artwork or the share payload.
async function prepare(flowers) {
  const blob=new Blob([illustration(flowers)],{type:'image/svg+xml'})
  const url=URL.createObjectURL(blob)
  const image=new Image()
  try {
    await new Promise((resolve,reject)=>{
      image.onload=resolve
      image.onerror=reject
      image.src=url
    })
    return image
  } finally {
    URL.revokeObjectURL(url)
  }
}

function paint(c,image,message) {
  c.fillStyle='#aed0b5'
  c.fillRect(0,0,1080,1440)
  c.fillStyle='#fff7e2'
  c.beginPath()
  c.moveTo(32,32)
  for (let side=0; side<4; side++) {
    const len=side%2?1376:1016
    const n=side%2?34:25
    c.save()
    c.translate([32,1048,1048,32][side],[32,32,1408,1408][side])
    c.rotate(Math.PI/2*side)
    for (let i=0; i<n; i++) c.arc((i+.5)*len/n,0,8,Math.PI,0,true)
    c.lineTo(len,0)
    c.restore()
  }
  c.fill()
  c.save()
  c.translate(0,message?0:85)
  c.fillStyle='#faedce'
  c.beginPath()
  c.ellipse(540,585,407,413,0,0,2*Math.PI)
  c.fill()
  c.shadowColor='#803b2326'
  c.shadowOffsetY=14
  c.shadowOffsetX=5
  c.shadowBlur=9
  c.drawImage(image,0,0)
  c.restore()
  if (message) {
    c.fillStyle='#364e40'
    c.font='600 61px "Songti SC","STSong","Noto Serif CJK SC",serif'
    c.textAlign='center'
    c.fillText(message,551,1243,916)
    c.fillStyle='#71826b'
    c.font='500 31px "PingFang SC","Microsoft YaHei",sans-serif'
    for (let i=0;i<4;i++) c.fillText('回声日记'[i],502+49*i,1332)
    c.lineWidth=3
    c.strokeStyle='#778b6f'
    c.lineCap='round'
    c.stroke(new Path2D('M427 1336C411 1336 411 1314 425 1315C427 1298 454 1298 457 1314C472 1311 478 1336 465 1336ZM434 1319v2M453 1319v2M441 1323q3 4 6 0M300 1320h85M695 1320h85'))
  }
  // Fixed flecks keep the printed paper identical on both sides of a gift.
  let seed=41
  const fraction=()=>{ seed=(seed*16807)%2147483647; return seed/2147483647 }
  for (let i=0; i<9000; i++) {
    c.fillStyle=i%2?'#73502311':'#fffcdb40'
    c.fillRect(fraction()*1080,fraction()*1440,i%4?1.7:3,1.7)
  }
}

function pickFlowers(flowers) {
  return Array.isArray(flowers) ? flowers.slice(0,9)
    .filter(f=>Number.isInteger(f?.mood) && f.mood>=0 && f.mood<flowerNames.length)
    .map(({mood,variant,full})=>({
      mood,variant:Number.isInteger(variant)&&variant>=0&&variant<12 ? variant : 0,full:full===true,
    })) : []
}

// Reuse a decoded illustration across dedications. Replacing the job also
// invalidates an earlier decode, including one in a now-closed gift preview.
const jobs=new WeakMap()
export async function drawBouquet(canvas,flowers,captionIndex=0) {
  const bunch=pickFlowers(flowers)
  const previous=jobs.get(canvas)
  canvas.width=1080
  canvas.height=1440
  canvas.removeAttribute('aria-label')
  canvas.setAttribute('role','img')
  if (!bunch.length) {
    jobs.delete(canvas)
    return false
  }
  const key=JSON.stringify(bunch)
  const message=Number.isInteger(captionIndex) && wishes[captionIndex] ? wishes[captionIndex][1] : wishes[0][1]
  const job={key,picture:previous?.key===key ? previous.picture : prepare(bunch)}
  jobs.set(canvas,job)
  const art=await job.picture.catch(error=>{
    if (jobs.get(canvas)!==job) return null
    jobs.delete(canvas)
    throw error
  })
  if (jobs.get(canvas)!==job) return false
  paint(canvas.getContext('2d',{alpha:false,willReadFrequently:true}),art,message)
  canvas.setAttribute('aria-label',bunch.map(f=>flowerNames[f.mood]).join('、')+'花束。'+message)
  return true
}

// HTML canvas encoding can wait for idle frames for several seconds on a
// motionless screen. Snapshot each dedication so later edits cannot race it.
async function encodePNG(canvas) {
  if(typeof OffscreenCanvas!=='undefined' && OffscreenCanvas.prototype.convertToBlob) {
    try {
      const sheet=new OffscreenCanvas(canvas.width,canvas.height)
      sheet.getContext('2d',{alpha:false}).drawImage(canvas,0,0)
      return await sheet.convertToBlob({type:'image/png'})
    } catch { /* Older WebViews may expose only a partial OffscreenCanvas. */ }
  }
  return new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
}

// Some WebViews never schedule the idle encoder when a still preview stops
// repainting. Only pay for a synchronous fallback if the same preview is stuck.
export async function bouquetPNG(canvas) {
  const current=jobs.get(canvas)
  let timer
  try {
    const blob=await Promise.race([
      encodePNG(canvas).catch(()=>null),
      new Promise(resolve=>{timer=setTimeout(()=>resolve(null),1500)}),
    ])
    if (jobs.get(canvas)!==current) return null
    if (blob) return blob
    const data=canvas.toDataURL('image/png').split(',')[1]
    if (!data) return null
    const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0))
    return new Blob([bytes],{type:'image/png'})
  } finally { clearTimeout(timer) }
}

export function openBouquet(flowers,{makeLink}={}) {
  const bunch=pickFlowers(flowers)
  if (!bunch.length) return ()=>{}

  const box=document.createElement('dialog')
  box.className='bouquet-print'
  box.setAttribute('aria-label','把花束送给你')
  box.innerHTML=`
    <header><h2 tabindex="-1" autofocus>把花束送给你</h2><button type="button" aria-label="关闭花束预览">×</button></header>
    <canvas role="img" width="1080" height="1440"></canvas>
    <div class="bouquet-wishes" role="group" aria-label="选择题签"></div>
    <p role="status"></p>
    <footer>
      <button type="button" class="bouquet-save">保存图片</button>
      <button type="button" class="bouquet-share">分享花束</button>
    </footer>
    <button type="button" class="bouquet-link" hidden>复制花束链接</button>
    <input readonly class="bouquet-copy" aria-label="花束链接" hidden>`
  const preview=box.querySelector('canvas')
  const hint=box.querySelector('p')
  const save=box.querySelector('.bouquet-save')
  const share=box.querySelector('.bouquet-share')
  const group=box.querySelector('.bouquet-wishes')
  const linkButton=box.querySelector('.bouquet-link')
  linkButton.hidden=typeof makeLink!=='function'
  const manual=box.querySelector('.bouquet-copy')
  const native=!!globalThis.echoDevice?.share
  save.hidden=native
  if (native) share.textContent='保存或分享'
  box.querySelector('header button').onclick=()=>box.close()
  wishes.forEach(([label],i)=>{
    const button=document.createElement('button')
    button.type='button'
    button.textContent=label
    button.onclick=()=>render(i)
    group.append(button)
  })
  document.body.append(box)
  box.showModal()

  let ready=null,revision=0,caption=0
  async function render(i) {
    if (ready && i===caption) return
    const ticket=++revision
    const current=()=>box.open && ticket===revision
    Array.from(group.children).forEach((button,index)=>button.setAttribute('aria-pressed',String(index===i)))
    caption=i
    manual.hidden=true
    manual.value=''
    ready=null
    save.disabled=share.disabled=linkButton.disabled=true
    hint.textContent='正在包花…'
    try {
      if (!await drawBouquet(preview,bunch,i) || !current()) return
      const blob=await bouquetPNG(preview)
      if (!current()) return
      if (!blob) throw Error()
      ready=new File([blob],'回声花束.png',{type:'image/png',lastModified:0})
      save.disabled=share.disabled=linkButton.disabled=false
      hint.textContent='只分享花样和题签，不含日记原文'
    } catch {
      if (current()) hint.textContent='花束暂时没包好，请关闭后重试。'
    }
  }

  linkButton.onclick=async()=>{
    if (!ready || !box.open || typeof makeLink!=='function') return
    const file=ready
    linkButton.disabled=true
    try {
      await navigator.clipboard.writeText(makeLink(caption))
      if (ready===file) {
        manual.hidden=true
        hint.textContent='链接已复制 · 收到的人也能拆花束'
      }
    } catch {
      if (ready===file && box.open) {
        hint.textContent='请复制下方的花束链接'
        manual.value=makeLink(caption)
        manual.hidden=false
        manual.focus()
        manual.select()
      }
    } finally {
      if (ready===file) linkButton.disabled=false
    }
  }
  function download() {
    if (!ready||!box.open) return
    const link=document.createElement('a')
    const url=URL.createObjectURL(ready)
    link.href=url
    link.download=ready.name
    link.click()
    setTimeout(()=>URL.revokeObjectURL(url),10000)
  }
  save.onclick=download
  share.onclick=async()=>{
    if (!ready||!box.open) return
    const file=ready
    share.disabled=true
    try {
      if (native) await globalThis.echoDevice.share(file,file.name)
      else if (navigator.share && navigator.canShare?.({files:[file]}))
        await navigator.share({files:[file],title:'送你一束花'})
      else {
        download()
        hint.textContent='可以把下载的花束图片转发给朋友。'
      }
    } catch (error) {
      if (ready===file && error?.name!=='AbortError') hint.textContent='分享未完成，请稍后再试。'
    } finally {
      if (ready===file) share.disabled=false
    }
  }
  function dispose() {
    if (!box.isConnected) return
    revision++
    ready=null
    if (box.open) box.close()
    jobs.delete(preview)
    preview.width=0
    box.remove()
  }
  box.addEventListener('close',dispose,{once:true})
  render(0)
  return dispose
}
