// A separate, transient walkthrough. No auth bootstrap, persistence or AI requests.
import {mountBuddy} from './buddy.js'
import {stamp, meadow} from './journal.js'
import {pendingStories, lifeInsights} from './memory.js'
import {mountLetters} from './letters.js'
import {analyzeMood} from './compose.js'
import {moods} from './storage.js'

const $ = id => document.getElementById(id)
const make = (tag, text, cls) => {
  const node = document.createElement(tag)
  if (text) node.textContent = text
  if (cls) node.className = cls
  return node
}
const storyDays = [
  [2, '明天约了阿陶去看展。她说会带来上次去青岛拍的胶片。'],
  [0, '下班没有坐车，沿着河边散步，刚好碰上月亮从桥后面升起来。'],
  [1, '阿陶做了咸奶油蛋糕，她还记得我爱吃海盐味。'],
  [5, '回家已经很晚了，明早的闹钟往后调了半个小时。'],
  [2, '给家里的信贴了两张小猫邮票，希望周末之前能到。'],
  [0, '撑着伞散步，听着雨滴落在伞上的声音，慢慢走回家。'],
  [3, '送妈妈坐上回家的车，提着她给我塞的水果，一路都很想她。'],
  [1, '楼下的酒酿今天多了一勺桂花。'],
  [0, '和爸爸出门散步，绕着小区走了两圈。他说那棵香樟树和我同岁。'],
  [1, '好久没有跟朋友一起唱歌了。最后一首，大家都没看屏幕。'],
  [4, '最后一页讲稿改了好多遍，定了闹钟就去睡了。'],
  [5, '今天连喝了三杯咖啡，还是有点睁不开眼。'],
  [2, '把月季挪到朝南的阳台，很想早点看到它开花。'],
  [0, '洗好了床单，在窗边看了几个小时的书。'],
]
const endings = [
  ['逛得尽兴', 1, '和阿陶逛了整个下午，好开心。最喜欢门口那幅蓝色的小画，买了张明信片寄给妈妈。'],
  ['临时改约', 3, '阿陶临时要加班，有点失落。不过她发来了海边的照片，说下周来找我。'],
  ['慢慢走走', 0, '看完展和阿陶去河边散步，一路都很平静。我们在长椅上分了一袋烤栗子。'],
]
function datedRows(now) {
  return storyDays.map(([mood,content],i) => ({
    id:'story-'+i, mood, content,
    time:+new Date(now.getFullYear(),now.getMonth(),now.getDate()-1-i,18,14),
  }))
}
const date = row => new Date(row.time).toLocaleDateString('zh-CN',{month:'long',day:'numeric'})
const started = new Date()
const past = datedRows(started)
const plan = pendingStories(past,started)[0]
const question = plan?.question || '昨天约的展，后来去看了吗？'
const [context, followUp] = question.split('。')
if (followUp) $('question').append(make('span',context.replace('你之前写过','昨天你写下')), followUp)
else $('question').textContent = question
document.querySelector('.cloud-scene').insertAdjacentHTML('afterbegin',meadow)
const cloud = mountBuddy(document.querySelector('.today-buddy'))
let mood, current, rows
const answers = endings.map(([label,feeling,text]) => {
  const option = make('button',label)
  option.onclick = () => {
    $('answer').value = text
    for (const item of answers) item.setAttribute('aria-pressed',String(item===option))
    choose(feeling)
  }
  $('choices').append(option)
  return option
})
const feelings = moods.map((name,i) => {
  const button = make('button')
  button.innerHTML = stamp(i)
  button.append(make('span',name))
  button.onclick = () => choose(i)
  $('feelings').append(button)
  return button
})
function choose(i) {
  mood = i
  cloud.setMood(i)
  feelings.forEach((button,index)=>button.setAttribute('aria-pressed',String(i===index)))
  $('continue').disabled = !$('answer').value.trim()
}
$('answer').oninput = () => {
  answers.forEach(b=>b.setAttribute('aria-pressed','false'))
  choose(analyzeMood($('answer').value, mood))
}
function entry(row, label) {
  const article = make('article',null,'story-entry')
  article.dataset.mood = row.mood
  const heading = make('header')
  heading.innerHTML = stamp(row.mood)
  heading.append(make('strong',label),make('span',moods[row.mood]))
  article.append(heading,make('p',row.content))
  return article
}
function source(row) {
  $('page-title').textContent = date(row)
  $('source').replaceChildren(entry(row,row.id === 'answer' ? '今天' : '那天'))
  $('page').showModal()
}
$('yesterday').onclick = () => source(past[0])
$('page').querySelector('button').onclick = () => $('page').close()
function daybook(root) {
  const insight = lifeInsights(rows)[0]
  const view = make('div',null,'dates')
  const selected = make('div')
  selected.setAttribute('aria-live','polite')
  for (const row of [...rows].reverse()) {
    const button = make('button')
    button.innerHTML = stamp(row.mood)
    button.append(make('span',row.id === 'answer' ? '今天' : String(new Date(row.time).getDate())))
    button.setAttribute('aria-label',date(row)+' '+moods[row.mood])
    button.onclick = () => {
      for (const b of view.children) b.setAttribute('aria-pressed',String(button===b))
      selected.replaceChildren(entry(row,date(row)))
    }
    view.append(button)
  }
  if (insight) root.append(make('p', insight.text, 'discovery'))
  root.append(view,selected)
  view.lastElementChild.click()
}
const nav = document.querySelectorAll('[data-view]')
const next = {
  pair:['翻看这 15 天','days'],
  days:['读小云朵的来信','mail'],
  mail:['回看前后两天','pair'],
}
function show(view) {
  const root = $('chapter')
  root.replaceChildren()
  nav.forEach(b=>b.setAttribute('aria-pressed',String(view===b.dataset.view)))
  if (view === 'pair') {
    root.append(make('h1','两天的故事，连在了一起。'),
      entry(rows[1],'昨天'), make('div','↓','arrow'), entry(current,'今天'))
  } else if (view === 'days') daybook(root)
  else mountLetters(root,{rows, onDetail:source, memory:true})
  const [label,target] = next[view]
  $('next-view').textContent = label
  $('next-view').onclick = () => show(target)
  document.querySelector('main').scrollTop = 0
}
nav.forEach(b=>b.onclick=()=>show(b.dataset.view))
$('continue').onclick = () => {
  const content = $('answer').value.trim()
  if (!content) return
  const now = new Date()
  current = {id:'answer', time:+now, mood, content}
  rows = [current,...datedRows(now)]
  $('story').hidden = true
  $('after').hidden = false
  show('pair')
}
$('rewrite').onclick = () => {
  $('story').hidden = false
  $('after').hidden = true
  document.querySelector('main').scrollTop = 0
}
answers[0].click()
