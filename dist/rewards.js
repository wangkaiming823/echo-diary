import { cloudLooks, mountBuddy } from './buddy.js'

// A stamp is a local keepsake. Existing stamps remain available on this device.
const shanghai = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'})
const limit = 10
export function rewardState(storage,scope,now=Date.now()) {
  const key='echo-stamps-v1/'+scope
  const today=shanghai.format(now)
  let stored
  try { stored=JSON.parse(storage.getItem(key)) } catch {}
  const dates=[...new Set((Array.isArray(stored)?stored:[]).filter(d=>
    typeof d==='string' && /^\d{4}-\d{2}-\d{2}$/.test(d) &&
    d<=today && Number.isFinite(Date.parse(d)) && shanghai.format(Date.parse(d))===d
  ))].sort().slice(0,limit)
  const days=dates.length
  return {key,today,dates,days,checked:dates.includes(today),complete:days===limit}
}

export function claimStamp(storage,scope,now=Date.now()) {
  const state=rewardState(storage,scope,now)
  if (state.checked || state.complete) return state
  storage.setItem(state.key,JSON.stringify([...state.dates,state.today]))
  return rewardState(storage,scope,now)
}

function node(tag,cls,text) {
  const item=document.createElement(tag)
  item.className=cls
  if(text) item.textContent=text
  return item
}
function action(id,cls,label,click) {
  const b=node('button',cls,label)
  b.type='button'
  b.id=id
  b.onclick=click
  return b
}

export function mountRewards(root,{get,claim,wear,wardrobe}) {
  const sheet=node('section','rw-sheet')
  root.replaceChildren(sheet)
  let buddy
  function render(justClaimed=false) {
    buddy?.destroy()
    sheet.replaceChildren()
    const state=get()
    const prize=cloudLooks.find(look=>look.days===(state.complete?10:1))
    const next=cloudLooks.find(look=>look.days===10)
    const hero=node('div','rw-hero')
    const character=node('div','rw-character')
    character.dataset.lookPreview=prize.id
    buddy=mountBuddy(character)
    buddy.setMood(1)
    if(justClaimed) buddy.setState('saved',800)
    const heading=node('div','rw-summary')
    const title=state.complete?'集齐十枚云朵啦':state.days?'已经收集 '+state.days+' 枚云朵':'来收集小云朵吧'
    heading.append(node('strong','',title),node('span','',state.complete?'已解锁「蜂蜜小熊」':state.days?
      '再集 '+(limit-state.days)+' 枚解锁「'+next.name+'」':'集到第一枚，领「橘猫耳朵」'))
    if(state.days) heading.append(action('wearPrize','rw-wear','换上'+prize.name+' ›',()=>wear(prize.id)))
    hero.append(heading,character)
    const stamps=node('div','rw-steps')
    for(let i=1;i<=limit;i++){
      const earned=i<=state.days
      const stamp=node('div','rw-stamp')
      stamp.dataset.earned=String(earned)
      if(!state.checked && i===state.days+1) stamp.classList.add('rw-next')
      stamp.innerHTML='<svg viewBox="0 0 48 35" aria-hidden="true"><path d="M11 32a10 10 0 0 1-1-20 14 14 0 0 1 28 0 10 10 0 0 1-1 20Z"/>'+
        (earned?'<path d="m17 18 5 5 9-10" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>':'')+'</svg>'
      stamp.append(node('span','',i===1?'猫耳':i===10?'小熊':'第 '+i+' 天'))
      stamp.setAttribute('aria-label','第 '+i+' 天'+(earned?'，已签到 '+state.dates[i-1]:'，未签到'))
      stamps.append(stamp)
    }
    const status=node('p','rw-fine',justClaimed?'已收下今天的云朵。':'每天记录或签到都能集一枚，漏一天也不会清零。')
    status.setAttribute('role','status')
    const check=action('claimDay','rw-primary',state.complete?'已集齐 10 枚云朵':state.checked?'今天的云朵已收好':'收下今天的云朵',()=>{
      check.disabled=true
      try { render(claim().checked) }
      catch { status.textContent='本机未能保存签到，请稍后重试。'; check.disabled=false }
    })
    check.disabled=state.checked || state.complete
    sheet.append(hero,stamps,check,status)
    sheet.append(action('rwWardrobe','rw-back','看看全部装扮 ›',wardrobe))
  }
  function update() { render() }
  render()
  window.addEventListener('storage',update)
  let day=get().today
  const timer=setInterval(()=>{ if(get().today!==day){day=get().today; update()} },30000)
  return ()=>{ clearInterval(timer); window.removeEventListener('storage',update); buddy?.destroy() }
}
