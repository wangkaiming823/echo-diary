import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { buildSync } from 'esbuild'
import { createHash } from 'node:crypto'
const policy = article('privacy','policy')
const policyVersion = createHash('sha256').update(policy).digest('hex').slice(0,16)
const files = [
  'icon-192.png','garden.js','garden-scene.js','garden-model.js','garden.css','profile.css','botany.js','visitors.js','bouquet.js','bouquet.css',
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
  if (native) {
    // Keep ES modules separate for the native store screenshot harness.
    const target = ['chrome70','safari15.4']
    buildSync({entryPoints:files.filter(f=>f.endsWith('.js')).map(f=>'../dist/'+f),
      outbase:'../dist',outdir:out,target})
    buildSync({entryPoints:['bridge.js','privacy.js','erase.js','webview-compat.js'],
      outdir:out,bundle:true,target})
  }
  if (!native) {
    buildSync({entryPoints:['../dist/app.js'],outfile:out+'/app.js',bundle:true})
    cpSync('device.js',out+'/device.js')
  }
  for(const file of (native ? ['native-layout.css','privacy.css'] : ['privacy.js','erase.js','native-layout.css','privacy.css'])) cpSync(file,out+'/'+file)
  const fallback = native ? `<section id="mobileStartupFallback" role="status">
      <h2>回声日记暂时无法打开</h2>
      <p>请尝试重新打开。如仍无法进入，请更新系统 WebView 或系统软件。请勿卸载应用或清除数据，以免丢失本机日记。</p>
      <a href="./index.html">重新打开</a>
    </section>
    <script src="./webview-compat.js"></script>` : ''
  const bridge=native?'bridge':'device'
  const assets=native?"'self' capacitor:":"'self' resource:"
  const csp = `default-src 'none'; script-src ${assets}; style-src ${assets} 'unsafe-inline'; img-src ${assets} data: blob:; media-src ${assets} data: blob:; connect-src 'none'; base-uri 'none'; form-action 'none'`
  const html = readFileSync('../dist/index.html','utf8')
    .replace('<head>',`<head>
    <meta name="echo-offline" content="true" />
    <meta http-equiv="Content-Security-Policy" content="${csp}" />`)
    .replace('</head>',`  <link rel="stylesheet" href="./native-layout.css" />
    <link rel="stylesheet" href="./privacy.css" />
  </head>`)
    .replace('<div class="phone-frame">','<div class="phone-frame" hidden>')
    .replace('<script type="module" src="./app.js"></script>',`<dialog id="mobilePrivacy" aria-labelledby="privacyTitle"></dialog>
    <template id="policyTemplate">${policy}</template>
    <template id="helpTemplate">${article('support','help')}</template>
    <template id="licenseTemplate">${licenses(native)}</template>
    ${fallback}
    <script src="./erase.js"></script>
    <script src="./privacy.js" data-version="${policyVersion}" data-bridge-src="./${bridge}.js" data-app-src="./app.js" data-module="${native?'yes':'no'}"></script>`)
  if (!html.includes('policyTemplate') || html.includes('<script type="module"')) throw Error('Unexpected app boot script')
  writeFileSync(out+'/index.html',html)
}

function article(page,id) {
  const source=readFileSync('../dist/'+page+'.html','utf8')
  const content=source.match(/<article[\s\S]*?<\/article>/)?.[0]
  if(!content?.startsWith(`<article id="${id}">`) || /<script|(?:src|href)=/i.test(content))
    throw Error('Missing or non-local policy content in '+page)
  return content
}
function licenses(capacitor) {
  const notices = [['Lucide','../dist/vendor/lucide-LICENSE.txt'],['QRCode','../dist/vendor/qrcode-LICENSE.txt']]
  if(capacitor) notices.push(['core-js','node_modules/core-js/LICENSE'])
  if(capacitor) for (const plugin of ['core','android','ios','filesystem','local-notifications','share','synapse'])
    notices.push(['@capacitor/'+plugin,'node_modules/@capacitor/'+plugin+'/LICENSE'+(plugin==='synapse'?'.md':'')])
  return '<article><h1>开源许可</h1>'+notices.map(([name,path])=>{
    const body=readFileSync(path,'utf8').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
    return `<h2>${name}</h2><pre>${body}</pre>`
  }).join('')+'</article>'
}
