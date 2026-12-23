// All suggestions are computed locally. Neither prompts nor assistant text
// are written to the diary. A stamp can be reconstructed from a backup.
import {inJournal, isGuestExample} from './storage.js'
import {isPrivateMoment} from './memory.js'

export const stampNames = {
  rain:'雨天', table:'餐桌', walk:'小路', pet:'小猫',
  flower:'鲜花', sea:'海风', night:'灯火', letter:'来信',
}
export const isMoodOnly = row => !row.media?.length &&
  /^此刻的心情是(?:平静|开心|期待|难过|紧张|疲惫)。?$/.test(row.content?.trim() || '')
export const isMoment = row => !row.openAt && !isGuestExample(row) && inJournal(row) &&
  !isMoodOnly(row) && !!(row.content?.trim() || row.media?.length)

const topics = [
  ['pet',/猫咪|小猫|猫猫|橘猫|流浪猫|喵|猫粮|猫砂|撸猫|我家猫|[只抱]猫|🐱|😺|🐈|\bcat\b/iu],
  ['sea',/海边|海水|海浪|大海|看海|沙滩|浪花|海岸|帆船|海风|海鸥|🏖|🌊|\bbeach\b/iu],
  ['flower',/一束|鲜花|花店|玫瑰|路边的花|紫藤|花开|野花|绣球|种花|樱花|向日葵|开花|花束|绿植|薄荷|盆栽|月季|给花|🌷|💐|🌸/u],
  ['table',/咖啡|奶茶|好吃|火锅|面包|烤红薯|小吃|烤地瓜|甜点|蛋糕|吃[了到着完过饭的]|一道菜|饺子|煮[了饭面粥]|做饭|下厨|烧菜|糖葫芦|麻辣烫|早餐|早饭|午[餐饭]|晚[餐饭]|夜宵|冰淇淋|牛肉面|米线|餐厅|🍜|🍞|☕|\bcoffee\b/iu],
  ['rain',/下雨|雨[天伞声季后水滴衣点越]|大雨|阵雨|小雨|撑伞|躲雨|淋雨|☔|🌧|\brain\b/iu],
  ['walk',/走路|散步|下班路上|骑车|骑行|骑着|单车|自行车|走了|散了步|公园|走回|江边|河边|小河|遛狗|爬山|徒步|跑步|晨跑|夜跑|骑了|🚲|\bwalk\b/iu],
  ['night',/加班|到家|下班|睡[着觉]|熬夜|星空|月亮|天黑|夜[晚里色景空]|晚安|路灯|窗[户外]|家里|出租屋|房间|开灯|灯光|深夜|凌晨|🌙|\bnight\b/iu],
  ['letter',/书店|照片|读书|写信|信息|短信|消息|电话|见面|聊天|明信片|想念|明天|邮件|好朋友|寄给|✉/u],
]
const moodStamps = ['walk','flower','sea','rain','letter','night']
export function motifFor(row) {
  const text = row.content || ''
  if (!isPrivateMoment(text)) {
    const match = topics.find(([,pattern]) => pattern.test(text))
    if (match) return match[0]
  }
  return moodStamps[row.mood] || 'letter'
}
export function collectMoments(rows) {
  const groups = new Map()
  for (const row of rows.filter(isMoment).sort((a,b)=>b.time-a.time)) {
    const id = motifFor(row)
    if (!groups.has(id)) groups.set(id,[])
    groups.get(id).push(row)
  }
  return groups
}

const starts = {
  table: [
    ['今天，哪一口让你想再吃一次？','那一口是…'],
    ['今天吃饭时，桌上还发生了什么？','我记得当时…'],
    ['今天最想把哪样吃的推荐给朋友？','如果你也在，我会点…'],
  ],
  walk: [
    ['今天在路上，你多看了哪一眼？','我看见…'],
    ['今天，有哪一段路你走得特别慢？','走到那里时…'],
    ['今天出门，最先注意到了什么？','当时最先映入眼帘的是…'],
  ],
  letter: [
    ['今天，谁说的一句话还留在你脑子里？','我记得那句话…'],
    ['今天你差点就发出去的消息，写了什么？','我本来想说…'],
    ['今天，有没有一件事特别想讲给某个人听？','要是你也在就好了…'],
  ],
  sea: [
    ['要是突然多出一小时，你想去哪儿？','第一反应是…'],
    ['最近有什么小事，光想想就很期待？','有点等不及…'],
    ['明天醒来，你最想先做什么？','我想先…'],
  ],
  night: [
    ['今天，哪一刻你终于松了口气？','就在刚才…'],
    ['今天结束前，有什么想先放在这里？','有件事想说说…'],
    ['今天为了哪件小事，你多撑了一会儿？','有那么一会儿…'],
  ],
  flower: [
    ['今天有什么小事，你怕明天就忘了？','我想记得…'],
    ['如果今天只能拍一张照片，你会拍什么？','画面里有…'],
    ['今天有哪一秒，让你偷偷笑了一下？','那一秒…'],
  ],
  rain: [
    ['今天最想吐槽的一件事是什么？','说真的…'],
    ['今天，有什么话到了嘴边又咽了回去？','其实我想说…'],
    ['有什么事，你想先说出来，不急着找答案？','我想先说说…'],
  ],
  pet: [
    ['最近见到过什么可爱的小家伙？','它当时正…'],
    ['最近一次被逗笑，你看见了什么？','当时我…'],
    ['今天遇到了什么意料之外的小事？','没想到…'],
  ],
}
const cycle = ['table','flower','rain','walk','letter','sea','night','pet']
export function dailyOpening(now = new Date(), index = 0, motif) {
  const hour = now.getHours()
  const day = Math.round(Date.UTC(now.getFullYear(),now.getMonth(),now.getDate()) / 86400000)
  const primary = hour < 5 ? ['night','rain','letter'] :
    hour < 10 ? ['sea','walk','table'] : hour < 14 ? ['table','flower','letter'] :
      hour < 18 ? ['walk','flower','table'] : hour < 21 ? ['table','letter','rain'] : ['night','flower','letter']
  const first = primary[day%3]
  const list = [first, ...cycle.filter(id=>id!==first)]
  const id = Object.hasOwn(starts,motif) ? motif : list[index % list.length]
  const seq = Math.floor(day/3) + Math.floor(index/list.length)
  let [question,placeholder] = starts[id][seq % starts[id].length]
  if (!index && !motif && hour < 5) {
    question = '这么晚了，还有哪件事在心里转？'
    placeholder = '睡前想放下…'
  }
  return {id,question,placeholder}
}
export function afterMood(mood) {
  const question = [
    '刚才，让你安静下来的是什么？',
    '这份开心，是从哪个小细节开始的？',
    '你最盼着的，是哪件事？',
    '想把心里最重的那句话留在这儿吗？',
    '有哪件事让你一直惦记着？',
    '今天最耗力气的是哪一段？',
  ][mood]
  return {id:moodStamps[mood],question,placeholder:'愿意的话，再写一句…'}
}
export const photoQuestion = '这张照片里，有什么是别人看不出来的？'

// Ask about one specific detail, at most once. Do not guess the cause of an
// emotion, reuse a sensitive quote or require the writer to keep responding.
const details = [
  [/烤红薯|烤地瓜/, '剥开烤红薯的那一刻，你最先闻到的是什么？'],
  [/咖啡|奶茶/, '喝第一口的时候，你在哪儿，周围是什么声音？'],
  [/蛋糕|面包|饼干/, '如果要留一块给谁，你会想到哪个人？'],
  [/那幅|画展|美术馆/, '那幅画里，最让你舍不得走的是什么？'],
  [/外婆|奶奶|爷爷|外公|爸爸|妈妈/, '有什么小动作，是你一看就认得出来的？'],
  [/散步|遛弯|走回|小河|河边|江边/, '一路上，有没有什么让你停下了脚步？'],
  [/单车|骑行|骑车/, '骑到哪儿的时候，你最想慢一点？'],
  [/书店|读书|小说|翻书/, '有没有一句话，合上书还记得？'],
  [/听歌|音乐|演唱会|唱歌/, '下次听到这首歌，你会先想起哪个画面？'],
  [/看展|画展|博物馆|美术馆/, '哪件作品让你在它面前多站了一会儿？'],
  [/比赛|跑完|公里|夜跑|晨跑|跑步/, '哪一段路，你现在还记得特别清楚？'],
  [/日落|夕阳|晚霞|日出/, '要把那片天画下来，你会先用什么颜色？'],
  [/写完|终于|完成了|做到了|第一次/, '你想让以后的自己记住，哪一步最不容易？'],
  [/朋友|同桌|室友|闺蜜|见面|重逢/, '说起这个人，你最先想到的是哪幅画面？'],
]
const detailByScene = {
  rain:'雨落下来的时候，你听见了什么？',
  pet:'它做了什么，让你想把这一刻记下来？',
  table:'这顿饭里，有哪种味道你想再尝一次？',
  sea:'站在海边的那一刻，你想起了什么？',
  night:'回想今天，有没有一小段时间是完全属于你的？',
  flower:'哪一种颜色，是你现在闭上眼还能看见的？',
  walk:'如果能把那一刻定格，画面里还会有什么？',
  letter:'这件事里，有哪一个细节只有你知道？',
}
const soft = {
  3:['这段话可以先放在这里。','如果愿意，还有哪句话想被听见？'],
  4:['一件事一次说一点就好。','现在最想先放下哪一件？'],
  5:['写到这里，也可以休息了。','今晚想留哪一点时间给自己？'],
}
export function momentReply(row, memory = true) {
  if (!isMoment(row)) return null
  const text = row.content || ''
  if (!memory || isPrivateMoment(text) ||
      /不想再说|不想说|别问|不想被问|不想聊|不想写|算了吧|到此为止/.test(text)) return null
  if (soft[row.mood]) {
    const [line,question] = soft[row.mood]
    return {line,question}
  }
  if (row.media?.some(file=>file.type?.startsWith('image/'))) return {question:photoQuestion}
  if (!text.trim() && row.media?.length) return {question:'读到这里时，想让未来的你先注意哪里？'}
  if (/没去|没能|没吃|没见|没看|没等到|错过|取消|并没有|不喜欢|没跑|并不/.test(text)) {
    return {question:'和原来想的不太一样的地方，想再说一句吗？'}
  }
  if (/明天|后天|下周|下个月|打算|准备去|计划去|想去/.test(text))
    return {question:'要是这件事顺利发生了，你最期待哪个瞬间？'}
  const detail = details.find(([pattern])=>pattern.test(text))
  const scene = topics.find(([,pattern])=>pattern.test(text))?.[0]
  const alternative = [
    '如果这一刻有声音，你还听见了什么？',
    '还有哪个小细节，是你舍不得忘掉的？',
    '以后再读到这里，你希望自己还记得什么？',
    '把时间往前拨一分钟，那时发生了什么？',
  ][Array.from(text).length%4]
  return {question:detail?.[1] || detailByScene[scene] || alternative}
}

// A return invitation stores an ID, never the quote. Always read the latest
// version, even when the entry was edited after the invitation was made.
export function returnInvitation(appointment, plans) {
  if (!appointment?.repeat) return appointment
  const row=appointment.sources[0]
  const reply=momentReply(row)
  if (!reply) return {...appointment,repeat:false}
  const plan=plans.find(p=>p.id===row.id)
  const future=/明天|后天|下周|下个月|打算|准备去|计划去|想去/.test(row.content)
  return {...appointment, motif:motifFor(row),
    question:plan?.question || (future ? '上次惦记的那件事，后来怎么样了？' : reply.question)}
}

// The album can surface one anniversary after an explicit tap. No text is
// shown on the home screen. Compare calendar dates, including across DST.
export function postOnThisDay(rows, now, {favorites=new Set(), skip=new Set()}={}) {
  const year=now.getFullYear(), month=now.getMonth(), day=now.getDate()
  const targets=[
    [new Date(year-1,month,day),'一年前的今天'],
    [new Date(year,month-1,day),'上个月的今天'],
    [new Date(year,month,day-7),'一周前的今天'],
    [new Date(year,month,day-1),'昨天'],
  ]
  const dates=new Map()
  for (const [index,[when,label]] of targets.entries()) {
    if (index<2 && when.getDate()!==day) continue
    dates.set(when.toDateString(),{index,label})
  }
  let pick
  for (const row of rows) {
    const target=dates.get(new Date(row.time).toDateString())
    if (!target || !isMoment(row) || !row.content?.trim() || row.mood>2 || skip.has(row.id) ||
      isPrivateMoment(row.content) || /不想|别问|不开心|难过|伤心|痛苦|告别|失去|遗憾|失落|取消|放弃/.test(row.content)) continue
    const priority=target.index*2+(favorites.has(row.id)?0:1)
    if (!pick || priority<pick.priority || (priority===pick.priority && row.time>pick.row.time))
      pick={row,label:target.label,priority}
  }
  if (pick) return {row:pick.row,label:pick.label}
}
