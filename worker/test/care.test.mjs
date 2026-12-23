import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {handleCare,tickCare} from '../care.js';
import {carePush} from '../../dist/care-push.js';
import bridge from '../../dist/api/care.mjs';

const site='https://echo-diary-steel.vercel.app';
const gateway='https://echo-capsule-diary-261211.wangkaiming823.chatgpt.site/api/care';
const subject='https://github.com/wangkaiming823/echo-diary';
const min=60000,hour=60*min,later=(Math.ceil(Date.now()/min)+10)*min;
const endpoint=n=>'https://fcm.googleapis.com/fcm/send/example-device-for-tests-'+n;
const token='aa'.repeat(16);
const schedule=(n,times=[later])=>({id:token,endpoint:endpoint(n),times});
const remove=({endpoint,id})=>({forget:true,id,handle:createHash('sha256').update(endpoint).digest('hex')});

function memoryBucket(){
  const entries=new Map();let version=0;
  return {
    entries,
    async get(key){const item=entries.get(key);return item?{json:async()=>JSON.parse(item.data),httpEtag:item.tag}:null},
    async put(key,data,options={}){const old=entries.get(key);const h=options.onlyIf;
      if((h?.has('If-None-Match')&&old)||(h?.has('If-Match') && old?.tag!==h.get('If-Match')))return null;
      entries.set(key,{tag:`"${++version}"`,data});return {key};},
    async delete(key){entries.delete(key)},
    async list({prefix,limit}){return {objects:[...entries.keys()].sort().filter(key=>key.startsWith(prefix)).slice(0,limit).map(key=>({key}))}},
    rows(group){return [...entries].filter(([k])=>k.startsWith('private/care/v1/'+group+'/')).map(([,v])=>JSON.parse(v.data))},
  };
}
function call(input,fields={},url=gateway){
  return new Request(url,{method:input?'POST':'GET',headers:{'X-Echo-Care':'1','Content-Type':'application/json',...fields},
    body:input?JSON.stringify(input):undefined});
}
async function write(b,input,fields){return (await handleCare(call(input,fields),{BUCKET:b})).status}
const relay=(input,fields)=>bridge.fetch(call(input,fields,site+'/api/care'));

// In-memory browser and Vercel/Sites route. No system permission prompts,
// registered workers, real local storage, network requests or notifications.
function browser(t){
  const b=memoryBucket(),local=new Map(),requests=[],forwards=[];
  const win=Object.assign(new EventTarget(),{
    location:{origin:site},isSecureContext:true,PushManager:function(){},
    Notification:{permission:'default',async requestPermission(){this.asked=(this.asked||0)+1;return this.permission='granted'}},
    localStorage:{getItem:key=>local.get(key)??null,setItem:(key,value)=>local.set(key,value),removeItem:key=>local.delete(key)}
  });
  let seq=0,sub;
  const pushManager={
    async getSubscription(){return sub},
    async subscribe({userVisibleOnly,applicationServerKey}){
      assert.equal(userVisibleOnly,true);
      assert.equal(applicationServerKey.length,65);
      sub={endpoint:endpoint('browser-'+(++seq)),options:{applicationServerKey:applicationServerKey.buffer},
        async unsubscribe(){if(this===sub)sub=null;return true}};
      return sub;
    }
  };
  const nav={serviceWorker:{ready:Promise.resolve({pushManager}),getRegistration:async()=>({pushManager})}};
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    forwards.push({url,init});
    return handleCare(new Request(url,init),{BUCKET:b});
  });
  async function fetcher(path,init) {
    requests.push({path,init});
    if(win.offline)throw Error('offline');
    return bridge.fetch(new Request(site+path,{...init,headers:{origin:'null','sec-fetch-site':'same-origin',
      cookie:'secret',authorization:'secret',referer:site+'?notes=secret',...init.headers}}));
  }
  const create=(scope='private account')=>carePush({enabled:true,scope,win,nav,fetcher});
  return {b,create,win,requests,forwards,local,pushManager};
}

test('只有点击允许才订阅，空预约只取公钥，后续同步不发送身份、私钥、日记或系统头',async t=>{
  const {b,create,win,requests,forwards,local,pushManager}=browser(t);
  const ui=create();
  assert.ok(ui.supported());
  assert.equal(await ui.sync([later]),false);
  assert.equal(win.Notification.asked,undefined);
  assert.equal(requests.length,0);
  assert.ok(await ui.enable([]));
  assert.ok(ui.enabled());
  assert.equal(win.Notification.asked,1);
  assert.equal(requests.length,1);
  assert.equal(b.rows('device').length,0);
  assert.ok(await ui.sync([later+6*hour,later-1,later+2*min,later,later+400*24*hour]));
  assert.ok(await ui.sync([later,later+6*hour]));
  assert.equal(requests.length,2);
  assert.equal(forwards.length,2);
  for(const {path,init} of requests){
    assert.equal(path,'/api/care');
    assert.equal(init.credentials,'omit');
    assert.equal(init.referrerPolicy,'no-referrer');
    assert.equal(init.redirect,'error');
    assert.ok(!init.body?.includes('private account'));
  }
  for(const {url,init} of forwards){
    assert.equal(url,gateway);
    assert.equal(init.redirect,'error');
    assert.equal(init.credentials,'omit');
    assert.ok(Object.keys(init.headers).every(k=>['Content-Type','X-Echo-Care'].includes(k)));
    assert.equal(JSON.stringify(init).includes('secret'),false);
  }
  const payload=JSON.parse(forwards[1].init.body);
  assert.deepEqual(Object.keys(payload).sort(),['endpoint','id','times']);
  assert.deepEqual(payload.times,[later,later+6*hour]);
  assert.equal(JSON.stringify(b.rows('device')).includes(payload.id),false);
  assert.equal([...local.values()].join('').includes(payload.endpoint),false);
  assert.equal(b.rows('due').length,1);
  assert.ok(await ui.sync([]));
  assert.equal(b.rows('device').length,0);
  assert.ok(ui.enabled());
  assert.ok(await pushManager.getSubscription());
  await ui.disable();
  assert.equal(await pushManager.getSubscription(),null);
  assert.equal(local.size,0);
  ui.destroy();
});

test('退出时离线先退订，重试清除旧标识。切换账号后旧标签页无法撤销新账号提醒',async t=>{
  const {b,create,win,pushManager}=browser(t);
  const old=create('old'),current=create('new');
  assert.ok(await old.enable([later]));
  win.offline=true;
  await assert.rejects(old.disable(),/联网/);
  assert.equal(await pushManager.getSubscription(),null);
  assert.equal(old.pending(),true);
  assert.equal(old.enabled(),false);
  win.offline=false;
  assert.equal(await current.sync([later]),false);
  assert.equal(b.rows('device').length,0);
  assert.ok(await current.enable([later+hour]));
  assert.equal(old.pending(),false);
  assert.equal(await old.sync([later]),false);
  await old.disable();
  assert.equal(b.rows('device').length,1);
  assert.deepEqual(b.rows('device')[0].times,[later+hour]);
  assert.ok(current.enabled());
  win.Notification.permission='denied';
  assert.equal(await current.sync([later]),false);
  assert.equal(b.rows('device').length,0);
  assert.equal(win.Notification.asked,1);
  await assert.rejects(current.enable(),/未获允许/);
  old.destroy();current.destroy();
});

test('用户关闭或换号后，未返回的授权不能再注册。未启用的站点不会请求服务',async t=>{
  const {win,create,requests}=browser(t);
  const ui=create();
  const answer=Promise.withResolvers();
  win.Notification.requestPermission=()=>answer.promise;
  const pending=ui.enable([later]);
  await ui.disable();
  answer.resolve('granted');
  assert.equal(await pending,false);
  ui.destroy();
  win.location.origin='https://wrong.example';
  const foreign=create();
  assert.equal(foreign.supported(),false);
  await assert.rejects(foreign.enable([later]),/暂不支持/);
  assert.equal(requests.length,0);
});

test('网关和存储端双重拒绝非白名单、额外内容、过去时间、非预期来源和大请求',async t=>{
  const b=memoryBucket();
  const spy=t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:503}));
  const good=schedule('test');
  for(const data of [
    {...good,content:'secret'}, {...good,id:'bad'}, {...good,endpoint:'http://127.0.0.1/push'},
    {...good,endpoint:good.endpoint+'?text=secret'},{...good,endpoint:good.endpoint+'#text'},
    {...good,endpoint:'https://evil.fcm.googleapis.com/fcm/send/malicious-endpoint'},
    {...good,endpoint:'https://fcm.googleapis.com:8443/fcm/send/malicious-endpoint'},
    {...good,endpoint:'https://fcm.googleapis.com/../fcm/send/malicious-endpoint'},
    {...good,endpoint:'https://web.push.apple.com/anything/to/ignore'},
    {...good,endpoint:'x'.repeat(5000)}, {...good,times:[]},{...good,times:[0]},{...good,times:[later+1]},
    {...good,times:[later,later+hour]}, {...good,times:[later+400*24*hour]},
    {...good,times:Array.from({length:9},(_,n)=>later+n*4*hour)},
  ]){
    assert.equal(await write(b,data),400);
    assert.equal((await relay(data,{origin:site})).status,400);
  }
  assert.equal((await bridge.fetch(call(good,{origin:site}))).status,403);
  assert.equal((await relay(good,{origin:'https://evil.example'})).status,403);
  assert.equal((await relay(good,{origin:site,'sec-fetch-site':'cross-site'})).status,403);
  assert.equal(await write(b,good,{origin:'https://evil.example'}),403);
  assert.equal(await write(b,good,{'X-Echo-Care':'0'}),403);
  assert.equal((await handleCare(call(good),{})).status,503);
  assert.equal(spy.mock.callCount(),0);
  assert.equal(b.entries.size,0);
  for(const uri of [good.endpoint,'https://web.push.apple.com/example-apple-device',
    'https://updates.push.services.mozilla.com/wpush/v2/example-mozilla-device',
    'https://wns2.notify.windows.com/w/?token=example-windows-device%2B']){
    assert.equal(await write(b,{...good,endpoint:uri}),204);
    assert.equal((await relay({...good,endpoint:uri},{origin:site})).status,503);
  }
  assert.equal(spy.mock.callCount(),4);
});

test('同一订阅并发登记不会重复，错误凭证不能覆盖、取消；限制短时写入次数',async t=>{
  t.mock.method(Date,'now',()=>later-10*min);
  const b=memoryBucket(),good=schedule('once'),other={...good,id:'bb'.repeat(16)};
  assert.deepEqual(await Promise.all([write(b,good),write(b,good)]),[204,204]);
  assert.equal(b.rows('due').length,1);
  assert.equal(await write(b,other),409);
  assert.equal(await write(b,remove(other)),204);
  assert.equal(b.rows('due').length,1);
  for(let i=0;i<7;i++)assert.equal(await write(b,good),204);
  assert.equal(await write(b,good),429);
  assert.equal(await write(b,remove(good)),204);
  assert.equal(b.rows('device').length,0);
  assert.equal(b.rows('due').length,0);
});

test('并发时钟只发一次无正文通知，复用 VAPID，到期后不再保留订阅',async t=>{
  const b=memoryBucket(),good=schedule('send');
  const {key}=await (await handleCare(call(),{BUCKET:b})).json();
  assert.equal(await write(b,good),204);
  const calls=[];
  t.mock.method(globalThis,'fetch',async(url,init)=>{calls.push({url,init});return new Response(null,{status:201})});
  await tickCare(b,later-5*min,subject);
  assert.equal(calls.length,0);
  await Promise.all([tickCare(b,later,subject),tickCare(b,later,subject)]);
  await tickCare(b,later+5*min,subject);
  assert.equal(calls.length,1);
  const {url,init}=calls[0];
  assert.equal(url.href,good.endpoint);
  assert.equal(init.body,undefined);
  assert.equal(init.redirect,'error');
  assert.equal(init.method,'POST');
  assert.ok(init.headers.Authorization.endsWith('k='+key));
  assert.equal(b.rows('device').length,0);
  assert.equal(b.rows('due').length,0);
});

test('临时失败退避，410 和陈旧提醒自动清理，发送中取消不再恢复后续任务',async()=>{
  const b=memoryBucket(),good=schedule('retry',[later,later+6*hour]);
  assert.equal(await write(b,good),204);
  let count=0;
  await tickCare(b,later,subject,async()=>{count++;return 503});
  assert.equal(b.rows('device')[0].next,later+5*min);
  await tickCare(b,later+5*min,subject,async()=>{count++;return 410});
  assert.equal(count,2);
  assert.equal(b.rows('device').length,0);
  assert.equal(await write(b,good),204);
  await tickCare(b,later+hour,subject,async()=>{
    count++;
    await write(b,remove(good));
    return 201;
  });
  assert.equal(count,3);
  assert.equal(b.rows('device').length,0);
  assert.equal(b.rows('due').length,0);
  assert.equal(await write(b,good),204);
  await tickCare(b,later+13*hour,subject,async()=>{count++;return 201});
  assert.equal(count,3);
  assert.equal(b.rows('device').length,0);
});

test('只保留最近八个分散的提醒，按时间替换旧队列，积压时只发最近的一条',async t=>{
  const {b,create}=browser(t);
  const ui=create();
  const list=Array.from({length:14},(_,n)=>later+6*hour*n);
  assert.ok(await ui.enable([...list].reverse()));
  assert.deepEqual(b.rows('device')[0].times,list.slice(0,8));
  assert.ok(await ui.sync(list.slice(2)));
  assert.equal(b.rows('due').length,1);
  assert.deepEqual(b.rows('device')[0].times,list.slice(2,10));
  const sent=[];
  const send=async url=>{sent.push(url);return 201};
  await tickCare(b,later,subject,send);
  assert.equal(sent.length,0);
  await tickCare(b,list[3]+hour,subject,send);
  assert.equal(sent.length,1);
  assert.deepEqual(b.rows('device')[0].times,list.slice(4,10));
  await tickCare(b,list[4],subject,send);
  assert.equal(sent.length,2);
  await ui.disable();
  assert.equal(b.rows('due').length,0);
  ui.destroy();
});

test('单轮最多四个到期设备，存储删除失败仍先清除订阅，恢复后清理空标记',async()=>{
  const b=memoryBucket();
  for(let n=0;n<5;n++)assert.equal(await write(b,schedule('batch'+n)),204);
  const sent=[];
  const send=async url=>{sent.push(url);return 201};
  await tickCare(b,later,subject,send);
  assert.equal(sent.length,4);
  assert.equal(b.rows('device').length,1);
  const remaining=b.rows('device')[0];
  const removeItem=b.delete;
  b.delete=async()=>{throw Error('interrupted')};
  assert.equal(await write(b,remove({...remaining,id:token})),503);
  const tomb=b.rows('device')[0];
  assert.deepEqual(Object.keys(tomb).sort(),['purge','rev','until']);
  b.delete=removeItem;
  await tickCare(b,later+5*min,subject,send);
  assert.equal(sent.length,4);
  assert.equal(b.rows('device').length,0);
  assert.equal(b.rows('due').length,0);
});
