import test from 'node:test'
import assert from 'node:assert/strict'
import {favoritesFor, collectionRows, journeyCounts, backupFiles, backupLinks, restoreLinks} from '../../dist/collection.js'
import {isGuestExample, sampleLibrary, backupSelection, dueCapsules} from '../../dist/storage.js'
import {journalForMemory} from '../../dist/memory.js'

const storage = () => {
  const data = new Map()
  return { getItem:key=>data.get(key), setItem:(key,value)=>data.set(key,value) }
}
const now = Date.now()
const plain = {id:'d1', content:'今天写了第一封信。', time:now-24*3600000, mood:0}
const photo = {id:'d2', content:'晚霞', time:now, media:[{type:'image/jpeg'}], mood:1}
const opened = {id:'c1', content:'以前的我', time:now-1000, mood:2, seen:true, openAt:now-1}
const due = {...opened,id:'c2',seen:false}
const sealed = {...opened,id:'c3',openAt:now+3600000,seen:false}
const rows = [plain,due,photo,sealed,opened]

test('portable follow-ups remap both endpoints across split files and leave existing links intact', () => {
  const state = storage()
  const a = {...plain, id:'local-original', sourceId:plain.id}
  const b = {...photo, id:'local-sequel', sourceId:photo.id}
  state.setItem('echo-origin/a/local-sequel',a.id)
  state.setItem('echo-origin/a/'+sealed.id,a.id)
  state.setItem('echo-origin/a/'+opened.id,a.id)
  const saved = [a,b,opened,sealed]
  const links = backupLinks([plain,photo,opened],saved,state,'a')
  assert.deepEqual(links,[[photo.id,plain.id]])
  assert.deepEqual(backupLinks([photo],saved,state,'a'),[])
  assert.deepEqual(backupLinks([plain,photo],saved,state,'b'),[])
  const importedA = {...a,id:'restored-a'}
  const importedB = {...b,id:'restored-b'}
  const read = id => state.getItem('echo-origin/b/'+id)
  restoreLinks({records:[photo],links}, [importedB],state,'b')
  assert.equal(read(importedB.id),undefined)
  restoreLinks({records:[plain],links}, [importedB,importedA],state,'b')
  assert.equal(read(importedB.id),importedA.id)
  restoreLinks({records:[plain,photo],links:[null,[plain.id,photo.id],[sealed.id,plain.id],[photo.id,'extra']]},
    [importedA,importedB,sealed,{...plain,id:'extra'}],state,'b')
  assert.equal(read(importedB.id),importedA.id)
  assert.equal(read(importedA.id),undefined)
  assert.equal(read(sealed.id),undefined)
})

test('library shows all visible moods and opened capsules in reverse order, filters compose', () => {
  const favorites = new Set([plain.id,photo.id,due.id])
  assert.deepEqual(collectionRows(rows),[photo,opened,plain])
  assert.deepEqual(collectionRows(rows,{mood:'0'}),[plain])
  assert.deepEqual(collectionRows(rows,{filter:'saved',favorites}),[photo,plain])
  assert.deepEqual(collectionRows(rows,{filter:'media',mood:'1'}),[photo])
  assert.deepEqual(collectionRows(rows,{filter:'media',mood:'2'}),[])
  assert.equal(journeyCounts(rows,favorites).capsules,3)
  assert.equal(journeyCounts(rows,favorites).notes,2)
  assert.equal(journeyCounts(rows,favorites).saved,2)
})

test('read-only samples cannot reach personal timelines, memory, backups or bookmarks', () => {
  const samples = sampleLibrary(now)
  assert.equal(samples.length,36)
  assert.equal(dueCapsules(samples).length,3)
  assert.equal(collectionRows(samples,{examples:true}).length,32)
  assert.deepEqual(collectionRows([...samples,plain]),[plain])
  assert.deepEqual(journalForMemory(samples),[])
  assert.deepEqual(backupSelection([...samples,...rows]),{included:[plain,photo,opened],excludedLocked:1,excludedUnseen:1})
  const fav=favoritesFor(storage(),'local')
  assert.throws(()=>fav.toggle(samples[0]))
  assert.deepEqual(journeyCounts(samples,new Set()),{days:0,notes:0,capsules:0,saved:0})
})

test('legacy fixture matching preserves journal edits and personal capsule replies', () => {
  for (const sample of sampleLibrary(now)) {
    const {example,...row} = sample
    row.account='访客'
    assert.equal(isGuestExample(row),true)
    assert.equal(isGuestExample({...row,personal:true}),false)
    assert.equal(isGuestExample({...row,account:'小林'}),false)
    assert.equal(isGuestExample({...row,summary:'改了标题'}),false)
    assert.equal(isGuestExample({...row,content:row.content+'。'}),false)
    assert.equal(isGuestExample({...row,media:[{}]}),false)
    if (row.openAt) assert.equal(isGuestExample({...row,response:'我自己的回信'}),false)
  }
})

test('favorites are scoped to one account, store only IDs and exclude unread capsules',()=>{
  const db=storage()
  const device=favoritesFor(db,'device/a'), cloud=favoritesFor(db,'cloud/a')
  assert.throws(()=>device.toggle(sealed))
  assert.throws(()=>device.toggle(due))
  assert.equal(device.toggle(photo),true)
  assert.equal(db.getItem(device.key),'["d2"]')
  assert.deepEqual([...cloud.read()],[])
  assert.equal(favoritesFor(db,'device/a').toggle(photo),false)
  device.merge([plain.id,opened.id,plain.id])
  device.forget(plain.id)
  assert.deepEqual([...device.read()],[opened.id])
})

test('each UTF-8 backup part is a complete file with no missing or duplicate attachments',async()=>{
  const records = Array.from({length:31},(_,i)=>({...photo,id:String(i),content:'黄昏的云。'.repeat(3)}))
  const data = {version:1, records, excludedUnseen:2,excludedLocked:1}
  const parts=backupFiles(data,560)
  assert.ok(parts.length>1)
  const recovered=[]
  for (const blob of parts) {
    assert.ok(blob.size<=560)
    const parsed=JSON.parse(await blob.text())
    assert.equal(parsed.version,1)
    assert.equal(parsed.excludedUnseen,2)
    recovered.push(...parsed.records)
  }
  assert.deepEqual(recovered,records)
  assert.throws(()=>backupFiles(data,120),/单篇/)
})
