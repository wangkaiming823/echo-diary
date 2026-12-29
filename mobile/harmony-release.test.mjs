// Node 24. These are source and bridge contract checks, not an ArkTS compiler.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { runInNewContext } from 'node:vm'

const read = path => readFileSync(new URL('./harmony/' + path, import.meta.url), 'utf8')
const json = path => JSON.parse(read(path))
const main = 'entry/src/main/'
const index = read(main + 'ets/pages/Index.ets')

test('HarmonyOS has a separate legal bundle name, a phone launcher and a compatible API range', () => {
  const { app } = json('AppScope/app.json5')
  const shared = JSON.parse(readFileSync(new URL('./capacitor.config.json', import.meta.url)))
  assert.equal(app.bundleName,shared.appId + '.next')
  assert.match(app.bundleName,/^[A-Za-z][A-Za-z0-9]*(?:\.[A-Za-z0-9]+){2,}$/)
  assert.ok(app.bundleName.length <= 128)
  assert.equal(app.bundleName.split('.').some(segment=>
    /^(oh|ohos|harmony|harmonyos|openharmony|system)$/i.test(segment)),false)
  assert.equal(app.versionName,json('oh-package.json5').version)
  assert.ok(Number.isSafeInteger(app.versionCode) && app.versionCode > 0)
  const { module } = json(main+'module.json5')
  assert.deepEqual(module.deviceTypes,['phone'])
  assert.equal(module.abilities[0].name,module.mainElement)
  assert.equal(module.abilities[0].icon,app.icon)
  assert.deepEqual(json(main+'resources/base/profile/main_pages.json').src,['pages/Index'])
  const icon=readFileSync(new URL('./harmony/AppScope/resources/base/media/app_icon.png',import.meta.url))
  assert.equal(icon.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
  assert.deepEqual([icon.readUInt32BE(16),icon.readUInt32BE(20)],[512,512])
  const profile=json('build-profile.json5').app
  assert.deepEqual(profile.signingConfigs,[])
  assert.equal(profile.products[0].compatibleSdkVersion,'5.0.0(12)')
  assert.equal(profile.products[0].targetSdkVersion,'6.1.1(24)')
  assert.equal(json('oh-package.json5').modelVersion,json('hvigor/hvigor-config.json5').modelVersion)
})

test('The native web shell stays local and can request only an in-use microphone', () => {
  const { module }=json(main+'module.json5')
  assert.deepEqual(module.requestPermissions,[{name:'ohos.permission.MICROPHONE',reason:'$string:record_reason',
    usedScene:{abilities:['EntryAbility'],when:'inuse'}}])
  assert.ok(json(main+'resources/base/element/string.json').string.some(row=>row.name==='record_reason' && row.value))
  assert.match(index,/resource:\/\/rawfile\/index\.html/)
  for (const setting of ['fileAccess(false)','blockNetwork(true)','geolocationAccess(false)','domStorageAccess(true)']) {
    assert.ok(index.includes('.'+setting),setting)
  }
  assert.match(index,/permission: BRIDGE_PERMISSION/)
  const permissions=JSON.parse(index.match(/BRIDGE_PERMISSION: string =\s+'(.+)'/)[1])
  assert.deepEqual(permissions.javascriptProxyPermission.urlPermissionList,
    [{scheme:'resource',host:'rawfile',path:'/index.html',port:''}])
  assert.match(index,/resources\.length !== 1 \|\| resources\[0\] !== ProtectedResourceType\.AUDIO_CAPTURE/)
  assert.match(index,/FileSelectorMode\.FileOpenMultipleMode/)
})

// Run the actual bridge methods with in-memory adapters. No device or user files.
function bridge() {
  const cache='/app/cache'
  const store=new Map()
  const shared=[]
  const pending=new Map()
  const now=Date.now()
  const state={destination:['file://user/diary.json'],writeLimit:8192}
  const fs={
    OpenMode:{CREATE:1,WRITE_ONLY:2,TRUNC:4},
    access:async path=>store.has(path),
    mkdir:async path=>store.set(path,null),
    listFile:async dir=>Array.from(store.keys()).filter(p=>p.startsWith(dir+'/')).map(p=>p.slice(dir.length+1)),
    unlink:async path=>{
      if(state.failUnlink) throw new Error('Cannot remove an image')
      store.delete(path)
    },
    open:async path=>{store.set(path,Buffer.alloc(0));return {fd:path}},
    write:async (path,chunk)=>{
      const part=Buffer.from(chunk).subarray(0,state.writeLimit)
      store.set(path,Buffer.concat([store.get(path),part]))
      return part.length
    },
    close:async ()=>{},
  }
  const controller={runJavaScript:async script=>{
    const [,id,ok]=script.match(/^window\.echoResult\(([0-9]+),(true|false)\)$/)
    pending.get(Number(id))(ok==='true')
    pending.delete(Number(id))
    return ''
  }}
  const adapter={
    fs,controller,context:{cacheDir:cache},Date:{now:()=>now},
    util:{Base64Helper:class { async decode(text){return new Uint8Array(Buffer.from(text,'base64'))} }},
    picker:{DocumentSaveOptions:class {},DocumentViewPicker:class { async save(){return state.destination} }},
    fileUri:{getUriFromPath:path=>'file://'+path},utd:{UniformDataType:{PNG:'general.png'}},
    systemShare:{SharedData:class {constructor(record){this.uri=record.uri}},
      ShareController:class {
        constructor(card){this.card=card}
        async show(context, options) {
          assert.equal(context.cacheDir, cache)
          assert.ok(options && typeof options === 'object', 'ArkTS ShareController requires options')
          if (state.failShare) throw new Error('Share panel unavailable')
          shared.push(this.card.uri)
        }
      }}
  }
  const source=read(main+'ets/DiaryBridge.ets').replace(/^import .+$/gm,'').replace('export class','class')
  const instance=runInNewContext(stripTypeScriptTypes(source)+'\nnew DiaryBridge(context, controller)',adapter)
  let sequence=0
  const invoke=(method,data='')=>new Promise(resolve=>{
    pending.set(++sequence,resolve)
    instance.invoke(sequence,method,data)
  })
  return {cache,now,invoke,store,shared,state,instance}
}

test('A fresh installation does not require a background reminder entitlement',async()=>{
  const {instance,invoke}=bridge()
  assert.equal(instance.inAppRemindersOnly(),true)
  assert.equal(await invoke('schedule','[]'),true)
  assert.equal(await invoke('permission'),false)
  assert.equal(await invoke('schedule','[1]'),false)
  assert.equal(await invoke('unknown'),false)
})

test('Backup retains UTF-8 across multiple chunks and handles short writes, cancellation and storage failure',async()=>{
  const {store,invoke,state,shared}=bridge()
  const bytes=Buffer.from(JSON.stringify({records:[{content:'一颗胶囊'.repeat(46000)}]}))
  const data=bytes.toString('base64')
  assert.equal(await invoke('backup',data),true)
  assert.deepEqual(store.get(state.destination[0]),bytes)
  assert.deepEqual(shared,[])
  state.destination=[]
  assert.equal(await invoke('backup',data),false)
  state.destination=['file://user/full.json']
  state.writeLimit=0
  assert.equal(await invoke('backup',data),false)
  await invoke('clearExports')
  assert.deepEqual(store.get('file://user/diary.json'),bytes)
})

test('Two shares have distinct URIs. Cleanup expires old generated images and leaves unrelated files alone',async()=>{
  const {cache,store,shared,invoke,now}=bridge()
  const dir=cache+'/echo-shares'
  const expired=dir+'/echo-'+(now-3600001)+'-12.png'
  const recent=dir+'/echo-'+(now-3000)+'-3.png'
  const other=dir+'/user.png'
  store.set(dir,null)
  for (const key of [expired,recent,other,cache+'/mood.png']) store.set(key,Buffer.alloc(2))
  const bytes=Buffer.from('89504e470d0a1a0a0000000d49484452','hex')
  const data=bytes.toString('base64')
  assert.equal(await invoke('share','dGVzdA=='),false)
  assert.deepEqual(await Promise.all([invoke('share',data),invoke('share',data)]),[true,true])
  assert.equal(new Set(shared).size,2)
  for (const uri of shared) assert.deepEqual(store.get(uri.slice(7)),bytes)
  assert.equal(store.has(expired),false)
  assert.equal(store.has(cache+'/mood.png'),false)
  assert.equal(store.has(recent),true)
  assert.equal(await invoke('clearExports'),true)
  assert.deepEqual([...store.keys()],[dir,other])
})

test('A failed HarmonyOS share cleans the image and a cleanup error does not block later exports',async()=>{
  const {invoke,state,store,shared}=bridge()
  const png=Buffer.from('89504e470d0a1a0a','hex').toString('base64')
  const images=()=>[...store.keys()].filter(p=>p.endsWith('.png'))
  state.failShare=true
  assert.equal(await invoke('share',png),false)
  assert.equal(images().length,0)
  state.failUnlink=true
  assert.equal(await invoke('share',png),false)
  assert.equal(images().length,1)
  assert.equal(await invoke('clearExports'),false)
  state.failUnlink=false
  state.failShare=false
  assert.equal(await invoke('clearExports'),true)
  assert.equal(images().length,0)
  assert.equal(await invoke('share',png),true)
  assert.equal(shared.length,1)
})
