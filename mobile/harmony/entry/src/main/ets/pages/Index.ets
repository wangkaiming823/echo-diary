import { webview } from '@kit.ArkWeb'
import { abilityAccessCtrl, common } from '@kit.AbilityKit'
import { picker, fileIo as fs, fileUri } from '@kit.CoreFileKit'
import { notificationManager } from '@kit.NotificationKit'
import { reminderAgentManager } from '@kit.BackgroundTasksKit'
import { util } from '@kit.ArkTS'
import { systemShare } from '@kit.ShareKit'
import { uniformTypeDescriptor as utd } from '@kit.ArkData'

class DiaryNative {
  constructor(private context: common.UIAbilityContext, private controller: webview.WebviewController) {}

  invoke(id: number, method: string, data: string): void {
    if (!Number.isSafeInteger(id)) return
    this.execute(method, data).then((ok: boolean) => {
      this.result(id, ok)
    }).catch(() => this.result(id, false))
  }

  private result(id: number, ok: boolean): void {
    this.controller.runJavaScript('window.echoResult(' + id + ',' + ok + ')').catch(() => {})
  }

  private async execute(method: string, data: string): Promise<boolean> {
    if (method === 'permission') {
      await notificationManager.requestEnableNotification(this.context)
      return notificationManager.isNotificationEnabled()
    }
    if (method === 'schedule') {
      const dates: number[] = JSON.parse(data) as number[]
      await reminderAgentManager.cancelAllReminders()
      for (let i = 0; i < Math.min(20, dates.length); i++) {
        const seconds = Math.ceil((dates[i] - Date.now()) / 1000)
        if (seconds < 1) continue
        const request: reminderAgentManager.ReminderRequestTimer = {
          reminderType: reminderAgentManager.ReminderType.REMINDER_TYPE_TIMER,
          triggerTimeInSeconds: seconds,
          title: '回声日记',
          content: '有一颗胶囊到时间了',
          notificationId: i + 1,
          wantAgent: { pkgName: this.context.abilityInfo.bundleName, abilityName: 'EntryAbility' }
        }
        await reminderAgentManager.publishReminder(request)
      }
      return true
    }
    if (method !== 'share' && method !== 'backup') return false
    let path = this.context.cacheDir + '/mood.png'
    if (method === 'backup') {
      const destinations = await new picker.DocumentViewPicker(this.context).save({newFileNames:['回声日记.json']})
      if (destinations.length === 0) return false
      path = destinations[0]
    }
    const bytes = new util.Base64Helper().decodeSync(data)
    const file = fs.openSync(path, fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY | fs.OpenMode.TRUNC)
    try {
      if (fs.writeSync(file.fd, bytes.buffer) !== bytes.byteLength) return false
    } finally {
      fs.closeSync(file)
    }
    if (method === 'share') {
      const card = new systemShare.SharedData({
        utd: utd.UniformDataType.PNG,
        uri: fileUri.getUriFromPath(path),
        title: '我的心情收集册'
      })
      await new systemShare.ShareController(card).show(this.context)
    }
    return true
  }
}

@Entry
@Component
struct Index {
  private controller: webview.WebviewController = new webview.WebviewController()
  private context: common.UIAbilityContext = getContext(this) as common.UIAbilityContext
  private bridge: DiaryNative = new DiaryNative(this.context, this.controller)

  build() {
    Column() {
      Web({ src: $rawfile('index.html'), controller: this.controller })
        .javaScriptAccess(true)
        .domStorageAccess(true)
        .fileAccess(false)
        .javaScriptProxy({ object: this.bridge, name: 'DiaryNative', methodList: ['invoke'], controller: this.controller })
        .onLoadIntercept((event) => {
          if (!event) return true
          const url = event.data.getRequestUrl()
          return url.startsWith('http:') || url.startsWith('https:') || url.startsWith('data:')
        })
        .onPermissionRequest((event) => {
          if (!event) return
          const request = event.request
          const audio = request.getAccessibleResource().filter((item: string) => item.toLowerCase().includes('audio'))
          if (audio.length === 0) {
            request.deny()
            return
          }
          abilityAccessCtrl.createAtManager().requestPermissionsFromUser(this.context, ['ohos.permission.MICROPHONE'])
            .then((result) => {
              if (result.authResults[0] === 0) request.grant(audio)
              else request.deny()
            }).catch(() => request.deny())
        })
        .onShowFileSelector((event) => {
          if (!event) return false
          const selection = event.result
          const options = new picker.DocumentSelectOptions()
          options.maxSelectNumber = Number(event.fileSelector.getMode()) === 1 ? 6 : 1
          new picker.DocumentViewPicker(this.context).select(options)
            .then((files: string[]) => selection.handleFileList(files))
            .catch(() => selection.handleFileList([]))
          return true
        })
        .width('100%')
        .height('100%')
    }.backgroundColor('#f6f5ef')
  }
}
