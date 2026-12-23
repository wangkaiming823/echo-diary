import {inJournal, isGuestExample, moods} from './storage.js'
import {vignette} from './vignettes.js'

const papers = [
  ['#d9e8df', '#304f4b', '#5e897a', '把这一小段安静，夹进书里。'],
  ['#f9e5bb', '#554030', '#ac693b', '今天的快乐，我留了一份。'],
  ['#e1e9c8', '#405032', '#748655', '有件小事，想等它开花。'],
  ['#dce6f1', '#394963', '#6b819f', '有些话，就先写到这里。'],
  ['#e9e2ef', '#554864', '#8873a0', '明天的事，明天再想。'],
  ['#ece3d5', '#534b41', '#92765b', '给今天放个小小的假。'],
]

const pad = n => String(n).padStart(2,'0')
const formatDate = d => [d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('.')
const serif = '"Songti SC","STSong","Noto Serif CJK SC",serif'
const sans = '"PingFang SC","Microsoft YaHei",sans-serif'

// Export is opt-in per field. Never place a filename, nickname or hidden
// original in the canvas, File metadata, a URL or a sharing payload.
export function printFields(row, {hide = true, photo = false, index = 0} = {}) {
  if (!row || row.openAt || !inJournal(row) || isGuestExample(row) ||
      !Number.isInteger(row.mood) || !moods[row.mood] ||
      !Number.isFinite(row.time) || !Number.isFinite(+new Date(row.time))) return null
  const photos = (Array.isArray(row.media) ? row.media : []).filter(item => item?.blob instanceof Blob && item.blob.size &&
    /^image\/(?:png|apng|jpe?g|gif|webp|avif|bmp|heic|heif)$/i.test(item.blob.type || item.type))
  const content = typeof row.content === 'string' ? row.content.trim() : ''
  return {
    date: new Date(row.time), mood: row.mood,
    hasText: !!content, count: photos.length,
    quote: hide === false ? content : '',
    image: photo === true ? photos[index]?.blob : undefined,
  }
}

// Measure whole graphemes, leaving room for the ellipsis on the last line.
export function printLines(text, fits, limit = 3) {
  const lines = []
  const normalized = text.replace(/\s+/gu,' ').trim()
  const pieces = typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter('zh-CN').segment(normalized) : normalized
  let line = []
  for (const piece of pieces) {
    const char = piece.segment ?? piece
    if (line.length && !fits(line.join('') + char)) {
      if (lines.length === limit - 1) {
        while (line.length && !fits(line.join('') + '…')) line.pop()
        return {lines: [...lines, line.join('').trimEnd() + '…'], shortened:true}
      }
      lines.push(line.join('').trimEnd())
      line = []
    }
    if (line.length || char !== ' ') line.push(char)
  }
  if (line.length) lines.push(line.join(''))
  return {lines, shortened:false}
}

async function decode(blob) {
  const url = URL.createObjectURL(blob)
  const image = new Image()
  try {
    await new Promise((resolve,reject) => {
      image.onload = resolve
      image.onerror = reject
      image.src = url
    })
    return image
  } finally { URL.revokeObjectURL(url) }
}

function paperStamp(c, image, x, y, size, angle) {
  c.save()
  c.translate(x,y)
  c.rotate(angle)
  c.scale(size/660,size/660)
  // One closed contour gives the perforations a continuous soft shadow.
  c.beginPath()
  c.moveTo(-330,-330)
  for (let side=0;side<4;side++) {
    for (let i=0;i<20;i++) c.arc(-313.5+i*33,-330,8,Math.PI,0,true)
    c.lineTo(330,-330)
    c.rotate(Math.PI/2)
  }
  c.fillStyle = '#fffdf4'
  c.shadowColor = '#392c1b38'
  c.shadowBlur = 20
  c.shadowOffsetY = 8
  c.fill()
  c.shadowColor = 'transparent'
  const {naturalWidth:w,naturalHeight:h} = image
  const edge = Math.min(w,h)
  c.drawImage(image,(w-edge)/2,(h-edge)/2,edge,edge,-296,-296,592,592)
  c.strokeStyle = '#685f492d'
  c.lineWidth = 2
  c.strokeRect(-296,-296,592,592)
  c.restore()
}

function postmark(c, date) {
  c.save()
  c.translate(827,823)
  c.rotate(.13)
  c.strokeStyle = c.fillStyle = '#a84e3d'
  c.globalAlpha = .93
  c.lineWidth = 4
  c.beginPath()
  c.arc(0,0,128,0,Math.PI*2)
  c.fillStyle = '#fffaef'
  c.fill()
  c.stroke()
  c.fillStyle = c.strokeStyle
  c.beginPath()
  c.arc(0,0,116,0,Math.PI*2)
  for (const y of [-30,30]) {
    c.moveTo(-112,y)
    c.lineTo(112,y)
  }
  c.stroke()
  c.font = 'bold 32px Georgia,serif'
  c.fillText(formatDate(date),0,11)
  c.font = '600 25px ' + sans
  c.fillText('回 声 日 记',0,-56)
  // Sleeping cloud, engraved beneath the date.
  c.lineCap = 'round'
  c.stroke(new Path2D('M-28 94C-60 94 -58 57 -36 58C-29 36 7 37 15 55C35 45 43 60 41 66C62 78 45 94 36 94ZM-23 71q5 6 10 0M10 71q5 6 10 0M-7 79q6 5 11 0'))
  c.restore()
}

function draw(c, fields, art, photo) {
  const {date,mood,quote} = fields
  const [paper,ink,accent,message] = papers[mood]
  c.textAlign = 'left'
  c.fillStyle = paper
  c.fillRect(0,0,1080,1440)
  c.fillStyle = '#fffbef'
  c.fillRect(40,40,1000,1360)
  c.save()
  c.beginPath()
  c.rect(40,40,1000,1360)
  c.clip()
  for (let i=0;i<24;i++) {
    for (const y of [40,1380]) {
      c.fillStyle = i%2 ? accent : '#cd7961'
      const x = 42*i+40
      c.beginPath()
      c.moveTo(x,y+20)
      c.lineTo(x+16,y)
      c.lineTo(x+37,y)
      c.lineTo(x+21,y+20)
      c.fill()
    }
  }
  c.restore()
  c.fillStyle = ink
  c.font = '600 45px ' + serif
  c.fillText('寄给明天的我',106,173)
  c.textAlign = 'right'
  c.fillStyle = accent
  c.font = '500 28px ' + sans
  c.fillText('今 日 明 信 片',970,169)
  c.textAlign = 'center'

  paperStamp(c, photo || art, 504,587,660,-.065)
  if (photo) paperStamp(c,art,840,514,228,.115)
  postmark(c,date)

  // The small speckles are fixed so hiding a field restores the exact card.
  for (let i=0;i<6500;i++) {
    c.fillStyle = i%2 ? '#61432312' : '#fff9df49'
    c.fillRect(i*7919%1080, (i*371+Math.floor(i/19)*23)%1440, 1.6, 1.6)
  }
  c.textAlign = 'left'
  c.font = '500 29px ' + sans
  c.fillStyle = accent
  c.fillText('星 期 ' + '日一二三四五六'[date.getDay()],106,1045)
  c.textAlign = 'right'
  c.fillText('心情  ·  ' + moods[mood],974,1045)
  c.strokeStyle = accent + '59'
  c.lineWidth = 2
  c.setLineDash([4,9])
  c.beginPath()
  c.moveTo(254,1034)
  c.lineTo(798,1034)
  c.stroke()
  c.setLineDash([])

  c.fillStyle = ink
  c.font = quote ? '500 48px ' + serif : '600 56px ' + serif
  const {lines,shortened} = printLines(quote || message, s=>c.measureText(s).width<=868)
  c.textAlign = lines.length>1 ? 'left' : 'center'
  const start = 1228 - (lines.length-1) * 40
  lines.forEach((line,i) => c.fillText(line,lines.length>1 ? 106 : 540,start+80*i))
  return {shortened, caption:lines.join('')}
}

function elem(tag, text, className) {
  const node = document.createElement(tag)
  if (text) node.textContent = text
  if (className) node.className = className
  return node
}
function option(container, label, checked) {
  const box = elem('label')
  const input = elem('input')
  input.type = 'checkbox'
  input.checked = checked
  box.append(input, document.createTextNode(label))
  container.append(box)
  return input
}

export function openMomentPrint({row,motif}) {
  const base = printFields(row)
  if (!base) return null
  const box = elem('dialog',null,'rf-dialog moment-print')
  box.setAttribute('aria-label','今日明信片')
  const header = elem('header')
  const close = elem('button','关闭')
  close.onclick = () => box.close()
  header.append(elem('h2','今日明信片'), close)
  const preview = elem('canvas')
  preview.width = 1080
  preview.height = 1440
  preview.setAttribute('role','img')
  const controls = elem('div',null,'mp-controls')
  const hide = base.hasText && option(controls,'隐藏原文',true)
  const include = base.count && option(controls,'加上照片',false)
  const which = elem('select')
  which.setAttribute('aria-label','选择照片')
  which.hidden = true
  if (base.count>1) {
    for (let i=0;i<base.count;i++) which.add(new Option('第 '+(i+1)+' 张',String(i)))
    controls.append(which)
  }
  const hint = elem('p',null,'mp-hint')
  hint.setAttribute('role','status')
  const buttons = elem('div',null,'rf-actions')
  const save = elem('button','保存图片')
  const share = elem('button','分享明信片','rf-primary')
  const native = !!globalThis.echoDevice?.share
  if (!native) buttons.append(save)
  else share.textContent = '保存或分享'
  buttons.append(share)
  box.append(header,preview,controls,hint,buttons)
  document.body.append(box)
  box.showModal()

  let revision = 0
  let ready = null
  const illustration = new Blob([vignette(motif).replace('width="160" height="160"', 'width="640" height="640"')],{type:'image/svg+xml'})
  const art = decode(illustration)
  const c = preview.getContext('2d')
  async function render() {
    // Clear synchronously, including on privacy toggles. Older image decodes
    // and PNG encodes must never restore another preview or enable a stale file.
    const mine = ++revision
    const active = () => mine === revision && box.open
    ready = null
    save.disabled = share.disabled = true
    preview.setAttribute('aria-label','明信片预览')
    c.clearRect(0,0,preview.width,preview.height)
    hint.textContent = '正在装裱…'
    which.hidden = !include?.checked
    const fields = printFields(row,{hide:hide?.checked, photo:include?.checked, index:Math.max(0,which.selectedIndex)})
    if (!fields) return box.close()
    try {
      const [picture, photo] = await Promise.all([art, fields.image && decode(fields.image)])
      if (!active()) return
      const {shortened,caption} = draw(c,fields,picture,photo)
      const blob = await new Promise(resolve => preview.toBlob(resolve,'image/png'))
      if (!active()) return
      if (!blob) throw Error()
      ready = new File([blob],'明信片-'+formatDate(fields.date)+'.png',{type:'image/png'})
      preview.setAttribute('aria-label',[formatDate(fields.date),moods[fields.mood],photo?'照片与插画':'插画',caption].join('，'))
      hint.textContent = shortened ? '原文较长，图片仅保留预览中的片段。' : ''
      save.disabled = share.disabled = false
    } catch {
      if (!active()) return
      c.clearRect(0,0,preview.width,preview.height)
      hint.textContent = fields.image ? '照片未能载入，请换一张或取消勾选。' : '图片生成失败，请关闭后重试。'
    }
  }
  controls.onchange = render
  function download() {
    if (!ready || !box.open) return
    const url = URL.createObjectURL(ready)
    const link = elem('a')
    link.href = url
    link.download = ready.name
    link.click()
    setTimeout(()=>URL.revokeObjectURL(url),10000)
  }
  save.onclick = download
  share.onclick = async () => {
    if (!ready || !box.open) return
    const file = ready
    share.disabled = true
    try {
      if (native) await globalThis.echoDevice.share(file,file.name)
      else if (navigator.share && navigator.canShare?.({files:[file]}))
        await navigator.share({files:[file],title:'今日明信片'})
      else {
        download()
        hint.textContent = '请将下载好的明信片转发给朋友。'
      }
    } catch (error) {
      if (file === ready && error?.name !== 'AbortError') hint.textContent = '分享已取消或未完成。'
    } finally {
      if (file === ready) share.disabled = false
    }
  }
  box.addEventListener('close',() => {
    revision++
    ready = null
    preview.removeAttribute('aria-label')
    preview.width = 0
    box.remove()
  },{once:true})
  render()
  return box
}
