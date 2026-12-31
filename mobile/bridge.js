import { Filesystem, Directory } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { LocalNotifications as alerts } from '@capacitor/local-notifications'

// Share targets can open an Android content URI after the chooser closes.
// Keep the private exported copy briefly. Never enumerate the user's files.
const folder = 'echo-export'
const directory = Directory.Cache
const activeExports = new Set()
async function cleanExports(all = false) {
  const {files: root} = await Filesystem.readdir({directory, path: ''})
  if (!root.some(item => item.name === folder && item.type === 'directory')) return
  const {files} = await Filesystem.readdir({directory, path: folder})
  for (const file of files) {
    const stamp = /^(\d{13})-/.exec(file.name)
    if (!stamp || file.type !== 'file' || /[/\\]/.test(file.name)) continue
    const path = folder + '/' + file.name
    if (all || (!activeExports.has(path) && Date.now() - Number(stamp[1]) >= 3600000)) {
      await Filesystem.deleteFile({directory, path})
    }
  }
}
let cleanup = Promise.resolve()
function clearExports(all) {
  cleanup = cleanup.catch(() => {}).then(() => cleanExports(all))
  return cleanup
}
clearExports(false).catch(() => {})

let queue = Promise.resolve()
globalThis.echoDevice = {
  clearExports: () => clearExports(true),
  async share(blob, name) {
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result.split(',')[1])
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(blob)
    })
    await clearExports(false).catch(() => {})
    const path = folder + '/' + Date.now() + '-' + name.replace(/[/\\]/g, '_')
    activeExports.add(path)
    try {
      const { uri } = await Filesystem.writeFile({ directory, path, data, recursive: true })
      await Share.share({ title: name, files: [uri] })
    } catch (error) {
      await Filesystem.deleteFile({directory,path}).catch(() => {})
      throw error
    } finally {
      activeExports.delete(path)
    }
  },
  async permission(enable) {
    if (!enable) return false
    if ((await alerts.requestPermissions()).display !== 'granted')
      throw Error('请在系统设置中允许回声日记发送通知')
    return true
  },
  schedule(rows) {
    const dates = [...new Set(rows.map(r => r.openAt).filter(t => t > Date.now()))]
      .sort((a,b) => a-b).slice(0,60)
    queue = queue.catch(() => {}).then(async () => {
      const pending = await alerts.getPending()
      if (pending.notifications.length) await alerts.cancel(pending)
      // Both native plugins can prompt on schedule(). Only the explicit
      // enable action above may ask. Cancellation must work after revocation.
      if (!dates.length || (await alerts.checkPermissions()).display !== 'granted') return
      const notifications = dates.filter(t => t > Date.now()).map((t,i) => ({
        id: i+1, title: '回声日记', body: '有一颗胶囊到时间了', schedule: { at: new Date(t) },
        // Android defaults to exact alarms, which can open system settings.
        isExactNotification: false
      }))
      if (notifications.length) await alerts.schedule({ notifications })
    })
    return queue
  }
}
