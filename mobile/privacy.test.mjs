// Requires the QA Playwright dependency and a local Chrome. Isolated profiles only.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFile} from 'node:fs/promises'
import {extname} from 'node:path'
const {chromium} = createRequire(new URL('../qa/package.json', import.meta.url))('playwright-core')
const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png'}
const origin='https://diary.invalid/'
const key='echo-mobile-privacy'

for(const [dir,legacy] of [['www',false],['harmony/entry/src/main/resources/rawfile',false],['www',true]]){
  const label=legacy ? 'www with older Android WebView APIs' : dir
  test(label+' gates all diary reads, remembers consent, supports withdrawal and erasure',async t=>{
    const browser = await chromium.launch(process.env.CHROME_BIN ?
      {executablePath:process.env.CHROME_BIN} : {channel:'chrome'})
    t.after(()=>browser.close())
    const page=await browser.newPage({viewport:{width:320,height:568},serviceWorkers:'block'})
    page.setDefaultTimeout(6500)
    const errors=[], requests=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{ if(/Content.Security.Policy/i.test(m.text())) errors.push(m.text()) })
    await page.route('**/*',async route=>{
      const url=route.request().url()
      requests.push(url)
      const file=url.slice(origin.length)
      if (!url.startsWith(origin)||!/^([\w-]+\/)?[\w.-]+$/.test(file)) {
        errors.push('Unexpected request '+url)
        return route.abort()
      }
      return route.fulfill({body:await readFile(new URL('./'+dir+'/'+file,import.meta.url)),contentType:types[extname(file)]})
    })
    await page.addInitScript(()=>{
      window.SpeechRecognition=window.webkitSpeechRecognition=function(){ throw Error('Unexpected transcription') }
      window.DiaryNative={invoke:(id,method,data)=>{
        if(method==='permission')throw Error('Unexpected permission request')
        queueMicrotask(()=>window.echoResult(id,true))
      }}
    })
    if (legacy) await page.addInitScript(()=>{
      // Remove the APIs on each navigation, before even the privacy gate loads.
      // An emulated user agent alone still exposes the current browser's APIs.
      delete window.globalThis
      delete window.queueMicrotask
      delete Element.prototype.replaceChildren
      delete DocumentFragment.prototype.replaceChildren
      delete Blob.prototype.text
      delete Array.prototype.at
      delete String.prototype.at
      delete String.prototype.replaceAll
      delete String.prototype.matchAll
      delete Object.hasOwn
      delete Object.fromEntries
      delete Promise.allSettled
      delete Crypto.prototype.randomUUID
      delete Intl.Segmenter
    })
    const click=selector=>page.locator(selector).click()
    const gate=page.locator('#mobilePrivacy[open]')
    const action=label=>gate.getByRole('button',{name:label,exact:true}).click()
    const consent=()=>page.evaluate(k=>localStorage.getItem(k),key)
    const ready=()=>page.locator('#oneLine textarea:not([readonly])').waitFor()
    const profile=async()=>{
      await click('[data-tab=profile]')
      await page.getByRole('button',{name:'隐私政策与帮助'}).click()
    }
    const count=()=>page.evaluate(()=>new Promise((resolve,reject)=>{
      const open=indexedDB.open('echo-diary')
      open.onsuccess=()=>{
        const db=open.result
        const r=db.transaction('records').objectStore('records').count()
        r.onsuccess=()=>resolve(r.result)
        r.onerror=()=>reject(r.error)
        db.close()
      };open.onerror=()=>reject(open.error)
    }))
    const save=async text=>{
      await page.locator('#oneLine textarea').fill(text)
      await click('#oneLine .compose-save')
      await page.locator('.moment-letter').waitFor()
      await click('#close')
    }
    const fallback=page.locator('#mobileStartupFallback')
    await page.goto(origin+'index.html')
    await gate.waitFor()
    if (legacy) {
      assert.equal(await fallback.evaluate(el=>el.hidden),true)
      const id=await page.evaluate(()=>crypto.randomUUID())
      assert.match(id,/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/)
      assert.equal(await page.evaluate(()=>new Blob(['日记 ☁️']).text()),'日记 ☁️')
    }
    await action('阅读隐私政策')
    assert.match(await gate.innerText(),/查阅、修改、导出和删除/)
    await action('返回')
    await action('不同意')
    assert.equal(await consent(),null)
    assert.ok(!requests.some(url=>/\/(app|bridge|device)\.js$/.test(url)))
    assert.deepEqual(await page.evaluate(()=>indexedDB.databases()),[])
    assert.equal(await page.locator('.phone-frame').isVisible(),false)
    await action('返回查看')
    await action('同意并开始')
    await ready()
    assert.ok(await consent())
    await save('雨停了，路边多了一颗闪亮的水珠。')
    assert.equal(await count(),1)
    await page.reload()
    await ready()
    if (legacy) assert.equal(await fallback.evaluate(el=>el.hidden),true)
    assert.equal(await gate.count(),0)
    await profile()
    await action('开源许可')
    assert.match(await gate.innerText(),/Lucide/)
    await action('返回')
    await action('撤回同意')
    await action('取消')
    await action('撤回同意')
    // Exercise the native cancellation failure path first, without touching a device.
    await page.evaluate(()=>{window.echoDevice.schedule=async()=>{throw new Error('test')}})
    await action('确认撤回')
    await gate.getByRole('status').filter({hasText:'未能取消'}).waitFor()
    assert.ok(await consent())
    await page.evaluate(()=>{window.echoDevice.schedule=async rows=>{if (rows.length)throw Error()}})
    await action('确认撤回')
    await page.locator('[data-privacy-start]').waitFor()
    assert.equal(await consent(),null)
    assert.equal(await count(),1)
    await action('同意并开始')
    await ready()
    await click('[data-tab=echo]')
    await click('.book-open')
    assert.match(await page.locator('.note-content').innerText(),/闪亮的水珠/)
    await click('.note-more summary')
    await click('.note-settings')
    page.once('dialog',d=>d.accept())
    await click('.delete-note')
    await page.waitForFunction(()=>!document.querySelector('.delete-note'))
    assert.equal(await count(),0)
    await click('[data-tab=today]')
    await ready()
    await save('只用来测试清空操作的一句话。')
    await profile()
    await action('清空本机数据')
    assert.equal(await page.getByRole('button',{name:'确认清空'}).isDisabled(),true)
    await page.evaluate(()=>{
      window.echoDevice.clearExports=async()=>true
      window.echoDevice.schedule=async rows=>{if(rows.length)throw Error()}
    })
    await page.locator('#eraseLocal input').check()
    await page.getByRole('button',{name:'确认清空'}).click()
    await page.locator('[data-privacy-start]').waitFor()
    assert.equal(await count(),0)
    assert.equal(await consent(),null)
    if (legacy) {
      // Simulate a missing first-run script. No diary code may load as a
      // side effect of reporting this failure, even after the delay expires.
      requests.length=0
      await page.route(origin+'privacy.js',route=>route.abort('failed'),{times:1})
      await page.goto(origin+'index.html')
      await fallback.waitFor()
      await page.waitForFunction(()=>{
        const node=document.getElementById('mobileStartupFallback')
        return node && Number(getComputedStyle(node).opacity)>0 && node.innerText.trim().length>0
      })
      assert.equal(await gate.count(),0)
      assert.equal(await page.locator('.phone-frame').isVisible(),false)
      assert.equal(await consent(),null)
      assert.equal(await count(),0)
      assert.ok(!requests.some(url=>/\/(app|bridge|device)\.js$/.test(url)))
      await fallback.getByRole('link',{name:'重新打开'}).click()
      await gate.waitFor()
      assert.equal(await fallback.evaluate(el=>el.hidden),true)
      assert.equal(await consent(),null)
      assert.ok(!requests.some(url=>/\/(app|bridge|device)\.js$/.test(url)))
    }
    assert.deepEqual(errors,[])
  })
}
