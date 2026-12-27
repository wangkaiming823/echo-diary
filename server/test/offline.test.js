import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const asset = path => readFileSync(new URL('../../dist/' + path, import.meta.url))
const source = asset('sw.js').toString()
const origin = 'https://echo-diary-steel.vercel.app'
const contentType = {
  '/': 'text/html', js: 'text/javascript', css: 'text/css',
  webmanifest:'application/manifest+json', png: 'image/png',
}

function worker(url = origin + '/sw.js') {
  const handlers = {}
  const files = new Map()
  const calls = []
  const notifications = []
  const site = new URL(url)
  const self = {
    location:site,
    async skipWaiting() { state.activatedWith = [...files.keys()] },
    registration:{showNotification:(title,options) => notifications.push({title,options})},
    addEventListener(name,handler) { handlers[name]=handler },
  }
  const clients = {claim(){},openWindow:path => notifications.push(path)}
  const caches = {
    async keys() { return ['echo-diary-shell-previous','someone-else'] },
    async delete(name) { assert.equal(name,'echo-diary-shell-previous') },
    async open(name) {
      assert.match(name,/^echo-diary-shell-/)
      return {async put(path,response) {
        if (path===state.failedWrite) throw Error('storage full')
        files.set(path,response)
      }}
    },
    async match(path,{cacheName}) {
      assert.match(cacheName,/^echo-diary-shell-/)
      return files.get(path)?.clone()
    },
  }
  const state = {
    network(path) {
      const mime = contentType[path.split('.').at(-1)]
      return new Response('initial:' + path,{headers:{'Content-Type':mime}})
    },
  }
  async function fetch(path,options) {
    calls.push({path,options})
    return state.network(path)
  }
  runInNewContext(source,{self,clients,caches,fetch,Response,URL})
  async function emit(name,data={}) {
    const work = []
    let reply
    handlers[name]({...data,waitUntil:job=>work.push(job),respondWith:job=>{reply=job}})
    await Promise.all(work)
    return reply
  }
  const request = (path,options) => emit('fetch',{
    request:new Request(new URL(path,site),options),
  })
  return {files,calls,state,emit,request,handlers,notifications}
}

test('standalone web manifest has valid square launcher icons at both sizes',()=>{
  const manifest = JSON.parse(asset('manifest.webmanifest'))
  assert.equal(manifest.display,'standalone')
  assert.equal(manifest.start_url,'/')
  assert.equal(manifest.scope,'/')
  for(const size of [192,512]) {
    const icon = manifest.icons.find(icon=>icon.sizes===size+'x'+size)
    assert.equal(icon.type,'image/png')
    assert.match(icon.src,/^\/icon-\d+\.png$/)
    const data=asset(icon.src.slice(1))
    assert.equal(data.readUInt32BE(16),size)
    assert.equal(data.readUInt32BE(20),size)
  }
})

test('the cloud notification worker does not intercept traffic, even on a development server', async ()=>{
  for(const url of ['https://echo.example/sw.js','https://echo.example/sw.js?shell=1','http://localhost:3000/sw.js']) {
    const {handlers,emit,notifications}=worker(url)
    assert.equal(handlers.fetch,undefined)
    assert.equal(handlers.install,undefined)
    await emit('push')
    await emit('notificationclick',{notification:{close(){}}})
    assert.equal(notifications[0].title,'回声日记')
    assert.equal(notifications[1],'/?tab=echo')
  }
  assert.ok(worker('http://localhost:3000/sw.js?shell=1').handlers.fetch)
})

test('offline shell requests are anonymous and exclude unknown, private and parameterized resources',async()=>{
  const {emit,calls,request,files}=worker()
  await emit('install')
  await emit('activate')
  for (const {path,options} of calls) {
    assert.match(path,/^\/(?:$|manifest\.webmanifest|icon-\d+\.png|(?:vendor\/)?[a-z-]+\.(js|css))$/)
    assert.equal(options.credentials,'omit')
    assert.equal(options.referrerPolicy,'no-referrer')
    assert.equal(options.redirect,'error')
  }
  for (const key of ['/','/app.js','/styles.css','/vendor/qrcode.js','/manifest.webmanifest']) assert.ok(files.has(key))
  const total=calls.length
  for (const path of ['/api/session','/api/records','/api/backup','/uploads/image.png','/app.js?user=1',
    '/?foo=bar','/?tab=echo&name=hidden','https://elsewhere.example/app.js','/private/diary.js','/sw.js']) {
    assert.equal(await request(path),undefined)
  }
  for (const init of [{method:'POST'},{headers:{Authorization:'demo'}},{headers:{Range:'bytes=0-100'}},{cache:'no-store'}]) {
    assert.equal(await request('/app.js',init),undefined)
  }
  assert.equal(calls.length,total)
})

test('a flower deep link reuses the anonymous shell without saving or sending gift codes',async()=>{
  const {emit,state,calls,request,files}=worker()
  await emit('install')
  state.network=()=>{throw Error('offline')}
  const count=calls.length
  for(const path of ['/#flowers=0b','/#flowers=3abcdefabc']) {
    assert.equal(await (await request(path)).text(),'initial:/')
    assert.equal(files.has(path),false)
  }
  for(const path of ['/#flowers=4b','/#flowers=1abcdefghij','/#flowers=0b&private=1',
    '/?name=someone#flowers=0b','/api/records#flowers=0b','/app.js#flowers=0b']) {
    assert.equal(await request(path),undefined)
  }
  assert.deepEqual(calls.slice(count).map(x=>x.path),['/','/'])
})

test('fresh assets replace offline copies and invalid responses never overwrite them',async()=>{
  const {emit,state,request,files}=worker()
  await emit('install')
  state.network=()=>new Response('new',{headers:{'Content-Type':'application/javascript; charset=utf-8'}})
  assert.equal(await (await request('/app.js')).text(),'new')
  for (const headers of [{'Content-Type':'text/html'},{'Content-Type':'text/javascript','Cache-Control':'private, max-age=90'},
    {'Content-Type':'text/javascript','Cache-Control':'no-store'}]) {
    state.network=()=>new Response('skip',{headers})
    await request('/app.js')
    assert.equal(await files.get('/app.js').clone().text(),'new')
  }
  state.network=()=>new Response('unavailable',{status:503})
  assert.equal(await (await request('/app.js')).text(),'new')
  state.network=()=>{throw Error('offline')}
  assert.equal(await (await request('/app.js')).text(),'new')
  assert.equal(await (await request('/index.html')).text(),'initial:/')
  assert.equal(await (await request('/')).text(),'initial:/')
  assert.equal(await (await request('/?tab=echo')).text(),'initial:/')
  assert.equal(files.has('/?tab=echo'),false)
  for (const tab of ['garden','flowers']) {
    assert.equal(await (await request('/?tab='+tab)).text(),'initial:/')
    assert.equal(files.has('/?tab='+tab),false)
  }
  files.delete('/app.js')
  assert.equal((await request('/app.js')).type,'error')
})

test('a broken release cannot partially precache an HTML fallback as a script',async()=>{
  const {state,emit,files}=worker()
  const valid=state.network
  state.network=path=>path==='/app.js'?new Response('oops',{headers:{'Content-Type':'text/html'}}):valid(path)
  await assert.rejects(emit('install'),/app\.js/)
  assert.equal(files.size,0)
  assert.equal(state.activatedWith,undefined)
})

test('a new worker takes over only after all offline files are stored',async()=>{
  const {emit,files,state}=worker()
  await emit('install')
  assert.deepEqual(new Set(state.activatedWith),new Set(files.keys()))
  for (const path of ['/','/today.js','/moments.js','/stamps.js','/vignettes.js',
    '/moments.css','/moment-print.js','/moment-print.css',
    '/garden.js','/garden.css','/garden-scene.js','/garden-model.js','/profile.css',
    '/botany.js','/visitors.js','/bouquet.js','/bouquet.css']) assert.ok(state.activatedWith.includes(path))
  const failed=worker()
  failed.state.failedWrite='/moments.js'
  await assert.rejects(failed.emit('install'),/storage full/)
  assert.equal(failed.state.activatedWith,undefined)
})
