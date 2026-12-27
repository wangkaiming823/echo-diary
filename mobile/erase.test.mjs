// Run with: npm --prefix qa ci && node --test mobile/erase.test.mjs
// The origin and every record live in a temporary, isolated Chrome context.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFile} from 'node:fs/promises'

const {chromium} = createRequire(new URL('../qa/package.json', import.meta.url))('playwright-core')
const script = await readFile(new URL('./erase.js',import.meta.url),'utf8')
const css = await readFile(new URL('../dist/styles.css',import.meta.url),'utf8')

test('local erase requires consent, protects unrelated storage and permits retry', async t => {
  const browser = await chromium.launch(process.env.CHROME_BIN
    ? {executablePath:process.env.CHROME_BIN} : {channel:'chrome'})
  t.after(()=>browser.close())
  const page = await browser.newPage({viewport:{width:320,height:568},serviceWorkers:'block'})
  page.setDefaultTimeout(6000)
  const errors = []
  page.on('pageerror',error=>errors.push(error.message))
  await page.route('**/*', route=>route.fulfill({contentType:'text/html',body:`
    <!doctype html><meta charset="utf-8">
    ${route.request().url().endsWith('/local') ? '<meta name="echo-offline" content="true">' : ''}
    <style>${css}</style><body>
    <dialog id="mobilePrivacy"><button onclick="echoEraseLocal()">清除数据</button></dialog>
    <script>${script}</script><script>document.getElementById('mobilePrivacy').showModal()</script>
  `}))
  await page.goto('https://erase.invalid/web')
  assert.equal(await page.evaluate(()=>typeof window.echoEraseLocal),'undefined')
  await page.goto('https://erase.invalid/local')
  await page.evaluate(async()=>{
    localStorage.setItem('echo-account','A')
    localStorage.setItem('echo-pref-A','头像')
    localStorage.setItem('echo-return-questions/device/B','约定')
    localStorage.setItem('echo-mobile-privacy','v1')
    localStorage.setItem('echo-outsider','untouched')
    sessionStorage.setItem('echo-sponsor-dismissed-v1','1')
    sessionStorage.setItem('other','untouched')
    window.keptOpen=[]
    for (const [name,store] of [['echo-diary','records'],['echo-diary-drafts','drafts'],['outside','records']]) {
      await new Promise((resolve,reject)=>{
        const request = indexedDB.open(name,1)
        request.onupgradeneeded = ()=>request.result.createObjectStore(store)
        request.onerror = ()=>reject(request.error)
        request.onsuccess = ()=>{
          const db = request.result
          window.keptOpen.push(db)
          const tx=db.transaction(store,'readwrite')
          for(const owner of ['A','B'])tx.objectStore(store).put({owner,media:new Blob(['sample'])},owner)
          tx.oncomplete = resolve
        }
      })
    }
    window.echoDevice = {
      async clearExports(){ sessionStorage.setItem('cleared','yes') },
      async schedule(rows){ throw Error('Native failure') },
    }
  })
  const counts = ()=>page.evaluate(async()=>{
    const results=[]
    for (const [dbName,store] of [['echo-diary','records'],['echo-diary-drafts','drafts'],['outside','records']]) {
      results.push(await new Promise(resolve=>{
        const req=indexedDB.open(dbName)
        req.onsuccess=()=>{
          const count=req.result.transaction(store).objectStore(store).count()
          count.onsuccess=()=>resolve(count.result)
          req.result.close()
        }
      }))
    }
    return results
  })
  const open = ()=>page.locator('#mobilePrivacy button').click()
  const check = page.locator('#eraseLocal input')
  const submit = page.locator('#eraseLocal button').last()
  await open()
  assert.equal(await submit.isDisabled(),true)
  await check.check()
  await page.keyboard.press('Escape')
  await page.locator('#eraseLocal').waitFor({state:'detached'})
  assert.deepEqual(await counts(),[2,2,2])
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('cleared')),null)
  await open()
  await check.check()
  await submit.click()
  await page.getByText(/日记和草稿仍保留/).waitFor()
  assert.deepEqual(await counts(),[2,2,2])
  assert.equal(await submit.isDisabled(),true)
  await page.evaluate(()=>{
    window.echoDevice.schedule=async rows=>sessionStorage.setItem('scheduled',JSON.stringify(rows))
    const clear=IDBObjectStore.prototype.clear
    IDBObjectStore.prototype.clear=function(){
      if (this.name==='records') {
        IDBObjectStore.prototype.clear=clear
        return this.transaction.abort()
      }
      return clear.call(this)
    }
  })
  await check.check()
  await submit.click()
  await page.getByText(/部分数据可能已删除/).waitFor()
  assert.deepEqual(await counts(),[2,0,2])
  await check.check()
  await Promise.all([page.waitForEvent('load'),submit.click()])
  assert.deepEqual(await counts(),[0,0,2])
  assert.deepEqual(await page.evaluate(()=>({...localStorage})),{'echo-outsider':'untouched'})
  assert.deepEqual(await page.evaluate(()=>({...sessionStorage})),{other:'untouched',cleared:'yes',scheduled:'[]'})
  assert.deepEqual(errors,[])
})
