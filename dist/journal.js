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
// Freeze the ranking inputs for this visit. Viewing a card affects the next visit,
// not the ordering when the user comes back from another tab.
export function createHighlightHistory(account, storage, random = Math.random) {
  const key = 'echo-shown/' + account;
  let visitDay, previous, ranks;
  function read() {
    try { return Object.entries(JSON.parse(storage?.getItem(key) || '{}')); }
    catch { return []; }
  }
  function prepare(now) {
    if (day(now) === visitDay) return;
    visitDay = day(now);
    const cutoff = new Date(now);
    cutoff.setDate(cutoff.getDate() - 7);
    previous = new Map(read().filter(([, date]) => date >= day(cutoff) && date <= visitDay));
    ranks = new Map();
  }
  return {
    sort(cards, now, compare = () => 0) {
      prepare(now);
      for (const {id} of cards) if (!ranks.has(id)) ranks.set(id, random());
      return cards.slice().sort((a,b) =>
        Number(previous.has(a.id)) - Number(previous.has(b.id)) || compare(a,b) || ranks.get(a.id) - ranks.get(b.id));
    },
    shown(ids, now = Date.now()) {
      prepare(now);
      const cutoff = new Date(now);
      cutoff.setDate(cutoff.getDate() - 7);
      const dates = new Map(read().filter(([, date]) => date >= day(cutoff)));
      for (const id of ids) dates.set(id, visitDay);
      try { storage?.setItem(key, JSON.stringify(Object.fromEntries(dates))); } catch {}
    },
  };
}
function eligible(row) {
  return openRecord(row) && (!row.openAt || row.seen);
}
function recordThemes(row) {
  if (Array.isArray(row.themes)) return [...new Set(row.themes.filter(t => typeof t === 'string' && t.trim()))];
  const content = row.content || '';
  const terms = relatedTerms(content).filter(term => !Object.hasOwn(subjects, term));
  if (/跑步|夜跑|晨跑|跑(?:了|完)?[零一二两三四五六七八九十百点\d.]+公里/.test(content)) terms.unshift('跑步');
  return [...new Set(terms)];
}
function highlightScore(record) {
  const richness = Math.min(Array.from(record.content || '').length, 300);
  const moodWeight = [20, 40, 35, 10, 10, 10][record.mood] || 0;
  return richness + moodWeight;
}
const byHighlight = (a, b) => highlightScore(b) - highlightScore(a) || String(a.id).localeCompare(String(b.id));

export function recommendations(latest, rows, history, now = Date.now(), carousel = false) {
  const today = day(now);
  const cutoff = latest && day(latest.time) < today ? day(latest.time) : today;
  const previous = rows.filter(r => eligible(r) && day(r.time) < cutoff).sort((a,b) => b.time-a.time);
  if (latest && [1,2].includes(latest.mood)) {
    const candidates = previous.map(record => ({record, themes: recordThemes(record)}));
    const matches = recordThemes(latest).map(theme => ({
      theme, rows: candidates.filter(c => c.themes.includes(theme)).map(c => c.record),
    })).sort((a,b) => b.rows.length - a.rows.length);
    const match = matches[0];
    if (match?.rows.length) return {
      theme: match.theme, cards: carousel ? match.rows.sort(byHighlight).slice(0,5) : match.rows.slice(0,5).reverse(), title: '一路走来的「'+match.theme+'」', related: true,
    };
  }
  const positive = previous.filter(r => [0,1,2].includes(r.mood));
  const anniversary = positive.find(r => day(r.time).slice(5) === today.slice(5));
  const others = carousel ? positive : positive.filter(r => r !== anniversary);
  const ranked = history ? history.sort(others, now, carousel ? byHighlight : undefined) : carousel ? others.sort(byHighlight) : others;
  const comfort = latest?.mood >= 3;
  return {
    cards: (!carousel && anniversary ? [anniversary,...ranked] : ranked).slice(0,6),
    anniversary, title: comfort ? '那些还不错的日子' : '过去的高光时刻',
    related: comfort && positive.length > 0,
  };
}
function appendMemoryCards(target, result, detail, history, quote = false) {
  const observer = new IntersectionObserver(entries => {
    const visible = entries.filter(e => e.isIntersecting && e.intersectionRatio >= 0.5 && e.target.isConnected);
    if (visible.length) history.shown(visible.map(e => e.target.dataset.id));
    for (const entry of visible) observer.unobserve(entry.target);
  }, {threshold: 0.5});
  for (const record of result.cards) {
    const b=text('button',''); b.className='memory'; b.dataset.id=record.id;
    if (record === result.anniversary) {
      const years = new Date().getFullYear() - new Date(record.time).getFullYear();
      b.append(text('small',years === 1 ? '一年前的今天' : years+'年前的今天'));
    }
    const caption = quote ? summarize(record) : record.summary || summarize(record);
    b.append(text('small',new Date(record.time).toLocaleDateString('zh-CN')),text('strong',caption),text('small',faces[record.mood]+' '+moods[record.mood]));
    b.onclick=()=>detail(record); target.append(b); observer.observe(b);
  }
  return () => observer.disconnect();
}

export function mountEchoStrip(parent, row, rows, detail, history) {
  const result = recommendations(row, rows, history);
  if (!result.related || !result.cards.length) return;
  const section = text('section', '');
  section.className = 'echo-strip';
  const header = text('header', '');
  const label = result.theme ? '和「'+result.theme+'」有关的 '+result.cards.length+' 次记录' : result.title;
  header.append(text('h4', label));
  const deck = text('div', '');
  deck.className = 'deck';
  section.append(header, deck);
  parent.append(section);
  const dispose = appendMemoryCards(deck, result, detail, history, true);
  if (!result.theme) {
    const close = text('button', '收起');
    close.onclick = () => { dispose(); section.remove(); };
    header.append(close);
  }
  return dispose;
}

export function highlights(area,rows,compose,detail,history,titleFor) {
  const latest=rows.filter(r=>eligible(r)&&day(r.time)===day(Date.now())).sort((a,b)=>b.time-a.time)[0];
  const prompt = text('div', '');
  prompt.className = 'echo-status';
  if (latest) {
    prompt.append(text('strong', faces[latest.mood]+' 今天的心情 · '+moods[latest.mood]), text('span', latest.summary || summarize(latest)));
  } else {
    const button = text('button', '记录');
    button.onclick = compose;
    prompt.append(text('span', '先说说今天的心情'), button);
  }
  const result = recommendations(latest,rows,history,Date.now(),true);
  const heading = text('div','');
  heading.className = 'highlight-heading';
  heading.append(text('h2',result.title));
  const deck = text('div','');
  deck.className = 'deck highlight-carousel';
  area.replaceChildren(prompt,heading,deck);
  if (!result.cards.length) {
    deck.append(text('p','好的时刻记下来，往后就能在这里重温。'));
    return () => {};
  }
  return mountCarousel(deck, heading, result.cards, detail, history, titleFor);
}

function mountCarousel(deck, heading, records, detail, history, titleFor) {
  const observer = new IntersectionObserver(entries => {
    const visible = entries.filter(e => e.isIntersecting && e.intersectionRatio >= 0.5);
    if (visible.length) history.shown(visible.map(e => e.target.dataset.id));
    for (const entry of visible) observer.unobserve(entry.target);
  }, {threshold: 0.5});
  const cards = records.map(record => {
    const card = text('button','');
    card.className = 'memory highlight-card';
    card.dataset.id = record.id;
    const title = text('strong',record.summary || summarize(record));
    const body = text('span',record.content || '点开查看这条影音日记');
    body.className = 'highlight-body';
    const face = text('span',faces[record.mood]);
    face.className = 'highlight-face';
    face.setAttribute('aria-label',moods[record.mood]);
    card.append(title,body,face);
    card.onclick = () => detail(record);
    deck.append(card);
    observer.observe(card);
    return {card,title,record};
  });
  const copies = [];
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let frame = 0, last = 0, carry = 0, paused = motion.matches, touchedUntil = 0;
  if (cards.length > 1) {
    for (const {card,record} of cards) {
      const copy = card.cloneNode(true);
      copy.tabIndex = -1;
      copy.setAttribute('aria-hidden','true');
      copy.onclick = () => detail(record);
      deck.append(copy); copies.push(copy); observer.observe(copy);
    }
    const control = text('button','');
    const label = () => {
      control.textContent = paused ? '播放' : '暂停';
      control.setAttribute('aria-label',control.textContent+'高光轮播');
    };
    control.onclick = () => { paused = !paused; label(); };
    label(); heading.append(control);
    deck.onpointerdown = deck.onwheel = () => { touchedUntil = performance.now() + 4000; };
    function tick(now) {
      const delta = Math.min(now - (last || now), 80);
      last = now;
      if (!paused && now > touchedUntil && !document.hidden && !document.querySelector('dialog[open]') &&
          !deck.matches(':hover, :focus-within')) {
        carry += delta * 0.016;
        const step = Math.floor(carry);
        if (step) {
          carry -= step;
          const span = copies[0].offsetLeft - cards[0].card.offsetLeft;
          if (span > 0) deck.scrollLeft = (deck.scrollLeft + step) % span;
        }
      }
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
  }
  for (const [index,{title,record}] of cards.entries()) {
    titleFor?.(record)?.then(value => {
      if (!value || !title.isConnected) return;
      title.textContent = value;
      const copyTitle = copies[index]?.querySelector('strong');
      if (copyTitle) copyTitle.textContent = value;
    }).catch(() => {});
  }
  return () => { observer.disconnect(); cancelAnimationFrame(frame); };
}
