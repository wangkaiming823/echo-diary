// The notification contains no diary text or recordings.
self.addEventListener('push', (event) => {
  event.waitUntil(
    self.registration.showNotification('回声日记', {
      body: '你留给自己的一颗胶囊，到时间了。',
      tag: 'echo-capsule-due',
    }),
  )
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(clients.openWindow('/?tab=echo'))
})
