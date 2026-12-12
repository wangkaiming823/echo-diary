import { mountEcho, openEchoCapsule } from './capsules.js'

const $=id=>document.getElementById(id),moods=[['平静','☺','#b0dce0',3],['开心','☻','#f7d875',5],['期待','◡','#b6dfa8',4],['难过','☹','#aeb9df',2],['紧张','⊗','#bca7d2',2],['疲惫','−','#d9d4c5',1]];
let db,rows=[],account=localStorage.getItem('echo-account')||'访客',tab=new URLSearchParams(location.search).get('tab')==='echo'?'echo':'today',mode,period='month',cursor=new Date(),files=[],speech=null,recorder=null,stream=null,draft='',currentMood=0;
let echoPanel, expiryTimer
const day=t=>new Date(t).toLocaleDateString('sv-SE'),visible=r=>!r.openAt||Date.now()>=r.openAt;
const prefs=()=>JSON.parse(localStorage.getItem('echo-pref-'+account)||'{}');
const text=(tag,value)=>{let e=document.createElement(tag);e.textContent=value;return e};
function modal(title,html){$('mt').textContent=title;$('mb').innerHTML=html;if(!$('modal').open)$('modal').showModal()}
$('close').onclick=()=>$('modal').close();
async function put(r){return new Promise((resolve,reject)=>{let t=db.transaction('records','readwrite');t.objectStore('records').put(r);t.oncomplete=resolve;t.onerror=()=>reject(t.error)})}
async function reload() {
  const owner = account
  const records = await new Promise((resolve, reject) => {
    const request = db.transaction('records').objectStore('records').getAll()
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  if (owner !== account) return
  rows = records.filter(row => row.account === owner).sort((a, b) => b.time - a.time)
  index()
  check()
  scheduleOpening()
  render()
}
const forward=new Map(),inverted=new Map();
function tokens(s){return [...new Set(s.toLowerCase().match(/[\p{L}\p{N}]/gu)||[])]}
function index(){forward.clear();inverted.clear();for(const r of rows.filter(visible)){forward.set(r.id,r);for(const token of tokens(r.content)){if(!inverted.has(token))inverted.set(token,new Set());inverted.get(token).add(r.id)}}}
function analyze(s){if(/开心|高兴|快乐|happy/i.test(s))return 1;if(/期待|希望|盼/.test(s))return 2;if(/难过|伤心|哭|sad/.test(s))return 3;if(/紧张|焦虑|担心/.test(s))return 4;if(/累|疲惫|困/.test(s))return 5;return 0}
function summarize(r){return r.content.split(/[。！？\n]/).filter(Boolean).sort((a,b)=>b.length-a.length)[0]?.slice(0,44)||r.media.map(m=>m.type.split('/')[0]).join(' · ')||'留给未来的一刻'}
function feed(data,target=$('view')){if(!data.length)target.append(text('p','这里还没有记录。'));for(const r of data){let b=text('button','');b.className='feed';b.style.background=moods[r.mood][2];b.append(text('small',new Date(r.time).toLocaleString()),text('strong',moods[r.mood][1]+' '+summarize(r)),text('small',moods[r.mood][0]+(r.openAt?' · 胶囊已到期':'')));b.onclick=()=>detail(r);target.append(b)}}
function showRecord(row) {
  modal('那一天的你', '')
  $('mb').append(text('p', row.content))
  const urls = []
  for (const file of row.media || []) {
    const kind = file.type.split('/')[0]
    const player = document.createElement(kind === 'image' ? 'img' : kind === 'video' ? 'video' : 'audio')
    const url = URL.createObjectURL(file.blob)
    urls.push(url)
    player.src = url
    player.controls = true
    $('mb').append(player)
  }
  if (urls.length) $('modal').addEventListener('close', () => {
    urls.forEach(url => URL.revokeObjectURL(url))
  }, { once: true })
}

function detail(row) {
  if (!row.openAt) return showRecord(row)
  if ($('modal').open) $('modal').close()
  return openEchoCapsule(row, capsuleActions)
}
function composer(){return '<div class="blob" id="face">☺</div><button class="mic" id="mic" aria-label="开始语音">♩</button><p class="center muted" id="voiceState">点一下，说说今天</p><textarea id="words" placeholder="实时转写会显示在这里，也可以直接输入"></textarea><label>图片、视频或语音<input id="upload" type="file" accept="image/*,video/*,audio/*" multiple></label><small id="fileState"></small><label>保存方式<select id="delay"><option value="0">立即记录</option><option value="1">1 天后打开</option><option value="7">7 天后打开</option><option value="30">30 天后打开</option><option value="custom">自定义时间</option><option value="test">演示 · 15 秒后打开</option></select></label><input id="customDate" type="datetime-local" hidden><button class="primary" id="save">保存这一刻</button><p id="msg" role="status"></p>'}
function bindComposer(){$('words').value=draft;$('words').oninput=()=>{draft=$('words').value;currentMood=analyze(draft);$('face').textContent=moods[currentMood][1];$('face').style.background='linear-gradient(130deg,#ffe6bd,'+moods[currentMood][2]+')'};$('words').oninput();$('delay').onchange=()=>$('customDate').hidden=$('delay').value!=='custom';$('upload').onchange=()=>{files.push(...Array.from($('upload').files).map(f=>({type:f.type,blob:f})));$('fileState').textContent=files.length+' 个附件'};$('mic').onclick=voice;$('save').onclick=save}
async function voice(){if(recorder){recorder.stop();speech?.stop();return}
try{stream=await navigator.mediaDevices.getUserMedia({audio:true});let chunks=[];recorder=new MediaRecorder(stream);recorder.ondataavailable=e=>chunks.push(e.data);recorder.onstop=()=>{files.push({type:recorder.mimeType,blob:new Blob(chunks,{type:recorder.mimeType})});stream.getTracks().forEach(t=>t.stop());recorder=null;if($('voiceState')){$('voiceState').textContent='录音已保留，可编辑文字后保存';$('fileState').textContent=files.length+' 个附件';$('mic').textContent='♩';$('save').disabled=false}};recorder.start();$('save').disabled=true;$('mic').textContent='■';$('voiceState').textContent='正在录音…';const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(SR){speech=new SR();speech.lang=prefs().lang==='en'?'en-US':'zh-CN';speech.continuous=true;speech.interimResults=true;let before=draft;speech.onresult=e=>{draft=before+Array.from(e.results,r=>r[0].transcript).join('');if($('words')){$('words').value=draft;$('words').oninput()}};speech.onerror=()=>{$('voiceState').textContent='转写暂不可用，录音仍在继续'};speech.start()}else $('voiceState').textContent='正在录音，此浏览器暂不支持实时转写'}
catch{$('voiceState').textContent='麦克风不可用，可打字或上传语音';stream?.getTracks().forEach(t=>t.stop());recorder=null;$('save').disabled=false}}
async function save(){let content=$('words').value.trim();if(!content&&!files.length){$('msg').textContent='写一句话或添加一个附件。';return}let v=$('delay').value,openAt=v==='custom'?+new Date($('customDate').value):v==='test'?Date.now()+15000:v==='0'?0:Date.now()+Number(v)*86400000;if(v==='custom'&&(!openAt||openAt<=Date.now())){$('msg').textContent='请选择未来时间';return}$('save').disabled=true;try{await put({id:crypto.randomUUID(),account,time:Date.now(),content,media:files,mood:analyze(content),openAt,seen:false});draft='';files=[];tab='echo';mode=openAt?'capsules':'feed';await reload()}catch{$('msg').textContent='存储失败，请保留内容重试';$('save').disabled=false}}
function check(){let due=rows.filter(r=>r.openAt&&visible(r)&&!r.seen);$('badge').hidden=!due.length;$('badge').textContent=due.length;for(const r of due){if(prefs().notify&&'Notification' in window&&Notification.permission==='granted'&&!sessionStorage.getItem(r.id)){new Notification('回声',{body:'有一颗胶囊到期了'});sessionStorage.setItem(r.id,'1')}}}
// Read and patch in one transaction so opening a capsule cannot overwrite a saved reply.
async function patchCapsule(id, changes) {
  const owner = account
  const updated = await new Promise((resolve, reject) => {
    const tx = db.transaction('records', 'readwrite')
    const records = tx.objectStore('records')
    const request = records.get(id)
    let saved
    request.onsuccess = () => {
      const current = request.result
      if (!current || current.account !== owner || !current.openAt || !visible(current)) {
        reject(new Error('这颗胶囊暂时无法打开。'))
        return
      }
      saved = { ...current, ...changes }
      records.put(saved)
    }
    tx.oncomplete = () => resolve(saved)
    tx.onabort = () => reject(tx.error || new Error('胶囊未能保存，请重试。'))
  })
  if (owner === account) {
    rows = rows.map(row => row.id === id ? updated : row)
    index()
    check()
    echoPanel?.update(rows)
  }
  return updated
}

const capsuleActions = {
  isOpen: visible,
  onDetail: showRecord,
  onOpen: row => row.seen ? row : patchCapsule(row.id, { seen: true }),
  onReply: (row, reply) => patchCapsule(row.id, { reply }),
}

function echo() {
  if (echoPanel) {
    echoPanel.update(rows)
    return
  }
  echoPanel = mountEcho($('view'), {
    ...capsuleActions,
    rows,
    initialMode: mode || (rows.length && !rows.some(row => row.openAt) ? 'feed' : 'capsules'),
    onModeChange: next => { mode = next },
    onCompose: () => {
      tab = 'add'
      render()
      $('delay').value = '7'
      $('words').focus()
    },
  })
}

function scheduleOpening() {
  clearTimeout(expiryTimer)
  const now = Date.now()
  const next = rows.reduce((earliest, row) =>
    row.openAt > now ? Math.min(earliest, row.openAt) : earliest, Infinity)
  if (Number.isFinite(next)) {
    expiryTimer = setTimeout(refreshOpenings, Math.min(2147483647, next - now + 1))
  }
}

function refreshOpenings() {
  index()
  check()
  echoPanel?.update(rows)
  scheduleOpening()
}
function dayRows(d){return rows.filter(r=>visible(r)&&day(r.time)===day(d))}
function calendarGrid(year,month,target){let grid=text('div','');grid.className='grid';for(const w of '一二三四五六日')grid.append(text('small',w));for(let i=0;i<(new Date(year,month,1).getDay()+6)%7;i++)grid.append(text('span',''));for(let n=1;n<=new Date(year,month+1,0).getDate();n++){let d=new Date(year,month,n),rs=dayRows(d),b=text('button',''),face=text('span',rs.length?moods[rs[0].mood][1]:'·');face.className='emo';face.style.background=rs.length?moods[rs[0].mood][2]:'#fff';b.append(text('span',n),face);b.onclick=()=>{modal(day(d),'');feed(rs,$('mb'))};grid.append(b)}target.append(grid)}
function calendar(){let v=$('view');v.innerHTML='<div class="tabs">'+['week','month','year'].map((p,i)=>'<button data-period="'+p+'" class="'+(p===period?'active':'')+'">'+['周','月','年'][i]+'</button>').join('')+'</div><header><button id="prev">‹</button><b>'+cursor.getFullYear()+' 年 '+(period==='year'?'':cursor.getMonth()+1+' 月')+'</b><button id="next">›</button></header>';v.querySelectorAll('[data-period]').forEach(b=>b.onclick=()=>{period=b.dataset.period;render()});for(const [id,n] of [['prev',-1],['next',1]])$(id).onclick=()=>{if(period==='year')cursor.setFullYear(cursor.getFullYear()+n);else if(period==='week')cursor.setDate(cursor.getDate()+7*n);else cursor=new Date(cursor.getFullYear(),cursor.getMonth()+n,1);render()};let dates=[];
if(period==='year'){let y=text('div','');y.className='year';for(let m=0;m<12;m++){let box=text('div','');box.append(text('h3',m+1+' 月'));calendarGrid(cursor.getFullYear(),m,box);y.append(box);dates.push(new Date(cursor.getFullYear(),m,1))}v.append(y)}
else if(period==='month'){calendarGrid(cursor.getFullYear(),cursor.getMonth(),v);for(let i=1;i<=new Date(cursor.getFullYear(),cursor.getMonth()+1,0).getDate();i++)dates.push(new Date(cursor.getFullYear(),cursor.getMonth(),i))}
else{let start=new Date(cursor);start.setDate(start.getDate()-(start.getDay()+6)%7);let grid=text('div','');grid.className='grid';for(let i=0;i<7;i++){let d=new Date(start);d.setDate(d.getDate()+i);dates.push(d);let rs=dayRows(d),b=text('button',d.getDate()+'');let f=text('span',rs.length?moods[rs[0].mood][1]:'·');f.className='emo';f.style.background=rs.length?moods[rs[0].mood][2]:'#fff';b.append(f);b.onclick=()=>{modal(day(d),'');feed(rs,$('mb'))};grid.append(b)}v.append(grid)}
v.append(text('h2','心情的起伏'));let bars=text('div','');bars.className='bars';dates.forEach(d=>{let rs=period==='year'?rows.filter(r=>visible(r)&&new Date(r.time).getFullYear()===d.getFullYear()&&new Date(r.time).getMonth()===d.getMonth()):dayRows(d),avg=rs.length?rs.reduce((s,r)=>s+moods[r.mood][3],0)/rs.length:0;let b=text('div','');b.className='bar';b.style.height=(avg?55+avg*26:32)+'px';let dot=text('i','');dot.style.background=rs.length?moods[rs[0].mood][2]:'#ddd';b.append(dot,text('span',period==='year'?d.getMonth()+1+'月':d.getDate()+'日'));b.title=rs.length?avg.toFixed(1)+'/5':'暂无记录';bars.append(b)});v.append(bars,text('small','按已打开记录的情绪估算，空白日期表示暂无记录。'))}
function profile(){let p=prefs();$('view').innerHTML='<div class="card"><img id="avatarView" width="65"><label>昵称<input id="nick"></label><label>头像<input type="file" accept="image/*" id="avatar"></label><button id="profileSave">保存资料</button></div><details class="card"><summary>导出心情卡片</summary><label>从<input type="date" id="from"></label><label>到<input type="date" id="to"></label><button id="export" class="primary">生成分享卡片</button></details><details class="card"><summary>设置</summary><label>主题色<input id="theme" type="color"></label><label>字体大小<select id="size"><option value="16">标准</option><option value="19">大</option></select></label><label>字体<select id="font"><option value="sans-serif">简洁黑体</option><option value="serif">温柔宋体</option></select></label><label>语言<select id="lang"><option value="zh">中文</option><option value="en">English</option></select></label><button id="notify">开启到期通知</button><p id="space"></p><button id="settingsSave">保存设置</button></details><button id="switchAccount">切换本地账号</button><button id="logout">退出登录</button><p class="muted">本地演示身份 · 数据保存在本浏览器</p>';
$('nick').value=p.nick||account;$('avatarView').src=p.avatar||'';$('avatarView').hidden=!p.avatar;$('from').value=day(Date.now()-6*86400000);$('to').value=day(Date.now());$('theme').value=p.theme||'#78917e';$('size').value=p.size||'16';$('font').value=p.font||'sans-serif';$('lang').value=p.lang||'zh';
let avatar=p.avatar;$('avatar').onchange=()=>{let f=$('avatar').files[0];if(!f)return;let reader=new FileReader();reader.onload=()=>{avatar=reader.result;$('avatarView').src=avatar;$('avatarView').hidden=false};reader.readAsDataURL(f)};$('profileSave').onclick=()=>{try{localStorage.setItem('echo-pref-'+account,JSON.stringify({...prefs(),nick:$('nick').value,avatar}));alert('已保存')}catch{alert('存储失败，请使用较小头像')}};
$('settingsSave').onclick=()=>{localStorage.setItem('echo-pref-'+account,JSON.stringify({...prefs(),theme:$('theme').value,size:$('size').value,font:$('font').value,lang:$('lang').value}));render()};
$('notify').onclick=async()=>{if(!('Notification'in window)){alert('浏览器不支持系统通知，回声标签仍会提醒');return}let permission=await Notification.requestPermission();localStorage.setItem('echo-pref-'+account,JSON.stringify({...prefs(),notify:permission==='granted'}));alert(permission==='granted'?'页面开启时可收到到期通知':'请留意回声页的到期提示')};
navigator.storage?.estimate().then(s=>{if($('space'))$('space').textContent='存储使用 '+((s.usage||0)/1048576).toFixed(1)+' MB'});
$('switchAccount').onclick=()=>{let n=prompt('输入本地账号名称');if(n?.trim()){mode=undefined;account=n.trim();localStorage.setItem('echo-account',account);reload()}};
$('logout').onclick=()=>{account='';localStorage.removeItem('echo-account');rows=[];mode=undefined;refreshOpenings();$('view').innerHTML='<p>已退出本地演示账号。</p><button id="login">进入账号</button>';$('login').onclick=()=>{let n=prompt('账号名称');if(n?.trim()){mode=undefined;account=n.trim();localStorage.setItem('echo-account',account);reload()}}};
$('export').onclick=()=>card($('from').value,$('to').value)}
function card(from,to){if(!from||!to||from>to){alert('请选择有效日期范围');return}let data=rows.filter(r=>visible(r)&&day(r.time)>=from&&day(r.time)<=to);if(!data.length){alert('这段时间没有已打开的记录');return}modal('这一段时间，值得被记住','<canvas id="shareCard" width="900" height="1200"></canvas><button id="download">保存图片</button><button id="share">分享</button>');let c=$('shareCard').getContext('2d');c.fillStyle='#f3ede2';c.fillRect(0,0,900,1200);c.textAlign='center';c.fillStyle='#465d50';c.font='32px serif';c.fillText('回 声  /  E C H O',450,100);c.font='54px serif';c.fillText('我把日子，过成了颜色',450,205);c.font='25px sans-serif';c.fillText(from+' — '+to,450,270);data.slice(0,24).forEach((r,i)=>{let x=180+i%4*180,y=380+Math.floor(i/4)*90;c.fillStyle=moods[r.mood][2];c.beginPath();c.arc(x,y,35,0,7);c.fill();c.fillStyle='#41463d';c.font='32px sans-serif';c.fillText(moods[r.mood][1],x,y+10)});c.font='30px serif';c.fillText(data.length+' 个被认真记下的时刻',450,1030);c.font='22px sans-serif';c.fillText('你的今天，会是什么颜色？',450,1090);c.fillText('echo-capsule-diary-261211.wangkaiming823.chatgpt.site',450,1150);let getBlob=()=>new Promise(r=>$('shareCard').toBlob(r));$('download').onclick=async()=>{let b=await getBlob(),a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='我的回声.png';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)};$('share').onclick=async()=>{let f=new File([await getBlob()],'我的回声.png',{type:'image/png'});if(navigator.canShare?.({files:[f]})){try{await navigator.share({files:[f],title:'我的心情回声'})}catch{}}else $('download').click()}}
function render(){let p=prefs();document.documentElement.style.setProperty('--accent',p.theme||'#78917e');document.body.style.fontSize=(p.size||16)+'px';document.body.style.fontFamily=p.font||'sans-serif';$('title').textContent={today:'今天',echo:'回声',add:'留下这一刻',calendar:'心情日历',profile:'我的'}[tab];document.querySelectorAll('[data-tab]').forEach((b,i)=>{b.classList.toggle('active',b.dataset.tab===tab);let span=b.querySelector('span');if(span)span.textContent=p.lang==='en'?['Today','Echo','','Calendar','Profile'][i]:['今天','回声','','日历','我的'][i]});
if (tab !== 'echo' || !account) {
  echoPanel?.destroy()
  echoPanel = undefined
  $('view').replaceChildren()
}
if(!account){$('view').innerHTML='<button id="login">进入本地账号</button>';$('login').onclick=()=>{account=prompt('账号名称')||'访客';localStorage.setItem('echo-account',account);reload()};return}
if(tab==='today'||tab==='add'){$('view').innerHTML=(tab==='today'?'<p class="muted">'+new Date().toLocaleDateString()+' · 把这一刻，说给未来听</p>':'')+composer();bindComposer()}else if(tab==='echo')echo();else if(tab==='calendar')calendar();else profile()}
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{if(recorder){alert('请先结束录音');return}tab=b.dataset.tab;render()});
$('search').onclick=()=>{index();modal('搜索已打开的回声','<input id="query" placeholder="输入日记内容"><div id="results"></div>');$('query').oninput=()=>{index();let value=$('query').value.trim().toLowerCase();$('results').replaceChildren();if(!value)return;let sets=tokens(value).map(t=>inverted.get(t)||new Set());let ids=sets.length?[...sets[0]].filter(id=>sets.every(s=>s.has(id))):[];feed(ids.map(id=>forward.get(id)).filter(r=>r.content.toLowerCase().includes(value)),$('results'))}};
const request=indexedDB.open('echo-diary',1);request.onupgradeneeded=()=>request.result.createObjectStore('records',{keyPath:'id'});request.onsuccess=async()=>{db=request.result;await reload()};request.onerror=()=>{$('view').textContent='浏览器存储不可用，请检查隐私设置。'};
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && db) refreshOpenings()
})
