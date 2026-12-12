import {openRecord, moods} from './storage.js'
import {localThemes, localTitle} from './enrichment.js'
export {extractedFields} from './enrichment.js'
export const faces = ['😌','😊','🤩','😢','😰','😮‍💨']
const day=t=>new Date(t).toLocaleDateString('sv-SE')
const text=(tag,value)=>{const node=document.createElement(tag);node.textContent=value;return node}
const suggestions = [
  ['留意身边的小事','抬头看天','急着赶路','下一次出门，看看天是什么颜色。'],
  ['今天适合叙旧','发条问候','反复斟酌','给想起的朋友发句「刚想到你」。'],
  ['给喜欢的事留点时间','单曲循环','一心多用','挑一首最近喜欢的歌，从头听到尾。'],
  ['允许自己慢半拍','绕路散步','填满日程','回家时走一条不常走的小路。'],
  ['把小进展也算进去','为自己鼓掌','比较进度','写下今天终于弄懂的一件事。'],
  ['换个角度看看','尝点新鲜','匆匆吃饭','找个靠窗的位置，认真吃一顿饭。'],
  ['给身体放个小假','伸个懒腰','久坐不动','等水烧开的间隙，轻轻活动一下肩膀。']
];
function summarize(record) {
  return record.summary || localTitle(record.content || '') ||
    (record.media?.some(m => m.type.startsWith('audio/')) ? '一段录音' : '留下的附件')
}

function recordThemes(record) {
  return Array.isArray(record.themes) ? record.themes : localThemes(record.content || '')
}
export function showToday(root,rows,compose) {
  const $=id=>root.querySelector("#"+id);
  const now = new Date();
  const serial = Date.UTC(now.getFullYear(),now.getMonth(),now.getDate()) / 86400000;
  const [line,good,avoid,action] = suggestions[serial % suggestions.length];
  const entries = rows.filter(r=>openRecord(r)&&day(r.time)===day(now));
  root.innerHTML = '<article class="almanac"><div class="dateline"><span id="monthStamp"></span><span>今日宜忌</span></div><div class="dateart"><strong id="dayStamp"></strong><i class="sun" aria-hidden="true"></i></div><h2 id="reminder"></h2><div class="omens"><span><b>宜</b>'+good+'</span><span><b>忌</b>'+avoid+'</span></div></article><section class="prompt"><h2 id="dailyHeading"></h2><p id="dailyNote"></p><button class="primary" id="recordToday"></button></section><section class="suggestion"><h3>今天可以试试</h3><p id="action"></p></section>';
  $('monthStamp').textContent = now.toLocaleDateString('zh-CN',{month:'long',weekday:'long'});
  $('dayStamp').textContent = String(now.getDate()).padStart(2,'0');
  $('reminder').textContent=line;
  $('action').textContent=action;
  $('dailyHeading').textContent=entries.length ? faces[entries[0].mood]+' '+moods[entries[0].mood] : '今天过得怎么样？';
  $('dailyNote').textContent=entries.length ? '今天已记 '+entries.length+' 条，最近一条在 '+new Date(entries[0].time).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}) : '点一下加号，说说今天印象最深的事。';
  $('recordToday').textContent=entries.length ? '＋ 再记一条' : '＋ 记录今日心情';
  $('recordToday').onclick=compose;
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
    const terms=recordThemes(latest);
    const matches=previous.map(record=>({record, terms:recordThemes(record)}));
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
