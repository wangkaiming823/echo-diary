import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync, readdirSync} from 'node:fs'
const read = name => readFileSync(name,'utf8')
const config = JSON.parse(read('capacitor.config.json'))
test('offline Apple and Android IDs match, HarmonyOS reserves a distinct package',()=>{
  assert.equal(config.server,undefined)
  assert.equal(JSON.parse(read('harmony/AppScope/app.json5')).app.bundleName,config.appId+'.next')
  for(const file of ['android/app/build.gradle','ios/App/App.xcodeproj/project.pbxproj'])
    assert.ok(read(file).includes(config.appId))
})
for(const dir of ['www','harmony/entry/src/main/resources/rawfile']){
  test(dir+' only includes client assets',()=>{
    const html=read(dir+'/index.html')
    assert.ok(html.includes('name="echo-offline"'))
    assert.equal(html.includes('./bridge.js'),dir==='www')
    for(const [,file] of html.matchAll(/(?:src|href)="\.\/([^"]+)"/g)) assert.ok(read(dir+'/'+file))
    assert.ok(!readdirSync(dir,{recursive:true}).some(name=>/server|\.openai|\.env|\.map$/.test(name)))
    assert.ok(read(dir+'/app.js').includes('echo-offline'))
    assert.ok(html.includes("connect-src 'none'"))
    assert.ok(html.includes('class="phone-frame" hidden'))
    assert.ok(!html.includes('<script type="module" src="./app.js"'))
    for(const file of readdirSync(dir).filter(f=>f.endsWith('.js'))) {
      assert.doesNotMatch(read(dir+'/'+file),/\(\?<[=!]/,'RegExp lookbehind requires a newer WebKit in '+file)
    }
  })
}

import {runInNewContext} from 'node:vm'
test('preview bridge sends only future timestamps, serializes cancellation and handles denial',async()=>{
  const calls=[]
  const context={setTimeout,clearTimeout,DiaryNative:{invoke(id,method,data){
    calls.push([method,data])
    context.echoResult(id,method!=='permission')
  }}}
  runInNewContext(read('device.js'),context)
  const future=Date.now()+86400000
  const api=context.echoDevice
  await Promise.all([api.schedule([{openAt:1},{openAt:future,content:'private'},{openAt:future}]),api.schedule([])])
  assert.deepEqual(calls,[['schedule',JSON.stringify([future])],['schedule','[]']])
  await assert.rejects(api.permission(true))
  assert.equal(await api.permission(false),false)
})
