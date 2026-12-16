import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync, readdirSync} from 'node:fs'
const read = name => readFileSync(name,'utf8')
const config = JSON.parse(read('capacitor.config.json'))
test('all native projects agree on the offline app and identifier',()=>{
  assert.equal(config.server,undefined)
  assert.equal(JSON.parse(read('harmony/AppScope/app.json5')).app.bundleName,config.appId)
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
  })
}
