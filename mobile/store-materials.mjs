// Checks only verifiable local facts. This never opens an account or sends a build.
import {readFileSync,existsSync,mkdirSync,writeFileSync,copyFileSync,readdirSync} from 'node:fs'
import {resolve,join,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const base = dirname(fileURLToPath(import.meta.url))
const read = name=>readFileSync(resolve(base,name),'utf8')
const [mode,output] = process.argv.slice(2)
if(!['check','export'].includes(mode) || (mode==='export'&&!output))
  throw Error('Usage: node store-materials.mjs check | export NEW_DIRECTORY')
const data=JSON.parse(read('listing.zh-Hans.json'))
const {apple,huawei}=data
const bound=(v,limit,min=1)=>assert.ok(typeof v==='string' && [...v.trim()].length>=min &&
  [...v].length<=limit && !/<[^>]*>/.test(v),'Invalid text length or markup: '+String(v).slice(0,24))
bound(data.name,30,2)
bound(apple.subtitle,30)
bound(apple.promotional_text,170)
bound(data.description,4000)
bound(apple.review_notes,4000)
bound(huawei.brief,17)
bound(huawei.android_review,300,10)
bound(huawei.harmony_review,300,10)
bound(huawei.features,500)
const keywordBytes=Buffer.byteLength(apple.keywords)
assert.ok(keywordBytes<=100)
for(const word of apple.keywords.split(','))bound(word,100,2)
assert.equal(data.market,'中国大陆')
assert.equal(data.price,'免费')
const config=JSON.parse(read('capacitor.config.json'))
assert.equal(data.name,config.appName)
assert.equal(apple.bundle,config.appId)
assert.equal(huawei.android,config.appId)
assert.equal(huawei.harmony,JSON.parse(read('harmony/AppScope/app.json5')).app.bundleName)
assert.notEqual(huawei.android,huawei.harmony)
assert.ok(read('android/app/build.gradle').includes('applicationId "'+huawei.android+'"'))
assert.ok(read('ios/App/App.xcodeproj/project.pbxproj').includes('PRODUCT_BUNDLE_IDENTIFIER = '+apple.bundle+';'))
const privacy=read('../dist/privacy.html'),help=read('../dist/support.html')
for (const [key,path] of [['privacy_url','/privacy.html'],['support_url','/support.html'],['rights_url','/privacy.html#rights']]){
  const url=new URL(data[key])
  assert.equal(url.protocol,'https:')
  assert.equal(url.pathname+url.hash,path)
  assert.equal(url.origin,new URL(data.support_url).origin)
}
assert.ok(privacy.includes('id="rights"'))
for (const doc of [privacy,help]) {
  assert.ok(doc.includes(data.name) && doc.includes(new URL(data.support_url).host))
  assert.doesNotMatch(doc,/<script|<iframe|<form|http-equiv="refresh"/i)
}
for (const path of ['www','harmony/entry/src/main/resources/rawfile']) {
  const html=read(path+'/index.html')
  assert.ok(html.includes("connect-src 'none'"))
  for (const doc of [privacy,help]) {
    const article=doc.match(/<article[\s\S]*?<\/article>/)?.[0]
    assert.ok(article && html.includes(article),'Mismatched online and in-app content. Run npm run stage.')
    if(doc===privacy){
      const version=createHash('sha256').update(article).digest('hex').slice(0,16)
      assert.ok(html.includes('data-version="'+version+'"'))
    }
  }
  assert.ok(!html.includes('data-scene=')&&!html.includes('./scene.js'))
  assert.ok(!readdirSync(join(base,path)).some(s=>/^(scene|scene-start|capture-signal)\.js$/.test(s)))
}
console.log('Matched store text limits, '+keywordBytes+' keyword bytes, native IDs, policy, support and consent version.')
const pending=/正式分发前|测试期间适用/.test(help+privacy)
if (pending) console.warn('Registration, public identity and support channel still pending. These files are for preparation only.')
if(mode==='export') {
  const root=resolve(output)
  assert.ok(!existsSync(root),'Choose a fresh destination, existing files will not be replaced.')
  const folder=path=>mkdirSync(join(root,path),{recursive:true})
  const put=(path,value)=>writeFileSync(join(root,path),value+'\n',{flag:'wx'})
  for(const dir of ['apple/zh-Hans','apple/review_information','huawei','icons','pages','guides'])folder(dir)
  for(const [field,value] of Object.entries({name:data.name,subtitle:apple.subtitle,keywords:apple.keywords,
    promotional_text:apple.promotional_text,description:data.description,support_url:data.support_url,privacy_url:data.privacy_url}))
    put('apple/zh-Hans/'+field+'.txt',value)
  put('apple/review_information/notes.txt',apple.review_notes)
  for (const platform of ['android','harmony']){
    put('huawei/'+platform+'.txt',[
      data.name,huawei[platform],huawei[platform+'_category'],data.market+' · '+data.price,
      '一句话简介\n'+huawei.brief,'应用介绍\n'+data.description,'新版本特性\n'+huawei.features,
      '审核说明\n'+huawei[platform+'_review'],'隐私政策\n'+data.privacy_url,'个人信息权利\n'+data.rights_url,
    ].join('\n\n'))
  }
  for(const file of ['privacy.html','support.html','store-info.css','icon-192.png'])
    copyFileSync(join(base,'../dist',file),join(root,'pages',file))
  for(const file of ['STORE.md','PRIVACY-DRAFT.md','android-store.md','harmony-release.md','apple-release.md','listing.zh-Hans.json']){
    put('guides/'+file,read(file).trim().replaceAll('](../dist/','](../pages/'))
  }
  execFileSync(process.execPath,['icons.mjs','--store',join(root,'icons')],{cwd:base})
  for (const [name,size] of Object.entries({apple:1024,harmony:1024,android:216})) {
    const icon=readFileSync(join(root,'icons',name+'-'+size+'.png'))
    assert.equal(icon.toString('hex',0,8),'89504e470d0a1a0a')
    assert.equal(icon.readUInt32BE(16),size)
    assert.equal(icon.readUInt32BE(20),size)
    assert.equal(icon[25],2)
  }
  put('README.txt','回声日记 · 中国大陆个人免费版 · 商店填报材料\n\n先看 guides/STORE.md 和 guides/PRIVACY-DRAFT.md。\n'+
    'apple 与 huawei 中是拟填写的简体中文文案，icons 是商店图标，pages 可离线浏览。\n'+
    '应用名、包名、版权与备案适用性需核对。未签名包、体验包和源码压缩包均不能直接送审。'+
    (pending?'\n页面仍是测试期说明，需填写真实开发者和客服渠道，重新发布、构建及验收。':''))
  console.log('Exported '+root)
}
