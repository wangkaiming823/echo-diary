import {moods} from './storage.js'
import {dateLabel,shortQuote,dayNumber} from './companion-memory.js'
import {flowerNames} from './botany.js'
import {visitorSvg,visitorNames} from './visitors.js'
import {flowerImage,landscape} from './garden-scene.js'
import {openBouquet,drawBouquet,bouquetPNG} from './bouquet.js'
import {encodeGift,bouquetSelection} from './garden-model.js'

const elem=(tag,cls,value)=>{
  const el=document.createElement(tag)
  if(cls)el.className=cls
  if(value!==undefined)el.textContent=value
  return el
}
const button=(name,cls,action)=>{
  const b=elem('button',cls,name)
  b.type='button'
  b.onclick=action
  return b
}
const giftUrl='https://echo-diary-steel.vercel.app/'
const giftLink=(flowers,caption)=>giftUrl+encodeGift(flowers,caption)

// The flower shop is illustrations only. No example records enter the store,
// account, usage analytics, memory or search index.
const shop=[1,4,2,0,3,5,2,1,0].map((mood,i)=>({mood,id:i,variant:i,full:i%3===0}))
const perBed=9
const labelFor=plant=>flowerNames[plant.mood]
const describe=plant=>dateLabel(plant.time)+' · '+moods[plant.mood]+' · '+labelFor(plant)

export function bloomButton(plant,added,open) {
  const b=button('', 'bloom-receipt',open)
  const image=elem('span','sprouting')
  image.innerHTML=flowerImage(plant)
  const title=elem('span','',labelFor(plant)+(added&&plant.full?'又开了':'开了'))
  title.append(elem('b','','去花园看看 ›'))
  b.append(image,title)
  return b
}

export function mountGarden(area,options) {
  const {preview,start,read,continueStory,original}=options
  let plants=preview ? shop : options.plants
  let page=0, picking=preview, current, endPreview
  const chosen=new Set()
  const frame=elem('section','garden-page')
  frame.innerHTML=`
    <div class="garden-field garden-sky" data-scene="morning">${landscape}
      <div class="garden-caption"></div>
      <div class="garden-beds"></div>
    </div>
    <div class="garden-pages"></div>
    <div class="garden-info" aria-live="polite"></div>
    <div class="garden-actions"></div>
  `
  area.append(frame)
  const $=s=>frame.querySelector('.garden-'+s)
  const field=$('beds'), info=$('info'), actions=$('actions'), pager=$('pages')
  const period=()=>Math.floor(Math.max(0,plants.length-1)/perBed)
  function jump(id) {
    current=plants.find(p=>p.id===id)
    if(current)page=Math.floor(plants.indexOf(current)/perBed)
  }
  jump(options.highlight)
  function draw() {
    const days=preview?0:new Set(plants.map(p=>dayNumber(p.time))).size
    $('caption').textContent=preview?'点几朵花，扎一束送人':days+' 天 · '+plants.length+' 株'
    field.replaceChildren()
    const visible=plants.slice(page*perBed,(page+1)*perBed)
    field.dataset.count=String(visible.length)
    visible.forEach((p,i)=>{
      const b=button('','garden-flower',()=>{
        if(picking) {
          if(chosen.has(p.id))chosen.delete(p.id)
          else if(chosen.size<9)chosen.add(p.id)
        } else current=current===p?undefined:p
        refresh()
      })
      b.innerHTML=flowerImage(p)+'<i aria-hidden="true">✓</i>'
      b.setAttribute('aria-label',preview?labelFor(p)+' '+(i+1):describe(p)+'，第 '+(page*perBed+i+1)+' 株')
      field.append(b)
    })
    pager.hidden=period()===0
    if (!pager.hidden) {
      const prev=button('‹ 上一页','',()=>{page--;current=null;draw()})
      const next=button('下一页 ›','',()=>{page++;current=null;draw()})
      prev.disabled=!page
      next.disabled=page===period()
      pager.replaceChildren(prev,elem('span','',(page+1)+' / '+(period()+1)),next)
    }
    refresh()
  }
  function wrap() {
    const selected=Array.from(chosen,id=>plants.find(p=>p.id===id)).filter(Boolean)
    if(!selected.length||(!preview&&selected.some(p=>!original(p.id))))return
    const bouquet=bouquetSelection(selected)
    endPreview?.()
    endPreview=openBouquet(bouquet,{makeLink:caption=>giftLink(bouquet,caption)})
  }
  function refresh() {
    const visible=plants.slice(page*perBed,(page+1)*perBed)
    for(const [i,flower] of Array.from(field.children).entries()) {
      const p=visible[i]
      const active=picking?chosen.has(p.id):current===p
      flower.setAttribute('aria-pressed',String(active))
      flower.disabled=picking&&!active&&chosen.size===9
    }
    info.replaceChildren()
    actions.replaceChildren()
    if(picking) {
      info.append(elem('strong','',chosen.size?'已选 '+chosen.size+' 枝'+(chosen.size===9?'，满满一束':''):'喜欢哪几朵？'),
        elem('p','',preview?'选 1 到 9 枝，送给朋友或自己。写日记还能种出自己的花。':'花种对应心情。只分享花样和题签，原株会保留。'))
      const show=button('扎成花束','garden-main',wrap)
      show.disabled=chosen.size===0
      actions.append(preview?button('去写一句','',start):button('取消','',()=>{picking=false;chosen.clear();refresh()}),show)
      return
    }
    if(current) {
      const p=current
      const row=original(p.id)
      if(row) {
        info.append(elem('strong','',describe(p)),elem('p','flower-quote',shortQuote(row.content,66)||'这一天的影音记录'))
        const open=button('读原文','',()=>read(p.id))
        info.append(open)
        if(options.canContinue(p.id))info.append(button('写个后来 ›','',()=>continueStory(p.id)))
      }
    } else {
      info.append(elem('strong','','点一朵花，回到那一天'),
        elem('p','','心情决定花的种类，续上一句会多开一朵。'))
    }
    const pick=button('选花送人','garden-main',()=>{
      picking=true
      if(current)chosen.add(current.id)
      refresh()
    })
    actions.append(button('再种一朵','',start),pick)
  }
  draw()
  return {
    update(next) {
      if(preview)return
      const updated=next.some((p,i)=>p.id!==plants[i]?.id||p.mood!==plants[i].mood||
        p.full!==plants[i].full||p.time!==plants[i].time)||next.length!==plants.length
      if(!updated) {
        if(current&&!picking)refresh()
        return
      }
      endPreview?.()
      plants=next
      current=plants.find(p=>p.id===current?.id)
      for(const id of chosen)if(!plants.some(p=>p.id===id))chosen.delete(id)
      page=Math.min(page,period())
      draw()
    },
    destroy(){endPreview?.();chosen.clear();frame.remove()},
  }
}

export function showVisitor(area,past,{read,answer,putAway}) {
  const card=elem('section','visitor-letter')
  const face=elem('div','visitor-face')
  face.innerHTML=visitorSvg(past.kind,false)
  const label=elem('strong','',visitorNames[past.kind]+'捎来了'+past.label+'的日记')
  const sheet=elem('div','visitor-paper')
  sheet.append(elem('time','',dateLabel(past.row.time)+' · '+moods[past.row.mood]),
    elem('p','',shortQuote(past.row.content,144)),button('读原文 ›','',read))
  const actions=elem('div','garden-actions')
  actions.append(button('收好这封信','',putAway),button('写个后来','garden-main',answer))
  card.append(face,label,sheet,actions)
  area.append(card)
  return ()=>card.remove()
}

// Keep the recipient view a separate layer. No looking up a diary, sign-in,
// fetching images, adding records, or writing a visit for an incoming link.
export function mountGift(area,gift,{reply,start,welcome}) {
  const card=elem('div','gift-letter')
  const preview=elem('canvas','gift-preview')
  preview.setAttribute('role','img')
  const face=elem('div','gift-carrier')
  face.innerHTML=visitorSvg(gift.flowers.length%3)
  const copy=elem('p','','有一束花，正好送到你手里。')
  const actions=elem('div','garden-actions')
  const unwrap=button('拆开花束','garden-main',async()=>{
    unwrap.disabled=true
    unwrap.textContent='正在拆开…'
    try {
      if(!await drawBouquet(preview,gift.flowers,gift.caption)||!card.isConnected)return
      if(welcome) {
        card.classList.add('welcome-letter')
        copy.textContent=welcome
        actions.replaceChildren(button('也想送花','',reply),button('写下这一刻','garden-main',start))
        card.replaceChildren(preview,copy,actions)
        return
      }
      let blob
      const save=button('保存图片','',()=>{
        if(!blob)return
        const url=URL.createObjectURL(blob)
        const link=document.createElement('a')
        link.href=url
        link.download='小云朵送来的花.png'
        link.click()
        setTimeout(()=>URL.revokeObjectURL(url),10000)
      })
      save.disabled=true
      actions.replaceChildren(save,button('回赠一束','garden-main',reply))
      card.replaceChildren(preview,actions,button('写下收花的这一刻 ›','gift-write',start))
      blob=await bouquetPNG(preview)
      if(blob)save.disabled=false
      else save.textContent='暂时无法保存'
    } catch {
      if(preview.isConnected){
        actions.firstElementChild.textContent='暂时无法保存'
        return
      }
      unwrap.disabled=false
      unwrap.textContent='重新拆开'
    }
  })
  face.onclick=()=>unwrap.click()
  actions.append(unwrap)
  card.append(face,copy,actions)
  area.append(card)
  if(welcome)unwrap.click()
  return ()=>card.remove()
}
