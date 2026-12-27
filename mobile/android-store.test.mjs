import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'

const read = path => readFileSync(new URL(path,import.meta.url),'utf8')
const manifest = read('android/app/src/main/AndroidManifest.xml')
test('release is independent of the preview and Google services',()=>{
  const root=read('android/build.gradle')
  const app=read('android/app/build.gradle')
  assert.match(app,/applicationId "com\.wangkaiming\.echodiary"/)
  assert.doesNotMatch(app+root,/com\.google\.gms|google-services\.json|signingConfigs\.debug/)
  assert.equal(JSON.parse(read('capacitor.config.json')).server?.url,undefined)
  const wrapper=new URL('android/gradle/wrapper/',import.meta.url)
  const jar=readFileSync(new URL('gradle-wrapper.jar',wrapper))
  // https://services.gradle.org/distributions/gradle-8.14.3-wrapper.jar.sha256
  assert.equal(createHash('sha256').update(jar).digest('hex'),'7d3a4ac4de1c32b59bc6a4eb8ecb8e612ccd0cf1ae1e99f66902da64df296172')
  assert.match(read('android/gradle/wrapper/gradle-wrapper.properties'),/^distributionSha256Sum=[0-9a-f]{64}$/m)
})
test('recording requests both WebView audio permissions, files use a picker, reminders can be inexact',()=>{
  for(const key of ['RECORD_AUDIO','MODIFY_AUDIO_SETTINGS','POST_NOTIFICATIONS','RECEIVE_BOOT_COMPLETED'])
    assert.ok(manifest.includes('android:name="android.permission.'+key+'" />'))
  for(const key of ['INTERNET','SCHEDULE_EXACT_ALARM'])
    assert.ok(manifest.includes('android:name="android.permission.'+key+'" tools:node="remove"'))
  assert.doesNotMatch(manifest,/android\.permission\.(?:READ_|WRITE_|MANAGE_|CAMERA|USE_EXACT_ALARM)/)
  assert.match(manifest,/android\.hardware\.microphone" android:required="false"/)
  const paths=read('android/app/src/main/res/xml/file_paths.xml')
  assert.match(paths,/cache-path name="exports" path="echo-export\/"/)
  assert.doesNotMatch(paths,/root-path|external-path|files-path|path="[./]"/)
})
test('no Android system backup or device migration of diary or WebView storage',()=>{
  assert.match(manifest,/android:allowBackup="false"/)
  assert.match(manifest,/android:fullBackupContent="false"/)
  assert.match(manifest,/android:dataExtractionRules="@xml\/data_extraction_rules"/)
  const rules=read('android/app/src/main/res/xml/data_extraction_rules.xml')
  for(const tag of ['cloud-backup','device-transfer']) {
    const block=rules.split('<'+tag+'>')[1]?.split('</'+tag+'>')[0]
    for(const domain of ['root','file','database','sharedpref','external','device_root','device_file','device_database','device_sharedpref'])
      assert.ok(block?.includes('<exclude domain="'+domain+'" path="." />'),tag+' excludes '+domain)
  }
})
test('signing rejects a key stored in the checkout before invoking signing tools',()=>{
  const result=spawnSync('bash',['android-sign.sh'],{
    cwd:fileURLToPath(new URL('.',import.meta.url)),
    // The test points to a public text file. No key, password or private environment is needed.
    env:{PATH:process.env.PATH,ECHO_ANDROID_ALIAS:'test',ECHO_ANDROID_KEYSTORE:fileURLToPath(import.meta.url)},
    encoding:'utf8'
  })
  assert.equal(result.status,1)
  assert.match(result.stderr,/external release key/)
})
