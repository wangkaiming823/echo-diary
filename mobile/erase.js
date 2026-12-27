// Included only in the offline installation. Leave other WebView data, system
// permissions and files previously saved outside this app alone.
;(() => {
  if (!document.querySelector('meta[name="echo-offline"][content="true"]')) return
  const settings = new Set([
    'echo-account', 'echo-mode', 'echo-signed-out', 'echo-public-topics-1',
    'echo-care-device-v1', 'echo-pulse-v1', 'echo-sponsor-dismissed-v1',
  ])
  const scoped = [
    'echo-pref-', 'echo-origin/', 'echo-memory-control/', 'echo-check-in/',
    'echo-return-questions/', 'echo-visitor/', 'echo-quick/', 'echo-follow/',
    'echo-shown/', 'echo-stamps-v1/', 'echo-favorites-v1/', 'echo-club-beta-v1/',
    'echo-pulse-v1/',
  ]
  function clearSettings(storage) {
    for (let i = storage.length - 1; i >= 0; i--) {
      const key = storage.key(i)
      if (key && (settings.has(key) || scoped.some(prefix => key.startsWith(prefix))))
        storage.removeItem(key)
    }
  }

  // The running app has an open connection. Clear just the named store in a
  // committed transaction instead of queuing a blocked database deletion.
  function clearStore(database, store) {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(database)
      let absent = false
      request.onupgradeneeded = () => {
        // An account that never wrote anything has nothing to clear.
        absent = true
        request.transaction.abort()
      }
      request.onerror = () => absent ? resolve() : reject(request.error)
      request.onsuccess = () => {
        const db = request.result
        try {
          const transaction = db.transaction(store, 'readwrite')
          transaction.oncomplete = () => resolve()
          transaction.onabort = () => reject(transaction.error)
          transaction.objectStore(store).clear()
        } catch (error) { reject(error) }
        finally { db.close() }
      }
    })
  }

  globalThis.echoEraseLocal = () => {
    if (document.getElementById('eraseLocal')) return
    const dialog = document.createElement('dialog')
    dialog.id = 'eraseLocal'
    dialog.setAttribute('aria-labelledby', 'eraseTitle')
    dialog.setAttribute('aria-describedby', 'eraseScope')
    dialog.innerHTML = `
      <h2 id="eraseTitle">清空本机数据？</h2>
      <p id="eraseScope">这台设备上回声日记的<strong>所有本机账号</strong>、日记、附件、草稿、未拆胶囊、小云朵记忆和设置都会永久删除，已安排的提醒也会取消。</p>
      <p>已导出或分享的副本不受影响。麦克风和通知权限可在系统设置里关闭。</p>
      <label><input type="checkbox"> 我知道清空后无法恢复，备份也不含未拆胶囊和草稿。</label>
      <p role="status" aria-live="polite"></p>
      <footer>
        <button type="button" autofocus>取消</button>
        <button type="button" disabled>确认清空</button>
      </footer>`
    const [cancel, erase] = dialog.querySelectorAll('button')
    const check = dialog.querySelector('input')
    const status = dialog.querySelector('[role=status]')
    Object.assign(dialog.querySelector('label').style, {display:'block', paddingBlock:'8px', color:'#853d35'})
    Object.assign(check.style, {width:'18px', height:'18px', verticalAlign:'middle', accentColor:'#964537'})
    Object.assign(dialog.querySelector('footer').style, {display:'flex', flexWrap:'wrap', gap:'10px'})
    for (const button of [cancel, erase]) Object.assign(button.style, {flex:'1 0 auto', minHeight:'44px'})
    Object.assign(erase.style, {background:'#974338', color:'white'})
    let busy = false, changed = false
    check.onchange = () => { erase.disabled = busy || !check.checked }
    cancel.onclick = () => {
      if (busy) return
      if (changed) location.reload()
      else dialog.close()
    }
    dialog.oncancel = event => { event.preventDefault(); cancel.click() }
    dialog.onclose = () => dialog.remove()
    erase.onclick = async () => {
      if (busy || !check.checked) return
      busy = cancel.disabled = erase.disabled = check.disabled = true
      status.textContent = '正在清空，请保持应用打开。'
      try {
        await globalThis.echoDevice?.clearExports?.()
        await globalThis.echoDevice?.schedule([])
        changed = true
        await clearStore('echo-diary-drafts', 'drafts')
        await clearStore('echo-diary', 'records')
        clearSettings(sessionStorage)
        clearSettings(localStorage)
        localStorage.removeItem('echo-mobile-privacy')
        location.reload()
      } catch {
        // A partial failure can leave stale rows in the view. Reopen the
        // app instead of returning to that view if the user stops here.
        busy = cancel.disabled = check.disabled = check.checked = false
        erase.textContent = '重新清空'
        if (changed) cancel.textContent = '重新打开'
        status.textContent = changed
          ? '清空未完成，部分数据可能已删除。请重试或重新打开应用检查。'
          : '未能清理分享缓存或取消提醒，日记和草稿仍保留。请重试。'
      }
    }
    document.body.append(dialog)
    dialog.showModal()
  }
})()
