import {openRecord, moods} from './storage.js'
import {mountBuddy} from './buddy.js'
export const faces = ['😌','😊','🤩','😢','😰','😮‍💨']
const day=t=>new Date(t).toLocaleDateString('sv-SE')
const text=(tag,value)=>{const node=document.createElement(tag);node.textContent=value;return node}
const suggestions = [
  ['把目光借给身边的小事吧☁️','抬头看天','急着赶路','下一次出门，看看天是什么颜色。'],
  ['让想念顺着一句问候抵达吧💌','发条问候','反复斟酌','给想起的朋友发句「刚想到你」。'],
  ['在今日的热爱中生根发芽吧🌱','单曲循环','一心多用','挑一首最近喜欢的歌，从头听到尾。'],
  ['慢一点，风景会自己走过来🍃','绕路散步','填满日程','回家时走一条不常走的小路。'],
  ['每一点小进展都在悄悄开花🌼','为自己鼓掌','比较进度','写下今天终于弄懂的一件事。'],
  ['换个角度，今天也有新滋味🍊','尝点新鲜','匆匆吃饭','找个靠窗的位置，认真吃一顿饭。'],
  ['让身体也松一口气吧☀️','伸个懒腰','久坐不动','等水烧开的间隙，轻轻活动一下肩膀。']
];
const subjects = {
  工作:['工作','项目','同事','开会','汇报','面试','上班','方案'],
  学习:['学习','复习','论文','考试','课程','读书','答辩','学校'],
  关系:['朋友','家人','爸爸','妈妈','同学','聚会','聊天','伴侣'],
  运动:['运动','跑步','攀岩','剑道','散步','健身','游泳','训练'],
  生活:['做饭','咖啡','晚餐','早餐','午餐','美食','烘焙','蛋糕'],
  创作:['画画','写作','摄影','拍照','练琴','音乐','写歌'],
  出行:['旅行','出游','公园','海边','爬山','露营']
};
function topics(content) {
  const value = content.toLowerCase();
  return Object.keys(subjects).filter(key => subjects[key].some(word => value.includes(word)));
}
function sentences(content) {
  return (content.match(/[^。！？!?；;\n]+[。！？!?；;]?/g) || []).map(s => s.trim()).filter(Boolean);
}
const commonWords = new Set('今天 昨天 明天 时候 自己 一个 一下 一点 事情 感觉 觉得 真的 特别 非常 有点 还是 但是 因为 所以 然后 终于 可以 现在 这次 最近 我们 他们 大家 已经 好像 开心 平静 难过 紧张 疲惫 期待 高兴 喜欢 不过 一起 第一次 开始 结束 之后 之前 上午 下午 晚上 早上 打算 准备 希望 其实 这样 那个 这个 还有 有些 知道 看到 听到 让我 也是 起来 出去 一直 一件 可能 好多'.split(' '));
const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh-CN',{granularity:'word'}) : null;
function relatedTerms(content) {
  const terms = new Set(topics(content));
  if (segmenter) {
    for (const {segment,isWordLike} of segmenter.segment(content.toLowerCase())) {
      if (isWordLike && segment.length >= 2 && !commonWords.has(segment) && !/^\d+$/.test(segment)) terms.add(segment);
    }
  }
  return [...terms];
}
export function extractedFields(content) {
  const clauses=sentences(content).flatMap(s=>s.split(/(?:(?<=[，,])|(?=接下来|明天打算|我打算|我觉得|我感觉|心里觉得))/u))
    .map(s=>s.trim().replace(/[，,]$/,'')).filter(Boolean);
  const groups=new Map([['记下的事',[]],['当时的感受',[]],['接下来的打算',[]]]);
  for (const clause of clauses) {
    const label=/^(?:我|我们)?(?:打算|计划|准备明天|接下来|明天(?:要|想|打算|准备)|下次(?:要|想|打算))/.test(clause)
      ? '接下来的打算' : /^(?:我(?:真的|有点|很|挺)?(?:觉得|感觉|开心|高兴|难过|紧张|担心|累)|心里|感觉|有点(?:累|紧张|难过))/.test(clause)
      ? '当时的感受' : '记下的事';
    groups.get(label).push(clause);
  }
  return [...groups].filter(([,items])=>items.length);
}
function summarize(record) {
  const first = sentences(record.content || '')[0];
  if (!first) return record.media?.some(m=>m.type.startsWith('audio/')) ? '一段录音' : '留下的附件';
  return first.length > 50 ? first.slice(0,49)+'…' : first;
}
export function showToday(root,rows,compose) {
  const $=id=>root.querySelector("#"+id);
  const now = new Date();
  const serial = Date.UTC(now.getFullYear(),now.getMonth(),now.getDate()) / 86400000;
  const [line,good,avoid,action] = suggestions[serial % suggestions.length];
  const entries = rows.filter(r=>openRecord(r)&&day(r.time)===day(now));
  root.innerHTML = '<div class="today-page"><article class="almanac"><div class="dateline"><span id="monthStamp"></span><span>今日宜忌</span></div><div class="dateart"><strong id="dayStamp"></strong><i class="sun" aria-hidden="true"></i></div><h2 id="reminder"></h2><div class="omens"><span><b>宜</b>'+good+'</span><span><b>忌</b>'+avoid+'</span></div></article><section class="prompt"><h2 id="dailyHeading"></h2><p id="dailyNote"></p><button class="primary" id="recordToday"></button></section><section class="suggestion"><h3>今日冒险</h3><p id="action"></p></section></div>';
  $('monthStamp').textContent = now.toLocaleDateString('zh-CN',{month:'long',weekday:'long'});
  $('dayStamp').textContent = String(now.getDate()).padStart(2,'0');
  $('reminder').textContent=line;
  $('action').textContent=action;
  $('dailyHeading').textContent=entries.length ? faces[entries[0].mood]+' '+moods[entries[0].mood] : '今天过得怎么样？';
  $('dailyNote').textContent=entries.length ? '今天已经有'+entries.length+'个值得记录的瞬间，再说点什么吧' : '点一下加号，说说今天印象最深的事。';
  $('recordToday').textContent=entries.length ? '＋ 再记一条' : '＋ 记录今日心情';
  $('recordToday').onclick=compose;
  // 陪伴云朵是今天页的视觉中心：显示今天最后一条的心情（用户手选），点它和点「记录今日心情」一样。
  // 宜忌留在自己的卡片里，气泡只时不时提示可以点。
  const host=document.createElement('div');
  host.className='today-buddy'; host.id='todayBuddy';
  host.setAttribute('role','button'); host.tabIndex=0;
  host.setAttribute('aria-label',$('recordToday').textContent.replace(/^＋\s*/,''));
  const buddy=mountBuddy(host);
  const latest=entries.reduce((a,b)=>!a||b.time>a.time?b:a,null);
  buddy.setMood(latest ? latest.mood : null);
  buddy.say('点我记一条');
  host.onclick=compose;
  host.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();compose()}};
  root.querySelector('.today-page').prepend(host);
}
const shuffled = new Map();
function randomHighlights(records) {
  return records.map(record => {
    if (!shuffled.has(record.id)) shuffled.set(record.id,Math.random());
    return {record,rank:shuffled.get(record.id)};
  }).sort((a,b)=>a.rank-b.rank).map(item=>item.record);
}
export function recommendations(latest,rows) {
  const cutoff=day(latest?.time??Date.now());
  const previous=rows.filter(row=>openRecord(row)&&day(row.time)<cutoff).sort((a,b)=>b.time-a.time);
  const happy=previous.filter(r=>r.mood===1);
  let related=false;
  let cards=randomHighlights(happy), title='过去的高光时刻';
  if (latest && latest.mood>=3) {title='那些让你开心过的小事';related=true}
  if (latest && [1,2].includes(latest.mood)) {
    const terms=relatedTerms(latest.content || '');
    const matches=previous.map(record=>({record, terms:relatedTerms(record.content || '')}));
    const shared=terms.map(term=>({term,count:matches.filter(item=>item.terms.includes(term)).length})).filter(item=>item.count);
    if (shared.length) {
      related=true;
      const theme=shared.sort((a,b)=>b.count-a.count)[0].term;
      title='一路走来的「'+theme+'」';
      cards=matches.filter(item=>item.terms.includes(theme)).slice(0,5).reverse().map(item=>item.record);
    }
  }
  return {cards,title,related};
}
export function appendMemoryCards(target,cards,detail) {
  for (const record of cards.slice(0,6)) {
    const b=text('button',''); b.className='memory';
    b.append(text('small',new Date(record.time).toLocaleDateString('zh-CN')),text('strong',summarize(record)),text('small',faces[record.mood]+' '+moods[record.mood]));
    b.onclick=()=>detail(record); target.append(b);
  }
}

export function highlights(area,rows,compose,detail) {
  const latest=rows.filter(r=>openRecord(r)&&day(r.time)===day(Date.now())).sort((a,b)=>b.time-a.time)[0];
  const prompt=text('section','');prompt.className='prompt';
  prompt.append(text('h2',latest ? faces[latest.mood]+' 今天的心情 · '+moods[latest.mood] : '先说说今天的心情'));
  const note=latest ? summarize(latest) : '也可以先翻翻以前开心的日子。';
  const button=text('button',latest?'再记一条':'记录今日心情');button.onclick=compose;
  prompt.append(text('p',note),button);
  const {cards,title}=recommendations(latest,rows),deck=text('div','');deck.className='deck';
  appendMemoryCards(deck,cards,detail);
  if(!cards.length) deck.append(text('p','开心的时刻记下来，往后就能在这里重温。'));
  area.replaceChildren(prompt,text('h2',title),deck);
}
