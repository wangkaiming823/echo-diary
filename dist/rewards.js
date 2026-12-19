import { cloudLooks, mountBuddy } from './buddy.js'

// Local cosmetics only. Neither these dates nor preview choices are payment data.
const shanghai = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'})
const limit = 10
const channels=['微信支付','支付宝']
const format = fen => '¥' + (fen / 100).toFixed(2)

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
  const previous=storage.getItem(key+'/simulated')
  const redeemed=days===limit && channels.includes(previous) ? previous : null
  return {key,today,dates,days,checked:dates.includes(today),complete:days===limit,redeemed,previewFen:redeemed?0:days*10}
}

export function claimStamp(storage,scope,now=Date.now()) {
  const state=rewardState(storage,scope,now)
  if (state.checked || state.complete) return state
  storage.setItem(state.key,JSON.stringify([...state.dates,state.today]))
  return rewardState(storage,scope,now)
}

// Demo receipt only. This does not call a payment API or collect an identifier.
export function simulateRedemption(storage,scope,channel,now=Date.now()){
  const current=rewardState(storage,scope,now)
  if(!channels.includes(channel)) throw Error('仅支持微信支付或支付宝')
  if(!current.complete || current.redeemed) throw Error('没有可模拟领取的余额')
  storage.setItem(current.key+'/simulated',channel)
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

export function mountRewards(root,{get,claim,wear,redeem}) {
  const sheet=node('section','rw-sheet')
  root.replaceChildren(sheet)
  let buddy
  let previewing=false
  function render(justClaimed=false) {
    buddy?.destroy()
    previewing=false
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
    const title=state.complete?'集齐十枚云朵啦':state.days?'已签到 '+state.days+' 天':'来收集小云朵吧'
    heading.append(node('strong','',title),node('span','',state.complete?'已解锁「蜂蜜小熊」':state.days?
      '再签 '+(limit-state.days)+' 天解锁「'+next.name+'」':'首次签到，领「橘猫耳朵」'))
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
    const status=node('p','rw-fine',justClaimed?'已收下今天的云朵。':'每天一次，按北京时间更新。漏签不清零。')
    status.setAttribute('role','status')
    const check=action('claimDay','rw-primary',state.complete?'已集齐 10 天':state.checked?'今日已签到':'收下今天的云朵',()=>{
      check.disabled=true
      try { render(claim().checked) }
      catch { status.textContent='本机未能保存签到，请稍后重试。'; check.disabled=false }
    })
    check.disabled=state.checked || state.complete
    const wallet=action('cashPreview','rw-wallet','',()=>cash())
    const walletText=node('span','')
    walletText.append(node('span','','模拟奖励　'),node('b','',format(state.previewFen)))
    wallet.append(walletText,node('span','',state.redeemed?'模拟记录 ›':'提现预览 ›'))
    sheet.append(hero,stamps,check,status,wallet,node('p','rw-fine','装扮可直接使用。金额仅供演示，不能兑换现金。'))
  }
  function cash(){
    previewing=true
    buddy?.destroy()
    const state=get()
    if(state.redeemed){
      sheet.replaceChildren(node('h3','','模拟提现记录'),
        node('p','rw-confirm',state.redeemed+' · ¥1.00'),
        node('p','rw-fine','已体验一次全额提现。两个渠道共用 1 元上限，未发生实际转账。'),
        action('backToStamps','rw-primary','返回签到',()=>render()))
      return
    }
    const intro=node('div','rw-total')
    intro.append(node('span','','签到奖励 · 提现演示'),node('strong','',format(state.previewFen)),
      node('span','',state.complete?'本次活动已达到上限':'再签到 '+(limit-state.days)+' 天达到模拟上限'))
    const methods=node('div','rw-methods')
    const help=node('p','rw-fine','请选择一种方式预览。无需绑定收款账号。')
    help.setAttribute('role','status')
    const confirm=action('previewTransfer','rw-primary',state.complete?'演示提现 ¥1.00':'预览满额提现',()=>{
      const method=methods.querySelector('[aria-pressed=true]')?.textContent
      if(!method) return
      if(state.complete){
        try {redeem(method);cash()} catch { help.textContent='模拟领取未完成，请返回签到页查看进度。' }
        return
      }
      sheet.replaceChildren(node('h3','','提现流程演示'),
        node('p','rw-confirm','累计签到 10 天后，可选择'+method+'一次性领取 ¥1.00。'),
        node('p','rw-fine','当前仅供预览，没有提交申请或转账。模拟余额保持不变。'),
        action('backToStamps','rw-primary','返回签到',()=>render()))
    })
    confirm.disabled=true
    for(const label of channels){
      const item=action(label==='支付宝'?'rwAlipay':'rwWechat','',label,()=>{
        for(const child of methods.children) child.setAttribute('aria-pressed',String(item===child))
        confirm.disabled=false
        help.textContent='已选'+label+'，体验版不会发起转账。'
      })
      item.setAttribute('aria-pressed','false')
      methods.append(item)
    }
    sheet.replaceChildren(intro,node('p','rw-rule','每日模拟奖励 0.10 元。累计满 1 元可模拟提现，每人两个渠道合计上限 1 元。'),
      methods,help,confirm,action('backToStamps','rw-back','返回签到',()=>render()))
  }
  function update() { if(!previewing) render() }
  render()
  window.addEventListener('storage',update)
  let day=get().today
  const timer=setInterval(()=>{ if(get().today!==day){day=get().today; update()} },30000)
  return ()=>{ clearInterval(timer); window.removeEventListener('storage',update); buddy?.destroy() }
}
