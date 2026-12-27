// macOS preflight for a synced Capacitor project, then its actual Xcode product.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {existsSync, readFileSync, readdirSync, statSync} from 'node:fs'
import {join} from 'node:path'

const plist=path=>JSON.parse(execFileSync('plutil',['-convert','json','-o','-',path],{encoding:'utf8'}))
const json=path=>JSON.parse(readFileSync(path,'utf8'))
const text=path=>readFileSync(path,'utf8')
const {appId,appName,webDir}=json('capacitor.config.json')
const [bundle,sdk]=process.argv.slice(2)
const root=bundle||'ios/App/App'
if (!bundle) {
  for (const file of [join(webDir,'index.html'),join(root,'public/index.html'),join(root,'capacitor.config.json')]) {
    assert.ok(existsSync(file),'请先在 mobile 目录运行 npm ci、npm run stage 和 npx cap sync ios')
  }
}
const info=plist(join(root,'Info.plist'))
const privacy=plist(join(root,'PrivacyInfo.xcprivacy'))
const cfg=json(join(root,'capacitor.config.json'))
assert.equal(cfg.appId,appId)
assert.equal(cfg.server,undefined,'本机版不能加载远程首页')
assert.equal(info.CFBundleDisplayName,appName)
for (const key of ['NSMicrophoneUsageDescription','NSPhotoLibraryUsageDescription','NSCameraUsageDescription'])
  assert.ok(info[key]?.trim(),key)
assert.equal(privacy.NSPrivacyTracking,false)
assert.deepEqual(privacy.NSPrivacyCollectedDataTypes,[])
assert.ok(privacy.NSPrivacyAccessedAPITypes.some(entry=>
  entry.NSPrivacyAccessedAPIType==='NSPrivacyAccessedAPICategoryFileTimestamp' &&
  entry.NSPrivacyAccessedAPITypeReasons.includes('C617.1')))
for(const plugin of ['FilesystemPlugin','LocalNotificationsPlugin','SharePlugin'])
  assert.ok(cfg.packageClassList.includes(plugin),plugin)

const web=join(root,'public')
const html=text(join(web,'index.html'))
assert.match(html,/<meta name="echo-offline" content="true"/)
assert.match(html,/src="\.\/bridge\.js"/)
assert.doesNotMatch(html,/\bdata-scene=|__ECHO_SCENE|capture-signal\.js/)
for (const file of readdirSync(web,{recursive:true})) {
  assert.doesNotMatch(file,/(^|\/)(?:scene|capture-signal)\.js$/,'正式包中不应带入截图脚本')
  assert.doesNotMatch(file,/(^|\/)(?:\.env|\.git|Test|api|server|node_modules|\.openai)(\/|$)|\.(?:p8|p12|pem|key|map|mobileprovision)$/i)
}
for (const file of readdirSync(webDir,{recursive:true})) {
  if (!statSync(join(webDir,file)).isFile()) continue
  assert.ok(readFileSync(join(web,file)).equals(readFileSync(join(webDir,file))),
    'iOS 资源已过期，请重新同步 '+file)
}

if(!bundle) {
  const project='ios/App/App.xcodeproj'
  const {objects}=plist(join(project,'project.pbxproj'))
  const target=Object.values(objects).find(x=>x.isa==='PBXNativeTarget'&&x.name==='App')
  const configs=objects[target.buildConfigurationList].buildConfigurations.map(id=>objects[id])
  for(const {buildSettings:settings} of configs) {
    assert.equal(settings.PRODUCT_BUNDLE_IDENTIFIER,appId)
    assert.equal(settings.TARGETED_DEVICE_FAMILY,'1,2')
    assert.ok(parseFloat(settings.IPHONEOS_DEPLOYMENT_TARGET)>=15.4)
  }
  const resources=target.buildPhases.map(id=>objects[id]).find(x=>x.isa==='PBXResourcesBuildPhase')
  const paths=resources.files.map(id=>objects[objects[id].fileRef].path)
  for(const path of ['PrivacyInfo.xcprivacy','public','Assets.xcassets','capacitor.config.json','config.xml']) {
    assert.ok(paths.includes(path),path)
    statSync(join(root,path))
  }
  const iconDir=join(root,'Assets.xcassets/AppIcon.appiconset')
  const icon=json(join(iconDir,'Contents.json')).images.find(i=>i.size==='1024x1024')
  const png=readFileSync(join(iconDir,icon.filename))
  assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
  assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20),png[24],png[25]],[1024,1024,8,2],
    'iOS 图标应为 1024 × 1024 不带透明通道的 RGB PNG')
  const lock=json(join(project,'project.xcworkspace/xcshareddata/swiftpm/Package.resolved'))
  const version=json('node_modules/@capacitor/ios/package.json').version
  assert.equal(lock.pins.find(p=>p.identity==='capacitor-swift-pm').state.version,version)
  assert.ok(text('ios/App/CapApp-SPM/Package.swift').includes('exact: "'+version+'"'))
  console.log('iOS 项目、插件、图标、离线资源和隐私清单检查通过')
} else {
  assert.equal(info.CFBundleIdentifier,appId)
  assert.equal(info.DTPlatformName,sdk)
  assert.ok(parseFloat(info.MinimumOSVersion)>=15.4,'The privacy dialog requires iOS 15.4 or newer')
  assert.notEqual(info.CAPACITOR_DEBUG,'true')
  for (const field of ['CFBundleShortVersionString','CFBundleVersion']) {
    assert.match(info[field],/^\d+(?:\.\d+){0,2}$/,field)
  }
  if (process.env.APPLE_BUILD_NUMBER) assert.equal(info.CFBundleVersion,process.env.APPLE_BUILD_NUMBER)
  assert.ok(parseInt(info.DTSDKName.slice(sdk.length),10)>=26,info.DTSDKName)
  assert.ok(parseInt(info.DTXcode,10)>=2600,info.DTXcode)
  assert.deepEqual([...info.UIDeviceFamily].sort(),[1,2])
  assert.ok(statSync(join(root,info.CFBundleExecutable)).size>0)
  for (const lib of ['Capacitor','Cordova']) {
    const framework=join(root,'Frameworks',lib+'.framework')
    assert.ok(statSync(join(framework,lib)).size>0)
    plist(join(framework,'PrivacyInfo.xcprivacy'))
  }
  console.log('iOS 成品校验通过',appId,info.CFBundleShortVersionString,info.CFBundleVersion,info.DTSDKName)
}
