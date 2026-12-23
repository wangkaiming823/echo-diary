import { cloudLooks, mountBuddy } from './buddy.js'

import { rewardState } from './rewards.js'

// Keep the old local key so existing outfits survive the switch to free access.
export function clubState(storage, scope, now = Date.now()) {
  const key = 'echo-club-beta-v1/' + scope
  let stored
  try { stored = JSON.parse(storage.getItem(key)) } catch {}
  const { days } = rewardState(storage, scope, now)
  const look = cloudLooks.find(x => x.id === stored?.look && days >= (x.days || 0)) || cloudLooks[0]
  return { look, key, days }
}

export function updateClub(storage, scope, id, now = Date.now()) {
  const { key, days } = clubState(storage, scope, now)
  if (!cloudLooks.some(x => x.id === id && days >= (x.days || 0))) throw Error('请先解锁这款装扮')
  storage.setItem(key, JSON.stringify({ look: id }))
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

export function mountWardrobe(root,state,apply,onCheckIn) {
  const grid=node('div','club-grid')
  const buddies=[]
  for (const look of cloudLooks) {
    const needsDays=state.days<(look.days||0)
    const card=button('club-item','',()=>needsDays ? onCheckIn() : apply(look.id))
    const selected=state.look.id===look.id
    card.dataset.lookPreview=look.id
    card.setAttribute('aria-pressed',String(selected))
    const host=node('div','club-thumbnail')
    const buddy=mountBuddy(host)
    buddies.push(buddy)
    card.append(host,node('strong','',look.name),node('small','',selected?'穿戴中':needsDays?'签到 '+look.days+' 天解锁':'换上'))
    grid.append(card)
  }
  root.append(grid)
  return ()=>buddies.forEach(b=>b.destroy())
}
