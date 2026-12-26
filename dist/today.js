import {mountBuddy} from './buddy.js'
import {stamp, weekMarks} from './journal.js'
import {moods} from './storage.js'
import {afterMood, photoQuestion, motifFor, isMoment, stampNames} from './moments.js'
import {postage} from './stamps.js'
import {landscape,mountLandscape} from './garden-scene.js'
import {choiceIcon} from './seeds.js'

const text = (tag,value) => { const el=document.createElement(tag);el.textContent=value;return el }
const icons = {
  swap:'M4 11a8 8 0 0 1 13.8-4.6L20 9m0-5v5h-5M20 13a8 8 0 0 1-13.8 4.6L4 15m0 5v-5h5',
  future:'M21 3 3 10l7 4 4 7Zm0 0L10 14',
  review:'M4 5c4-1 6 0 8 1 2-1 4-2 8-1v14c-3-1-6-1-8 1-2-2-5-2-8-1Zm8 1v14',
  mail:'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2ZM3 6l9 7 9-7',
}
const icon = id => '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[id]+'"/></svg>'

export function showToday(root,rows,followUp,insight,actions) {
  const $=id=>root.querySelector('#'+id)
  const now = new Date()
  const {marks,days}=weekMarks(rows,now)
  const latest=marks.at(-1).mood
  const moments=rows.filter(isMoment)
  const themes=new Set(moments.map(motifFor))
  const hasNotes=rows.some(r=>!r.openAt)
  const page = document.createElement('div')
  page.className='today-page'
  page.innerHTML=`
    <section class="cloud-scene garden-sky">${landscape}
      <div class="garden-front" aria-hidden="true"></div>
      <button class="today-buddy" id="todayBuddy" aria-label="摸摸小云朵，下一场花雨"></button>
      <span class="cloud-token" aria-hidden="true"></span>
      <div class="cloud-rain" aria-hidden="true"></div>
      <button id="gardenGate"><span>花园 <b>›</b></span></button>
      <button class="mail-guest" hidden></button>
      <button id="homeReview">${icon('review')}人生复盘</button>
      <button id="cloudHome" aria-label="小云朵的记忆"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" stroke="currentColor" fill="none" stroke-width="1.7"><path d="M7 19h10a5 5 0 0 0 1-10 7 7 0 0 0-13-1 5.7 5.7 0 0 0 2 11Z"/><path d="M10 11v2m4-2v2" stroke-linecap="round"/></svg>记忆</button>
    </section>
    <section class="desk">
      <div class="opening">
        <button id="dailyQuestion" aria-label="从这句话开始写"></button>
        <div class="opening-copy">
          <div><span id="openingLabel"></span><button id="nextOpening" aria-label="换一道问题">${icon('swap')}换一题</button></div>
          <button id="dailyHeading"></button>
        </div>
      </div>
      <div id="seedChoices" role="group" aria-label="选个开头" hidden></div>
      <div id="cloudFollow"></div>
      <div id="followControls"></div>
      <div id="oneLine"></div>
    </section>
    <section class="quick-check" hidden>
      <div id="dailyNote"></div><div id="moodStrip" aria-label="轻点表情记下心情"></div>
    </section>
    <section class="desk-links">
      <button id="openAlbum"><span class="stamp-pile"></span><span><strong>我的邮票册</strong><small></small></span></button>
      <button id="sealToday">${icon('future')}寄给未来</button>
    </section>
    <button class="week-mail" id="readWeek"><span class="week-top"><strong>${icon('mail')}日记回顾</strong><span id="weekHint"></span></span><span id="weekMarks"></span></button>`
  root.replaceChildren(page)
  const hour=now.getHours()
  page.querySelector('.cloud-scene').dataset.scene = hour < 5 || hour >= 19 ? 'evening'
    : hour >= 16 ? 'sunset' : hour < 9 ? 'morning' : 'day'
  const buddy = mountBuddy($('todayBuddy'))
  buddy.setMood(latest)
  $('homeReview').onclick=actions.review
  $('cloudHome').onclick=actions.memory
  const garden=mountLandscape(page.querySelector('.cloud-scene'),buddy,actions)
  const stopCare=followUp?.care?.($('cloudFollow'))
  $('sealToday').onclick = actions.capsule
  $('openAlbum').onclick = actions.album
  const pile = page.querySelector('.stamp-pile')
  const featured=actions.past ? [motifFor(actions.past.row)] : []
  const pileIds = [...new Set([...featured,...themes, 'flower', 'sea'])].slice(0,2)
  for(const id of pileIds.reverse()) pile.append(postage(id))
  $('openAlbum').querySelector('small').textContent=actions.past ? '翻回'+actions.past.label+' ›' : themes.size ? '收到了 '+themes.size+' 种图案' : '写一句，收一枚'
  let opening = followUp ? {id:followUp.motif||'letter',question:followUp.question,placeholder:'和小云朵说说后来…'} :
    actions.saved ? afterMood(actions.saved.mood) : actions.inspire()
  const slot=$('oneLine')
  const swap=$('nextOpening')
  const note=$('dailyNote')
  const quick=page.querySelector('.quick-check')
  const title=$('dailyHeading')
  const choices=$('seedChoices')
  const desk=page.querySelector('.desk')
  let lastArt, lastPose, writing=false, ready=false
  function renderHeading(label,question,id,locked) {
    if (lastArt!==id) {
      $('dailyQuestion').replaceChildren(postage(id))
      lastArt=id
    }
    if (title.textContent!==question) title.textContent=question
    if ($('openingLabel').textContent!==label) $('openingLabel').textContent=label
    swap.hidden=!!(followUp || locked || actions.saved)
    choices.hidden=!!(locked||!choices.childElementCount)
    desk.classList.toggle('has-seeds',!choices.hidden)
  }
  function showQuestion(){
    const label=opening.name?'我选了「'+opening.name+'」':opening.choices?'写一句，种一朵花':'今天的一问'
    renderHeading(followUp?.label|| (actions.saved?'再说一句':label),opening.question,opening.id,false)
  }
  function drawChoices() {
    choices.replaceChildren()
    const first=opening
    for (const item of first.choices||[]) {
      const b=text('button','')
      b.disabled=!ready
      b.setAttribute('aria-pressed','false')
      b.innerHTML=choiceIcon(item.icon)
      b.append(text('span',item.name))
      b.onclick=()=>{
        if(writing || editor.isConcealed())return
        const reset=opening===item
        opening=reset?first:item
        for(const other of choices.children)other.setAttribute('aria-pressed',String(!reset&&other===b))
        showQuestion()
        slot.querySelector('textarea').placeholder=opening.placeholder
        if(reset)return garden.clear()
        garden.shower(item.icon)
        editor.focus()
      }
      choices.append(b)
    }
  }
  drawChoices()
  showQuestion()
  swap.onclick = () => {
    garden.clear()
    opening=actions.inspire(true)
    drawChoices()
    showQuestion()
    slot.querySelector('textarea').placeholder=opening.placeholder
  }
  if (followUp) {
    for (const [label,handler] of [['回看原文',followUp.recall],['晚点再说',followUp.later],['跳过',followUp.skip]]) {
      const b=text('button',label)
      b.onclick=handler
      $('followControls').append(b)
    }
  }
  function quickLine() {
    note.replaceChildren()
    if (actions.saved) {
      const undo=text('button','撤销')
      undo.onclick=actions.undo
      const open=text('button','补写一句')
      open.onclick=()=>editor.focus()
      note.append(text('span','已记下「'+moods[actions.saved.mood]+'」'),open,undo)
      note.setAttribute('role','status')
    } else note.textContent='只记心情也可以'
  }
  quickLine()
  const onState = state => {
    const {text:body,media,mood,capturing,concealed}=state
    const changes=!!body.trim() || !!media.length
    writing = changes || capturing
    garden.previewMood(!concealed&&changes&&!capturing?mood:null,concealed)
    quick.hidden=writing || concealed
    const pose=capturing?'listening':'idle'
    if (lastPose!==pose) { buddy.setState(pose);lastPose=pose }
    buddy.setMood(writing || state.manual ? mood : latest)
    for(const b of $('followControls').children) b.disabled=writing||concealed
    $('cloudFollow').hidden=concealed
    for(const b of page.querySelectorAll('.cloud-scene button')) b.disabled=capturing
    if (concealed) renderHeading('上次的草稿','要接着刚才那一句写吗？','letter',true)
    else if (capturing) renderHeading('我在听','慢慢说，松手就能留下声音。',opening.id,true)
    else if (!changes) showQuestion()
    else if (media.some(m=>m.type?.startsWith('image/')) && !body.trim()) renderHeading('从照片开始',photoQuestion,'letter',true)
    else if (followUp) renderHeading('写下后续',opening.question,opening.id,true)
    else {
      const id=motifFor({content:body,mood,media})
      renderHeading('这一刻的邮票 · '+stampNames[id],
        media.length && !body.trim()?'想给这段声音或画面配句话吗？':opening.question,id,true)
    }
  }
  const editor=actions.writer(slot,{
    placeholder:opening.placeholder,followUp,onState,
    // Retain the chosen starter with an unfinished line. A question drawn
    // from a personal follow-up is always read afresh from the source entry.
    getOpening:()=>followUp ? undefined : {id:opening.id,question:opening.question,placeholder:opening.placeholder},
    restoreOpening(saved) {
      if (!followUp && Object.hasOwn(stampNames,saved.id) &&
          typeof saved.question==='string' && typeof saved.placeholder==='string') {
        opening={id:saved.id,question:saved.question,placeholder:saved.placeholder}
        choices.replaceChildren()
      }
    },
  })
  slot.querySelector('textarea').setAttribute('aria-describedby','dailyHeading')
  editor.ready.then(()=>{
    ready=true
    for(const b of choices.children)b.disabled=false
  })
  $('dailyQuestion').onclick=title.onclick=()=>editor.focus()
  const strip=$('moodStrip')
  moods.forEach((name,i)=>{
    const b=text('button','')
    b.setAttribute('aria-label','记下'+name)
    b.innerHTML=stamp(i)
    b.append(text('span',name))
    b.onclick=async()=>{
      if (writing || editor.isConcealed()) return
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
  if (actions.saved) buddy.setState('saved',650)
  $('readWeek').onclick=actions.letters
  $('weekHint').textContent=days ? '近 7 天记了 '+days+' 天　›' : hasNotes ? '翻翻以前的日记　›' : '按周或月翻阅　›'
  $('weekMarks').hidden=!days
  for(const {date,mood} of marks) {
    const node=text('span','')
    if(mood!==undefined) node.innerHTML=stamp(mood)
    else node.append(text('i',''))
    node.append(text('small',date.toDateString()===now.toDateString()?'今':'日一二三四五六'[date.getDay()]))
    node.setAttribute('aria-label',date.toLocaleDateString('zh-CN')+' '+(mood===undefined?'未记录':moods[mood]))
    $('weekMarks').append(node)
  }
  if (insight) {
    const card = text('button','')
    card.className = 'cloud-insight'
    card.append(text('strong','小云朵的发现'),text('span',insight.text),text('small','看看这些日记 ›'))
    card.onclick=insight.open
    page.append(card)
  }
  return {editor, followId:followUp?.id,
    canStart:()=>ready&&!followUp&&!actions.saved&&!editor.isActive()&&!editor.isConcealed(),
    begin(starter){
      if(starter) {
        opening=starter
        drawChoices()
        showQuestion()
        slot.querySelector('textarea').placeholder=opening.placeholder
        garden.shower('heart')
      }
      editor.focus()
    },
    setCheckIn(value){
    if(!followUp||!value)return
    stopCare?.()
    $('cloudFollow').replaceChildren()
    followUp.label='小云朵来赴约了 · AI'
    opening.question=value
    showQuestion()
  },destroy() {stopCare?.(); garden.destroy(); editor.destroy(); buddy.destroy()}}
}
