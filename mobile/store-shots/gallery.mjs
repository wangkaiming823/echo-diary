// Shared dimensions use CSS viewport x browser scale. Every file is rendered at
// its target pixel dimensions. No image is resized or retouched after capture.
import assert from 'node:assert/strict'
import {readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'

export const targets={
  iphone:[440,956,3],
  ipad:[1032,1376,2],
  harmony:[360,640,3],
  android:[360,640,1.25],
}
const labels={iphone:'iPhone',ipad:'iPad',harmony:'原生鸿蒙',android:'华为 Android'}
export const scenes=[
  ['01-today.png','今天','打开就能写，也能直接记心情。'],
  ['02-echo.png','回声','早上的阳光，午后的纸条，还有演出时第一排的笑脸。'],
  ['03-calendar.png','心情日历','在这个月里，找回留有记录的日子。'],
  ['04-capsules.png','时间胶囊','选一天，给未来的自己写封信。'],
  ['05-review.png','人生复盘','回看上台前的担心和唱完整首歌的那一刻。'],
]

export function checkPNG(bytes,target) {
  const [w,h,dpr]=targets[target]
  assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
  assert.equal(bytes.readUInt32BE(16),w*dpr)
  assert.equal(bytes.readUInt32BE(20),h*dpr)
  assert.equal(bytes[24],8)
  assert.equal(bytes[25],2,'Expected an opaque RGB PNG')
  assert.ok(bytes.length<(target==='android'?2:5)*1000*1000,'Image exceeds output size limit')
}

export async function gallery(out,devices=Object.keys(targets)) {
  const fields=[],tabs=[],sections=[]
  for(const [index,key] of devices.entries()) {
    const [w,h,dpr]=targets[key]
    const title=labels[key], pixels=`${w*dpr} × ${h*dpr}`
    fields.push(`<input type="radio" id="${key}" name="device"${index===0?' checked':''}>`)
    tabs.push(`<label for="${key}">${title}</label>`)
    const cards=[]
    for(const [i,[filename,name,caption]] of scenes.entries()){
      const src=key+'/'+filename
      const bytes=await readFile(join(out,src))
      checkPNG(bytes,key)
      cards.push(`<article>
        <a href="${src}" aria-label="查看${title}${name}原图">
          <img src="${src}" alt="${name}界面" width="${w*dpr}" height="${h*dpr}">
          <h3><small>0${i+1}</small>${name} <span aria-hidden="true">↗</span></h3>
        </a>
        <p>${caption}</p>
      </article>`)
    }
    sections.push(`<section class="${key}" aria-label="${title}">
      <header><h2>${title}</h2><p>${pixels} 像素　·　${cards.length} 张 PNG</p></header>
      <div class="grid">${cards.join('\n')}</div>
    </section>`)
  }
  await writeFile(join(out,'index.html'),`<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; style-src 'unsafe-inline'">
<title>回声日记 · 商店截图预览</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#eff2eb;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;color:#273c31}
main{max-width:1580px;margin:auto;padding:clamp(20px,4vw,64px)}
p,h1,h2,h3{margin:0}
h1{font-weight:650;font-size:clamp(26px,2.7vw,40px);line-height:1.4}
p{font-size:15px;line-height:1.72;color:#526652}
.brand{display:flex;align-items:center;margin-bottom:12px;gap:12px}
.brand strong{font-size:17px}
.brand svg{width:40px;height:34px}
.intro{margin-top:9px;max-width:54em}
nav{display:flex;gap:8px;flex-wrap:wrap;margin-block:26px 30px}
label{padding:10px 17px;border:1px solid #cbd7c9;cursor:pointer;background:#fafbf8;border-radius:24px;font-size:15px;font-weight:550}
input{position:absolute;width:1px;height:1px;clip-path:inset(100%)}
section{display:none}
header{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap;margin-bottom:16px}
h2{font-size:20px}
header p{font-size:13px;letter-spacing:.025em}
.grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:clamp(14px,1.5vw,26px)}
a{display:block;color:inherit;text-decoration:none}
img{width:100%;height:auto;display:block;border-radius:14px;box-shadow:0 1px 5px #243f351a,0 0 0 1px #45603d11}
h3{display:flex;align-items:center;gap:8px;line-height:1.4;font-size:18px;margin:18px 0 6px;font-weight:600}
h3 small{font-size:13px;font-weight:500;color:#59735d}
h3 span{margin-left:auto;color:#687f69;font-size:14px}
a:hover h3{text-decoration:underline}
article p{font-size:14px}
footer{border-top:1px solid #cdd8ca;margin-top:34px;padding-top:18px;color:#546753;font-size:13px;line-height:1.7}
@media(max-width:1120px){.grid{grid-template-columns:repeat(3,minmax(0,1fr));row-gap:24px}}
@media(max-width:730px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}label{padding:9px 13px;font-size:14px}}
@media(max-width:470px){.grid{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;gap:18px;padding-bottom:14px}article{flex:0 0 82%;scroll-snap-align:start}.ipad article{flex-basis:91%}header{gap:6px 12px}.intro{font-size:14px}label{font-size:13px;padding:9px}nav{margin:20px 0;gap:5px}}
${devices.map(key=>`#${key}:checked ~ nav label[for="${key}"]{background:#36553e;color:white;border-color:#36553e}
#${key}:focus-visible ~ nav label[for="${key}"]{outline:3px solid #a37218;outline-offset:3px}
#${key}:checked ~ .${key}{display:block}`).join('\n')}
</style>
</head>
<body>
<main>
<div class="brand">
<svg viewBox="0 0 56 42" fill="none" aria-hidden="true"><path d="M13 38C-1 38-1 17 13 16C15 0 36-2 41 14C57 12 60 38 43 38Z" fill="#fffdf3" stroke="#465d49" stroke-width="2.2"/><g stroke="#465d49" stroke-width="2.8" stroke-linecap="round"><path d="M20 22v2M36 22v2M25 27q3 3 6 0"/></g><g stroke="#efb199" stroke-width="3" stroke-linecap="round"><path d="M13 28h4M39 28h4"/></g></svg>
<strong>回声日记</strong></div>
<h1>商店截图预览</h1>
<p class="intro">从排练到第一次登台，五个画面记录一段虚构的五月日记。选择设备，点截图查看原始尺寸。</p>
${fields.join('\n')}
<nav aria-label="设备">${tabs.join('\n')}</nav>
${sections.join('\n')}
<footer>浏览器渲染的候选图 · 只使用本机测试数据。上架前请对照对应平台安装包，核对安全区、字体、交互和商店后台的最新素材要求。</footer>
</main>
</body>
</html>`)
}
