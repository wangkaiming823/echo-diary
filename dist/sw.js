// The notification contains no diary text or recordings.
self.addEventListener('push', (event) => {
  const care=self.location.hostname==='echo-diary-steel.vercel.app'
  event.waitUntil(
    self.registration.showNotification('回声日记',care ? {
      body:'小云朵来赴约了，方便时回来看看吧。',
      tag:'echo-cloud-care',
    } : {
      body: '你留给自己的一颗胶囊，到时间了。',
      tag: 'echo-capsule-due',
    }),
  )
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(clients.openWindow(event.notification.tag==='echo-cloud-care'?'/?tab=care':'/?tab=echo'))
})

// Only the standalone, local-first web app needs an offline shell.
// Other deployments use this worker exclusively for capsule notifications.
const preview = ['localhost', '127.0.0.1', '[::1]'].includes(self.location.hostname) &&
  self.location.search === '?shell=1'
if (self.location.hostname === 'echo-diary-steel.vercel.app' || preview) {
  const prefix = 'echo-diary-shell-'
  const cacheName = prefix + 'v11'
  const paths = new Set([
    '/garden.js','/garden-scene.js','/garden-model.js','/garden.css','/profile.css','/botany.js','/visitors.js','/bouquet.js','/bouquet.css',
    '/threads.js','/memory-view.js','/companion-memory.js','/companion-ai.js','/companion.css','/device-companion.js','/life-review.js','/life-review.css','/care-push.js',
    '/lookup.css','/lookup.js','/discover.css','/discover.js','/participation.js','/participation-view.js',
    '/', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png',
    '/styles.css', '/compose.css', '/buddy.css', '/reflection.css', '/density.css',
    '/club.css', '/letters.css', '/rewards.css', '/collection.css',
    '/app.js', '/journal.js', '/memory.js', '/club.js', '/rewards.js', '/letters.js',
    '/buddy.js', '/enrichment.js', '/enrich-client.js', '/local-ai.js', '/compose.js',
    '/reflection.js', '/profile.js', '/storage.js', '/collection.js',
    '/moments.js', '/today.js', '/stamps.js', '/vignettes.js', '/moment-print.js', '/moments.css', '/moment-print.css',
    '/vendor/profile-icons.js', '/vendor/qrcode.js',
  ])
  const types = {
    '/': ['text/html'],
    js: ['text/javascript', 'application/javascript'],
    css: ['text/css'],
    webmanifest: ['application/manifest+json', 'application/json'],
    png: ['image/png'],
  }
  function cacheable(path, response) {
    const type = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()
    return response.status === 200 && !response.redirected &&
      types[path.split('.').pop()]?.includes(type) &&
      !/\b(private|no-store)\b/i.test(response.headers.get('Cache-Control') || '')
  }

  // Construct a clean public request. Never persist a visitor's headers, URL
  // parameters, credentials, personal records or API responses alongside the UI.
  const load = path => fetch(path, {
    credentials: 'omit', cache: 'no-cache', redirect: 'error', referrerPolicy: 'no-referrer',
  })
  self.addEventListener('install', event => {
    event.waitUntil((async () => {
      const assets = await Promise.all([...paths].map(async path => {
        const response = await load(path)
        if (!cacheable(path, response)) throw Error('无法离线保存 ' + path)
        return [path, response]
      }))
      const cache = await caches.open(cacheName)
      await Promise.all(assets.map(([path, response]) => cache.put(path, response)))
      // A previous worker may already serve the new HTML without knowing
      // the new module paths. Hand over only when the whole shell is ready.
      // Do not reload open pages — they may contain unfinished writing.
      await self.skipWaiting()
    })())
  })
  self.addEventListener('activate', event => {
    event.waitUntil((async () => {
      await clients.claim()
      for (const name of await caches.keys()) {
        if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name)
      }
    })())
  })
  self.addEventListener('fetch', event => {
    const request = event.request
    if (request.method !== 'GET' || request.headers.has('Range') ||
        request.headers.has('Authorization') || request.cache === 'no-store') return
    const url = new URL(request.url)
    if (url.origin !== self.location.origin) return
    // Some browsers include the fragment in a navigation FetchEvent. Strip a
    // valid gift from this private URL copy only. The page still sees its hash,
    // while the cache and network only ever receive the public shell path.
    if (url.pathname==='/' && /^#flowers=[0-3][a-f]{1,9}$/.test(url.hash)) url.hash=''
    // Notification and discovery links start the same shell.
    if (url.href !== url.origin + url.pathname &&
        !(url.pathname==='/' && ['?tab=echo','?tab=search','?tab=weekly','?tab=review','?tab=cloud','?tab=story','?tab=care','?tab=garden','?tab=flowers'].includes(url.search))) return
    const path = url.pathname === '/index.html' ? '/' : url.pathname
    if (!paths.has(path)) return

    // Check the network before opening a cached copy, even if the SW script did
    // not change in the latest release. A cache write must not block rendering.
    const network = load(path)
    event.waitUntil(network.then(async response => {
      if (!cacheable(path, response)) return
      const copy = response.clone()
      const cache = await caches.open(cacheName)
      await cache.put(path, copy)
    }).catch(() => {}))
    event.respondWith(network.catch(() => null).then(async response => {
      if (response && response.status < 500) return response
      const cached = await caches.match(path, { cacheName }).catch(() => null)
      return cached || response || Response.error()
    }))
  })
}
