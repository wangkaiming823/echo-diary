import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildThreads, recallContext } from '../../dist/threads.js'

const date = (day,hour=0) => +new Date(2026,11,day,hour)
const note = (id,content,day=23,extra={}) => ({id,content,time:date(day,9),openAt:0,...extra})
const index = (rows,options={}) => buildThreads(rows,{now:new Date(2027,2,1),...options})
const story = content => index([note('x',content)]).threads[0]

test('an interview is linked to its result, never rewriting the author’s words',()=>{
  const plan = note('a','明天去面试，最担心被问到为什么离职。',23)
  const wait = note('b','面试结束了，还在等通知。',24)
  const reply = note('c','今天终于收到了 offer！',28)
  const other = note('d','午饭后跟同事散了会儿步。',25)
  const pending = index([wait,plan]).threads[0]
  assert.equal(pending.status,'pending')
  assert.equal(pending.outcome,'')
  assert.equal(pending.due,date(25))
  const {threads} = index([wait,plan,reply,other])
  assert.equal(threads.length,2)
  const [entry] = threads
  assert.equal(entry.id,'a')
  assert.equal(entry.topic,'面试')
  assert.equal(entry.time,plan.time)
  assert.equal(entry.status,'resolved')
  assert.equal(entry.due,null)
  assert.equal(entry.worry,'最担心被问到为什么离职')
  assert.equal(entry.outcome,'今天终于收到了 offer')
  assert.ok(plan.content.includes(entry.text))
  assert.deepEqual(entry.sources,[plan,wait,reply])
  assert.equal(entry.sources[0],plan)
})

test('negative outcomes and cancellations are allowed, imaginary successes are not',()=>{
  const plan = note(1,'周五跟老板谈涨薪，万一没谈成怎么办，有点紧张。',23)
  for (const result of ['加薪没谈成','谈加薪的事取消了','老板同意给我涨薪了','老板答应了，工资涨了两千']) {
    const {threads} = index([plan,note(2,result,25)])
    assert.equal(threads.length,1,result)
    assert.equal(threads[0].status,'resolved',result)
    assert.ok(threads[0].outcome && result.includes(threads[0].outcome),result)
  }
  for (const text of [
    '我不再担心了','担心的事情解决了','希望通过了吧','还没通过','不知道面试通过了没','如果面试通过了就去庆祝',
    '面试并没有取消','面试结果还没出来','老板没有同意加薪','明天就能完成了','面试过了吗？',
  ]) {
    const [entry] = index([plan,note(2,text,25)],{links:{2:1}}).threads
    assert.equal(entry.outcome,'',text)
    assert.notEqual(entry.status,'resolved',text)
  }
})

test('scheduled plans follow local dates, Monday weeks, leap years and year boundaries',()=>{
  for (const [text,day] of [
    ['明天去面试',24],['后天要交稿',25],['明晚和小满去看电影',24],['今天约好后天和妈妈吃饭',25],
    ['三天后去爬山',26],['本周五部门汇报',25],['周五汇报',25],['周一汇报',28],['下周一汇报',28],
    ['下周日跑步',34],['下星期六有个考试',33],['下下周三面试',37],['下周末去看展',33],
    ['12月30号交稿',30],['1月2日要面试',33],['2027-01-02去参加比赛',33],['下个月5号见面',36],
    ['准备跟老板谈加薪',24],['打算学习英语',24],['准备跑步',24],
  ]) {
    const entry = story(text)
    assert.equal(entry.status,'pending',text)
    assert.equal(entry.due,date(day),text)
  }
  for (const [year,month,day,label] of [[2026,2,7,'后天'],[2026,9,31,'后天'],[2028,1,28,'明天']]) {
    const row = note('x',label+'要交稿',1,{time:+new Date(year,month,day,21)})
    const [entry] = buildThreads([row],{now:new Date(2030,0,1)}).threads
    assert.equal(entry.due,+new Date(year,month,day+(label==='明天'?1:2)))
  }
  for (const text of [
    '2月30日计划学习英语','明天不打算跑步','上周五汇报','本来明天要和朋友喝咖啡','明天吃饭',
    '明天不想和妈妈吃饭','不知道要不要周末去看展？','今天跑步','昨天刚参加完面试','明天要去看展，又临时改期了。'
  ]) assert.equal(story(text).due,null,text)
})

test('rescheduling resets the due date, a later update closes it',()=>{
  const plan = note('a','周五给部门汇报，有点紧张。',23)
  const change = note('b','周五的汇报推迟到下周二。',24)
  const cancelled = note('c','这次汇报取消了。',26)
  const [updated] = index([change,plan]).threads
  assert.equal(updated.id,'a')
  assert.equal(updated.due,date(29))
  assert.equal(updated.status,'pending')
  assert.equal(updated.outcome,'')
  const [done] = index([cancelled,plan,change]).threads
  assert.deepEqual(done.sources,[plan,change,cancelled])
  assert.equal(done.due,null)
  assert.equal(done.outcome,'这次汇报取消了')
  const [manual] = index([plan,note('b','改到下周二了',24)],{links:{b:'a'}}).threads
  assert.equal(manual.due,date(29))
  assert.equal(story('周五的汇报取消了，改到下周二。').due,date(29))
})

test('explicit continuations can cross years, but cannot reconstruct missing sources',()=>{
  const plan = note('a','想去海边住一个月。',1,{time:+new Date(2024,5,1)})
  const update = note('b','房子找好啦。',24)
  const end = note('c','昨天终于搬进来了。',33)
  const links = {b:'a',c:'b'}
  const [entry] = index([end,update,plan],{links}).threads
  assert.equal(entry.status,'continued')
  assert.deepEqual(entry.sources,[plan,update,end])
  assert.deepEqual(recallContext(index([end,update,plan],{links}),end),[update,plan])
  const filtered = index([end,update,plan],{links,hidden:['a']})
  assert.deepEqual(filtered.threads[0].sources,[update,end])
  assert.equal(filtered.threads[0].id,'b')
  assert.deepEqual(recallContext(filtered,update),[])
})

test('matching needs evidence, different actors and competing appointments are kept separate',()=>{
  const plan = note(1,'明天和小满吃饭。',23)
  const other = note(2,'和妈妈吃了顿饭。',24)
  const done = note(3,'跟小满吃完饭了。',25)
  const {threads} = index([done,other,plan])
  assert.equal(threads.length,2)
  assert.deepEqual(threads[0].sources,[plan,done])
  const first = note(4,'周五去A公司面试',22)
  const second = note(5,'周末去B公司面试',23)
  const reply = note(6,'面试通过了',28)
  assert.equal(index([first,second,reply]).threads.length,3)
  assert.equal(index([first,note(7,'B公司的面试没过',28)]).threads.length,2)
  const forced = index([first,second,reply],{links:{6:4}})
  assert.deepEqual(forced.threads[0].sources,[first,reply])
  assert.equal(index([first,reply],{links:{6:'missing'}}).threads.length,2)
  assert.equal(index([first,note(8,'今天跟张老师聊了面试的准备',23)]).threads.length,2)
})

test('person mentions are counted once per source, including everyday moments',()=>{
  const a = note('a','明天和阿陶一起看展，阿陶说要带相机。',23)
  const b = note('b','给妈妈打了个电话。',24)
  const c = note('c','和阿陶看了展。',25)
  const d = note('d','和王小明一起吃饭。',26)
  const e = note('e','下了小雨，小区里的小狗躲在小店，老板等了半个小时。',26)
  const {people} = index([c,b,a,b,d,e])
  assert.deepEqual(people[0],{name:'阿陶',count:2,sources:[a,c]})
  assert.deepEqual(people.map(item=>item.name).sort(),['阿陶','妈妈','王小明'].sort())
  assert.equal(story('明天给爸爸打个电话').topic,'给爸爸打电话')
  assert.equal(story('明天陪奶奶逛公园').topic,'和奶奶逛公园')
  assert.equal(story('明天和小满一起喝杯咖啡').topic,'和小满喝咖啡')
})

test('records and metadata remain local and intact, excluded content stays out',()=>{
  const secret = note(1,'明天要和小满一起跑步。她的电话是 135 1234 5678。')
  const protectedRows = [
    {openAt:1,seen:true},{locked:true},{openAt:date(31)},{deleted:true},{draft:true},{status:'draft'},
    {type:'capsule'},{saved:false},{example:true,personal:true},{time:NaN},{time:date(99)},{id:'hidden'},
  ].map((fields,i)=>Object.defineProperty(note(i+2,'',23,fields),'content',{get(){ throw Error('excluded content was read') }}))
  const rows = [secret,...protectedRows,note(88,'此刻的心情是难过。'),note(99,'  '),note(77,'😃')]
  assert.deepEqual(index(rows,{hidden:['hidden']}),{threads:[],people:[]})
  const plan = Object.freeze(note('p','明天跟小满去看展',23,{summary:'妈妈说要面试',themes:['交稿']}))
  const dismissed = index(Object.freeze([plan]),{dismissed:new Set(['p'])}).threads[0]
  assert.equal(dismissed.topic,'和小满看展')
  assert.equal(dismissed.due,null)
  assert.equal(dismissed.status,'noted')
  const loss = note('loss','和小满绝交了。',24)
  const {threads} = index([plan,loss])
  assert.equal(threads.length,1)
  assert.equal(threads[0].due,null)
  assert.deepEqual(threads[0].sources,[plan])
})

test('recall ranks actual subjects and explicit links and excludes future, same-time and stale sensitive rows',()=>{
  const person = note(1,'我和小满去看展',1,{time:+new Date(2023,1,1)})
  const related = note(2,'上周去面试了',21)
  const unrelated = note(3,'妈妈请我去看电影',22)
  const otherAccount = note(4,'我和小满说了面试安排',23,{account:'别人'})
  const current = note(5,'今天和小满聊起面试',25)
  const sameTime = note(6,'小满又给我写信了',25)
  const future = note(7,'和小满打了个电话',26)
  const archive = index([person,related,unrelated,otherAccount,current,sameTime,future])
  assert.deepEqual(recallContext(archive,current),[person,related])
  assert.deepEqual(recallContext(archive,note('q','小满最近怎么样了？',22)),[person])
  assert.deepEqual(recallContext(archive,current,1),[person])
  assert.deepEqual(recallContext(archive,current,0),[])
  assert.deepEqual(recallContext(archive,{...current,content:'跟小满去医院。'}),[])
  person.content = '小满的隐私'
  assert.deepEqual(recallContext(archive,current),[related])
  assert.deepEqual(recallContext(index([related,unrelated]),note('x','今天心情还不错',29)),[])
})

test('routine completions and progress respect the activity, local due date and actor',()=>{
  for (const [plan,result] of [
    ['准备明年一月二号交稿','今天稿子交出去了'],
    ['明天学英语，争取学完第一课','今天终于学完了英语的第一课'],
    ['明天一定要跑 5 公里','今天跑了 5 公里'],
    ['约了阿陶周五去看画展','和阿陶看了画展'],
    ['周五打算给妈妈打个电话','给妈妈打了个电话'],
  ]) {
    const first = note('p',plan)
    const second = note('q',result,plan.includes('明年')?33:25)
    const {threads} = index([first,second])
    assert.equal(threads.length,1,plan)
    assert.equal(threads[0].outcome,result,plan)
  }
  assert.equal(story('十二月二十五号要交稿').due,date(25))
  assert.equal(story('今天妈妈给我打了电话').topic,'打电话')
  assert.equal(story('和小满约好后天一起出门').due,date(25))
  const plan = note('p','明天面试，最担心被问离职原因。')
  const other = note('o','同事的面试过了，很替他高兴。',24)
  const update = note('u','我今天去面试，聊了半小时。',25)
  const answer = note('a','收到了拒信。',27)
  const archive = index([other,plan,update,answer])
  assert.equal(archive.threads.length,2)
  assert.deepEqual(archive.threads[0].sources,[plan,update,answer])
  assert.deepEqual(recallContext(archive,plan),[])
  assert.deepEqual(recallContext(archive,other),[])
})

test('recall keeps distinctive details without treating dates, shared feelings or common nouns as subjects',()=>{
  const a = note(1,'今天是我第一次学小提琴。',1)
  const b = note(2,'今天是我的生日，我很开心。',2)
  const c = note(3,'昨晚终于读完《小王子》。',3)
  const d = note(4,'阿陶给我发了一个小视频，小狐狸真的可爱。',4)
  const e = note(5,'学英语的第一天。',5)
  const archive = index([a,b,c,d,e])
  assert.deepEqual(archive.people.map(item=>item.name),['阿陶'])
  assert.deepEqual(recallContext(archive,note(9,'今天是周五，练了小提琴，很开心。')),[a])
  assert.deepEqual(recallContext(archive,note(9,'重读《小王子》。')),[c])
  assert.deepEqual(recallContext(archive,note(9,'明天要继续学法语。')),[])
})

test('a replaced duplicate and an explicit separation never resurrect a previous source',()=>{
  const original = note('a','明天面试。')
  const followUp = note('b','面试过了。',24)
  assert.deepEqual(index([original,{...original,locked:true}]).threads,[])
  assert.equal(index([original,followUp],{links:new Map([['b','']])}).threads.length,2)
  assert.equal(index([original,followUp],{links:new Map([['a','']])}).threads.length,2)
  assert.equal(index([original,followUp],{links:{a:'b',b:'b'}}).threads.length,2)
})

test('a worry or a concluded meeting cannot settle a pending decision',()=>{
  const plan = note('a','今天的工作结束了。明天面试。最担心被问到为什么离职。')
  const [open] = index([plan]).threads
  assert.equal(open.worry,'最担心被问到为什么离职')
  assert.equal(open.status,'pending')
  assert.equal(open.outcome,'')
  const interview = note('b','面试官没问到离职原因，还是得等结果。',24)
  const [next] = index([plan,interview]).threads
  assert.equal(next.status,'pending')
  assert.equal(next.due,date(25))
  assert.equal(next.outcome,'')
  const followup = note('c','还在等通知。',25)
  const [waiting] = index([plan,interview,followup],{links:{c:'a'}}).threads
  assert.equal(waiting.due,date(26))
  assert.equal(story('还在等通知。').due,null)
  assert.equal(story('上周五去面试，还在等结果。').due,date(24))
  assert.equal(story('周五的汇报没有取消').due,date(25))
  assert.equal(story('明天想去看展，但担心临时取消。').due,date(24))
  const future = note('d','明年一月二日去面试。',20)
  assert.equal(index([future,note('e','上次的面试没过。',22)]).threads.length,2)
})

test('recurring interests span real dates and keep stories separate, without using metadata',async()=>{
  const {recurringTopics}=await import('../../dist/threads.js')
  const a=note('early','重读《西行漫记》，坐上地铁就没抬过头。',-450)
  const b=note('recent','今天搬家时，把《西行漫记》放在了手边。',-16)
  const c=note('art','第一节钢琴课。',2)
  const d=note('later','钢琴现在放在朝南的阳台旁边。',19)
  const e=note('t','约好周天去陶艺教室。',18)
  const result=index([a,b,c,d,e,note('again','陶艺教室今天关门。',18),
    note('no','陶艺手记。',9,{sealed:true}),note('x','画了一棵树。',17,{summary:'《西行漫记》 钢琴'})])
  const original=JSON.stringify(result)
  const topics=recurringTopics(result.threads)
  assert.deepEqual(topics.map(t=>t.name),['钢琴','《西行漫记》'])
  assert.deepEqual(topics[1].sources,[a,b])
  assert.equal(topics[0].days,2)
  assert.deepEqual(recallContext(result,d),[c])
  assert.equal(JSON.stringify(result),original)
  assert.deepEqual(recurringTopics([{id:'t',sources:[a,b]}]),[])
})
