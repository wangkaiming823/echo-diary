// A choice changes the question. It never fills in a diary or infers an emotion.
// Keep this deck separate from personal follow-ups, including their draft keys.
import {dailyOpening} from './moments.js'
import {dayNumber} from './companion-memory.js'

const deck = [
  ['今天，你最想按哪个键？',
    ['重播','walk','想把哪几秒，再过一遍？','就是那一刻…','replay'],
    ['暂停','flower','按下暂停，你想多待在哪一刻？','我想停在…','pause'],
    ['快进','sea','一睁眼，你希望哪件事已经过去了？','真希望…','forward']],
  ['今天，想把什么装进口袋？',
    ['一束光','flower','今天，什么地方的光特别好看？','光落在…','sun'],
    ['一句话','letter','今天，谁说的哪句话还在耳边？','那句话是…','mail'],
    ['一口甜','table','今天吃到什么，让你想再来一口？','第一口…','cake']],
  ['给今天放十分钟假，去哪儿？',
    ['去吹风','sea','走出门，你想朝哪个方向走？','我想去…','wind'],
    ['回被窝','night','今天哪件事，最耗你的电？','躺下来才发现…','moon'],
    ['去见人','letter','现在见到谁，你会忍不住跑过去？','见了面我想…','heart']],
  ['今天，想给自己颁什么奖？',
    ['勇气奖','walk','你鼓起勇气，做了哪件小事？','我终于…','star'],
    ['坚持奖','night','哪一刻你差点放弃，又多试了一次？','差一点就…','flag'],
    ['松弛奖','sea','今天有什么事，你决定随它去？','这一次我没有…','leaf']],
  ['今天的故事，谁是主角？',
    ['就是我','flower','今天做了什么，只有你知道？','悄悄说…','sun'],
    ['某个人','letter','那个人做的哪个动作，你还记得？','那时…','heart'],
    ['小动物','pet','今天被哪个小家伙吸引了目光？','我看见它…','paw']],
  ['如果能寄出一封信，你想写给谁？',
    ['过去的我','walk','以前的你，听到哪件事会很惊讶？','你一定想不到…','replay'],
    ['老朋友','letter','有什么事让你突然想起这位朋友？','想起我们…','mail'],
    ['明天的我','night','明早醒来，想提醒自己哪件小事？','记得…','sun']],
  ['今天，更想听到哪一种声音？',
    ['雨声','rain','安静下来的时候，心里还在想什么？','雨落下来时…','rain'],
    ['笑声','pet','哪件小事，讲出来你自己都会笑？','说来好笑…','star'],
    ['门铃声','table','现在最希望谁来敲门，带来什么？','一开门…','cake']],
  ['给今天的电影留一个镜头，拍什么？',
    ['近景','flower','今天有个什么小细节，别人可能没留意？','仔细看才发现…','leaf'],
    ['远景','sea','今天抬头，你看到了什么？','那时的天空…','wind'],
    ['片尾','night','今天的结尾，你想留一句什么台词？','灯灭之前…','moon']],
  ['今天，最想往哪里贴一颗星？',
    ['路上','walk','路上哪一处，让你走慢了几步？','我经过…','flag'],
    ['饭桌','table','今天这一餐，坐在你身边的是谁？','吃饭的时候…','cake'],
    ['家里','night','回家看到什么，你知道自己能歇会儿了？','刚进门…','moon']],
  ['如果有一只小小的魔法口袋…',
    ['想留住','pet','今天快要忘掉的哪一幕，值得留下？','我想把…','paw'],
    ['想变出','flower','你想给今天的自己变出什么？','要是有…','star'],
    ['想放下','rain','想从肩上卸下的，是哪件事？','先把这件事放在这里…','rain']],
]

// Rotate within the day after saving, as well as across local midnights.
// Alternate little games and the original open questions when browsing.
export function openingRound(now, count=0, round=0, first=false) {
  const index = Math.floor(round/2)
  if (round%2) return dailyOpening(now,index)
  const offset = first ? 0 : 1+Math.abs(dayNumber(now)+count-1)%(deck.length-1)
  const [question,...choices] = deck[(offset+index)%deck.length]
  return {id:choices[0][1],question,placeholder:'也可以直接写下这一刻…',
    choices:choices.map(([name,id,question,placeholder,icon])=>({name,id,question,placeholder,icon}))}
}

// Small enamel buttons. Only keys from the built-in deck can produce SVG.
const drawings = {
  replay:'<path d="M6 12a10 10 0 1 1 0 10" fill="none" stroke-width="4.7"/><path d="M4 4 3 14l10-1Z"/>',
  pause:'<rect x="6" y="4" width="7" height="24" rx="3"/><rect x="19" y="4" width="7" height="24" rx="3"/>',
  forward:'<path d="M3 7q0-3 3-1l10 8V7q0-3 3-1l10 8q2 2 0 4l-10 8q-3 2-3-1v-7L6 26q-3 2-3-1Z"/>',
  sun:'<circle cx="16" cy="16" r="8"/><path stroke-width="2.7" d="M16 1v3m0 24v3M1 16h3m24 0h3M5 5l2 2m18 18 2 2M5 27l2-2M25 7l2-2"/>',
  mail:'<rect x="2" y="6" width="28" height="20" rx="4"/><path stroke="#fff9e7" fill="none" d="M4 9l12 9L28 9"/>',
  cake:'<path d="M3 17Q7 4 23 11L29 26H4Z"/><path d="M5 20q11 3 20-2" stroke="#fffae8" fill="none"/><circle cx="15" cy="8" r="4"/>',
  moon:'<path d="M16 2A14 14 0 1 0 30 18 13 13 0 0 1 16 2M24 4l1 4 4 1-4 1-1 4-1-4-4-1 4-1Z"/>',
  heart:'<path d="M16 29C10 24-2 16 3 8q5-8 13 1 7-9 13-1 5 8-13 21Z"/>',
  star:'<path d="m15 3 5 8 10 1-7 7 1 10-9-5-8 5 2-10-7-7 10-1Z"/>',
  wind:'<path d="M3 12h16a5 5 0 1 0-5-5M2 17h23a4 4 0 1 0 0-8M6 22h11a4 4 0 1 1-4 4" fill="none" stroke-width="3"/>',
  flag:'<path d="M6 29V4q6-3 12 0t10 0v14q-4 3-11 0t-11 0Z"/>',
  paw:'<ellipse cx="6" cy="11" rx="3.6" ry="5"/><ellipse cx="16" cy="8" rx="3.6" ry="5"/><ellipse cx="26" cy="11" rx="3.6" ry="5"/><path d="M16 15q6-1 10 9t-10 3Q1 34 6 24t10-9"/>',
  rain:'<path d="M5 16c-7-1-5-11 2-9 3-8 15-7 17 1 8-1 8 9 2 8Z"/><path stroke-width="3" d="m9 21-3 5m12-5-4 8m12-8-2 4"/>',
  leaf:'<path d="M5 25C2 10 15 8 27 3q2 24-18 22L3 30Z"/><path d="m8 25 10-11" stroke="#fff9e7"/>',
}
export function choiceIcon(icon) {
  const path=Object.hasOwn(drawings,icon) ? drawings[icon] : drawings.star
  return '<svg viewBox="0 0 32 32" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">'+path+'</svg>'
}
