import { webview } from '@kit.ArkWeb'
import { common } from '@kit.AbilityKit'
import { picker, fileIo as fs, fileUri } from '@kit.CoreFileKit'
import { util } from '@kit.ArkTS'
import { systemShare } from '@kit.ShareKit'
import { uniformTypeDescriptor as utd } from '@kit.ArkData'

const CACHE_TTL_MS: number = 60 * 60 * 1000
// The web client splits backups at 80 MiB. Decode in multiples of four
// characters to avoid retaining a second full-sized binary copy in memory.
const MAX_BYTES: number = 80 * 1024 * 1024
const BLOCK_CHARS: number = 256 * 1024

export class DiaryBridge {
  private context: common.UIAbilityContext
  private controller: webview.WebviewController
  private directory: string
  private pending: Promise<void>

  constructor(context: common.UIAbilityContext, controller: webview.WebviewController) {
    this.context = context
    this.controller = controller
    this.directory = context.cacheDir + '/echo-shares'
    this.pending = this.clean(false).catch(() => {})
  }

  // No background reminder entitlement is assumed for the first release.
  inAppRemindersOnly(): boolean {
    return true
  }

  invoke(id: number, method: string, data: string): void {
    if (!Number.isSafeInteger(id) || id < 1) return
    if (method === 'schedule') {
      // The JS bridge also clears previous schedules when an account changes.
      this.result(id, data === '[]')
      return
    }
    if (method !== 'share' && method !== 'backup' && method !== 'clearExports') {
      this.result(id, false)
      return
    }
    // Serialize picker writes, image sharing and explicit cache deletion.
    this.pending = this.pending.then(async () => {
      if (method === 'clearExports') {
        await this.clean(true)
        this.result(id, true)
      } else {
        this.result(id, await this.exportFile(id, method, data))
      }
    }).catch(() => this.result(id, false))
  }

  private result(id: number, ok: boolean): void {
    // The ArkWeb view can disappear while a system picker is open.
    try {
      this.controller.runJavaScript('window.echoResult(' + id + ',' + ok + ')').catch(() => {})
    } catch {
      return
    }
  }

  private async clean(all: boolean): Promise<void> {
    // The earlier build used a single cache file. Leave other app caches,
    // private records and user-selected backup destinations alone.
    try {
      const old = this.context.cacheDir + '/mood.png'
      if (await fs.access(old)) await fs.unlink(old)
      if (!await fs.access(this.directory)) return
      const names = await fs.listFile(this.directory)
      const cutoff = Date.now() - CACHE_TTL_MS
      for (const name of names) {
        if (!/^echo-[0-9]{13}-[0-9]+\.png$/.test(name)) continue
        if (all || Number(name.split('-')[1]) <= cutoff) {
          await fs.unlink(this.directory + '/' + name)
        }
      }
    } catch {
      throw new Error('Cannot clear exported images')
    }
  }

  private async writeFile(path: string, data: string): Promise<void> {
    try {
      const file = await fs.open(path, fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY | fs.OpenMode.TRUNC)
      try {
        const decoder = new util.Base64Helper()
        for (let start = 0; start < data.length; start += BLOCK_CHARS) {
          const bytes = await decoder.decode(data.slice(start, start + BLOCK_CHARS))
          let offset = 0
          while (offset < bytes.byteLength) {
            const chunk = bytes.slice(offset).buffer
            const count = await fs.write(file.fd, chunk)
            if (count <= 0 || count > chunk.byteLength) throw new Error('Incomplete file write')
            offset += count
          }
        }
      } finally {
        await fs.close(file)
      }
    } catch {
      throw new Error('Cannot save file')
    }
  }

  private async exportFile(id: number, method: string, data: string): Promise<boolean> {
    if (typeof data !== 'string' || data.length === 0 || data.length % 4 !== 0) return false
    const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0
    if (data.length / 4 * 3 - padding > MAX_BYTES) return false
    if (method === 'backup') {
      const options = new picker.DocumentSaveOptions()
      options.newFileNames = ['回声日记-' + Date.now() + '.json']
      const destinations = await new picker.DocumentViewPicker(this.context).save(options)
      if (!destinations.length) return false
      await this.writeFile(destinations[0], data)
      return true
    }
    // Only PNGs created by the app are shared via a private temporary URI.
    if (!data.startsWith('iVBORw0KGgo')) return false
    await this.clean(false)
    const path = this.directory + '/echo-' + Date.now() + '-' + id + '.png'
    try {
      if (!await fs.access(this.directory)) await fs.mkdir(this.directory)
      await this.writeFile(path, data)
      const card = new systemShare.SharedData({
        utd: utd.UniformDataType.PNG,
        uri: fileUri.getUriFromPath(path),
        title: '回声日记'
      })
      await new systemShare.ShareController(card).show(this.context, {})
      return true
    } catch {
      // Report the failed share even if cleanup also fails. A later cleanup
      // will retry only files owned by this bridge.
      try {
        if (await fs.access(path)) await fs.unlink(path)
      } catch {
        return false
      }
      return false
    }
  }
}
