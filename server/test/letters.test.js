import test from 'node:test'
import assert from 'node:assert/strict'
import { letterArchive, readLetter, mountLetters } from '../../dist/letters.js'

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
  assert.match(weekly.range,/2026.*2027/)
  const older = readLetter(archive,{month:archive.months[1]})
  assert.equal(older.monthly,true)
  assert.equal(older.range,'2026 年 12 月')
  assert.deepEqual(older.sources.map(r=>r.id),['note--3','note--2'])
  assert.equal(readLetter(archive,{month:archive.months[0]}).count,1)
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
  const sample=entry(2,{example:true,account:'访客',content:'老板问加不加脆皮，我没听懂，跟着前面的人点了头。走到车站才咬第一口，差点回去再买一个。'})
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

test('weekly and monthly navigation skips gaps, with no duplication on boundaries', () => {
  const archive = letterArchive([
    entry(-51), entry(-48), entry(-9), entry(-3),
    entry(-2), entry(4), entry(4,{time:+new Date(2027,0,4,14)}),
  ],now)
  assert.equal(archive.weeks.length,3)
  assert.deepEqual(archive.weeks.map(week => readLetter(archive,{week}).count),[2,2,2])
  assert.deepEqual(archive.months.map(month => readLetter(archive,{month}).count),[1,3,2])
  const old = readLetter(archive,{week:archive.weeks[1]})
  assert.equal(old.monthly,false)
  assert.match(old.range,/2026/)
  assert.deepEqual(old.sources.map(r => r.id),['note--9','note--3'])
  assert.deepEqual(readLetter(archive,{week:Infinity}),readLetter(archive))
  assert.deepEqual(archive.entries.map(row=>row.id),['note--51','note--48','note--9','note--3','note--2','note-4'])
})

test('local date boundaries handle daylight saving changes and leap days', () => {
  for (const end of [new Date(2027,2,15,12), new Date(2027,10,9,12),new Date(2028,2,3,12)]) {
    const firstDay = new Date(end.getFullYear(),end.getMonth(),end.getDate()-6)
    const archive = letterArchive([
      entry(1,{time:+firstDay-1}),entry(2,{time:+firstDay}),
      entry(3,{time:+end}),entry(4,{time:+end+1}),
    ],end)
    assert.deepEqual(readLetter(archive).sources.map(r=>r.id),['note-2','note-3'])
    assert.deepEqual(readLetter(archive,{week:archive.weeks[1]}).sources.map(r=>r.id),['note-1'])
  }
})

test('repeated mood taps and same-day records get meaningful copy and distinct times', () => {
  const stamp = '此刻的心情是开心。'
  const archive = letterArchive([
    entry(2,{content:stamp}),entry(3,{content:stamp,time:+new Date(2027,0,2,12,51)}),
  ],now)
  const letter = readLetter(archive,{memory:true})
  assert.equal(letter.quote,'')
  assert.match(letter.lines.join(''),/每一枚印章都是「开心」/)
  assert.doesNotMatch(JSON.stringify(letter),/此刻的心情是/)
  assert.notEqual(letter.sources[0].date,letter.sources[1].date)
  assert.match(letter.sources[1].date,/12:51/)
  assert.doesNotMatch(letter.prompt,/开心/)
})

test('a short story can come from inside the period and links back to both originals', () => {
  const rows = [
    entry(1,{content:'给家里打了一个很长的电话。'}),
    entry(2,{content:'下班路上散步去了。'}),
    entry(3,{content:'今天陪奶奶散步。'}),
    entry(4,{content:'此刻的心情是疲惫。',mood:5}),
  ]
  const archive = letterArchive(rows,now)
  const letter = readLetter(archive,{memory:true})
  assert.equal(letter.quote,rows[2].content)
  assert.match(letter.lines.join(''),/你提到过「散步」/)
  assert.deepEqual(letter.sources.map(row=>row.id),['note-2','note-3'])
  assert.doesNotMatch(letter.prompt,/奶奶|散步/)
  assert.doesNotMatch(JSON.stringify(readLetter(archive,{memory:false})),/奶奶|散步|电话/)
  assert.equal(letter.mood,rows[2].mood)
})

test('private text, invalid metadata and all capsules stay out of past letters', () => {
  const archive = letterArchive([
    entry(-50,{content:'散步回来，验证码 123456。'}),
    entry(-51,{content:'散步。后面的事别再提。'}),
    entry(-52,{content:'散步回来去见家人。',openAt:now-10,seen:true}),
    entry(-53,{content:'散步的时候。',locked:true}),
    entry(-54,{content:'散步。',mood:15}),
  ],now)
  assert.equal(archive.entries.length,2)
  const letter = readLetter(archive,{memory:true,month:archive.months[1]})
  assert.equal(letter.count,2)
  assert.doesNotMatch(JSON.stringify(letter),/散步|验证码|家人|别再提/)
  assert.equal(readLetter(archive).count,0)
  assert.ok(readLetter(archive).prompt)
})

test('same-day mentions are not called a recurring activity and sample text stays out of replies',()=>{
  const archive=letterArchive([
    entry(1,{content:'楼下开了一间书店。',example:true}),
    entry(1,{id:'again',content:'在书店买了小说。',time:+new Date(2027,0,1,20),example:true}),
  ],now)
  const letter=readLetter(archive,{memory:true})
  assert.doesNotMatch(letter.lines.join(''),/提到过/)
  assert.doesNotMatch(letter.prompt,/书店|小说/)
  assert.equal(letter.quote,'在书店买了小说。')
  assert.equal(archive.sample,true)
})

test('real media-only notes suppress all examples, including in older months',()=>{
  const archive=letterArchive([
    entry(-41,{example:true}),entry(3,{content:'',media:[{type:'image/jpeg'}]}),
  ],now)
  assert.equal(archive.sample,false)
  assert.equal(archive.months.length,1)
  assert.equal(archive.weeks.length,1)
  assert.equal(readLetter(archive,{memory:true}).quote,'')
})

function letterView(t) {
  t.mock.timers.enable({apis:['Date'], now:+now})
  class Element {
    children = []
    dataset = {}
    get childElementCount() { return this.children.length }
    append(...items) { this.children.push(...items) }
    replaceChildren(...items) { this.children = items }
    setAttribute(name,value) { this[name] = value }
    find(predicate) {
      if (predicate(this)) return this
      for (const child of this.children) {
        const item = child.find(predicate)
        if (item) return item
      }
    }
  }
  const root = new Element()
  globalThis.document = {createElement:() => new Element()}
  t.after(() => { delete globalThis.document })
  return {
    render: options => mountLetters(root,options),
    cls: name => root.find(node => node.className === name),
    label: text => root.find(node => node.textContent === text),
  }
}

test('first open skips an empty week and month, allows returning to today and keeps replies separate', t => {
  const {render,cls,label} = letterView(t)
  const rows = [
    entry(-3,{time:+new Date(2026,11,28,13)}), // exactly seven days ago
    entry(-43), entry(4,{example:true}), entry(3,{openAt:+now,seen:true}), entry(4,{locked:true}),
  ]
  const onWriteToday = t.mock.fn(), onReply = t.mock.fn(), onDetail = t.mock.fn()
  const options = {rows, onWriteToday, onReply, onDetail}
  render(options)
  assert.equal(cls('lt-range').children[1].textContent,'2026.12.22 — 2026.12.28')
  cls('lt-reply').onclick()
  assert.equal(onReply.mock.calls[0].arguments[1],'week/2026-12-22')
  assert.doesNotMatch(onReply.mock.calls[0].arguments[0],/公园/)
  cls('lt-write').onclick()
  assert.equal(onWriteToday.mock.callCount(),1)
  assert.equal(onReply.mock.callCount(),1)
  label('回到近 7 天').onclick()
  assert.ok(!cls('lt-reply') && !cls('lt-current') && cls('lt-write'))
  label('每月来信').onclick()
  assert.equal(cls('lt-range').children[1].textContent,'2026 年 12 月')
  cls('lt-reply').onclick()
  assert.equal(onReply.mock.calls[1].arguments[1],'month/2026-12')
  cls('lt-range').children[0].onclick()
  cls('lt-sources').children[1].onclick()
  const [source,period] = onDetail.mock.calls[0].arguments
  assert.equal(source.id,'note--43')
  render({...options,period})
  cls('lt-reply').onclick()
  assert.equal(onReply.mock.calls[2].arguments[1],'month/2026-11')
  label('回到本月').onclick()
  assert.ok(!cls('lt-reply') && !cls('lt-current') && cls('lt-write'))
})

test('weekly and monthly defaults are independent and the walkthrough never offers a write action', t => {
  const {render,cls,label} = letterView(t)
  const rows = [entry(0),entry(-32)]
  render({rows,onReply:()=>{},onWriteToday:()=>{}})
  assert.ok(cls('lt-reply') && !cls('lt-current') && !cls('lt-write'))
  label('每月来信').onclick()
  assert.ok(cls('lt-reply') && cls('lt-current') && cls('lt-write'))
  render({rows,monthly:true,onDetail:()=>{}})
  assert.ok(cls('lt-sources') && !cls('lt-actions'))
  label('回到本月').onclick()
  assert.ok(!cls('lt-actions'))
  render({rows:[],onReply:()=>{}})
  assert.ok(!cls('lt-actions'))
  render({rows:[],onWriteToday:()=>{}})
  assert.ok(cls('lt-write') && !cls('lt-reply'))
})

test('reply identifiers use a local calendar date even when UTC is the previous day',()=>{
  const archive=letterArchive([entry(4)],now)
  assert.equal(readLetter(archive).replyKey,'week/2026-12-29')
  assert.equal(readLetter(archive,{month:archive.months[0]}).replyKey,'month/2027-01')
})

test('an entire diary stays out of excerpts if any fragment is private, including older periods',()=>{
  const rows = ['保 密，别再提了。','妈妈住院了。','一路问到雪松路23号。','电话 １３８ １２３４ ５６７８。']
    .map((suffix,i)=>entry(-6-i,{content:'第一次在河边散步。'+suffix}))
  const archive=letterArchive(rows,now)
  const old=readLetter(archive,{month:archive.months[1],memory:true})
  assert.equal(old.count,4)
  assert.equal(old.quote,'')
  assert.doesNotMatch(JSON.stringify(old),/散步|妈妈|雪松|１２３|保 密/)
})
