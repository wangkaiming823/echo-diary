// The WebView engine can predate the phone's OS update. This file runs before
// consent, so it must not access diary storage, plugins, permissions or network.
import 'core-js/es/global-this.js'
import 'core-js/es/object/has-own.js'
import 'core-js/es/object/from-entries.js'
import 'core-js/es/array/at.js'
import 'core-js/es/array/flat-map.js'
import 'core-js/es/string/at.js'
import 'core-js/es/string/replace-all.js'
import 'core-js/es/string/match-all.js'
import 'core-js/es/promise/all-settled.js'
import 'core-js/web/queue-microtask.js'

for (const parent of [Element, DocumentFragment]) {
  if (!parent.prototype.replaceChildren) {
    Object.defineProperty(parent.prototype, 'replaceChildren', {
      writable: true, configurable: true,
      value(...nodes) {
        const contents = document.createDocumentFragment()
        contents.append(...nodes)
        this.textContent = ''
        this.appendChild(contents)
      }
    })
  }
}

if (!Blob.prototype.text) {
  Object.defineProperty(Blob.prototype, 'text', {
    writable: true, configurable: true,
    value() {
      return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result)
        reader.onerror = () => reject(reader.error)
        reader.readAsText(this)
      })
    }
  })
}

// Local object IDs still use the OS random source on engines without randomUUID.
if (!crypto.randomUUID && crypto.getRandomValues) {
  Object.defineProperty(crypto, 'randomUUID', {
    configurable: true, writable: true,
    value() {
      const bytes = crypto.getRandomValues(new Uint8Array(16))
      bytes[6] = (bytes[6] & 15) | 64
      bytes[8] = (bytes[8] & 63) | 128
      return Array.from(bytes, (b, i) =>
        ([4, 6, 8, 10].includes(i) ? '-' : '') + b.toString(16).padStart(2, '0')
      ).join('')
    }
  })
}
