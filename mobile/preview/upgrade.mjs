// Use the *assets inside each APK* at the preview's fixed origin. The data,
// WebView, native callbacks and silent microphone are all isolated test doubles.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createRequire} from 'node:module'
import {resolve,extname} from 'node:path'
const {chromium}=createRequire(new URL('../../qa/package.json',import.meta.url))('playwright-core')
if(process.argv.length!==4)throw Error('node preview/upgrade.mjs OLD.apk NEW.apk')
let apk=resolve(process.argv[2])
const origin='https://diary.invalid/'
const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png'}
const browser=await chromium.launch({
  ...(process.env.CHROME_BIN ? {executablePath:process.env.CHROME_BIN}:{channel:'chrome'}),
  args:['--use-fake-device-for-media-stream','--mute-audio']
})
try {
  const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'})
  page.setDefaultTimeout(7500)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.route('**/*',async route=>{
    const url=route.request().url(), path=url.slice(origin.length)
    if(!url.startsWith(origin)||!/^([\w-]+\/)?[\w.-]+$/.test(path)){
      errors.push('Unexpected request '+url)
      return route.abort()
    }
    return route.fulfill({body:execFileSync('unzip',['-p',apk,'assets/'+path],{maxBuffer:8*1024*1024}),contentType:types[extname(path)]})
  })
  await page.addInitScript(()=>{
    window.DiaryNative={invoke(id,method){queueMicrotask(()=>window.echoResult(id,method!=='permission'))}}
    window.speechCount=0
    window.SpeechRecognition=window.webkitSpeechRecognition=class {constructor(){window.speechCount++}}
    window.micCount=0
    Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{
      window.micCount++
      const context=new AudioContext()
      const target=context.createMediaStreamDestination()
      const silence=context.createConstantSource()
      silence.offset.value=0
      silence.connect(target)
      silence.start()
      await context.resume()
      return target.stream
    }})
  })
  const $=s=>page.locator(s)
  const click=s=>$(s).click()
  const input=$('#oneLine textarea')
  const words='桥边有两只小鸟，在路灯亮起前一起飞走了。'
  const draft='回家前又听见它们了。'
  await page.goto(origin+'index.html')
  if (await $('[data-privacy-start]').count()) await click('[data-privacy-start]')
  await input.fill(words)
  await click('#oneLine .compose-save')
  await $('.moment-letter').waitFor()
  await click('#close')
  await input.fill(draft)
  await $('#oneLine .compose-draft-state').filter({hasText:'已存'}).waitFor()
  const formerPolicy=await page.evaluate(()=>localStorage.getItem('echo-mobile-privacy'))
  apk=resolve(process.argv[3])
  await page.reload()
  const currentPolicy=await $('script[data-version]').getAttribute('data-version')
  assert.equal(await page.evaluate(()=>window.micCount),0)
  if(formerPolicy!==currentPolicy) {
    await $('#mobilePrivacy[open]').waitFor()
    assert.equal(await input.count(),0)
    assert.ok(!(await $('body').innerText()).includes(draft))
    await click('[data-privacy-start]')
  } else assert.equal(await $('#mobilePrivacy[open]').count(),0)
  await $('#oneLine .concealed').waitFor()
  await click('#dailyQuestion')
  await $('#oneLine textarea:not([readonly])').waitFor()
  assert.equal(await input.inputValue(),draft)
  const mic=$('#oneLine .compose-mic')
  await mic.focus()
  await page.keyboard.down('Space')
  await page.waitForFunction(()=>window.micCount===1)
  await page.waitForTimeout(950)
  await page.keyboard.up('Space')
  await $('#oneLine audio').waitFor()
  assert.equal(await page.evaluate(()=>window.speechCount),0)
  await click('#oneLine .compose-save')
  await $('.moment-letter').waitFor()
  await click('#close')
  await page.reload()
  await click('[data-tab=echo]')
  await $('.book-entry').nth(1).waitFor()
  assert.equal(await $('.book-entry').count(),2)
  await $('.book-open').first().click()
  assert.equal(await $('.note-content').textContent(),draft)
  await $('#modal audio').first().waitFor()
  await click('#close')
  await $('.book-open').last().click()
  assert.equal(await $('.note-content').textContent(),words)
  assert.deepEqual(errors,[])
  console.log('Passed migration across preview APK assets: existing note, concealed draft, offline recording, storage and restart.')
} finally { await browser.close() }
