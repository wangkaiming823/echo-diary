import { cloudLooks, mountBuddy } from './buddy.js'

import { rewardState } from './rewards.js'

// Device-only beta access. A paid release needs validated store entitlements.
const duration = 7 * 86400000
export function clubState(storage, scope, now = Date.now()) {
  const key = 'echo-club-beta-v1/' + scope
  let stored
  try { stored = JSON.parse(storage.getItem(key)) } catch {}
  const start = stored?.trial
  const used = Number.isSafeInteger(start) && start > 0
  const until = used ? start + duration : 0
  const plus = used && now >= start && now < until
  const {days}=rewardState(storage,scope,now)
  const look = cloudLooks.find(x=>x.id===stored?.look && (!x.plus || plus) && days>=(x.days||0)) || cloudLooks[0]
  return { plus, used, until, look, key, days }
}

export function updateClub(storage, scope, action, now = Date.now()) {
  const {used, plus, key, look, until, days} = clubState(storage, scope, now)
  const next = { look: look.id, trial: used ? until-duration : null }
  if (action === 'trial') {
    if (!used) next.trial = now
  } else if (cloudLooks.some(x=>x.id===action && (!x.plus || plus) && days>=(x.days||0))) {
    next.look = action
  } else throw Error('请先解锁这款装扮')
  storage.setItem(key, JSON.stringify(next))
  return clubState(storage, scope, now)
}

function node(tag, cls, text) {
  const el=document.createElement(tag)
  el.className=cls
  if (text) el.textContent=text
  return el
}
function button(cls,label,click) {
  const el=node('button',cls,label)
  el.type='button'
  el.onclick=click
  return el
}

export function memberRow({plus,used},open) {
  const row=button('club-banner','',open)
  const copy=node('span','')
  copy.append(node('strong','','回声 Plus'),node('small','',plus ? '体验中 · 查看权益' : '每月来信、云朵装扮与心情卡'))
  row.append(copy,node('span','club-pill',used ? '查看 ›' : '免费体验 ›'))
  return row
}

export function mountWardrobe(root,state,apply,onPlus,onCheckIn) {
  const grid=node('div','club-grid')
  const buddies=[]
  for (const look of cloudLooks) {
    const locked=look.plus && !state.plus
    const needsDays=state.days<(look.days||0)
    const card=button('club-item','',()=>needsDays ? onCheckIn() : locked ? onPlus(look) : apply(look.id))
    const selected=state.look.id===look.id
    card.dataset.lookPreview=look.id
    card.setAttribute('aria-pressed',String(selected))
    const host=node('div','club-thumbnail')
    const buddy=mountBuddy(host)
    buddies.push(buddy)
    card.append(host,node('strong','',look.name),node('small','',selected?'穿戴中':needsDays?'签到 '+look.days+' 天解锁':locked?'Plus · 查看权益':'换上'))
    grid.append(card)
  }
  root.append(grid)
  return ()=>buddies.forEach(b=>b.destroy())
}

export function mountClub(root,state,{trial,onWardrobe,onLetters,onReturn}) {
  const box=node('section','club-sheet')
  const hero=node('div','club-hero')
  const cloud=node('div','club-thumbnail')
  cloud.dataset.lookPreview='night'
  const buddy=mountBuddy(cloud)
  const title=node('div','')
  title.append(node('strong','','回声 Plus'),node('p','','把每个月，装进一封信。'))
  hero.append(title,cloud)
  box.append(hero)
  for (const [name,desc,action] of [
    ['每月来信','按月翻看小云朵写给你的信',onLetters],
    ['特别装扮','换上睡帽看星空，戴上花冠看落花',onWardrobe],
    ['心情卡画室','在「我的」导出两款特别主题',null],
  ]) {
    const item = state.plus && action ? button('club-feature','',action) : node('div','club-feature')
    item.append(node('strong','',name),node('span','',desc+(state.plus && action?' ›':'')))
    box.append(item)
  }
  if (!state.used) {
    box.append(node('p','club-price','拟定价格　¥9 / 月　·　¥68 / 年'))
    const start=button('club-trial','免费体验 7 天',()=>trial())
    box.append(start,node('p','club-fine','仅限本机当前账号，不扣费、不续订。'))
  } else {
    const end=new Date(state.until).toLocaleString('zh-CN',{month:'long',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})
    box.append(node('p','club-price',state.plus?'体验至 '+end+'，到期不扣费':'体验已结束，正式订阅尚未开放'))
  }
  box.append(node('p','club-fine','日记、胶囊、周信和基础导出免费。'))
  if (onReturn) box.append(button('club-back','返回上一页',onReturn))
  root.append(box)
  return ()=>buddy.destroy()
}
