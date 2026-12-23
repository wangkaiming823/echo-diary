import {letterArchive} from './letters.js'
import {inJournal, moods} from './storage.js'
import {mountBuddy} from './buddy.js'
import {localThemes} from './enrichment.js'
export {extractedFields} from './enrichment.js'
export const faces = ['😌','😊','🤩','😢','😰','😮‍💨']
const day=t=>new Date(t).toLocaleDateString('sv-SE')
const text=(tag,value)=>{const node=document.createElement(tag);node.textContent=value;return node}
function sentences(content) {
  return (content.match(/[^。！？!?；;\n]+[。！？!?；;]?/g) || []).map(s => s.trim()).filter(Boolean);
}
function summarize(record) {
  const first = sentences(record.content || '')[0];
  if (!first) return record.media?.some(m=>m.type.startsWith('audio/')) ? '一段录音' : '留下的附件';
  return first.length > 50 ? first.slice(0,49)+'…' : first;
}
// Use local calendar days so a night crossing a DST change still counts as one day.
export function nextDayPlan(rows, now = new Date()) {
  const yesterday = new Date(now)
  yesterday.setDate(yesterday.getDate() - 1)
  const candidates = rows.filter(row => !row.openAt && inJournal(row) &&
    day(row.time) === day(yesterday) && row.content).sort((a,b) => b.time - a.time)
  for (const row of candidates) {
    const clauses = row.content.split(/[，,。！？!?；;\n]/u).map(line => line.trim())
    for (const clause of clauses.reverse()) {
      const match = clause.match(/^(?:我)?明天(?:早上|上午|下午|晚上|中午|一早)?(?:我)?(?:打算|准备|想要|计划|要去|要|想|去|得|就要|有一场|有个|有)?(.{2,32})$/u)
      if (!match || /取消|不去|不想|不用|不打算|不准备|可能|要不要|算了|改期|不确定|不需要|不了|不太|不敢/.test(clause)) continue
      const event = match[1].replace(/了$/, '')
      if (/^(不|没|别|能不能|会不会)/.test(event)) continue
      if (!/答辩|面试|考试|汇报|演出|比赛|约会|见面|聚餐|聚会|开会|搬家|出差|旅行|看展|跑步|夜跑|开学|入职|培训|试讲|彩排|拍摄|打球|见朋友|看电影|做手术|复查|看医生|公里|爬山|烤面包/.test(event)) continue
      if (row.content.slice(row.content.lastIndexOf(clause) + clause.length).match(/取消了|改期了|不去了/)) continue
      return {id:row.id, question:'昨天你说「'+clause+'」，今天怎么样了？'}
    }
  }
  return null
}

const palette=['#a9dadd','#ffda7c','#bbdca6','#b6c9ec','#d5c0ee','#e0d4bb']
export function stamp(mood) {
  const mouth=['M15 23q5 4 10 0','M13 21q7 12 14 0Z','M17 22a3 3 0 1 0 6 0a3 3 0 1 0 -6 0','M15 26q5-5 10 0','M14 24q2-3 4 0t4 0t4 0','M16 24h8'][mood]
  const eyes=['M12 17q2 2 4 0m8 0q2 2 4 0','M11 17q3-5 6 0m6 0q3-5 6 0','M14 15v3m12-3v3','M13 17v2m14-2v2M11 13l4-2m10 0l4 2','M13 15v4m14-4v4M11 12l4-2m10 0l4 2','M11 17h6m6 0h6'][mood]
  return `<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M2 21C0 9 10 2 20 2S39 8 38 21 29 38 19 38 3 34 2 21Z" fill="${palette[mood]}"/><path d="${eyes} ${mouth}" stroke="#39483e" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path stroke="#ed9076" opacity=".65" stroke-width="3" stroke-linecap="round" d="M8 22h2m20 0h2"/></svg>`
}

export function weekMarks(rows,now) {
  const { entries,sample }=letterArchive(rows,now)
  const byDay=new Map(entries.map(row=>[day(row.time),row.mood]))
  const marks=Array.from({length:7},(_,i)=>{
    const date=new Date(now)
    date.setDate(date.getDate()+i-6)
    return { date, mood:byDay.get(day(date)) }
  })
  return { marks,sample,days:marks.filter(m=>m.mood!==undefined).length }
}

export const meadow=`<svg class="meadow" viewBox="0 0 360 168" preserveAspectRatio="none" aria-hidden="true">
  <g class="sky-day">
  <g fill="#fff" opacity=".55"><path d="M229 73q0-10 10-10 3-11 14-8 6 1 7 8 11 0 11 10z"/>
    <path d="M61 80q0-8 9-8 3-9 11-8 7 1 9 8 10 0 10 8z"/></g><circle cx="289" cy="52" r="30" fill="#fff8d9"/><circle cx="289" cy="52" r="22" fill="#ffdb87"/>
  <path d="M25 50q8-7 14 0 4-11 14-4m0-18q6-4 10 2 5-8 10-6" fill="none" stroke="#89a79d" stroke-width="2.2" stroke-linecap="round"/></g>
  <g class="sky-night" fill="#ffedbc">
    <path d="M291 24a24 24 0 1 0 23 35 25 25 0 0 1-23-35"/>
    <path d="M86 51l2 7 6 1-6 2-2 7-2-7-6-2 6-1ZM320 78l2 6 5 1-5 2-2 5-2-5-5-2 5-1ZM47 82l2 4 5 2-5 1-2 5-1-5-4-1 4-2ZM241 18l2 4 4 1-4 2-2 4-1-4-5-2 5-1Z"/>
    <circle cx="109" cy="22" r="2"/><circle cx="21" cy="58" r="1.6"/><circle cx="240" cy="73" r="1.8"/><circle cx="334" cy="26" r="2.4"/><circle cx="84" cy="97" r="1.8"/><circle cx="276" cy="89" r="1.5"/>
  </g>
  <g class="sky-petals" fill="#e99493"><path d="M72 71q-4-10 9-12-1 10-9 12M29 86q10-5 13 6-9 3-13-6M319 78q-6-12 7-13 2 11-7 13M99 22q12-3 13 7-12 0-13-7M249 87q13-5 16 4-11 4-16-4M267 17q-1 12-12 12 3-13 12-12"/></g>
  <path d="M0 109Q52 81 165 123T360 87V168H0" fill="var(--hill0,#cfdfbd)"/>
  <path d="M0 142Q84 154 167 124T360 117V168H0" fill="var(--hill1,#b4d1b5)"/>
  <path d="M0 129Q36 103 130 137T360 139V168H0" fill="var(--hill2,#98bfa2)"/>
  <path d="M157 139C246 141 201 154 240 168H117C131 154 205 149 157 139" fill="var(--hill3,#f7edc8)"/>
  <g fill="none" stroke="#608566" stroke-width="2" stroke-linecap="round"><path d="M39 148l-3-13m3 13l5-7m269 12l1-15m-1 15l-6-8M66 161l3-6m-3 6l-2-5m205-15 3-6m-3 6-3-5"/></g>
  <g fill="#fff9e9"><circle cx="36" cy="133" r="6"/><circle cx="314" cy="136" r="5"/><circle cx="286" cy="156" r="3"/><circle cx="82" cy="134" r="2"/></g>
  <g fill="#f7c36d"><circle cx="36" cy="133" r="2.7"/><circle cx="314" cy="136" r="2.2"/><circle cx="103" cy="147" r="3"/><circle cx="26" cy="158" r="3"/></g>
</svg>`

export function showToday(root,rows,compose,followUp,insight,actions) {
  const $=id=>root.querySelector('#'+id)
  const now=new Date()
  const {marks,days,sample}=weekMarks(rows,now)
  const latest=marks.at(-1).mood
  root.innerHTML=`<div class="today-page">
    <section class="cloud-scene">${meadow}<button class="today-buddy" id="todayBuddy" aria-label="和小云朵说说话"></button>
    <button id="changeLook" aria-label="给小云朵换装"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 7a2.4 2.4 0 1 1 3 2.4L12 10v2m0 0 9 5v2H3v-2Z"/></svg>换装</button></section>
    <section class="prompt"><h2 id="dailyHeading"></h2><p id="dailyNote"></p>
      <div id="moodStrip" aria-label="轻点表情记下心情"></div>
      <div class="write-actions"><button class="primary" id="recordToday"></button><button id="sealToday">寄给未来</button></div>
      <div id="followControls"></div>
    </section>
    <button class="week-mail" id="readWeek"><span class="week-top"><strong>小云朵来信</strong><span id="weekHint"></span></span><span id="weekMarks"></span></button>
  </div>`
  const hour = now.getHours()
  root.querySelector('.cloud-scene').dataset.scene = hour < 5 || hour >= 19 ? 'evening'
    : hour >= 16 ? 'sunset' : hour < 9 ? 'morning' : 'day'
  const host=$('todayBuddy')
  const buddy=mountBuddy(host)
  buddy.setMood(latest)
  host.onclick=$('recordToday').onclick=followUp ? followUp.answer : compose
  $('changeLook').onclick=actions.wardrobe
  $('sealToday').onclick=actions.capsule
  $('dailyHeading').textContent=followUp?.question || (latest===undefined ? '此刻，你的心情是什么颜色？' : '现在的你，感觉怎么样？')
  $('dailyNote').textContent='轻点表情，记下这一刻'
  $('recordToday').textContent=followUp ? '告诉小云朵' : '说说今天'
  if(followUp) {
    for(const [label,handler] of [['回看原文',followUp.recall],['晚点再说',followUp.later],['跳过',followUp.skip]]) {
      const b=text('button',label)
      b.className=handler===followUp.recall?'follow-recall':'follow-action'
      b.onclick=handler
      $('followControls').append(b)
    }
  }
  const strip=$('moodStrip')
  moods.forEach((name,i)=>{
    const b=text('button','')
    b.setAttribute('aria-label','记下'+name)
    b.innerHTML=stamp(i)
    b.append(text('span',name))
    b.onclick=async()=>{
      for(const item of strip.children) item.disabled=true
      buddy.setMood(i)
      try { await actions.quick(i) }
      finally {
        if (strip.isConnected) {
          buddy.setMood(latest)
          for(const item of strip.children) item.disabled=false
        }
      }
    }
    strip.append(b)
  })
  if(actions.saved) {
    buddy.setState('saved',650)
    const undo=text('button','撤销')
    undo.onclick=actions.undo
    const open=text('button','补写一句')
    open.onclick=actions.expand
    $('dailyNote').replaceChildren(text('span','已记下「'+moods[actions.saved.mood]+'」'),open,undo)
    $('dailyNote').setAttribute('role','status')
  }
  $('readWeek').onclick=actions.letters
  $('weekHint').textContent=(sample?'示例 · ':'')+(days?'近 7 天记了 '+days+' 天　›':'记一次，就有回信　›')
  for(const {date,mood} of marks) {
    const node=text('span','')
    if(mood!==undefined) node.innerHTML=stamp(mood)
    else node.append(text('i',''))
    node.append(text('small',day(date)===day(now)?'今':'日一二三四五六'[date.getDay()]))
    node.setAttribute('aria-label',date.toLocaleDateString('zh-CN')+' '+(moods[mood]||'未记录'))
    $('weekMarks').append(node)
  }
  if (insight) {
    const card = text('button','')
    card.className = 'cloud-insight'
    card.append(text('strong','小云朵的发现'),text('span',insight.text),text('small','看看这些日记 ›'))
    card.onclick=insight.open
    root.querySelector('.today-page').append(card)
  }
  if (!insight && !followUp && actions.inspire) {
    const daily = text('section','')
    daily.className = 'day-question'
    const open = text('button','')
    const heading = text('span','今天的一问')
    const question = text('strong',actions.inspire())
    open.id = 'dailyQuestion'
    open.append(heading,question)
    open.onclick = () => actions.answer(question.textContent)
    const swap = text('button','换一题')
    swap.setAttribute('aria-label','换一道问题')
    swap.onclick = () => { question.textContent=actions.inspire(true) }
    question.setAttribute('aria-live','polite')
    daily.append(open,swap)
    root.querySelector('.today-page').append(daily)
  }
  return () => buddy.destroy()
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
function recordThemes(row) {
  if (Array.isArray(row.themes)) return [...new Set(row.themes.filter(t => typeof t === 'string' && t.trim()))];
  return localThemes(row.content || '');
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
  const previous = rows.filter(r => inJournal(r) && day(r.time) < cutoff).sort((a,b) => b.time-a.time);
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
    if (visible.length) history?.shown(visible.map(e => e.target.dataset.id));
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

export function highlights(area, rows, detail, history, titleFor) {
  const latest = rows.find(row => day(row.time) === day(Date.now()))
  const result = recommendations(latest, rows, history, Date.now(), true)
  if (!result.cards.length) return () => {}
  const heading = text('div','')
  heading.className = 'highlight-heading'
  heading.append(text('h2',result.title))
  const deck = text('div','')
  deck.className = 'deck highlight-carousel'
  area.replaceChildren(heading, deck)
  return mountCarousel(deck, heading, result.cards, detail, history, titleFor)
}

function mountCarousel(deck, heading, records, detail, history, titleFor) {
  const observer = new IntersectionObserver(entries => {
    const visible = entries.filter(e => e.isIntersecting && e.intersectionRatio >= 0.5);
    if (visible.length) history?.shown(visible.map(e => e.target.dataset.id));
    for (const entry of visible) observer.unobserve(entry.target);
  }, {threshold: 0.5});
  const cards = records.map(record => {
    const card = text('button','');
    card.className = 'memory highlight-card';
    card.dataset.id = record.id;
    const title = text('strong',record.summary || summarize(record));
    const body = text('span',record.content || '点开查看这条影音日记');
    body.className = 'highlight-body';
    const face = text('span','');
    face.innerHTML=stamp(record.mood);
    face.className = 'highlight-face';
    face.setAttribute('aria-label',moods[record.mood]);
    const when = text('time',new Date(record.time).toLocaleDateString('zh-CN',{month:'long',day:'numeric'}))
    if (title.textContent === body.textContent) body.hidden = true
    card.append(when,title,body,face);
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
