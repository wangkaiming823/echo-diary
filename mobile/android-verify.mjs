// Validate the actual Huawei Android build, including merged permissions and offline assets.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync, readFileSync, readdirSync} from 'node:fs'
import {dirname, join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const base = dirname(fileURLToPath(import.meta.url))
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || join(base,'.sdk')
const tools = join(sdk,'build-tools','35.0.0')
const apk = resolve(process.argv[2] || join(base,'android/app/build/outputs/apk/release/app-release-unsigned.apk'))
const signed = process.argv[3] === '--signed'
assert.ok(existsSync(apk), 'APK not found: '+apk)
const run = (cmd,args) => execFileSync(cmd,args,{maxBuffer:64*1024*1024})
const tool = (cmd,...args) => run(join(tools,cmd),args).toString()
const dump = kind => tool('aapt2','dump',kind,apk)
const badging = dump('badging')
const manifest = tool('aapt2','dump','xmltree','--file','AndroidManifest.xml',apk)
const config = JSON.parse(readFileSync(join(base,'capacitor.config.json')))
const app = config.appId
assert.equal(app, 'com.wangkaiming.echodiary')
assert.ok(badging.startsWith("package: name='"+app+"' "), 'Wrong package or preview build')
assert.match(badging,/versionCode='[1-9]\d*' versionName='\d+\.\d+(?:\.\d+)?'/)
assert.match(badging,/targetSdkVersion:'36'/)
assert.match(badging,/application-label:'回声日记'/)
assert.ok(badging.includes("launchable-activity: name='"+app+".MainActivity'"))
assert.doesNotMatch(badging,/application-debuggable|application-testOnly/)
assert.match(manifest,/:allowBackup\([^)]*\)=false/)
assert.match(manifest,/:usesCleartextTraffic\([^)]*\)=false/)
assert.match(manifest,/:dataExtractionRules\([^)]*\)=@/)
assert.doesNotMatch(manifest,/:(debuggable|testOnly)\([^)]*\)=true/)
assert.match(badging,/uses-feature-not-required: name='android.hardware.microphone'/)
const permissions = Array.from(dump('permissions').matchAll(/uses-permission[^:]*: name='([^']+)'/g),m=>m[1])
const needed = ['RECORD_AUDIO','MODIFY_AUDIO_SETTINGS','POST_NOTIFICATIONS','RECEIVE_BOOT_COMPLETED'].map(s=>'android.permission.'+s)
const allowed = new Set([...needed,'android.permission.WAKE_LOCK',app+'.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION'])
for (const key of needed) assert.ok(permissions.includes(key),'Missing permission: '+key)
for (const key of permissions) assert.ok(allowed.has(key),'Unexpected permission: '+key)
const entries = run('unzip',['-Z1',apk]).toString().trim().split('\n')
assert.equal(entries.length,new Set(entries).size,'Duplicate ZIP names')
assert.ok(entries.includes('classes.dex'))
assert.ok(!entries.some(e=>/^assets\/public\/(scene(?:-start)?|capture-signal)\.js$/.test(e)),'Screenshot helpers in release package')
for (const name of entries) {
  assert.doesNotMatch(name,/(^|\/)(?:Test|\.env|node_modules|\.openai|preview\.(?:pass|p12)|google-services\.json)(?:[.\/]|$)|\.(?:jks|keystore|p12|p8|pem|cer|csr|mobileprovision)$/i)
}
const get = name => run('unzip',['-p',apk,name])
const assets = JSON.parse(get('assets/capacitor.config.json'))
assert.equal(assets.appId,app)
assert.equal(assets.server?.url,undefined)
assert.notEqual(assets.android?.webContentsDebuggingEnabled,true)
const plugins = JSON.parse(get('assets/capacitor.plugins.json')).map(p=>p.pkg).sort()
assert.deepEqual(plugins,['@capacitor/filesystem','@capacitor/local-notifications','@capacitor/share'])
const web = join(base,'www')
const webFiles = readdirSync(web,{recursive:true,withFileTypes:true}).filter(e=>e.isFile())
assert.ok(webFiles.length>0)
for(const item of webFiles) {
  const path = join(item.parentPath,item.name)
  const name = 'assets/public/'+path.slice(web.length+1)
  assert.ok(entries.includes(name),'Missing file: '+name)
  assert.ok(get(name).equals(readFileSync(path)),'Stale asset: '+name)
}
const html = get('assets/public/index.html').toString()
assert.match(html,/name="echo-offline" content="true"/)
assert.match(html,/src="\.\/bridge\.js"/)
assert.deepEqual(Array.from(html.matchAll(/data-tab="(\w+)"/g),m=>m[1]),['today','echo','profile'])
run('unzip',['-tq',apk])
tool('zipalign','-c','-P','16','4',apk)
const bytes=readFileSync(apk)
if (signed) {
  const cert = tool('apksigner','verify','--verbose','--print-certs',apk)
  assert.match(cert,/Verified using v2 scheme[^\n]+true/)
  assert.doesNotMatch(cert,/CN=(?:Android Debug|Echo Diary Preview|Echo Preview)/i)
  const fingerprint = cert.match(/Signer #1 certificate SHA-256 digest: ([0-9a-f]+)/i)?.[1].toUpperCase()
  assert.ok(fingerprint,'Missing signer certificate')
  if (process.env.ECHO_ANDROID_CERT_SHA256) {
    assert.equal(fingerprint,process.env.ECHO_ANDROID_CERT_SHA256.replace(/[:\s]/g,'').toUpperCase(),'Unexpected signer')
  }
  console.log('Signing certificate SHA-256: '+fingerprint)
} else {
  assert.ok(!bytes.includes('APK Sig Block 42') && !entries.some(e=>/^META-INF\/[^/]+\.(RSA|DSA|EC|SF)$/i.test(e)),'Expected an unsigned release')
}
console.log(badging.split('\n')[0])
console.log(permissions.sort().join(', '))
console.log(webFiles.length+' offline web assets match, ZIP alignment OK, '+(signed?'signed':'unsigned, not installable'))
console.log('APK SHA-256: '+createHash('sha256').update(bytes).digest('hex'))
