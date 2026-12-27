// Local test-only origin, clean temporary Chromium profiles and synthetic data.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {extname} from 'node:path'
import test from 'node:test'
import {chromium} from 'playwright-core'

const origin = 'https://echo-delete.invalid/'
const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png'}
const now = Date.parse('2026-12-01T10:00:00+08:00')

async function app(t) {
  const browser = await chromium.launch(process.env.CHROME_BIN ?
    {executablePath:process.env.CHROME_BIN} : {channel:'chrome'})
  t.after(()=>browser.close())
  const page = await browser.newPage({
    viewport:{width:320,height:568}, reducedMotion:'reduce', serviceWorkers:'block',
  })
  page.setDefaultTimeout(6000)
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  t.after(()=>assert.deepEqual(errors,[]))
  await page.route('**/*',async route=>{
    const request=route.request(), name=request.url().slice(origin.length)
    if (request.method()!=='GET' || !request.url().startsWith(origin) ||
        !/^(vendor\/)?[\w-]+\.(js|html|css|png)$/.test(name)) {
      errors.push(request.url())
      return route.abort()
    }
    let body=await readFile(new URL('../dist/'+name,import.meta.url))
    if (name==='index.html')
      body=body.toString().replace('<head>','<head><meta name="echo-offline" content="true">')
    return route.fulfill({contentType:types[extname(name)],body})
  })
  await page.clock.setFixedTime(new Date(now))
  await page.addInitScript(()=>{
    window.echoDevice={schedule:async rows=>{window.scheduled=rows.map(r=>r.id)}}
  })
  await page.goto(origin+'index.html')
  await page.locator('#oneLine textarea').waitFor()
  await page.evaluate(async()=>{
    const {DiaryStore}=await import('./storage.js')
    const mine=new DiaryStore('我的日记',false)
    const other=new DiaryStore('其他',false)
    const time=Date.now()-86400000
    const blob=await (await fetch('./icon-192.png')).blob()
    const note={time,mood:1,openAt:0,seen:false,media:[{blob,type:'image/png',name:'云.png'}]}
    await mine.save({...note,id:'note',content:'黄昏开了一扇窗。'})
    await mine.save({...note,id:'soon',content:'还没启封的芦苇',openAt:Date.now()+86400000})
    await mine.save({...note,id:'due',content:'只给明天看的小岛',openAt:Date.now()-1000})
    await mine.save({...note,id:'opened',content:'坐车去海边',openAt:Date.now()-2000,seen:true})
    await other.save({...note,id:'other',content:'另外一本日记',openAt:Date.now()-3000,seen:true})
    localStorage.setItem('echo-pref-我的日记',JSON.stringify({notify:true}))
    localStorage.setItem('echo-favorites-v1/device/我的日记','["opened","note"]')
  })
  await page.reload()
  const click=selector=>page.locator(selector).click()
  await click('[data-tab=echo]')
  await click('[data-mode=capsules]')
  await page.locator('.rf-capsule[data-state=ready]').waitFor()
  const choose=state=>click('.rf-capsule[data-state='+state+']')
  const remove=async()=>{
    await click('.rf-dialog .rf-delete')
    await click('.rf-delete-submit')
    await page.locator('.rf-delete-confirm,.rf-dialog').first().waitFor({state:'hidden'})
  }
  const records=()=>page.evaluate(async()=>{
    const {DiaryStore}=await import('./storage.js')
    const mine=await new DiaryStore('我的日记',false).list()
    return mine.map(({id,seen,reply})=>({id,seen,reply}))
  })
  return {page,click,choose,remove,records}
}

test('sealed, due-unopened and opened capsules can each be removed without clearing another account',async t=>{
  const {page,click,choose,remove,records}=await app(t)
  await choose('sealed')
  await click('.rf-delete')
  assert.doesNotMatch(await page.locator('body').innerText(),/还没启封的芦苇/)
  await page.getByRole('button',{name:'取消',exact:true}).click()
  assert.ok((await records()).some(r=>r.id==='soon'))
  await remove()
  assert.ok(!await page.evaluate(()=>window.scheduled.includes('soon')))
  await choose('ready')
  assert.doesNotMatch(await page.locator('.rf-dialog').innerText(),/只给明天看的小岛/)
  assert.equal(await page.locator('.rf-dialog img').count(),0)
  assert.equal((await records()).find(r=>r.id==='due').seen,false)
  await remove()
  assert.equal(await page.locator('#badge').isVisible(),false)
  assert.equal(await page.locator('.rf-notice').isVisible(),false)
  await choose('opened')
  await page.locator('.rf-response textarea').fill('我看见海了。')
  await click('.rf-delete')
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('.rf-response textarea').inputValue(),'我看见海了。')
  await click('.rf-response .rf-primary')
  await page.getByText('回信已保存').waitFor()
  assert.equal((await records()).find(r=>r.id==='opened').reply,'我看见海了。')
  await remove()
  assert.equal(await page.locator('.rf-capsule[data-state=preview]').count(),1)
  await page.reload()
  assert.deepEqual((await records()).map(r=>r.id),['note'])
  assert.deepEqual(await page.evaluate(async()=>{
    const {DiaryStore}=await import('./storage.js')
    return (await new DiaryStore('其他',false).list()).map(row=>row.id)
  }),['other'])
  assert.equal(await page.evaluate(()=>localStorage.getItem('echo-favorites-v1/device/我的日记')),'["note"]')
})

test('pending times and concurrent edits cannot accidentally delete another revision',async t=>{
  const {page,click,choose,records}=await app(t)
  await choose('sealed')
  await click('.rf-delete')
  await page.clock.setFixedTime(new Date(now+86400001))
  await click('.rf-delete-submit')
  await page.getByText('胶囊状态已更新，请重新打开').waitFor()
  assert.ok((await records()).some(r=>r.id==='soon'&&!r.seen))
  await page.keyboard.press('Escape')
  await click('.rf-dialog header button')
  await choose('opened')
  await click('.rf-delete')
  await page.evaluate(async()=>{
    const {DiaryStore}=await import('./storage.js')
    const mine=new DiaryStore('我的日记',false)
    const opened=(await mine.list()).find(row=>row.id==='opened')
    await mine.patch(opened,{response:'在另一处刚写下的回复。'})
  })
  await click('.rf-delete-submit')
  await page.getByText(/别处已修改/).waitFor()
  assert.equal((await records()).find(r=>r.id==='opened').reply,'在另一处刚写下的回复。')
})
