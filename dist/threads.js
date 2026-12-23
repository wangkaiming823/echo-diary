import { isPrivateMoment } from './memory.js'
import { inJournal, isGuestExample } from './storage.js'
import { localTitle } from './enrichment.js'

// Rebuild from the current account's saved rows. No secondary copy of a diary
// persists after an edit, deletion, change of account or a request to forget.
const quickStamp = /^(?:此刻的心情是)?(?:平静|开心|期待|难过|紧张|疲惫)[。！!]?$/u
function saved(row, cutoff) {
  return row && row.id != null && row.id !== '' && Number.isFinite(row.time) && Math.abs(row.time)<=8640000000000000 && row.time <= cutoff &&
    !row.openAt && !row.sealed && !row.capsule && !row.locked && !row.example && !row.deleted &&
    !row.draft && !row.isDraft && !row.hidden && !row.private && row.saved !== false &&
    !['draft','capsule','deleted'].includes(row.type) && row.status !== 'draft' &&
    inJournal(row) && !isGuestExample(row) && typeof row.content === 'string' &&
    /[\p{L}\p{N}]/u.test(row.content) && !quickStamp.test(row.content.trim())
}

const kin = /爸爸|妈妈|爸妈|奶奶|爷爷|外婆|外公|姥姥|姥爷|姐姐|哥哥|妹妹|弟弟|闺蜜|[赵钱孙李周吴郑王冯陈杨张刘黄林徐郭何苏许陆顾朱胡马罗高](?:老师|教练)/gu
const notNames = new Set(('小心 小时 小事 小路 小区 小店 小组 小说 小雨 小学 小狗 小猫 小鸟 小孩 小吃 小巷 小睡 小笼 小姐 小伙 小小 小屋 小岛 小票 小花 小提 小朋 小菜 小酒 小镇 小车 小确 小目 小草 小风 小摊 小惊 小结 小块 小会 小步 小半 小声 小道 小钱 小视 小测 老板 老师 老家 老公 老婆 老人 老了 老是 老同 老朋 老街 老歌 老早 老实 老去 老想 老觉 老大 老房 老城 老样 老天 老妈 老爸 阿姨 阿拉').split(' '))
const personBefore = /(?:和|跟|陪|给|见到|遇到|想到|记得|想起|约|朋友|同事|想念|联系|找|问|为|叫)了?$/u
const personAfter = /^(?:跟我|和我|发|给|打|说|约|带|陪|请|想|要|送|去|回来|来找|认识|在|的电话|的面试|帮|一直|还是|还好|又|今天|明天|最近|怎么样|准备|住院|去世|病|过世|拉黑|绝交)/u
// Learn a nickname only from explicit introductions in visible entries.
// Rebuild the small vocabulary in chronological order on every revision.
// No separate directory of people's names is persisted.
const introduction=/(?:朋友|室友|同事|同学|发小|女儿|儿子|表姐|表哥|外甥|侄女|小伙伴|邻居|搭档|队友|她|他)(?:的名字|的小名|名字|小名)?(?:是叫|就叫|叫做|叫|名叫|名字是|小名是)[「“]?([\u4e00-\u9fff]{2,4}|[A-Za-z]{2,17})(?=[”」。，、！\s]|$)/gu
const relationship=/(?:^|[，。！\s「“])([\u4e00-\u9fff]{2,4}|[A-Za-z]{2,17})[」”]?(?:是我|是我的|是我们家的)(?:最好的|最亲的|高中|大学|小学|新来的|多年|新的|现在的)?(?:好朋友|闺蜜|朋友|女儿|儿子|同事|同桌|室友|搭档|邻居|发小|同学|队友|家人)/gu
function namesIn(text,known) {
  text = text.replace(/《[^》\n]{1,64}》|小红书|小周末|小长假|小插曲|小云朵/gu,' ')
  const names = new Set(text.match(kin) || [])
  for (const pattern of [introduction,relationship]) for(const [,name] of text.matchAll(pattern)){
    if(!notNames.has(name)&&!/^我|^他|^她|^(?:什么|大家|一个|这个|今天|明天|昨天|一起|回来|一起去|出去玩|吃饭|别去|那个|也是|其实|昨天|名字|周[一二三四五六日天])$|[去来要想看吃办]了?$/.test(name))names.add(name)
  }
  if(known) for(const name of known){
    if(!text.includes(name)) continue
    // Chinese is not space-delimited. Latin nicknames need word boundaries.
    if (/^[A-Za-z]+$/.test(name)&&!text.match(/[A-Za-z]+/gu)?.includes(name))continue
    names.add(name)
  }
  for (const match of text.matchAll(/[小阿老][\u4e00-\u9fff]/gu)) {
    const name = match[0]
    if (notNames.has(name)) continue
    if (/^阿|^[小老][赵钱孙李周吴郑王冯陈杨张刘黄林徐郭何苏许陆顾朱胡马罗高]$/u.test(name) ||
        personBefore.test(text.slice(Math.max(0,match.index-6),match.index)) || personAfter.test(text.slice(match.index+2,match.index+8))) names.add(name)
  }
  for (const [,name] of text.matchAll(/(?:^|[，。！？\s]|我和|我跟|见到|约了|朋友|同事|和|跟|陪|给|约)([赵钱孙李周吴郑王冯陈杨张刘黄林徐郭何苏许陆顾朱胡马罗高][\u4e00-\u9fff]{1,2}?|[A-Z][a-z]{2,15})(?=一起|跟我|和我|发来|给我|打来|说|约我|带我|陪我|去了?|吃|聊|在|打|看|来|见|又|约|[，。]|$)/gu)) {
    if (/^(?:周[一二三四五六日天末]|马拉松|高兴)/u.test(name)) continue
    if (name.length===3) names.delete(name.slice(1))
    names.add(name)
  }
  return [...names]
}

// A topic is a retrieval key, never a claim about what happened.
const events = [
  ['谈加薪',/加薪|涨薪|调薪|涨工资|加工资|提薪|谈薪|工资涨了|薪资调整|谈(?:谈)?工资|老板.{0,12}涨了?[一二三四五六七八九十百千万\d]/],
  ['面试',/面试|初面|一面(?:完|过|没)|二面|复试|终面|面完|面过了|(?:拿到|收到|拿下)了?\s*(?:offer|拒信)|被录用|问(?:到|了)?(?:我)?(?:为什么离职|离职原因)/i],
  ['上台',/上台|上了台|台下.{0,7}接住|(?:唱错|忘词|唱完|谢幕)了/],
  ['汇报',/汇报|述职|路演|提案/],
  ['交稿',/交稿|截稿|投稿|稿子|交(?:了|完|上|过)(?:初|终)?稿|初稿|终稿/],
  ['离职',/离职|辞职|辞呈/],
  ['跑步',/跑步|夜跑|晨跑|跑(?:了|完|到|出|个)?\s*(?:半马|全马|马拉松|步|[零一二两三四五六七八九十百\d.]+\s*(?:公里|千米|圈|km))|马拉松/i],
  ['学习',/学习|自习|上课|听课|复习|网课|背.{0,8}单词|学(?:完|会|了|英语|日语|法语|编程)/],
  ['看展',/看(?:了|完|过)?(?:个|场)?(?:画|摄影|艺术)?展|逛(?:了|完)?展/],
  ['看电影',/看(?:了|完|过)?(?:一)?(?:部|场)?电影/],
  ['吃饭',/吃(?:了|完|过|上)?(?:一?顿)?(?:饭|[早午晚]饭|[早午晚]餐|火锅|烤肉|夜宵)|约饭|聚餐/],
  ['喝咖啡',/喝(?:了|完|过)?(?:一?杯)?咖啡/],
  ['打电话',/(?:打|通)(?:了|完|过)?(?:个|一通)?电话|通完话/],
  ['买花',/买(?:了|到|完)?(?:一?束)?花/],
  ['见面',/见面|见了面|见到(?:了)?|碰面/],
]
for (const topic of '答辩 考试 考研 比赛 签约 面谈 入职 申请 搬家 出差 旅行 聚会 开会 交作业 学车 练琴 读书 看书 游泳 运动 爬山 散步 健身 骑行 攀岩 露营 羽毛球 画画 排练 演出 烘焙 做饭 拍照 遛狗 看日落 看日出 逛街 逛公园 逛书店 逛市集 书法 陶艺'.split(' ')) {
  events.push([topic,new RegExp(topic,'u')])
}
events.push(['约定',/约定|约好|说好了|有约/])
const ordinary = /^(吃饭|喝咖啡|打电话|买花|见面|看展|看电影|看日[出落]|逛.+|聚会|散步|做饭|约定)$/
const recurring = /^(跑步|学习|运动|游泳|读书|看书|健身|遛狗|骑行|爬山|练琴|羽毛球|开会)$/
const company = /(?:[a-zA-Z0-9]{1,16}|甲|乙|丙|丁|腾讯|字节|百度|美团|谷歌|微软|阿里)(?:公司|厂|集团)|腾讯|字节跳动|美团|微软|阿里巴巴/iu
const lesson = /英语|日语|法语|德语|韩语|西班牙语|编程|数学|物理|钢琴|吉他|python|java(?:script)?|rust/iu

function calendarDay(time) {
  const date = new Date(time)
  return Date.UTC(date.getFullYear(),date.getMonth(),date.getDate())/86400000
}
function chineseNumber(word) {
  const digit = value => '〇一二三四五六七八九'.indexOf(value.replace('两','二'))
  const [tens,units] = word.split('十')
  return units===undefined ? digit(tens) : (digit(tens)||1)*10+digit(units)
}
// All calendar arithmetic uses the writer's local dates, including gaps and
// folds at daylight-saving transitions. Return NaN for an invalid explicit date.
function planDate(text, time) {
  text = text.replace(/[一二两三四五六七八九十]{1,3}(?=月|日|号|天(?:以)?后)/gu,chineseNumber)
  const date = new Date(time)
  const y = date.getFullYear(), m = date.getMonth(), d = date.getDate()
  const shift = n => +new Date(y,m,d+n)
  const target = text.match(/(?:(\d{4})[年/-])?(\d{1,2})[月/-](\d{1,2})(?!\d|\s*天)(?:日|号)?/u)
  const monthDay = text.match(/(下个?月|本月|这个月)?(\d{1,2})[号日]/u)
  if (target || monthDay) {
    const day = Number(target?.[3] || monthDay[2])
    const month = target ? Number(target[2])-1 : m+Number(monthDay[1]?.startsWith('下') || false)
    const year = target?.[1] ? Number(target[1]) : y + Number(/明年/.test(text) || Boolean(target && month<m))
    const result = new Date(year,month,day)
    if (month<0 || target && month>11 || result.getDate()!==day || result<shift(0)) return NaN
    return +result
  }
  const distance = text.match(/还有(\d{1,3}|[一二两三四五六七八九十]{1,3})天|(\d{1,3})天以?后/u)
  if (distance) {
    const count = distance[1] || distance[2]
    return shift(/\d/.test(count) ? Number(count) : chineseNumber(count))
  }
  const relative = text.match(/大后天|后天|后早|后晚|明天|明早|明晚|明日|明儿/u)
  if (relative) return shift(relative[0]==='大后天' ? 3 : relative[0].startsWith('后') ? 2 : 1)
  const weekday = (date.getDay()+6)%7
  const week = text.match(/(下下|下|本|这)?(?:个)?(?:周|星期|礼拜)([一二三四五六日天末1-7])/u)
  if (week) {
    const index = Number(week[2])-1
    const to = Number.isFinite(index) ? index : '一二三四五六日'.indexOf(week[2].replace('末','六').replace('天','日'))
    if (week[1]==='下' || week[1]==='下下') return shift(7*week[1].length+to-weekday)
    if (week[1] && to<weekday) return NaN
    return shift((to-weekday+7)%7)
  }
  if (/下个?(?:周|星期|礼拜)/.test(text)) return shift(7-weekday)
  if (/下个?月底/.test(text)) return +new Date(y,m+2,0)
  if (/下个?月/.test(text)) return +new Date(y,m+1,1)
  if (/月底/.test(text)) return +new Date(y,m+1,0)
  if (/今(?:晚|天|日)(?:要|得|打算|准备|计划)/.test(text)) return shift(0)
  return null
}

const intention = /准备|打算|计划|报名|预约|约了|约好|定在|定了|安排在|要去|将要|快要|想去|答应|说好/u
const uncertain = /如果|要是|担心|害怕|最怕|怕被|也许|万一|希望|可能|会不会|应该|不知道|不确定|估计|以为|能不能|梦见|假如|要不要|或许|还没|还在等|尚未|[？?]/u
const refused = /打消|不再|不去|不打算|不准备|没打算|不想|不约|不吃|不会去|没法|没空|不用|不可能|不能去|取消|放弃|作罢|泡汤|没去|算了/u
const past = /昨天|昨日|去年|之前|原本|本来|上次|上周|上个周|上个月|前天|当初|曾经/u
const worried = /担心|紧张|害怕|最怕|怕被|有点怕|发愁|忐忑|焦虑|不安|心慌|没底|怕自己/u
const calm = /不(?:再|怎么|那么|太|用)?(?:担心|紧张|害怕|怕|焦虑)|没什么好担心|担心.{0,5}(?:解决|多余|消失|放下|过去|没必要)|紧张感消失/u
const changing = /改期|改到|改在|改成|延期|延后|推迟|提前到|挪到|换到/u
const waiting = /(?:等|等着|等待)(?:面试|考试|最终|最后)?(?:结果|通知|消息|答复|回复)|(?:结果|通知|消息)(?:还|仍)?没(?:出|来|到)|还没出结果/u
const cancelled = /取消(?:了)?|不去了|没去成|放弃了|作罢|泡汤|没去(?:面试|考试|见面)|不参加了/u
// Completion of a step (e.g. the meeting ended) isn't a decision. A
// subsequent "still waiting" keeps the story open until a real result arrives.
const decision = [
  /(?:通过|录用|落选|被刷|被拒|被拒绝|失败|成功|同意|答应|拒绝|谈成|谈妥|回绝)了|未通过|没(?:能|有)?(?:过|通过|录用|被录用|谈成|成功|考上|去成)/u,
  /(?:面试|答辩|考试|汇报|复试|终面|二面|演出|比赛)(?:总算|终于|已经)?(?:过了|通过(?!率)|没过)|(?:拿到|收到|拿下)了?\s*(?:offer|拒信)/iu,
  /(?:老板|领导)(?:终于|还是)?(?:同意|拒绝|答应|说不行)|(?:工资|薪水)?涨了(?:工资|[一二三四五六七八九十百千万\d])|加薪了/u,
]
const completed = [
  /(?:唱错|忘词|唱完|谢幕)了|上了台/u,
  /没(?:有)?(?:被问|问到|问(?:我)?(?:离职|为什么))|问(?:到|了)(?:我)?(?:为什么离职|离职原因)/u,
  /(?:完成|结束|搞定|做完|写完|学完|考完|面完|讲完|跑完|爬完|游完|说完|聊完|见到|见面|通话)了|告一段落/u,
  /(?:面试|答辩|考试|汇报|复试|终面|二面|演出|比赛)(?:总算|终于|已经)?(?:完了|完毕|顺利结束|结束了)/u,
  /交了稿|交完稿|稿子.{0,8}(?:交了|交出去|交上了|交给了|发出去了)|(?:交上去|交掉|交齐|交完|提交)了/u,
  /跑(?:完|了)\s*(?:半马|全马|马拉松|步|[零一二两三四五六七八九十百\d.]+\s*(?:公里|千米|圈|km))|背完.{0,8}单词/iu,
  /吃(?:完|了|上)(?:一?顿)?(?:饭|[早午晚]饭|火锅)|喝(?:了|完)(?:一?杯)?咖啡|(?:打|通)(?:了|完)(?:个|一通)?电话|见了面/u,
  /看(?:了|完)(?:个|一?场|一?部)?(?:(?:画|艺术|摄影)?展|电影|日落|日出)|买(?:了|到)(?:一?束)?花|逛(?:了|完)(?:公园|书店|街|市集)/u,
]
const progress = /后来|这次|那场|关于|进展|今天去|刚刚|终于|还是|结果|通知|反馈|已经|还在|问了|参加了|面完|面试完|汇报完|提了|谈了|果然|没想到/u
const negated = /(?:没|没有|并未|不是|暂不|不|不能|不会|不想|差点就?)(?:取消|放弃|完成|结束|通过了|同意|答应|解决|改期|推迟)/u
function resultOf(clauses,key,wait,main) {
  let action = '', result = ''
  for (const clause of clauses) {
    if (uncertain.test(clause) || calm.test(clause) || changing.test(clause) || negated.test(clause) ||
        (clause!==main && past.test(clause)) ||
        /(?:明天|后天|下周).{0,8}(?:就|才|会|要)/u.test(clause)) continue
    const other = events.find(([,pattern])=>pattern.test(clause))
    if (other && other[0]!==key) continue
    if (cancelled.test(clause) || decision.some(pattern=>pattern.test(clause))) result = clause
    else if (completed.some(pattern=>pattern.test(clause))) action = clause
  }
  return result || (wait ? '' : action)
}

const quote = value => value && value.length<=168 && [...value].length<=84 ? value : ''
function facts(row,known) {
  const text = row.content.trim()
  const people = namesIn(text,known)
  const sentences = text.split(/[。！!；;\n]/u).map(part=>part.trim()).filter(Boolean)
  const subject = sentences.find(part=>events.some(([,pattern])=>pattern.test(part))) || sentences[0] || text
  const [key,pattern] = events.find(([,pattern])=>pattern.test(subject)) || []
  // Don't attach the outcome of a different event somewhere else in the day.
  const next = sentences[sentences.indexOf(subject)+1] || ''
  const adjacent = /^(?:我?最?担心|我?很?怕|有点紧张|结果|后来|最后|最终|没想到|还在等|等通知|改期|推迟|取消|通过了|没过|没通过|终于通过|临时取消)/u
  const context = next && (pattern?.test(next) || adjacent.test(next)) ? subject+'。'+next : subject
  const clauses = context.split(/[。，,]/u).map(part=>part.trim()).filter(Boolean)
  const main = clauses.find(part=>pattern?.test(part)) || subject
  // "My colleague's interview" must never resolve my own interview.
  const prefix = pattern ? main.slice(0,main.search(pattern)).slice(-18).replace(/(?:今天|明天|昨天|准备|要去|终于|去|的)+$/u,'') : ''
  const actor = !ordinary.test(key) && [...people,'同事','朋友','室友','同学','孩子','他','她']
    .find(name=>prefix.endsWith(name))
  let topic = key || localTitle(subject)
  if (ordinary.test(key) && people.length===1) {
    const [name] = people
    if ((key==='打电话' || key==='买花') && main.includes('给'+name)) topic = '给'+name+key
    else if (['和','跟','与','陪','约','约了','带'].some(prefix=>main.includes(prefix+name))) {
      topic = '和'+name+(key==='约定' ? '的' : '')+key
    }
  }
  const worry = clauses.find(part=>worried.test(part) && !calm.test(part))
  const move = !negated.test(context) && context.match(changing)
  const wait = waiting.test(context)
  const schedule = move ? context.slice(move.index) : subject
  const date = !move && wait && past.test(main) ? null : planDate(schedule,row.time)
  // "周五取消了，改到下周一" keeps the new appointment, not the old one.
  const current = move && Number.isFinite(date) ? schedule.split(/[。，,]/u) : clauses
  const dropped = current.some(part=>refused.test(part) && !negated.test(part) && !uncertain.test(part))
  const outcome = resultOf(current,key,wait,main)
  const canPlan = (key || move || wait) && !dropped && (move || wait || !past.test(main)) &&
    !(key==='约定' && !people.length) &&
    !(key==='吃饭' && !people.length && !/一起|和|约|请|陪/.test(subject)) &&
    !/要不要|会不会去|不确定|有可能|或许|假如|如果|要是|梦见|[?？]/u.test(main)
  let due = null
  if (canPlan && !outcome && Number.isFinite(date)) due = date
  else if (canPlan && !outcome && !move && date===null && (intention.test(main) || wait)) {
    const source = new Date(row.time)
    due = +new Date(source.getFullYear(),source.getMonth(),source.getDate()+1)
  }
  return {
    key, people, topic, due, actor, company:context.match(company)?.[0]?.toLowerCase(),
    lesson:key==='学习' && subject.match(lesson)?.[0]?.toLowerCase(),
    text:quote(subject) || quote(main) || [...subject].slice(0,72).join(''),
    worry:quote(worry), outcome:quote(outcome), move:!!move,
    followup:!!outcome || !!move || progress.test(context) || wait || dropped,
    unresolved:!!move || wait || dropped,
  }
}

const shared = (a,b) => a.some(value=>b.includes(value))
const latest = item => item.sources.at(-1).time
const sameAccount = (a,b) => a.account===b.account
const ongoing = thread => thread.status==='pending' || thread.status==='continued'
function compatible(a,b) {
  if (a.actor!==b.actor) return false
  if (a.company && b.company && a.company!==b.company) return false
  if (a.lesson && b.lesson && a.lesson!==b.lesson) return false
  if (a.people.length && b.people.length && !shared(a.people,b.people)) return false
  return !ordinary.test(a.key) || !a.people.length || shared(a.people,b.people)
}

// Implicit links are only made to a single open plan, never the most
// convenient of several matches. Hand-linked entries can span any interval.
function matchOpen(open, info, row) {
  if (!info.key || !info.followup) return
  const interval = ordinary.test(info.key) || recurring.test(info.key) ? 3 : 45
  const choices = (open.get(info.key) || []).filter(({thread,first})=>{
    const distance = calendarDay(row.time)-calendarDay(thread.due ?? latest(thread))
    return ongoing(thread) && sameAccount(thread.sources[0],row) &&
      compatible(first,info) && row.time>latest(thread) && distance<=interval &&
      (info.unresolved || (distance>=-1 && !info.due))
  })
  if (choices.length===1) return choices[0]
}

function update(thread, info, row) {
  thread.sources.push(row)
  thread.worry ||= info.worry
  for (const name of info.people) if (!thread.people.includes(name)) thread.people.push(name)
  if (info.outcome || info.move || info.due) thread.outcome = info.outcome
  // A generic “改到周五” or “还在等结果” is actionable only when the
  // writer explicitly connected it to an existing story.
  thread.due = info.key || thread.sources.length>1 ? info.due : null
  thread.status = thread.due!==null ? 'pending' : thread.outcome ? 'resolved' : thread.sources.length>1 ? 'continued' : 'noted'
}

export function buildThreads(rows, {now=new Date(),links={},hidden=[],dismissed=[]}={}) {
  const ignored = new Set(hidden), skipped = new Set(dismissed)
  const notes = new Map()
  for (const row of rows) if (row && !ignored.has(row.id)) notes.set(row.id,row)
  const people = new Map(), byId = new Map(), open = new Map(), threads = []
  const blocked = new Map()
  // Imported rows and fast continuations can have the very same timestamp.
  // Preserve chronology, but resolve explicit parents first within a tie.
  const origin=id=>links instanceof Map ? links.get(id) : Object.hasOwn(links,id) ? links[id] : undefined
  const chronological=[],seen=new Set(),known=new Map()
  for(const entry of [...notes.values()].filter(row=>saved(row,+now)).sort((a,b)=>a.time-b.time)) {
    const chain=[]
    let row=entry
    while(row&&row.time===entry.time&&!seen.has(row.id)&&saved(row,+now)) {
      seen.add(row.id)
      chain.push(row)
      row=notes.get(origin(row.id))
    }
    for(let i=chain.length-1;i>=0;i--)chronological.push(chain[i])
  }
  for (const row of chronological) {
    if(!known.has(row.account))known.set(row.account,new Set())
    const names=known.get(row.account)
    if (isPrivateMoment(row.content)) {
      // A later sensitive mention can make a perfectly innocent old plan
      // inappropriate to follow up on. Do not retain the private row.
      for (const name of namesIn(row.content,names)) blocked.set(name,row.time)
      for (const [key,pattern] of events) if (pattern.test(row.content)) blocked.set(key,row.time)
      continue
    }
    const info = facts(row,names)
    for (const name of info.people) {
      if(names.size<512)names.add(name)
      if (!people.has(name)) people.set(name,{name,count:0,sources:[]})
      const person = people.get(name)
      person.count++
      person.sources.push(row)
    }
    const linked = origin(row.id)
    let item = linked!=null ? byId.get(linked) : matchOpen(open,info,row)
    if (!item || !sameAccount(item.thread.sources[0],row)) {
      const thread = {
        id:row.id, topic:info.topic, text:info.text, time:row.time,
        due:null, status:'noted', worry:'', outcome:'', sources:[], people:[],
      }
      // The memory editor uses an empty target for “单独成篇”. Respect
      // that instruction on both sides of an automatic link.
      item = {thread,first:info,separate:linked===''}
      threads.push(thread)
    }
    const {thread,first} = item
    update(thread,info,row)
    byId.set(row.id,item)
    if (thread.due!==null && first.key && !item.separate) {
      const recent = (open.get(first.key) || []).filter(other=>other!==item && ongoing(other.thread))
      open.set(first.key,[item,...recent.slice(0,7)])
    }
  }
  for (const thread of threads) {
    if (thread.status!=='pending') continue
    const {first} = byId.get(thread.id)
    if (thread.sources.some(source=>skipped.has(source.id)) ||
        [first.key,...thread.people].some(subject=>blocked.get(subject)>=latest(thread))) {
      thread.status = thread.sources.length>1 ? 'continued' : 'noted'
      thread.due = null
    }
  }
  threads.sort((a,b)=>latest(b)-latest(a))
  return {threads,people:[...people.values()].sort((a,b)=>b.count-a.count || latest(b)-latest(a))}
}

// Literal interests remain discoverable outside a single plan's time window.
// A title or a hashtag can be the writer's own, without a built-in category.
export function literalTopics(text) {
  return [...new Set(text.match(/《[^《》\n]{1,40}》|#[\p{L}\p{N}_]{2,24}|小提琴|大提琴|吉他|钢琴|尤克里里|萨克斯|单簧管|摄影|素描|水彩|做陶|游泳|潜水|烘焙|烤面包|咖啡豆|插花|养花|种菜|写小说|写歌|画画|书法|攀岩|瑜伽|拳击|乒乓球|羽毛球|排球|网球|骑行|滑雪|马拉松|遛狗|排练|合唱|编程|考研|考公|外语|英语|日语|法语|西班牙语|露营|旅行|跳舞|陶艺|手帐/gu)||[])]
}

// This is a reading filter over an already privacy- and date-scoped view.
// It never modifies inferred links, schedules, or the one-account index.
export function recurringTopics(threads) {
  const grouped=new Map()
  const activity=events.filter(([key])=>/^(跑步|散步|健身|看书|爬山|做饭|练琴|看展|听课|学车|搬家|上台|投[稿简]|交稿|面试|演出|比赛|学习|读书)$/u.test(key))
  for (const thread of threads) for (const row of thread.sources) {
    const tags=new Set(literalTopics(row.content))
    for(const [key,re] of activity) if(re.test(row.content))tags.add(key)
    for(const name of tags) {
      if(!grouped.has(name))grouped.set(name,{name,byId:new Map(),dates:new Set(),threads:new Set()})
      const item=grouped.get(name)
      item.byId.set(row.id,row)
      item.dates.add(calendarDay(row.time))
      item.threads.add(thread.id)
    }
  }
  const result=[]
  for(const {name,byId,dates,threads:ids} of grouped.values()) {
    if(dates.size<2||ids.size<2)continue
    const sources=[...byId.values()].sort((a,b)=>a.time-b.time)
    result.push({name,sources,days:dates.size})
  }
  // If the same sources match two categories, keep one descriptive label.
  const seen=new Set()
  return result.sort((a,b)=>b.days-a.days||latest(b)-latest(a)||b.name.length-a.name.length)
    .filter(item=>{
      const signature=JSON.stringify(item.sources.map(r=>r.id))
      if(seen.has(signature))return false
      seen.add(signature)
      return true
    })
}

// Retrieve exact rows only. Never let a later entry's person or event turn
// an earlier, unrelated entry into evidence for today's reply.
export function recallContext(index, row, limit=3) {
  if (!saved(row,Infinity) || isPrivateMoment(row.content) || !Number.isInteger(limit) || limit<1) return []
  const priorNames=(index.people||[]).filter(person=>row.content.includes(person.name)&&
    person.sources.some(s=>s.time<=row.time&&sameAccount(row,s))).map(p=>p.name)
  const info = facts(row,priorNames)
  const pattern = events.find(([name])=>name===info.key)?.[1]
  // Also retrieve a distinctive literal detail such as a book title or an
  // instrument, without trusting the author's or model's metadata.
  const details = literalTopics(row.content)
  const matches = []
  for (const thread of index.threads) {
    const position = thread.sources.findIndex(source=>source.id===row.id)
    const linked = position>=0
    for (const [i,source] of thread.sources.entries()) {
      if (!sameAccount(row,source) || source.id===row.id || source.time>row.time ||
          (source.time===row.time && (!linked||i>=position)) ||
          !saved(source,row.time) || isPrivateMoment(source.content)) continue
      const detail = details.some(word=>source.content.includes(word))
      if (!linked && !detail && !pattern?.test(source.content) && !info.people.some(name=>source.content.includes(name))) continue
      const previous = facts(source,priorNames)
      const samePerson = shared(info.people,previous.people)
      const sameTopic = compatible(info,previous) && (detail || (info.key && info.key===previous.key))
      const score = linked ? 6 : (samePerson ? 3 : 0) + (sameTopic ? 2 : 0)
      if (score>0) matches.push({score,source})
    }
  }
  return matches.sort((a,b)=>b.score-a.score || b.source.time-a.source.time).slice(0,limit).map(item=>item.source)
}
