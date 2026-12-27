import { webview } from '@kit.ArkWeb'
import { abilityAccessCtrl, common } from '@kit.AbilityKit'
import { picker } from '@kit.CoreFileKit'
import { DiaryBridge } from '../DiaryBridge'

// The packaged page has one stable local origin. Imported files are never
// navigated to, and cannot become a page with access to the native bridge.
const HOME: string = 'resource://rawfile/index.html'
const BRIDGE_PERMISSION: string =
  '{"javascriptProxyPermission":{"urlPermissionList":[{"scheme":"resource","host":"rawfile","port":"","path":"/index.html"}]}}'

@Entry
@Component
struct Index {
  private controller: webview.WebviewController = new webview.WebviewController()
  private context: common.UIAbilityContext = this.getUIContext().getHostContext() as common.UIAbilityContext
  private bridge: DiaryBridge = new DiaryBridge(this.context, this.controller)

  build() {
    Column() {
      Web({ src: HOME, controller: this.controller })
        .javaScriptAccess(true)
        .domStorageAccess(true)
        .fileAccess(false)
        .blockNetwork(true)
        .geolocationAccess(false)
        .javaScriptProxy({
          object: this.bridge,
          name: 'DiaryNative',
          methodList: ['invoke', 'inAppRemindersOnly'],
          controller: this.controller,
          permission: BRIDGE_PERMISSION
        })
        .onLoadIntercept((event) => {
          if (!event) return true
          const url = event.data.getRequestUrl()
          if (event.data.isMainFrame()) return url.split('#')[0] !== HOME
          return !url.startsWith('resource://rawfile/') && !url.startsWith('blob:') && !url.startsWith('data:image/')
        })
        .onPermissionRequest((event) => {
          if (!event) return
          const request = event.request
          const resources = request.getAccessibleResource()
          const origin = request.getOrigin()
          if ((origin !== 'resource://rawfile' && origin !== 'resource://rawfile/' && origin !== HOME) ||
            resources.length !== 1 || resources[0] !== ProtectedResourceType.AUDIO_CAPTURE) {
            request.deny()
            return
          }
          abilityAccessCtrl.createAtManager().requestPermissionsFromUser(this.context, ['ohos.permission.MICROPHONE'])
            .then((result) => {
              if (result.authResults[0] === 0) request.grant(resources)
              else request.deny()
            }, () => request.deny())
        })
        .onShowFileSelector((event) => {
          if (!event) return false
          const selection = event.result
          const mode = event.fileSelector.getMode()
          if (mode !== FileSelectorMode.FileOpenMode && mode !== FileSelectorMode.FileOpenMultipleMode) {
            selection.handleFileList([])
            return true
          }
          const options = new picker.DocumentSelectOptions()
          options.maxSelectNumber = mode === FileSelectorMode.FileOpenMultipleMode ? 6 : 1
          new picker.DocumentViewPicker(this.context).select(options)
            .then((files: string[]) => selection.handleFileList(files), () => selection.handleFileList([]))
          return true
        })
        .width('100%')
        .height('100%')
    }.backgroundColor('#f6f5ef')
  }
}
