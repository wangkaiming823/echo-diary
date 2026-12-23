// Only the presence of the input is observed. No input event or value is read.
export function watchQuestion(input,onSeen) {
  let finished=false, observer
  function seen() {
    if (finished || document.hidden || !input.isConnected || !input.closest('dialog[open]')) return
    const rect=input.getBoundingClientRect()
    const box=input.closest('dialog').getBoundingClientRect()
    if (rect.bottom<=Math.max(0,box.top) || rect.top>=Math.min(window.innerHeight,box.bottom)) return
    finished=true
    dispose()
    onSeen()
  }
  function dispose() {
    observer?.disconnect()
    input.removeEventListener('focus',seen)
    document.removeEventListener('visibilitychange',seen)
  }
  input.addEventListener('focus',seen)
  document.addEventListener('visibilitychange',seen)
  if (globalThis.IntersectionObserver) {
    observer=new IntersectionObserver(changes=>{if(changes.some(c=>c.isIntersecting)) seen()})
    observer.observe(input)
  } else seen()
  return dispose
}

function el(tag,text,style) {
  const element=document.createElement(tag)
  if (text) element.textContent=text
  if (style) element.className=style
  return element
}
function action(text,fn,style) {
  const button=el('button',text,style)
  button.type='button'
  button.onclick=fn
  return button
}
export function pulseControls(stats,modal,notify) {
  const status=()=>stats.pendingErase()?'待删除':stats.choice()?'已参与':'未参与'
  const refresh=()=>{
    if(stats.choice()!==null) document.querySelector('.pulse-invite')?.remove()
    const label=document.querySelector('.pulse-control small')
    if(label) label.textContent=status()+'　›'
  }
  function choose(value,dialog) {
    if (stats.choice()===true || stats.pendingErase()) { refresh();return }
    if (!stats.choose(value)) {
      notify('浏览器未能保存选择，本次不参与。')
      return
    }
    refresh()
    dialog?.close()
    notify(value?'谢谢参与，随时可在「我的」退出并删除统计。':'已关闭使用统计。')
  }
  function buttons(parent,dialog) {
    parent.append(action('暂不',()=>choose(false,dialog)),action('自愿参与',()=>choose(true,dialog),'pulse-yes'))
  }
  function open() {
    const area=modal('使用统计与隐私')
    const dialog=area.closest('dialog')
    const panel=el('section','','pulse-info')
    const feedback=el('p','', 'pulse-feedback')
    feedback.setAttribute('role','status')
    const controls=el('div','','pulse-actions')
    panel.append(
      el('strong','自愿参与 · '+status()),
      el('p','想知道小云朵的追问有没有帮助，以及大家第二天还会不会回来。选择不参与也能使用全部功能。'),
      el('h3','参与后会发送什么？'),
      el('p','仅发送本浏览器随机编号、北京时间日期和四个标记，分别表示打开过、保存过日记、看到过追问、点「补上」保存成功。'),
      el('p','统计不读取日记内容、附件、心情、账号、搜索词或浏览过的话题。热点单独获取，所有人看到同一份推荐。'),
      el('h3','数据保留多久？'),
      el('p','统计库只保留编号的摘要。每日标记保留近 90 天，首次打开、首次写下和最近打开日期在连续 90 天未使用后随下一次统计读写清除。'),
      el('p','选择对本浏览器的所有本机账号生效。退出会删除对应统计，不影响日记。请在清除浏览器数据前退出，以免丢失删除所需的随机编号。'),
      feedback,controls,
    )
    if (stats.choice() || stats.pendingErase()) {
      const erase=action(stats.pendingErase()?'重试删除统计':'退出并删除统计',async()=>{
        erase.disabled=true
        feedback.textContent='正在删除统计…'
        const done=await stats.erase()
        refresh()
        if (!panel.isConnected) return
        if (done) {
          dialog.close()
          notify('统计已删除，日记都还在。')
        } else {
          feedback.textContent='删除还没完成，请联网后重试。'
          erase.disabled=false
          erase.textContent='重试删除统计'
        }
      },'pulse-erase')
      controls.append(erase)
      if (stats.pendingErase()) feedback.textContent='统计已暂停，请联网重试删除。'
    } else if (stats.choice()===null) buttons(controls,dialog)
    else controls.append(action('自愿参与',()=>choose(true,dialog),'pulse-yes'))
    area.append(panel)
  }
  window.addEventListener('storage',refresh)
  return {
    invite(root) {
      if (!root || stats.choice()!==null || root.querySelector('.pulse-invite')) return
      const card=el('section','','pulse-invite')
      const controls=el('div','','pulse-actions')
      controls.append(action('了解详情',open,'pulse-more'))
      buttons(controls)
      card.append(el('strong','愿意参与使用统计吗？'),
        el('p','按随机编号统计打开、写下、看到追问和补写。不上传日记和搜索词。'),controls)
      const mail=root.querySelector('.desk-links')
      if (mail) mail.before(card)
      else root.append(card)
    },
    control() {
      const button=action('',open,'rw-profile pulse-control')
      button.append(el('span','使用统计与隐私'),el('small',status()+'　›'))
      return button
    },
  }
}
