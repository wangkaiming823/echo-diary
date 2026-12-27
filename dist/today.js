import {mountBuddy} from './buddy.js'
import {stamp, weekMarks} from './journal.js'
import {moods} from './storage.js'
import {afterMood, photoQuestion, stampNames} from './moments.js'
import {landscape} from './garden-scene.js'

const text = (tag,value) => {
  const el=document.createElement(tag)
  el.textContent=value
  return el
}

export function showToday(root,rows,followUp,actions) {
  const page = document.createElement('div')
  page.className='today-page'
  page.innerHTML=`
    <section class="cloud-scene garden-sky">
      ${landscape}
      <button class="today-buddy" id="todayBuddy" aria-label="小云朵的记忆与提醒"></button>
    </section>
    <section class="desk" aria-label="记录今天">
      <div class="opening">
        <label for="todayWords" id="dailyQuestion">
          <span id="openingLabel" hidden></span>
          <span id="dailyHeading"></span>
        </label>
        <button id="nextOpening" aria-label="换一个问题" title="换一个问题">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11a8 8 0 0 1 13.8-4.6L20 9m0-5v5h-5M20 13a8 8 0 0 1-13.8 4.6L4 15m0 5v-5h5"/></svg>
        </button>
      </div>
      <div id="cloudFollow"></div>
      <div id="followControls"></div>
      <div id="oneLine"></div>
    </section>
    <section class="quick-check" hidden>
      <div id="dailyNote"></div>
      <div id="moodStrip" role="group" aria-label="轻点表情记下心情"></div>
    </section>`
  root.replaceChildren(page)
  const $=id=>page.querySelector('#'+id)
  const now=new Date()
  const latest=weekMarks(rows,now).marks.at(-1).mood
  const hour=now.getHours()
  page.querySelector('.cloud-scene').dataset.scene = hour < 5 || hour >= 19 ? 'evening'
    : hour >= 16 ? 'sunset' : hour < 9 ? 'morning' : 'day'
  const buddy = mountBuddy($('todayBuddy'))
  buddy.setMood(latest)
  $('todayBuddy').onclick=actions.memory
  const stopCare=followUp?.care?.($('cloudFollow'))

  let opening = followUp ? {id:followUp.motif||'letter',question:followUp.question,placeholder:'和小云朵说说后来…'} :
    actions.saved ? afterMood(actions.saved.mood) : actions.inspire()
  const slot=$('oneLine')
  const swap=$('nextOpening')
  const note=$('dailyNote')
  const quick=page.querySelector('.quick-check')
  const title=$('dailyHeading')
  const label=$('openingLabel')
  const strip=$('moodStrip')
  let writing=false, lastPose
  function heading(question,context='',locked=true) {
    if(title.textContent!==question)title.textContent=question
    if(label.textContent!==context)label.textContent=context
    label.hidden=!context
    swap.hidden=!!(followUp||locked||actions.saved)
  }
  function showQuestion(){
    heading(opening.question,followUp?.label||'',false)
  }
  showQuestion()
  swap.onclick=()=>{
    opening=actions.inspire(true)
    showQuestion()
    slot.querySelector('textarea').placeholder=opening.placeholder
  }
  if (followUp) {
    for (const [copy,handler] of [['回看原文',followUp.recall],['晚点再说',followUp.later],['跳过',followUp.skip]]) {
      const b=text('button',copy)
      b.onclick=handler
      $('followControls').append(b)
    }
  }

  if (actions.saved) {
    const undo=text('button','撤销')
    undo.onclick=actions.undo
    const open=text('button','补写一句')
    open.onclick=()=>editor.focus()
    note.append(text('span','已记下「'+moods[actions.saved.mood]+'」'),open,undo)
    note.setAttribute('role','status')
  } else note.textContent='轻点一下，记下心情'

  // A real anniversary may offer one quiet return. Its source stays hidden until opened.
  const past=actions.past
  const letter=past&&text('button',past.label+' · 回声  ›')
  if(letter){
    letter.className='past-letter'
    letter.hidden=true
    letter.onclick=actions.visit
    page.append(letter)
  }
  const onState=({text:body,media,mood,capturing,concealed,manual,busy})=>{
    const changes=!!body.trim() || !!media.length
    writing=changes||capturing
    quick.hidden=writing||concealed
    if(letter)letter.hidden=quick.hidden||busy
    const pose=capturing?'listening':'idle'
    if(lastPose!==pose){buddy.setState(pose);lastPose=pose}
    buddy.setMood(writing||manual?mood:latest)
    $('todayBuddy').disabled=capturing||busy
    $('followControls').hidden=writing||concealed||busy
    $('cloudFollow').hidden=concealed||writing
    if(concealed)heading('继续上次的草稿？')
    else if(capturing)heading('我在听，松手结束。')
    else if(!changes)showQuestion()
    else if(followUp)heading(opening.question,'写下后续')
    else if(body.trim())heading(opening.question)
    else if(media.some(m=>m.type?.startsWith('image/')))heading(photoQuestion)
    else heading('想给这段声音或画面配句话吗？')
  }
  const editor=actions.writer(slot,{
    placeholder:opening.placeholder,followUp,onState,
    // The question stays with unfinished writing. Personal follow-ups are always
    // read again from their source, never from the ordinary draft's prompt.
    getOpening:()=>followUp ? undefined : opening,
    restoreOpening(saved) {
      if (!followUp && Object.hasOwn(stampNames,saved.id) &&
          typeof saved.question==='string' && typeof saved.placeholder==='string') {
        opening={id:saved.id,question:saved.question,placeholder:saved.placeholder}
      }
    },
  })
  let ready=false
  editor.ready.then(()=>{ready=true})
  const words=slot.querySelector('textarea')
  words.id='todayWords'
  words.setAttribute('aria-describedby','dailyHeading')
  moods.forEach((name,i)=>{
    const b=text('button','')
    b.setAttribute('aria-label','记下'+name)
    b.setAttribute('aria-pressed',String(actions.saved?.mood===i))
    b.innerHTML=stamp(i)
    b.append(text('span',name))
    b.onclick=async()=>{
      if(writing||editor.isConcealed()||editor.isRecording())return
      for(const item of strip.children)item.disabled=true
      buddy.setMood(i)
      try {await actions.quick(i)}
      finally {
        if(strip.isConnected){
          buddy.setMood(latest)
          for(const item of strip.children)item.disabled=false
        }
      }
    }
    strip.append(b)
  })
  if(actions.saved)buddy.setState('saved',650)
  return {
    editor,followId:followUp?.id,
    canStart:()=>ready&&!actions.saved&&!followUp&&!editor.isActive()&&!editor.isConcealed(),
    setCheckIn(value){
      if(!followUp||!value)return
      stopCare?.()
      $('cloudFollow').replaceChildren()
      followUp.label='小云朵来赴约了 · AI'
      opening.question=value
      if(!editor.isConcealed()&&!writing)showQuestion()
    },
    destroy(){stopCare?.();editor.destroy();buddy.destroy()},
  }
}
