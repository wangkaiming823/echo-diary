import test from 'node:test'
import assert from 'node:assert/strict'
import {buildThreads} from '../../dist/threads.js'
import {reviewContext, reviewWindow} from '../../dist/life-review.js'

const now = new Date(2026,0,4,12)
const row = (id,time,content,extra) => ({
  id, time:+time, content, personal:true, mood:1, account:'测试', ...extra,
})
const note = (id,days,content,extra) =>
  row(id, new Date(2026,0,4-days,10), content, extra)

test('review windows count local dates, including today only up to the current instant', () => {
  const index = buildThreads([
    note('old',30,'雪落了很久。'),
    note('month',29,'去海边听了一会儿浪声。'),
    note('outside',7,'今天喝了可可。'),
    row('week',new Date(2025,11,29),'醒来下雪了。'),
    note('earlier',0,'一碗热面。'),
    row('now',now,'回家路上看见了小猫。'),
    row('future', +now + 1,'尚未发生。'),
  ],{now:new Date(+now+2)})
  const week = reviewWindow(index,'7',now)
  assert.deepEqual(week.threads.map(t => t.id), ['now','earlier','week'])
  assert.equal(week.days, 2)
  assert.equal(reviewWindow(index,'30',now).total,5)
  assert.equal(reviewWindow(index,'all',now).total,6)
})

test('rolling year handles February 29 and the year after it', () => {
  for (const [end,year] of [[new Date(2024,1,29),2023],[new Date(2025,1,28),2024]]) {
    const index = buildThreads([
      row('out',new Date(year,1,28,23,59),'独自去了公园。'),
      row('in',new Date(year,1,29),'下午读完了一本书。'),
    ],{now:end})
    assert.deepEqual(reviewWindow(index,'year',end).threads.map(t => t.id), ['in'])
  }
})

test('review preserves actual source rows and a negative or cancelled outcome', () => {
  const first = note('a',5,'明天要面试，担心说不清上个项目。')
  const middle = note('b',4,'聊完了，现在等消息。')
  const last = note('c',1,'面试没通过。我和小满约了去吃饭。')
  const index = buildThreads([last,first,middle],{now,links:{b:'a',c:'a'}})
  const {threads, total} = reviewWindow(index,'7',now)
  assert.equal(total, 3)
  assert.equal(threads.length, 1)
  const [t] = threads
  assert.equal(t.sources[0], first)
  assert.equal(t.sources[1], middle)
  assert.equal(t.sources.at(-1), last)
  assert.ok(first.content.includes(t.text))
  assert.match(t.worry,/担心/)
  assert.match(t.outcome,/没通过/)
  assert.ok(last.content.includes(t.outcome))
})

test('a cut-off story never carries an earlier quote, topic, person or due date into AI', () => {
  const past = note('outside',15,'担心明天和阿宁去看展会下雨。')
  const recent = note('within',4,'和妈妈在海边走了一会儿。')
  const index = buildThreads([past,recent],{now,links:{within:'outside'}})
  const all = reviewWindow(index,'all',now)
  const current = reviewWindow(index,'7',now)
  assert.equal(all.threads[0].sources.length, 2)
  assert.deepEqual(current.people.map(p => p.name), ['妈妈'])
  assert.deepEqual(current.threads[0].sources, [recent])
  assert.equal(current.threads[0].id, 'within')
  assert.equal(current.threads[0].status,'noted')
  assert.equal(current.threads[0].due,null)
  assert.doesNotMatch(JSON.stringify(reviewContext(current.threads)),/outside|担心|阿宁|看展|下雨/)
  assert.equal(index.threads[0].sources[0], past)
})

test('unavailable, sensitive or fictional sources never reach the count, people or model', () => {
  const sample = '小东说周末有空一起玩。'
  const restricted = [
    {example:true, personal:false},{openAt:+now-1,seen:true},{sealed:true},
    {locked:true},{draft:true},{hidden:true},{private:true},{deleted:true},
    {content:'此刻的心情是平静。'},{content:'小东的事情不要记录。'},
  ].map((extra,i) => note(i,2,sample,extra))
  const index = buildThreads([...restricted,note('ignored',2,sample)],{now,hidden:['ignored']})
  const window = reviewWindow(index,'30',now)
  assert.deepEqual(window,{threads:[],people:[],total:0,days:0})
  assert.deepEqual(reviewContext(window.threads),[])
})

test('review model data omits author, past AI replies, attachments and unrelated metadata', () => {
  const item = note('a',2,'妈妈陪我读书。',{
    response:'旧回复', reply:'更早的回复', media:[{name:'文件名'}], summary:'以前的摘要',
  })
  const {threads} = reviewWindow(buildThreads([item],{now}),'7',now)
  threads[0].extra = '额外字段'
  const context = reviewContext(threads)
  assert.doesNotMatch(JSON.stringify(context), /旧回复|更早的回复|文件名|以前的摘要|测试|额外字段/)
  assert.deepEqual(context[0].sources,[{id:'a',time:item.time,content:item.content,mood:1}])
  context[0].sources[0].content = '已修改'
  context[0].people.pop()
  assert.equal(item.content,'妈妈陪我读书。')
  assert.deepEqual(threads[0].people,['妈妈'])
})

test('a comparison highlights what actually happened to the feared question',()=>{
  const first=note('a',6,'明天要去面试。小南陪我做了自我介绍练习，最担心被问到为什么离职。')
  const compare=part=>{
    const last=note('b',4,'面试结束了。'+part+'，出门看见小南在等。')
    return reviewWindow(buildThreads([first,last],{now,links:{b:'a'}}),'7',now).threads[0]
  }
  assert.equal(compare('最怕的那个问题居然没被问到').outcome,'最怕的那个问题居然没被问到')
  assert.equal(compare('要是最怕的那个问题没被问到就好了').outcome,'面试结束了')
})
