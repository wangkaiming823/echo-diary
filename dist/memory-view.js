import {shortQuote,dateLabel} from './companion-memory.js'
import {deviceStatus,prepareDevice} from './device-companion.js'
import {mountBuddy} from './buddy.js'

function el(tag,copy,cls) {
  const node=document.createElement(tag)
  if(copy)node.textContent=copy
  if(cls)node.className=cls
  return node
}
function button(label,fn,cls) {
  const b=el('button',label,cls)
  b.type='button'
  b.onclick=fn
  return b
}
function field(text,control) {
  const label=el(control.tagName==='BUTTON'?'div':'label',null,'memory-field')
  label.append(el('span',text),control)
  return label
}

export function mountMemory(root,{index,enabled,gentle=true,engine,cloud,care,offline=false,planStore,change,link,
    configure,read,write,review,returnTo,tryStory,wardrobe}) {
  const screen=el('section',null,'memory-book')
  const controller=new AbortController()
  const banner=el('div',null,'memory-hero')
  const friend=el('span'), buddy=mountBuddy(friend)
  const intro=el('div')
  const pair=index.threads.filter(t=>t.sources.length>1)
  const plans=planStore.read()
  const active=new Map(index.threads.map(t=>[t.sources.at(-1).id,t]))
  const appointments=new Map(plans.filter(p=>active.has(p.id)).map(p=>[p.id,p.at]))
  const pending=index.threads.filter(t=>t.status==='pending'||appointments.has(t.sources.at(-1).id))
  const summary=enabled ? (index.notes.length ? index.notes.length+' 篇日记  ·  '+index.people.length+' 位写到的人'
    :'写下一个人或一件事，留到下次接着聊。') : '已暂停。你依然可以照常写日记。'
  intro.append(el('strong',enabled?'小云朵的记忆':'记忆已关闭'),el('p',summary))
  const dress=button('换装',wardrobe,'memory-dress')
  dress.id='changeLook'
  dress.setAttribute('aria-label','给小云朵换装')
  banner.append(friend,intro,dress)
  if (returnTo) screen.append(button('‹ 返回人生复盘',returnTo,'mem-back'))
  screen.append(banner)
  const msg=el('p',null,'memory-status')
  msg.setAttribute('role','status')
  const settings=el('details',null,'memory-prefs')
  const label=el('summary','记忆和提醒')
  const toggle=el('input')
  toggle.type='checkbox'
  toggle.checked=enabled
  const explain=el('small','只在这台设备上关联这个账号的日记。带有保密要求、敏感信息的内容和时间胶囊不参与。关闭后停止回访，原文保留。')
  async function apply(fn,control) {
    if(control)control.disabled=true
    msg.textContent=''
    try {await fn()} catch(err) {
      if(!controller.signal.aborted)msg.textContent=err?.message||'设置没有保存，请再试一次。'
      if(control===toggle)toggle.checked=enabled
    } finally {if(control)control.disabled=false}
  }
  toggle.onchange=()=>apply(()=>configure({memory:toggle.checked}),toggle)
  settings.append(label,field('记住我写过的人和事',toggle),explain)
  if(enabled) {
    const ask=el('input')
    ask.type='checkbox'
    ask.checked=gentle
    ask.onchange=()=>apply(()=>configure({gentle:ask.checked}),ask)
    settings.append(field('隔天关心我挂念的事',ask),
      el('small','昨天还有牵挂时，首页会带回那段话。有时也会收到往日的回声，点开才显示原文。都可以跳过，不发系统通知。'))
  }
  const source=el('select')
  const explanation=el('small')
  source.add(new Option('只整理原文','off'))
  if(cloud)source.add(new Option('云端 · 逐次确认','cloud'))
  const describe=()=>{
    explanation.textContent=source.value==='cloud'?'先核对片段，确认一次只发一次。AI 可能理解错，请以原文为准。':
      source.value==='device'?'写完自动在本机生成回应。模型只读取相关片段，日记不传出设备。':'保留原话、关联和回访。这里不会出现自动生成的回复。'
  }
  if(engine==='device')source.add(new Option('本机生成','device'))
  source.value=engine
  describe()
  source.onchange=()=>{describe();apply(()=>configure({companion:source.value}),source)}
  const model=el('div',null,'memory-model')
  if(enabled && !offline) {
    settings.append(field('小云朵的回应',source),explanation,model)
    deviceStatus().then(state=>{
      if(controller.signal.aborted)return
      if(state==='available'&&engine!=='device'){
        source.add(new Option('本机生成','device'))
      } else if (['downloadable','downloading'].includes(state)) {
        const prepare=button('准备本机模型',async()=>{
          prepare.disabled=true
          try {
            await prepareDevice(value=>{prepare.textContent='准备中 '+Math.round(value*100)+'%'},controller.signal)
            if(!controller.signal.aborted)await configure({companion:'device'})
          } catch(error) {
            prepare.disabled=false
            prepare.textContent=error?.code==='gesture'?'继续准备下一个组件':'重新准备本机模型'
          }
        })
        model.append(prepare,el('small','由浏览器下载语言模型和所需语言包，可能较大。建议使用无线网络。'))
      } else if(state==='unavailable'&&(engine==='device'||!cloud)) {
        model.append(el('small','此设备暂不支持浏览器本机模型。'))
      }
    })
  }
  function notificationOptions() {
    if(!enabled||!care.supported()&&!care.pending())return
    const local=el('input')
    local.type='checkbox'
    const note=el('small')
    const updated=()=>{
      local.checked=care.enabled()||care.pending()
      note.textContent=care.pending()?'有未完成的取消操作，联网后再点一次关闭。':
        '约定日或计划当晚约 19 点提醒。仅传随机标识、浏览器订阅和时间。锁屏不显示日记。系统可能延迟送达。'
    }
    updated()
    local.onchange=()=>apply(async()=>{
      try {
        if(local.checked)await care.enable(index.reminders)
        else await care.disable()
      }finally{updated()}
      if(local.checked&&!care.pending())msg.textContent='已开启。关闭网页后也会尝试提醒你。'
    },local)
    settings.append(field('到时提醒我',local),note)
  }
  notificationOptions()
  settings.open=!enabled||!!returnTo
  settings.append(msg)
  if(enabled) {
    const see=button('',review,'memory-review')
    see.append(el('strong','人生复盘'),el('span',pair.length?pair.length+' 件事有了后来  ›':'回看人与事  ›'))
    screen.append(see)
  }
  screen.append(settings)
  if (enabled) {
    const list=el('div',null,'memory-list')
    const describe=t=>{
      const row=t.sources.at(-1)
      const due=appointments.get(row.id) || t.due
      if (due) return dateLabel(due)+' · 待回访'
      return (t.status==='resolved'?'有了结果':t.sources.length>1?'有了后续':'日记')+' · '+dateLabel(row.time)
    }
    const openSource=row=>button(dateLabel(row.time)+'   '+shortQuote(row.content,47),()=>read(row),'memory-original')
    function editor(t) {
      const box=el('details',null,'memory-story')
      const head=el('summary')
      const title=el('div')
      const row=t.sources.at(-1)
      title.append(el('small',describe(t)),el('strong',shortQuote(row.content,40)))
      head.append(title)
      box.append(head)
      box.ontoggle=()=>{
        if(!box.open||box.childElementCount>1)return
        const sources=el('div',null,'memory-sources')
        for(const s of t.sources)sources.append(openSource(s))
        const tools=el('div',null,'memory-tools')
        const changeItem=(name,add=true)=>apply(()=>change(name,t.sources.map(s=>s.id),add))
        tools.append(button('写后续',()=>write(t)))
        if(pending.includes(t))tools.append(button('不再追问',()=>changeItem('dismissed')))
        const fix=el('details',null,'memory-fix')
        fix.append(el('summary','调整关联'))
        const which=el('select'),dest=el('select')
        for (const s of [...t.sources].reverse())which.add(new Option(dateLabel(s.time)+' '+shortQuote(s.content,26),s.id))
        const refresh=()=>{
          const current=t.sources.find(s=>s.id===which.value)
          dest.replaceChildren(new Option('单独成篇，不自动关联',''),new Option('恢复自动判断','auto'))
          for(const older of index.notes) if(older.time<current.time)
            dest.add(new Option(dateLabel(older.time)+' '+shortQuote(older.content,26),older.id))
        }
        which.onchange=refresh
        refresh()
        fix.append(field('这篇',which),field('接在哪篇之后',dest),
          button('确定关联',()=>apply(()=>link(which.value,dest.value==='auto'?null:dest.value))))
        const forget=button('忘记这件事',()=>{
          const hiding=el('div',null,'memory-forget')
          hiding.append(el('small','这 '+t.sources.length+' 篇将从记忆、复盘和回访中移除。日记原文会保留。'),
            button('确认忘记',()=>changeItem('hidden')),button('取消',()=>{hiding.remove();forget.hidden=false}))
          box.append(hiding)
          forget.hidden=true
        })
        tools.append(forget)
        box.append(sources,tools,fix)
      }
      return box
    }
    function group(label,items) {
      if(!items.length)return
      list.append(el('h3',label+' · '+items.length))
      let offset=0
      const more=button('再看几篇',show,'memory-more')
      function show() {
        more.remove()
        for(const t of items.slice(offset,offset+6))list.append(editor(t))
        offset+=6
        if(offset<items.length)list.append(more)
      }
      show()
    }
    const ask=new Set(pending)
    group('还惦记着',pending)
    group('记得的事',index.threads.filter(t=>!ask.has(t)))
    if(!index.notes.length)list.append(button('先说一件事',()=>write(null),'memory-start'))
    screen.append(list)
    if(index.hidden.length) {
      const hidden=el('details',null,'memory-hidden')
      hidden.append(el('summary','不参与记忆的日记 · '+index.hidden.length))
      for(const row of index.hidden){
        const time=new Date(row.time).toLocaleString('zh-CN',{hour12:false})
        hidden.append(field(time,button('恢复',()=>apply(()=>change('hidden',[row.id],false)))))
      }
      screen.append(hidden)
    }
    if (tryStory)screen.append(button('用虚构日记试一试',tryStory,'memory-more'))
  }
  root.append(screen)
  return ()=>{controller.abort();buddy.destroy()}
}
