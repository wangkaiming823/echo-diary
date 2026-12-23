// The only data source is the authenticated aggregate report. Whitelist
// numeric fields and ISO dates so extra properties never enter the UI or CSV.
const $ = selector => document.querySelector(selector)
const integer = new Intl.NumberFormat('zh-CN')
const ratio = new Intl.NumberFormat('zh-CN', {style:'percent', maximumFractionDigits:1})
const day = 86400000
const count = n => integer.format(n)
const fields = ['visitors','writers','asked','added','firstVisitors','firstWriters',
  'visitorReturns','writerReturns','writerRepeats']
const tallies = [...fields, 'matureVisitors','matureWriters']
const state = {range:14, report:null, mode:'rates', index:0, request:null}

function percent(n, d) {
  if (!d) return '—'
  if (n>0 && n/d<.001) return '<0.1%'
  if (n!==d && n/d>.999) return '>99.9%'
  return ratio.format(n/d)
}
function dateKey(value) {
  if (typeof value!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
      !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0,10)!==value)
    throw Error('invalid date')
  return value
}
function readCounts(obj, columns) {
  const result={}
  for (const name of columns) {
    if (!Number.isSafeInteger(obj[name]) || obj[name]<0) throw Error('invalid count')
    result[name]=obj[name]
  }
  return result
}
function parseReport(data, size) {
  const today = dateKey(data.today)
  const since = data.since === null ? null : dateKey(data.since)
  if (!Number.isSafeInteger(data.generatedAt) || !Number.isFinite(+new Date(data.generatedAt)) ||
      !Array.isArray(data.days) || data.days.length!==size) throw Error('invalid report')
  const days = data.days.map((item,i)=>{
    const date=dateKey(item.date)
    if (Date.parse(date)!==Date.parse(today)-(size-1-i)*day) throw Error('invalid window')
    const tracked = !!since && date>=since
    const mature = tracked && i<size-2
    return {date,tracked,mature,...readCounts(item,fields)}
  })
  return {today,since,generatedAt:data.generatedAt,totals:readCounts(data.totals,tallies),days}
}
function txt(tag, text, cls='') {
  const el=document.createElement(tag)
  el.className=cls
  el.textContent=text
  return el
}
function vector(tag, attrs={}) {
  const el=document.createElementNS('http://www.w3.org/2000/svg', tag)
  for (const [k,v] of Object.entries(attrs)) el.setAttribute(k,v)
  return el
}
function label(d, year=false) {
  const [y,m,j]=d.split('-').map(Number)
  return (year ? y+' 年 ' : '')+m+' 月 '+j+' 日'
}
function showKpi(id, n, d, caption, rateLabel) {
  const host=$(id)
  const value=host.querySelector('.count')
  value.textContent=count(n)
  value.append(txt('span','个浏览器'))
  host.querySelector('.base').textContent=caption
  const ring=host.querySelector('.ring')
  const svg=vector('svg',{viewBox:'0 0 100 100','aria-hidden':true})
  const arc={cx:50,cy:50,r:45,pathLength:100}
  svg.append(vector('circle',arc))
  if (n && d) svg.append(vector('circle',{...arc,'data-rate':'',
    'stroke-dasharray':(100*n/d)+' 100',transform:'rotate(-90 50 50)'}))
  ring.replaceChildren(svg,d ? txt('b',percent(n,d)) : txt('small','暂无比率'))
  ring.setAttribute('role','img')
  ring.setAttribute('aria-label',rateLabel+(d?percent(n,d):'暂无比率'))
}
function overview({totals:t,days,since,today,generatedAt}) {
  const firstDay=days[0].date
  $('#period').textContent=label(firstDay,true)+' – '+label(today,firstDay.slice(0,4)!==today.slice(0,4))+' · 北京时间'
  showKpi('#second',t.added,t.asked,
    '共 '+count(t.asked)+' 个浏览器看到追问','补写率')
  showKpi('#return',t.writerReturns,t.matureWriters,
    t.matureWriters ? '完成观察的首次写作浏览器 '+count(t.matureWriters)+' 个' :
    t.firstWriters ? '首写 '+count(t.firstWriters)+' 个，均在观察中' : '暂无首次写作记录','次日回访率')
  const summary=$('#summary')
  summary.replaceChildren()
  const add=(name,value,text)=>{
    const box=txt('div','')
    box.append(txt('dt',name),txt('dd',value),txt('small',text))
    summary.append(box)
  }
  const of=(n,d)=>d ? count(n)+' / '+count(d)+' 个' : '暂无比率'
  add('打开日记',count(t.visitors),'首次参与 '+count(t.firstVisitors)+' 个')
  add('写下日记',count(t.writers),'首次写作 '+count(t.firstWriters)+' 个')
  add('补写占全部作者',percent(t.added,t.writers),of(t.added,t.writers))
  add('首访后次日回访',percent(t.visitorReturns,t.matureVisitors),of(t.visitorReturns,t.matureVisitors))
  add('首写后次日再写',percent(t.writerRepeats,t.matureWriters),of(t.writerRepeats,t.matureWriters))
  const pending=t.firstWriters-t.matureWriters
  const note=[]
  if (since && since>firstDay) note.push('从 '+label(since)+' 开始统计。')
  if (pending>0) note.push('今天和昨天首次写作的 '+count(pending)+' 个浏览器仍在观察中，暂未计入回访率。')
  $('#chart-note').textContent=note.join('')
  const when=new Date(generatedAt)
  $('#updated').dateTime=when.toISOString()
  $('#updated').textContent='更新于 '+when.toLocaleString('zh-CN',{
    timeZone:'Asia/Shanghai',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false,
  })
}

function reading(d) {
  const time=txt('time',label(d.date))
  time.dateTime=d.date
  const detail=$('#reading')
  detail.replaceChildren(time)
  const rows=[
    ['补写第二句',d.added,d.asked,'看到追问',false],
    ['写后次日回访',d.writerReturns,d.firstWriters,'首次写作',true],
  ]
  const spoken=[time.textContent]
  for (const [name,n,total,subject,isReturn] of rows) {
    const waiting=isReturn && !d.mature
    const box=txt('div','','leg-pair')
    const cap=txt('div',name,'legend'+(isReturn?' warm':''))
    const body=txt('div','','leg-body')
    const result=!d.tracked ? '未统计' : waiting ? '观察中' :
      state.mode==='counts' ? count(n)+' 个' : percent(n,total)
    const extra=!d.tracked ? '' : waiting ? (d.date===state.report.today ?
      subject+' '+count(total)+' 个' : '目前 '+count(n)+' / '+count(total)+' 个') :
      state.mode==='counts' ? subject+' '+count(total)+' 个' : count(n)+' / '+count(total)+' 个'
    spoken.push(name+result+'，'+extra)
    body.append(txt('b',result),txt('span',extra,'detail-rate'))
    box.append(cap,body)
    detail.append(box)
  }
  $('#day-picker').setAttribute('aria-valuetext',spoken.join('。'))
}

const svgText = (x,y,label,anchor='middle')=>{
  const t=vector('text',{x,y,class:'tick','text-anchor':anchor})
  t.textContent=label
  return t
}
const niceMax = n=>{
  if (n<=4) return 4
  const power=10**Math.floor(Math.log10(n/4))
  return 4*power*[1,2,2.5,5,10].find(s=>s*power>=n/4 && Number.isInteger(s*power))
}
let selectPoint
function renderPlot() {
  if (!state.report || $('#view').hidden) return
  const host=$('#graph')
  const slider=$('#day-picker')
  const {days,totals}=state.report
  const rates=state.mode==='rates'
  const width=host.clientWidth
  const height=host.clientHeight
  if (!width || !height) return
  const n=days.length
  const add=days.map(d=>!d.tracked ? null : !rates ? d.added : d.asked ? 100*d.added/d.asked : null)
  const ret=days.map(d=>!d.mature ? null : !rates ? d.writerReturns : d.firstWriters ? 100*d.writerReturns/d.firstWriters : null)
  const empty=!totals.visitors || ![...add,...ret].some(v=>v!==null)
  host.replaceChildren()
  $('#plot-tip').textContent=empty ? '' : '点选图表可查看当天数量。'+(rates?'缺少分母时不绘制比率。':'')
  selectPoint=null
  slider.disabled=empty
  if (empty) {
    const box=txt('div','','empty')
    box.innerHTML='<svg aria-hidden="true" viewBox="0 0 90 55"><circle cx="61" cy="19" r="13" fill="#f6cfa7"/><path d="M5 42 Q24 7 53 33 Q62 39 79 38V47H5Z" fill="#d9e8d9"/><path d="M10 46Q38 45 50 35T84 31V48H10Z" fill="#b9d2c1"/><path d="M8 27h20q7-7-1-9-4-11-13-2-10 0-6 11Z" fill="white" stroke="#71937f" stroke-width="1.6"/></svg>'
    box.append(txt('strong',!totals.visitors?'等待第一位参与者':'还没有可计算的比率'),
      txt('p',!totals.visitors?'收到统计后，这里会出现每日趋势。':'看到追问或完成次日观察后，就能查看趋势。'))
    host.append(box)
    reading(days[n-1])
    return
  }
  const max=rates?100:niceMax(Math.max(...add,...ret))
  const left=rates?46:Math.max(26,8*String(max).length+11)
  const right=width-19
  const top=13, bottom=height-29
  const px=i=>left+(right-left)*i/(n-1)
  const py=v=>bottom-(bottom-top)*v/max
  const svg=vector('svg',{viewBox:'0 0 '+width+' '+height,'aria-hidden':true})
  for (let i=0;i<5;i++) {
    const v=max*i/4
    const y=py(v)
    svg.append(vector('path',{d:'M'+left+' '+y+'H'+right,class:'rule','stroke-dasharray':i?'4 4':'none'}),
      svgText(left-9,y+4,v+(rates?'%':''),'end'))
  }
  const ticks=Math.min(n,Math.max(2,Math.floor((right-left)/66)+1))
  for(let j=0;j<ticks;j++){
    const i=Math.round(j*(n-1)/(ticks-1))
    const [month,day]=days[i].date.slice(5).split('-')
    svg.append(svgText(px(i),height-4,Number(month)+'/'+Number(day)))
  }
  const marker=vector('line',{y1:top-5,y2:bottom+5,stroke:'#99a69b','stroke-dasharray':'3 4'})
  svg.append(marker)
  const point=(x,y,second,color,size)=>{
    const attrs={fill:color,stroke:'#fff','stroke-width':1.5}
    return second ? vector('rect',{...attrs,x:x-size,y:y-size,width:size*2,height:size*2,rx:1,transform:'rotate(45 '+x+' '+y+')'})
      : vector('circle',{...attrs,cx:x,cy:y,r:size})
  }
  for(const [values,warm,color] of [[add,false,'#296e4e'],[ret,true,'#ba572a']]) {
    let d=''
    const dots=[]
    values.forEach((v,i)=>{
      if (v===null) return
      const x=px(i),y=py(v)
      d+=(values[i-1]==null?'M':'L')+x+' '+y
      if(n<=30 || (values[i-1]==null && values[i+1]==null))
        dots.push(point(x,y,warm,color,n<=14?4:3))
    })
    if (d) svg.append(vector('path',{d,fill:'none',stroke:color,'stroke-width':'2.4','stroke-linejoin':'round','stroke-linecap':'round'}),...dots)
  }
  const active=vector('g')
  svg.append(active)
  host.append(svg)
  slider.min=0
  slider.max=n-1
  slider.style.left=left+'px'
  slider.style.width=(right-left)+'px'
  selectPoint=(index)=>{
    const x=px(index)
    state.index=index
    slider.value=index
    marker.setAttribute('x1',x)
    marker.setAttribute('x2',x)
    active.replaceChildren()
    if (add[index]!=null) active.append(point(x,py(add[index]),false,'#296e4e',5.5))
    if (ret[index]!=null) active.append(point(x,py(ret[index]),true,'#ba572a',4.8))
    reading(days[index])
  }
  selectPoint(state.index)
}

const columns=['日期','打开日记','写下日记','看到追问','补写成功','补写率','补写占全部作者','首次参与','首次写作','次日观察','首访次日回来','首访次日回访率','首写次日回来','写后次日回访率','首写次日再写','次日再写率']
function tableRow(d) {
  if (!d.tracked) return columns.map((_,i)=>i===0?d.date:i===9?'统计前':'')
  const results = d.mature ? [
    d.visitorReturns,percent(d.visitorReturns,d.firstVisitors),d.writerReturns,percent(d.writerReturns,d.firstWriters),
    d.writerRepeats,percent(d.writerRepeats,d.firstWriters),
  ] : d.date!==state.report.today ?
    [d.visitorReturns,'',d.writerReturns,'',d.writerRepeats,''] : Array(6).fill('')
  return [d.date,d.visitors,d.writers,d.asked,d.added,percent(d.added,d.asked),
    percent(d.added,d.writers),d.firstVisitors,d.firstWriters,d.mature?'已结束':'观察中',...results]
}
function table(report) {
  const head=txt('tr','')
  for (const column of columns) {
    const th=txt('th',column)
    th.scope='col'
    head.append(th)
  }
  $('thead').replaceChildren(head)
  const body=$('tbody')
  body.replaceChildren()
  for (const d of [...report.days].reverse()) {
    const tr=txt('tr','')
    tableRow(d).forEach((value,i)=>{
      const cell=txt(i?'td':'th',value===''?'—':value,value==='观察中'?'wip':'')
      if (!i) cell.scope='row'
      tr.append(cell)
    })
    body.append(tr)
  }
  $('.scroll').scrollTop=0
}
function exportReport() {
  if (!state.report || state.request) return
  const {days}=state.report
  const rows=[columns,...days.map(tableRow)]
  const csv=rows.map(row=>row.map(value=>'"'+String(value).replaceAll('"','""')+'"').join(',')).join('\r\n')
  const url=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}))
  const anchor=document.createElement('a')
  anchor.download='回声日记-逐日统计-'+days[0].date+'_'+days.at(-1).date+'.csv'
  anchor.href=url
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}

const notes=[
  ['参与范围','仅统计同意参与的公开网页版浏览器。区间总数按浏览器去重，同一浏览器连续几天使用只计一次，逐日数量不能直接相加。更换浏览器或清理数据可能重复计算。'],
  ['写作与补写','保存一篇普通日记后，追问框出现在屏幕上才算看到。点「补上」并保存成功，按展示追问的日期计为补写。补写率以看到追问的浏览器数为分母。补写占全部作者以当期写作浏览器数为分母。'],
  ['次日回访','首访指首次参与统计，首写指统计到的首次写作。按北京时间的首日归组。次日打开计作回访，首写次日再次记录另计。昨天和今天的次日观察尚未结束，仅在明细里展示进度，暂不计入回访汇总。'],
  ['数据边界','看板仅接收汇总数字，不读取日记原文、搜索词、心情或原始地址。只选心情、修改旧文、示例、试写和胶囊不计入写作。比率显示为「—」表示暂无可用分母或仍在观察中。'],
]
for(const [title,text] of notes){
  const box=txt('div','')
  box.append(txt('h3',title),txt('p',text))
  $('.explain').append(box)
}

function notify(message='',error=false) {
  $('#notice').hidden=!message
  $('#notice').classList.toggle('problem',error)
  $('#message').textContent=message
  $('#retry').hidden=!error
}
function press(name,value) {
  document.querySelectorAll('[data-'+name+']').forEach(el=>{
    el.setAttribute('aria-pressed',String(el.dataset[name]===String(value)))
  })
}
function clear() {
  state.report=null
  selectPoint=null
  $('#view').hidden=true
  $('#updated').textContent=''
  $('#updated').removeAttribute('datetime')
  $('#period').textContent='按北京时间统计'
  for (const selector of ['#summary','#graph','#reading','tbody','.kpi .count','.kpi .base','.ring','#chart-note'])
    document.querySelectorAll(selector).forEach(el=>el.replaceChildren())
}
async function load(size) {
  state.request?.abort()
  const ctl=new AbortController()
  state.request=ctl
  press('days',size)
  $('#refresh').disabled=true
  $('#download').disabled=true
  $('#view').setAttribute('aria-busy','true')
  notify('正在读取统计数据…')
  const timer=setTimeout(()=>ctl.abort(),15000)
  try {
    const response=await fetch('/api/report?days='+size,{
      method:'GET',credentials:'same-origin',cache:'no-store',referrerPolicy:'no-referrer',signal:ctl.signal,
      redirect:'manual',headers:{Accept:'application/json'},
    })
    if (ctl!==state.request) return
    if (response.status===401 || response.status===403 || response.type==='opaqueredirect') {
      clear()
      notify('请用有权限的账号重新打开专属看板。',true)
      return
    }
    if (!response.ok || !response.headers.get('Content-Type')?.includes('application/json')) throw Error('unavailable')
    const result=parseReport(await response.json(),size)
    if (ctl!==state.request) return
    state.range=size
    state.report=result
    const recent=[...result.days].reverse()
    const selection=recent.find(d=>d.mature && d.firstWriters && d.asked) ??
      recent.find(d=>d.asked || (d.mature && d.firstWriters)) ?? recent[0]
    state.index=result.days.indexOf(selection)
    $('#view').hidden=false
    overview(result)
    table(result)
    notify(result.totals.visitors?'':result.since?'这一时段还没有参与统计的浏览器。':'统计已就绪。收到第一组数据后，刷新即可查看。')
    renderPlot()
  } catch {
    if (ctl!==state.request) return
    press('days',state.range)
    clear()
    notify('暂时无法加载看板，请检查网络后重试。',true)
  } finally {
    clearTimeout(timer)
    if (ctl===state.request) {
      state.request=null
      $('#refresh').disabled=false
      $('#download').disabled=!state.report
      $('#view').setAttribute('aria-busy','false')
    }
  }
}
$('#refresh').onclick=$('#retry').onclick=()=>load(state.range)
$('#download').onclick=exportReport
document.querySelectorAll('[data-days]').forEach(el=>{
  el.onclick=()=>load(Number(el.dataset.days))
})
document.querySelectorAll('[data-mode]').forEach(el=>{
  el.onclick=()=>{
    state.mode=el.dataset.mode
    press('mode',state.mode)
    renderPlot()
  }
})
const slider=$('#day-picker')
slider.addEventListener('input',()=>selectPoint?.(slider.valueAsNumber))
slider.addEventListener('pointermove',event=>{
  if (event.pointerType!=='mouse' || event.buttons || !selectPoint) return
  const rect=slider.getBoundingClientRect()
  const index=Math.min(Number(slider.max),Math.max(0,Math.round((event.clientX-rect.left)/rect.width*slider.max)))
  if(state.index!==index) selectPoint(index)
})
new ResizeObserver(renderPlot).observe($('#graph'))
window.addEventListener('pagehide',()=>{
  state.request?.abort()
  state.request=null
  clear()
})
window.addEventListener('pageshow',e=>{if(e.persisted) load(state.range)})
load(state.range)
