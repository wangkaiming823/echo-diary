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

function nativeReminders() {
  const calls = []
  const state = {display: 'prompt', notifications: [{id: 42}]}
  const context = {
    Directory: {Cache:'cache'},
    Filesystem: {async readdir() { return {files:[]} }},
    alerts: {
      async getPending() { return {notifications: state.notifications} },
      async cancel({notifications}) {
        calls.push(['cancel', ...notifications.map(n=>n.id)])
        state.notifications = []
      },
      async checkPermissions() { calls.push(['check']); return {display:state.display} },
      async requestPermissions() { calls.push(['request']); return {display:state.display} },
      async schedule({notifications}) {
        calls.push(['schedule'])
        state.notifications = notifications
      }
    }
  }
  // Supply the native plugin bindings in an isolated context without a WebView.
  runInNewContext(read('bridge.js').replace(/^import .*$/gm,''),context)
  return {api:context.echoDevice, calls, state}
}

test('store refresh never prompts for notifications and revocation clears existing reminders',async()=>{
  for (const display of ['prompt','prompt-with-rationale','denied']) {
    const {api,calls,state} = nativeReminders()
    state.display = display
    await api.schedule([{openAt:Date.now()+86400000}])
    assert.deepEqual(calls,[['cancel',42],['check']])
    assert.equal(state.notifications.length,0)
    assert.equal(await api.permission(false),false)
    await assert.rejects(api.permission(true),/请在系统设置中允许/)
    assert.deepEqual(calls,[['cancel',42],['check'],['request']])
  }
})

test('store reminders use inexact alarms, omit diary details and cancel without checking permission',async()=>{
  const {api,calls,state} = nativeReminders()
  state.display = 'granted'
  const future = Date.now()+86400000
  assert.equal(await api.permission(true),true)
  await api.schedule([{openAt:1},{openAt:future+1000},{openAt:future,content:'private'},{openAt:future}])
  assert.deepEqual(calls,[['request'],['cancel',42],['check'],['schedule']])
  assert.deepEqual(Array.from(state.notifications,n=>n.schedule.at.getTime()),[future,future+1000])
  for (const notification of state.notifications) {
    assert.equal(notification.isExactNotification,false)
    assert.doesNotMatch(JSON.stringify(notification),/private/)
  }
  state.display = 'denied'
  await api.schedule([])
  assert.deepEqual(calls.slice(4),[['cancel',1,2]])
  assert.equal(state.notifications.length,0)
})
