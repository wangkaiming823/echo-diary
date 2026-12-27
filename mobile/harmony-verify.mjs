// Run the web portion directly from a standalone DevEco ZIP. The native
// callbacks are simulated. Only DevEco and a device can validate ArkWeb.
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { extname, resolve } from 'node:path'

const { chromium }=createRequire(new URL('../qa/package.json',import.meta.url))('playwright-core')
const zip=process.argv[2]
if (!zip?.endsWith('.zip')) throw Error('用法 node harmony-verify.mjs /path/to/EchoDiary-HarmonyOS-source.zip')
const unzip=(option,...args)=>execFileSync('unzip',[option,resolve(zip),...args],{maxBuffer:8*1024*1024})
const root='EchoDiary-HarmonyOS/entry/src/main/resources/rawfile/'
const files=unzip('-Z1').toString().trim().split('\n')
  .filter(path=>path.startsWith(root)&&!path.endsWith('/')&&!path.endsWith('.txt'))
  .map(path=>path.slice(root.length))
const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.svg':'image/svg+xml'}
const origin='https://echo-diary.invalid/'
const browser=await chromium.launch(process.env.CHROME_BIN ? {executablePath:process.env.CHROME_BIN}:{channel:'chrome'})
try {
  const page=await browser.newPage({locale:'zh-CN',viewport:{width:360,height:760},serviceWorkers:'block'})
  const loaded=new Set(), errors=[], calls=[]
  page.setDefaultTimeout(6500)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{ if (m.type()==='error') errors.push(m.text()) })
  await page.route('**/*',route=>{
    const req=route.request()
    const file=req.url().slice(origin.length)
    if (req.method()!=='GET'||!req.url().startsWith(origin)||!/^[-\w.]+$/.test(file)||!files.includes(file)) {
      errors.push('离线包未提供 '+req.url())
      return route.abort()
    }
    loaded.add(file)
    return route.fulfill({body:unzip('-p',root+file),contentType:types[extname(file)]})
  })
  await page.exposeFunction('echoNativeTest',(method,data)=>calls.push({method,data}))
  await page.addInitScript(()=>{
    window.DiaryNative={
      inAppRemindersOnly(){ return true },
      invoke(id,method,data){ window.echoNativeTest(method,data).then(()=>window.echoResult(id,true)) },
    }
  })
  const button=name=>page.getByRole('button',{name,exact:true})
  const input=page.locator('#oneLine textarea')
  const note='河边的芦苇又长高了。'
  await page.goto(origin+'index.html')
  await button('同意并开始').waitFor()
  assert(!loaded.has('app.js')&&!loaded.has('device.js')&&!calls.length)
  assert.equal(await page.locator('#mobilePrivacy img').evaluate(img=>img.naturalWidth),192)
  await button('同意并开始').click()
  await input.fill(note)
  await page.locator('#oneLine .compose-save').click()
  await page.locator('.moment-letter').waitFor()
  await page.reload()
  await input.waitFor()
  await page.locator('[data-tab=profile]').click()
  await page.locator('summary').filter({hasText:'外观与通知'}).click()
  await page.getByText('打开应用时，回声会提示已到期的胶囊。').waitFor()
  assert.equal(await page.getByRole('button',{name:/胶囊到期通知/}).count(),0)
  await page.locator('summary').filter({hasText:'备份与恢复'}).click()
  await button('准备备份').click()
  await button('下载备份').click()
  await button('再次保存').waitFor()
  const backup=calls.find(call=>call.method==='backup')
  assert.ok(backup)
  assert.deepEqual(JSON.parse(Buffer.from(backup.data,'base64')).records.map(row=>row.content),[note])
  assert.ok(calls.every(({method,data})=>method==='backup'||(method==='schedule'&&data==='[]')))
  assert.deepEqual(errors,[])
  assert.deepEqual(files.filter(name=>!loaded.has(name)),[])
  console.log('ZIP 内 '+loaded.size+' 个页面资源加载成功，离线重开、应用内提示和模拟备份通过。尚未验证鸿蒙真机。')
} finally {
  await browser.close()
}
