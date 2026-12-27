import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { buildSync } from 'esbuild'
const files = [
  'garden.js','garden-scene.js','garden-model.js','garden.css','profile.css','botany.js','visitors.js','bouquet.js','bouquet.css',
  'threads.js','memory-view.js','companion-memory.js','companion-ai.js','companion.css','device-companion.js','life-review.js','life-review.css','care-push.js',
    'lookup.css','lookup.js','discover.css','discover.js','participation.js','participation-view.js',
  'app.js','buddy.css','club.css','club.js','letters.js','letters.css','rewards.css','rewards.js','collection.css','collection.js','buddy.js','compose.css','compose.js','density.css',
  'enrich-client.js','enrichment.js','journal.js','moments.js','today.js','stamps.js','vignettes.js','moment-print.js','moments.css','moment-print.css','local-ai.js','memory.js',
  'profile.js','reflection.css','reflection.js','storage.js','styles.css',
  'vendor/lucide-LICENSE.txt','vendor/profile-icons.js','vendor/qrcode-LICENSE.txt','vendor/qrcode.js'
]
for (const out of ['www','harmony/entry/src/main/resources/rawfile']) {
  rmSync(out,{recursive:true,force:true})
  mkdirSync(out+'/vendor',{recursive:true})
  for(const file of files) cpSync('../dist/'+file,out+'/'+file)
  const native = out === 'www'
  if(native) buildSync({entryPoints:['bridge.js'],outfile:out+'/bridge.js',bundle:true})
  if (!native) {
    buildSync({entryPoints:['../dist/app.js'],outfile:out+'/app.js',bundle:true})
    cpSync('device.js',out+'/device.js')
  }
  let html = readFileSync('../dist/index.html','utf8').replace('<head>',
    '<head>\n    <meta name="echo-offline" content="true" />'+
    (native ? '\n    <script src="./bridge.js"></script>' : '<script src="./device.js"></script>'))
  if(!native) html = html.replace('type="module"', 'defer')
  writeFileSync(out+'/index.html',html)
}
