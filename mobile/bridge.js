import { Filesystem, Directory } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { LocalNotifications as alerts } from '@capacitor/local-notifications'

let queue = Promise.resolve()
globalThis.echoDevice = {
  async share(blob, name) {
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result.split(',')[1])
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(blob)
    })
    const directory = Directory.Cache
    const path = 'echo-export/' + Date.now() + '-' + name.replace(/[/\\]/g, '_')
    const { uri } = await Filesystem.writeFile({ directory, path, data, recursive: true })
    try {
      await Share.share({ title: name, files: [uri] })
    } finally {
      await Filesystem.deleteFile({ directory, path }).catch(() => {})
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
      const notifications = dates.filter(t => t > Date.now()).map((t,i) => ({
        id: i+1, title: '回声日记', body: '有一颗胶囊到时间了', schedule: { at: new Date(t) }
      }))
      if (notifications.length) await alerts.schedule({ notifications })
    })
    return queue
  }
}
