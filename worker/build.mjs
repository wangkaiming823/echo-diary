import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile,readdir,realpath} from 'node:fs/promises';
import {extname,join} from 'node:path';
import {fileURLToPath} from 'node:url';

const project = fileURLToPath(new URL('../',import.meta.url));
const dist = join(project,'dist');
const manifest = await readFile(join(project,'.openai','hosting.json'),'utf8');
const config = JSON.parse(manifest);
assert.ok(config.project_id && config.r2==='BUCKET' && !config.static,'A Sites project ID and Worker R2 binding are required.');
const required = new Set([
  'garden.js','garden-scene.js','garden-model.js','garden.css','profile.css','botany.js','visitors.js','bouquet.js','bouquet.css',
  'threads.js','memory-view.js','companion-memory.js','companion-ai.js','companion.css','device-companion.js','life-review.js','life-review.css','care-push.js',
    'lookup.css','lookup.js','discover.css','discover.js','participation.js','participation-view.js',
  'journal.js','moments.js','today.js','stamps.js','vignettes.js','moment-print.js','moments.css','moment-print.css','memory.js','collection.js','collection.css','index.html','styles.css','density.css','app.js','compose.css','compose.js','buddy.css','club.css','club.js','letters.js','letters.css','rewards.css','rewards.js','sponsor.css','sponsor.js','buddy.js',
  'reflection.js','reflection.css','enrichment.js','enrich-client.js','profile.js','storage.js','local-ai.js','vendor/profile-icons.js','vendor/lucide-LICENSE.txt','vendor/qrcode.js','vendor/qrcode-LICENSE.txt',
]);
const optional = new Set(['privacy.html','support.html','store-info.css','try.html','try.js','try.css','sw.js','manifest.webmanifest','icon-192.png','icon-512.png']);
const generated = new Set(['server/index.js','.openai/hosting.json']);
// Vercel's project root is dist/. Its Node functions are not public
// Worker assets. Keep the build's explicit allowlist for both directories.
const functions = new Set(['api/care.mjs','api/companion.mjs','api/diary-pulse.mjs','api/week.mjs','vercel.json',
  'api/_lib/runtime/cloud.gguf','api/_lib/runtime/quiet.gguf','api/_lib/runtime/return.gguf','api/_lib/runtime/review.gguf','api/_lib/runtime/local-model.mjs','api/_lib/runtime/grounding.mjs','package.json','package-lock.json',
  'api/_lib/weekly.mjs','api/_lib/contract.mjs','api/_lib/weibo-trending-hot-search-LICENSE.txt']);
const staticFiles = [];
async function inspect(directory, prefix='') {
  for(const dirent of await readdir(directory,{withFileTypes:true})) {
    const name=prefix+dirent.name;
    if (dirent.isDirectory() && name==='node_modules') continue;
    if (dirent.isDirectory() && ['vendor','.openai','server','api','api/_lib','api/_lib/runtime'].includes(name)) {
      await inspect(join(directory,dirent.name),name+'/');
    } else if (dirent.isFile() && functions.has(name)) continue;
    else if (dirent.isFile() && (required.has(name) || optional.has(name))) staticFiles.push(name);
    else if (!dirent.isFile() || !generated.has(name)) throw Error('Unexpected file in the Sites output directory: '+name);
  }
}
assert.equal(await realpath(dist),join(await realpath(project),'dist'));
await inspect(dist);
for(const file of required) assert.ok(staticFiles.includes(file),'Missing public asset: '+file);
const mimes={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.png':'image/png','.webmanifest':'application/manifest+json','.txt':'text/plain; charset=utf-8'};
const assets={};
for(const name of staticFiles.sort()) {
  const bytes=await readFile(join(dist,name));
  const binary=extname(name)==='.png';
  const etag='"'+createHash('sha256').update(bytes).digest('hex')+'"';
  assets['/'+name]={type:mimes[extname(name)],data:bytes.toString(binary?'base64':'utf8'),binary,etag};
}
const push=await readFile(join(project,'worker','push.js'),'utf8');
const care=(await readFile(join(project,'worker','care.js'),'utf8'))
  .replace("import {publicPushKey,vapid,deliverNotice} from './push.js';",'');
// The host loads a single Worker module. Inline the same contract used by the browser and Node.
const enrichment = await readFile(join(dist,'enrichment.js'),'utf8');
const sharedContract = `const {normalizeEnrichment, mergeRecordPatch, normalizeMetadata, sameEnrichmentSource} = (() => {
${enrichment.replace(/^export /gm,'')}
return {normalizeEnrichment, mergeRecordPatch, normalizeMetadata, sameEnrichmentSource};
})();`;
const enrich = (await readFile(join(project,'server','enrich.js'),'utf8'))
  .replace(/^import .* from '\.\.\/dist\/enrichment\.js';?$/m,()=>sharedContract);
const api=(await readFile(join(project,'worker','api.js'),'utf8'))
  .replace(/^import .* from '\.\.\/dist\/enrichment\.js';?$/m,'')
  .replace("import {enrichDiary,enrichmentProvider,EnrichmentError} from '../server/enrich.js';",()=>enrich)
  .replace("import {publicPushKey,changeSubscription,enqueueCapsule,enqueueNextCapsule,tickPush} from './push.js';",()=>push)
  .replace("import {handleCare,tickCare} from './care.js';",()=>care);
const wire=await readFile(join(dist,'api','_lib','contract.mjs'),'utf8');
const gate=await readFile(join(project,'analytics','relay.mjs'),'utf8');
const relay='const handlePulseRelay=(()=>{\n'+wire.replace(/^export /gm,'')+'\n'+
  gate.replace(/^import .* from .*$/m,'').replace(/^export /gm,'')+'\nreturn handlePulseRelay;})();';
const runtime=await readFile(join(project,'worker','entry.js'),'utf8');
const code=runtime.replace("import {handlePulseRelay} from '../analytics/relay.mjs';",()=>relay)
  .replace("import {handleApi} from './api.js';",()=>api)
  .replace("import {assets} from './generated-assets.js';",()=>`const assets = ${JSON.stringify(assets)};`);
const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const get=path=>worker.fetch(new Request('https://echo.test'+path),{});
for(const name of staticFiles) {
  const response=await get('/'+name);
  assert.equal(response.status,200);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()),await readFile(join(dist,name)));
}
assert.equal((await get('/')).status,200);
assert.equal((await get('/private/diaries/example.json')).status,404);
assert.equal((await get('/server/index.js')).status,404);
assert.equal((await get('/api/diary-pulse')).status,405);
const session=await get('/api/session');
assert.equal((await session.json()).user,null);
assert.equal((await get('/api/records')).status,401);
await mkdir(join(dist,'server'),{recursive:true});
await mkdir(join(dist,'.openai'),{recursive:true});
await writeFile(join(dist,'server','index.js'),code);
await writeFile(join(dist,'.openai','hosting.json'),manifest);
console.log(`Verified Worker with ${staticFiles.length} public assets, anonymous session and private-record access control.`);
