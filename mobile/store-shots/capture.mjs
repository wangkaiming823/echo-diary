// Render actual local mobile pages. The test-only document exists in Playwright's
// memory and is never copied to www, an Android asset tree or an archive.
import assert from 'node:assert/strict'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {dirname,extname,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {checkPNG,gallery,targets,scenes} from './gallery.mjs'

const scripts=dirname(fileURLToPath(import.meta.url))
const mobile=dirname(scripts)
const qa=createRequire(resolve(mobile,'../qa/package.json'))
const {chromium}=qa('playwright-core')
const origin='http://127.0.0.1:50041'
const app=join(mobile,'www')
const folders=Object.keys(targets)
const [destination,...chosen]=process.argv.slice(2)
if (!destination || chosen.some(t=>!folders.includes(t))) throw Error('Usage: node capture.mjs OUTPUT_DIRECTORY [iphone ipad harmony android]')
const out=resolve(destination)
assert.ok(!out.startsWith(resolve(mobile,'..')+'/'),'Use an output folder outside the repository')
const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.svg':'image/svg+xml'}
const shell=await readFile(join(app,'index.html'),'utf8')
assert.ok(shell.includes('echo-offline')&&!shell.includes('scene.js'))
const script=await readFile(join(scripts,'scene.js'),'utf8')
const browser=await chromium.launch({
  headless:true,...(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{channel:'chrome'}),
})
async function render(target) {
  const [width,height,dpr]=targets[target]
  const path=join(out,target)
  await mkdir(path,{recursive:true})
  const context=await browser.newContext({
    viewport:{width,height},deviceScaleFactor:dpr,hasTouch:true,isMobile:true,
    locale:'zh-CN',timezoneId:'Asia/Shanghai',colorScheme:'light',
    serviceWorkers:'block',storageState:{cookies:[],origins:[]},
  })
  const errors=[]
  await context.route('**/*',async route=>{
    const request=route.request()
    const url=new URL(request.url())
    if (url.origin!==origin||request.method()!=='GET'||!/^\/(?:vendor\/)?[\w-]+\.(?:html|css|js|svg|png)$/.test(url.pathname)) {
      errors.push(request.method()+' '+url.pathname)
      return route.abort()
    }
    const name=url.pathname.slice(1)
    try{
      const body=name==='index.html' ? shell.replace('</body>','<script src="./scene.js"></script></body>')
        : name==='scene.js' ? script : await readFile(join(app,name))
      return route.fulfill({body,contentType:types[extname(name)]})
    }catch(e){errors.push(e.message);return route.abort()}
  })
  const page=await context.newPage()
  page.on('pageerror',e=>errors.push(e.message))
  for(const [i,[file]] of scenes.entries()){
    await page.goto(origin+'/index.html?capture='+(i+1)+'#scene='+(i+1))
    await page.waitForFunction(()=>['READY','ERROR'].includes(window.__ECHO_SHOT),null,{timeout:23000})
    const {stage,error,visible,layout}=await page.evaluate(()=>({
      stage:window.__ECHO_SHOT,error:window.__ECHO_ERROR,
      visible:document.body.innerText.trim().slice(0,270),
      layout:[...document.querySelectorAll('main,.dock,.desk,.echo-tabs,.rf-calendar,.rf-calendar-tools,.rf-pool,dialog[open],.life-sheet')].filter(n=>n.clientWidth>0&&n.scrollWidth>n.clientWidth+2).map(n=>[n.className,n.scrollWidth-n.clientWidth]),
    }))
    assert.equal(stage,'READY',error+' '+visible)
    assert.deepEqual(errors,[])
    assert.deepEqual(layout,[])
    assert.doesNotMatch(visible,/未更新|正在打开日记|示例日记|操作失败|发生错误/)
    const bytes=await page.screenshot({type:'png',animations:'disabled'})
    checkPNG(bytes,target)
    await writeFile(join(path,file),bytes)
    console.log(target,file,width*dpr,height*dpr,bytes.length,visible.replace(/\s+/g,' ').slice(0,95))
  }
  await context.close()
}
try {
  const devices=chosen.length?[...new Set(chosen)]:folders
  for(const target of devices)await render(target)
  await gallery(out,devices)
}finally{
  await browser.close()
}
