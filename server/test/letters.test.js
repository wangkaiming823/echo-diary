import test from 'node:test'
import assert from 'node:assert/strict'
import { letterArchive, readLetter } from '../../dist/letters.js'

const now = new Date(2027,0,4,13)
function entry(day, extra={}) {
  return { id:'note-'+day, content:'今天去公园散了步。', mood:1, time:+new Date(2027,0,day), ...extra }
}

test('letters use local days and exclude locked, opened and future capsules', () => {
  const archive = letterArchive([
    entry(-3), entry(-2), entry(4), entry(5),
    entry(1,{locked:true}),entry(2,{openAt:+new Date(2027,0,1),seen:true}),
    entry(3,{openAt:+new Date(2027,0,10)}),
  ],now)
  const weekly = readLetter(archive,{memory:true})
  assert.equal(weekly.count,2)
  assert.deepEqual(weekly.sources.map(r=>r.id),['note--2','note-4'])
  assert.equal(archive.months.length,2)
  assert.equal(readLetter(archive,{month:archive.months[1]}).monthly,false)
  const older = readLetter(archive,{month:archive.months[1],plus:true})
  assert.equal(older.monthly,true)
  assert.equal(older.range,'2026 年 12 月')
  assert.deepEqual(older.sources.map(r=>r.id),['note--3','note--2'])
  assert.equal(readLetter(archive,{month:archive.months[0],plus:true}).count,1)
})

test('free letters support single media records and never display private text without opt-in', () => {
  const note=entry(1)
  assert.equal(readLetter(letterArchive([],now)).count,0)
  const voice=readLetter(letterArchive([entry(2,{content:'',media:[{type:'audio/webm'}]})],now),{memory:true})
  assert.equal(voice.count,1)
  assert.equal(voice.quote,'')
  const personal=letterArchive([note],now)
  assert.equal(readLetter(personal,{memory:true}).quote,note.content)
  assert.doesNotMatch(JSON.stringify(readLetter(personal,{memory:false})),/公园/)
  const sensitive=letterArchive([entry(1,{content:'不想再提昨天的事。'})],now)
  assert.equal(readLetter(sensitive,{memory:true}).quote,'')
})

test('a personal entry suppresses guest examples across all periods',()=>{
  const sample=entry(2,{account:'访客',content:'老板问加不加脆皮，我没听懂，跟着前面的人点了头。走到车站才咬第一口，差点回去再买一个。'})
  assert.equal(letterArchive([sample],now).sample,true)
  const archive=letterArchive([sample,entry(-50)],now)
  assert.equal(readLetter(archive).count,0)
  assert.deepEqual(archive.entries.map(row=>row.id),['note--50'])
})

test('recurring references use the same literal activity and retain each source date',()=>{
  const rows = [entry(1,{content:'下班后去跑步了。'}),entry(3,{content:'今天和同事约着跑步。'})]
  const archive = letterArchive(rows,now)
  const note = readLetter(archive,{memory:true})
  assert.match(note.lines.join(''),/你提到过「跑步」/)
  assert.deepEqual(note.sources.map(row=>row.id),['note-1','note-3'])
  assert.doesNotMatch(JSON.stringify(readLetter(archive,{memory:false})),/跑步/)
})
