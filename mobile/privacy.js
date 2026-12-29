// The native shells and their public policy page are built from the same HTML.
// Load no diary code, analytics, permissions or file plugins until the user opts in.
;(() => {
  'use strict'
  const boot = document.currentScript.dataset
  const dialog = document.querySelector('#mobilePrivacy')
  const frame = document.querySelector('.phone-frame')
  const fallback = document.getElementById('mobileStartupFallback')
  function hideFallback() { if (fallback) fallback.hidden = true }
  const key = 'echo-mobile-privacy'
  let started = false
  let busy = false
  let back
  function el(tag, text, className) {
    const node = document.createElement(tag)
    if (text) node.textContent = text
    if (className) node.className = className
    return node
  }
  function button(text, click, cls = '') {
    const b = el('button',text,cls)
    b.type = 'button'
    b.onclick = () => { if (!busy) click() }
    return b
  }
  function display(title, previous, ...children) {
    back = previous
    const heading = el('h2', title)
    heading.id = 'privacyTitle'
    heading.tabIndex = -1
    dialog.replaceChildren(heading,...children)
    if (!dialog.open) dialog.showModal()
    hideFallback()
    heading.focus({preventScroll:true})
    dialog.scrollTop = 0
  }
  function read(which, previous) {
    const article = document.getElementById(which + 'Template').content.cloneNode(true)
    const heading = article.querySelector('h1')
    const title = heading.textContent
    heading.remove()
    const container = el('div',null,'policy-reader')
    container.append(article)
    display(title, previous, container, button('返回', previous,'policy-primary'))
  }
  function welcome() {
    const links = el('div',null,'policy-links')
    links.append(button('阅读隐私政策',()=>read('policy',welcome)),button('使用帮助',()=>read('help',welcome)))
    const controls = el('div',null,'policy-actions')
    const accept = button('同意并开始',()=>start(true),'policy-primary')
    accept.dataset.privacyStart = ''
    controls.append(button('不同意',decline), accept)
    display('把日记留在这台设备上',decline,
      el('p','回声日记将文字、录音和你选择的附件保存在本机，小云朵也只在本机整理记录。无需注册，不投放广告。'),
      el('p','录音、添加附件或开启提醒时，才会按需申请相关权限。请先阅读隐私政策，可随时在「我的」里撤回同意或清空数据。'),
      links,controls)
    const icon = el('img')
    icon.src = './icon-192.png'
    icon.alt = ''
    dialog.prepend(icon)
  }
  function decline() {
    display('日记还没有打开', welcome,
      el('p','我们不会读取已有日记或申请权限。你可以直接关闭应用，或返回查看隐私说明。'),button('返回查看',welcome))
  }
  function close() { dialog.close() }
  function settings() {
    display('隐私政策与帮助',close,
      el('p','回声日记 · 本机安装版'),
      button('隐私政策',()=>read('policy',settings)),button('使用帮助',()=>read('help',settings)),
      button('开源许可',()=>read('license',settings)),
      button('撤回同意',withdraw),button('清空本机数据',()=>globalThis.echoEraseLocal(),'policy-danger'),
      button('完成', close,'policy-primary'))
  }
  function withdraw() {
    const status = el('p')
    status.setAttribute('role','status')
    const confirm = button('确认撤回',async()=>{
      busy = true
      confirm.disabled = true
      try {
        await globalThis.echoDevice.schedule([])
        localStorage.removeItem(key)
        location.reload()
      } catch {
        busy = false
        confirm.disabled = false
        status.textContent = '未能取消提醒或撤回，请检查系统设置后重试。'
      }
    },'policy-danger')
    display('撤回隐私同意？',settings,
      el('p','应用会取消计划提醒，回到首次打开的页面。日记和草稿将继续留在本机，重新同意后可查看。'),
      status,button('取消',settings),confirm)
  }
  function script(src, module) {
    return new Promise((resolve,reject)=>{
      const s = document.createElement('script')
      if (module) s.type = 'module'
      s.src = src
      s.onload = resolve
      s.onerror = reject
      document.body.append(s)
    })
  }
  async function start(save) {
    if (started || busy) return
    busy = true
    try {
      if (save) localStorage.setItem(key,boot.version)
      await script(boot.bridgeSrc)
      frame.hidden = false
      await script(boot.appSrc,boot.module === 'yes')
      hideFallback()
      started = true
      close()
    } catch {
      frame.hidden = true
      display('暂时无法打开',()=>{},
        el('p','请检查本机存储空间后重新打开应用。'),button('重新打开',()=>location.reload()))
    } finally { busy = false }
  }
  dialog.oncancel = event => { event.preventDefault(); if (!busy) back?.() }
  globalThis.echoPrivacy = () => { if (started) settings() }
  let consent = false
  try { consent = localStorage.getItem(key) === boot.version } catch {}
  if (consent) start(false)
  else welcome()
})()
