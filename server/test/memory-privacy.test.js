import test from 'node:test'
import assert from 'node:assert/strict'
import {
  isPrivateMoment, pendingStories, memoryCandidates, lifeInsights, promisesFor, chooseMemory,
} from '../../dist/memory.js'

const today = new Date(2026,11,23,12)
const note = (days,content,extra={}) => ({
  id:'r'+days, mood:1, time:+new Date(2026,11,23-days,8),content, ...extra,
})

test('a private fragment in a longer entry prevents all automatic recall', () => {
  const regular = [2,4,5].map(age => note(age,'和小满一起去散步。'))
  for (const fragment of [
    '身份证号', '证件号 1234', '银行账号', '邮箱', '密码是苹果', '验证码１２３４', '我的隐私',
    '１５０－００００－９９９９','138 1010 2020', '１２３４５６', '一三八幺二三四五六七八',
    'abc@example.org', 'https://example.com', 'www.example.org', 'notes.example.net/path',
    '收件地址','中山南路 123 号', '南苑小区3号楼', '长安街九号', '123 Main Street',
    '不要再问我', '我不想聊', '请保密', '分手', '去医院复诊', 'private', 'my password',
  ]) {
    const privateEntry=note(1,'明天和小满一起散步。'+fragment)
    assert.equal(isPrivateMoment(privateEntry.content),true,fragment)
    assert.deepEqual(pendingStories([privateEntry],today),[],fragment)
    assert.deepEqual(memoryCandidates([...regular,privateEntry],today),[],fragment)
    assert.deepEqual(lifeInsights([...regular,privateEntry],today),[],fragment)
  }
  for (const text of ['今天跑了5公里。','和小满打了20分钟电话。','2026-12-23 一起散步。','晚上8点一起去看展。']) {
    assert.equal(isPrivateMoment(text),false,text)
  }
})

test('explicit everyday plans are followed up briefly, only after their intended date', () => {
  for (const [content,part] of [
    ['明天和妈妈一起吃饭。','和妈妈吃饭'], ['明天陪奶奶去逛公园','和奶奶逛公园'],
    ['明天给爸爸打个电话','给爸爸打个电话'], ['明天想去给妈妈买花','给妈妈买花'],
    ['明天看日落','看日落'], ['明天和朋友喝杯咖啡','喝杯咖啡'],
  ]) {
    const story=pendingStories([note(1,content)],today)[0]
    assert.ok(story?.question.includes(part),content)
    assert.ok(story.question.length<=23)
    assert.equal(story.kind,'pending')
    assert.equal(story.sources[0].content,content)
  }
  const weekend='周末约妈妈一起吃火锅。'
  assert.equal(pendingStories([note(1,weekend)],today).length,0)
  assert.equal(pendingStories([note(1,weekend)],new Date(2026,11,26)).length,1)
  assert.equal(pendingStories([note(2,'后天和妈妈一起吃饭。')],today).length,1)
  const tour=note(1,'明天约了阿陶去看展。她说会带来上次去青岛拍的胶片。')
  assert.equal(pendingStories([tour],today)[0].question,'你之前写过「明天约了阿陶去看展」。后来怎么样了？')
})

test('ignore casual mentions, stale plans, resolved stories, cancellations and opt-outs', () => {
  for (const line of [
    '和妈妈一起吃饭。','明天吃饭。','后天和妈妈一起吃饭。','上周末和妈妈一起吃饭。',
    '周末和妈妈一起吃饭了。','明天不想和妈妈吃饭。','明天不打算买花。',
    '本来明天约朋友喝咖啡。','明天要去看展，又临时改期了。','明天和妈妈吃饭，最后还是取消了。',
    '今天面试结束了。','我没打算面试。',
  ]) {
    assert.deepEqual(pendingStories([note(1,line)],today),[],line)
    assert.deepEqual(memoryCandidates([note(1,line)],today),[],line)
  }
  const text='明天和妈妈一起吃饭。'
  const plan=note(1,text)
  for (const later of ['我和妈妈吃完饭了。','和妈妈吃了顿饭。','计划取消了。','妈妈住院了。','我和妈妈吃饭的事别再问了。']) {
    assert.deepEqual(pendingStories([plan,note(0,later)],today),[],later)
  }
  assert.deepEqual(pendingStories([note(4,text)],today),[])
  assert.deepEqual(pendingStories([plan],today,new Set([plan.id])),[])
  for (const extra of [{locked:true},{openAt:1,seen:true},{example:true}]) {
    assert.deepEqual(pendingStories([{...plan,...extra}],today),[])
  }
  const exhibition = [note(2,'明天约了阿陶去看展。'),note(1,'和阿陶绝交了。')]
  assert.deepEqual(pendingStories(exhibition,today),[])
})

test('manual reminders for a private source expose just a neutral label and reference',()=>{
  const data=new Map()
  const settings=promisesFor({getItem:key=>data.get(key),setItem:(key,val)=>data.set(key,val)},'me')
  const row=note(1,'身份证密码是987654',{summary:'987654',media:[{name:'raw-private-image'}]})
  settings.change(row.id,1,new Date(row.time))
  const plan=settings.due([row],today)
  assert.equal(plan.kind,'appointment')
  assert.equal(plan.sources[0].id,row.id)
  assert.doesNotMatch(JSON.stringify(plan),/身份证|密码|987654|raw-private-image/)
  assert.doesNotMatch(JSON.stringify([...data.values()]),/身份证|密码|987654|raw-private-image/)
  assert.equal(settings.due([],today),null)
})

test('even stale candidate lists cannot submit private entries to an on-device model',async t=>{
  const clean={name:'跑步',sources:[note(2,'去河边跑步。')]}
  const blocked=[{name:'跑步',sources:[note(1,'跑步。隐私。')]},{name:'跑步',sources:[note(3,'跑步。',{openAt:1,seen:true})]}]
  const previous=globalThis.LanguageModel
  t.after(()=>{ if(previous) globalThis.LanguageModel=previous; else delete globalThis.LanguageModel })
  let calls=0, payload
  globalThis.LanguageModel={
    availability:async()=>'available',
    create:async()=>({prompt:async body=>{calls++;payload=JSON.parse(body);return '0'},destroy(){}}),
  }
  const signal=new AbortController().signal
  assert.equal(await chooseMemory(blocked,signal),null)
  assert.equal(calls,0)
  assert.equal(await chooseMemory([...blocked,clean],signal),clean)
  assert.equal(calls,1)
  assert.equal(payload.length,1)
  assert.equal(payload[0].entries[0].note,'去河边跑步。')
})
