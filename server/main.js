import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createApp } from './app.js'

const here = dirname(fileURLToPath(import.meta.url))
const file = resolve(
  process.env.DATABASE_PATH || resolve(here, 'data/echo.sqlite'),
)
mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
process.umask(0o077)
if (
  process.env.NODE_ENV === 'production' &&
  !process.env.PUBLIC_ORIGIN?.startsWith('https://')
) {
  throw new Error('Production requires PUBLIC_ORIGIN=https://your-domain')
}
const http = createApp({ file, dist: resolve(here, '../dist') })
const host = process.env.HOST || '127.0.0.1'
const port = Number(process.env.PORT || 8000)
http.listen(port, host, () =>
  console.log('Echo Diary listening on ' + host + ':' + port),
)
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, () => http.close())
