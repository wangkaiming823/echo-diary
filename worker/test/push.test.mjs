import assert from 'node:assert/strict';
import {test} from 'node:test';
import {publicPushKey,changeSubscription,enqueueCapsule,tickPush} from '../push.js';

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
  };
}
const subject='https://github.com/wangkaiming823/echo-diary';
const owner='private/diaries/alice.json';
const endpoint='https://fcm.googleapis.com/fcm/send/sample-device';
async function prepare(bucket,id='sample'){
  const row={id,openAt:100000,seen:false};await bucket.put(owner,JSON.stringify([row]));
  await enqueueCapsule(bucket,owner,row);
  await changeSubscription(bucket,owner,{subscription:{endpoint}},false);
  return row;
}

test('VAPID 同时初始化保留同一密钥，推送请求无正文、签名可验证',async()=>{
  const b=memoryBucket();const [key,raced]=await Promise.all([publicPushKey(b),publicPushKey(b)]);
  assert.equal(key,raced);await prepare(b);const now=200000;let sent=0;
  const previous=globalThis.fetch;
  globalThis.fetch=async(url,request)=>{
    assert.equal(url.href,endpoint);assert.equal(request.body,undefined);assert.equal(request.redirect,'error');
    const auth=request.headers.Authorization;assert.ok(auth.endsWith('k='+key));
    const [header,payload,signature]=/vapid t=([^,]+)/.exec(auth)[1].split('.');
    const claims=JSON.parse(Buffer.from(payload,'base64url'));assert.equal(claims.aud,new URL(endpoint).origin);
    const pub=await crypto.subtle.importKey('raw',Buffer.from(key,'base64url'),{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
    assert.ok(await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},pub,Buffer.from(signature,'base64url'),new TextEncoder().encode(header+'.'+payload)));
    sent++;return new Response(null,{status:201});
  };
  try{await Promise.all([tickPush(b,now,subject),tickPush(b,now,subject)]);await tickPush(b,now+300000,subject);assert.equal(sent,1);}
  finally{globalThis.fetch=previous;}
});

test('忽略已读、未到期和换号订阅；拒绝非推送主机',async()=>{
  const b=memoryBucket();const row=await prepare(b);let sent=0;const send=async()=>{sent++;return 201};
  await tickPush(b,1000,subject,send);assert.equal(sent,0);
  await changeSubscription(b,'private/diaries/bob.json',{subscription:{endpoint}},false);
  await tickPush(b,350000,subject,send);assert.equal(sent,0);
  await changeSubscription(b,owner,{subscription:{endpoint}},false);row.seen=true;
  await b.put(owner,JSON.stringify([row]));await enqueueCapsule(b,owner,row);await tickPush(b,650000,subject,send);
  assert.equal(sent,0);await assert.rejects(changeSubscription(b,owner,{subscription:{endpoint:'https://example.com/push'}},false));
});

test('重试临时错误、清理 410、每轮最多三个待到期任务',async()=>{
  const b=memoryBucket();await prepare(b);let sends=0;
  await tickPush(b,200000,subject,async()=>{sends++;return 503});await tickPush(b,500001,subject,async()=>{sends++;return 410});
  assert.equal(sends,2);
  const notes=Array.from({length:7},(_,i)=>({id:'x'+i,openAt:600000,seen:false}));await b.put(owner,JSON.stringify(notes));
  for(const note of notes)await enqueueCapsule(b,owner,note);
  await tickPush(b,900000,subject,async()=>{throw Error('inactive endpoint');});
  assert.equal([...b.entries.keys()].filter(k=>k.startsWith('private/push/due/')).length,4);
});
