import {publicPushKey,vapid,deliverNotice} from './push.js';

// Isolated from private/diaries, capsule queues, and usage statistics. A
// subscription is retained only while it has a scheduled reminder. The timer
// key holds a digest and revision, never an endpoint or a user-written string.
const careRoot='private/care/v1/';
const careDue=careRoot+'due/';
const careMinute=60000;
const careGap=4*3600000;
const careAge=6*3600000;
const careDevice=hash=>careRoot+'device/'+hash;
const careQueue=(hash,job)=>careDue+String(job.next).padStart(16,'0')+'/'+hash+'/'+job.rev;
const careHeaders={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const careDone=status=>new Response(null,{status,headers:careHeaders});
const careHash=async source=>Array.from(new Uint8Array(await crypto.subtle.digest(
  'SHA-256',new TextEncoder().encode(source))),b=>b.toString(16).padStart(2,'0')).join('');
const careHex=value=>typeof value==='string' && /^[0-9a-f]{64}$/.test(value);
const careOwn=(body,name)=>Object.hasOwn(body,name);

// The endpoint is an opaque capability issued by a browser's push service.
// Reject unusual paths, credentials, ports, URL normalization and arbitrary
// query strings before storage and again just before the outgoing request.
function careEndpoint(raw) {
  if(typeof raw!=='string'||raw.length>4096||raw.includes('#')||raw.includes('\\'))return false;
  let u;
  try{u=new URL(raw)}catch{return false}
  if(u.href!==raw||u.protocol!=='https:'||u.port||u.username||u.password)return false;
  const {hostname,pathname}=u;
  if(/^(?:[a-z0-9-]{1,63}\.)?notify\.windows\.com$/.test(hostname)) {
    return pathname==='/w/' && /^\?token=(?:[a-zA-Z0-9_\-+=.~]|%[A-Fa-f\d]{2}){16,}$/.test(u.search);
  }
  if(raw.includes('?'))return false;
  if(hostname==='fcm.googleapis.com')return /^\/(?:fcm\/send|wp)\/[A-Za-z0-9_:.=-]{16,}$/.test(pathname);
  if(hostname==='updates.push.services.mozilla.com')return /^\/wpush\/v[12]\/[A-Za-z0-9_:.=-]{16,}$/.test(pathname);
  if(hostname==='web.push.apple.com')return /^\/[A-Za-z0-9_:.=-]{16,}$/.test(pathname);
  return false;
}
function careValid(body,now) {
  if(!body || typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==3||
      typeof body.id!=='string'||!/^[a-f0-9]{32}$/.test(body.id))return false;
  if(careOwn(body,'forget'))return body.forget===true&&careHex(body.handle);
  if(!careEndpoint(body.endpoint)||!Array.isArray(body.times)||!body.times.length||body.times.length>8)return false;
  return body.times.every((at,i)=>Number.isSafeInteger(at)&&at%careMinute===0&&
    at>now&&at<=now+366*86400000&&(!i||at-body.times[i-1]>=careGap));
}
async function careInput(request) {
  if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get('content-type')||'')||
      Number(request.headers.get('content-length'))>4608||!request.body)return;
  const reader=request.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
  let source='',bytes=0;
  try{
    for(;;){
      const {value,done}=await reader.read();
      if(done)break;
      bytes+=value.byteLength;
      if(bytes>4608){reader.cancel().catch(()=>{});return}
      source+=decoder.decode(value,{stream:true});
    }
    return JSON.parse(source+decoder.decode());
  } catch {return}
  finally {reader.releaseLock()}
}
async function careRead(bucket,key) {
  const object=await bucket.get(key);
  return object?{doc:await object.json(),tag:object.httpEtag}:{doc:null,tag:null};
}
async function carePut(bucket,key,value,tag) {
  const onlyIf=new Headers(tag?{'If-Match':tag}:{'If-None-Match':'*'});
  return bucket.put(key,JSON.stringify(value),{onlyIf});
}
async function careDrop(bucket,key) {
  // Superseded pointers contain only digests. A later tick can also reap them.
  try{await bucket.delete(key)}catch{}
}
// Write the new queue pointer first. A failed compare-and-swap cannot put a
// superseded job back in force. Concurrent requests cannot overwrite an owner.
async function careReplace(bucket,hash,prior,next) {
  const job={...next,rev:crypto.randomUUID()};
  const pointer=careQueue(hash,job);
  await bucket.put(pointer,'{}');
  if(!await carePut(bucket,careDevice(hash),job,prior.tag)) {
    await careDrop(bucket,pointer);
    return false;
  }
  if(prior.doc)await careDrop(bucket,careQueue(hash,prior.doc));
  return true;
}
async function careRemove(bucket,hash,prior,now) {
  // The tombstone contains no endpoint, times or owner. Until the delete
  // finishes no writer may reuse the same key. Crashes leave a reapable marker.
  const key=careDevice(hash);
  const tomb={purge:true,rev:prior.doc.rev,until:now+careMinute};
  if(!await carePut(bucket,key,tomb,prior.tag))return false;
  await bucket.delete(key);
  await careDrop(bucket,careQueue(hash,prior.doc));
  return true;
}
async function careReap(bucket,hash,prior,now) {
  const key=careDevice(hash);
  if(prior.doc.until>now||!await carePut(bucket,key,{...prior.doc,until:now+careMinute},prior.tag))return false;
  await bucket.delete(key);
  return true;
}
let careWindow=-1,careWrites=0;
const careCalls=new Map();
function careAllow(hash,now) {
  const window=Math.floor(now/careMinute);
  if(window!==careWindow){careWindow=window;careWrites=0;careCalls.clear()}
  if(++careWrites>240)return false;
  const count=careCalls.get(hash)||0;
  careCalls.set(hash,count+1);
  return count<10;
}
async function careChange(bucket,input,now) {
  const hash=input.forget?input.handle:await careHash(input.endpoint);
  if(!input.forget&&!careAllow(hash,now))return 429;
  const owner=await careHash('care-v1/'+input.id);
  for(let pass=0;pass<3;pass++) {
    const old=await careRead(bucket,careDevice(hash));
    if(old.doc?.purge){
      if(!await careReap(bucket,hash,old,now))return input.forget?204:409;
      continue;
    }
    if(input.forget){
      // Return the same response for absent devices and stale credentials.
      if(!old.doc||old.doc.owner!==owner)return 204;
      if(await careRemove(bucket,hash,old,now))return 204;
      continue;
    }
    if(old.doc&&old.doc.owner!==owner)return 409;
    if(old.doc&&JSON.stringify(old.doc.times)===JSON.stringify(input.times))return 204;
    const job={owner,endpoint:input.endpoint,times:input.times,next:input.times[0],attempt:0};
    if(await careReplace(bucket,hash,old,job))return 204;
  }
  return 409;
}
export async function handleCare(request,env) {
  const url=new URL(request.url);
  if(url.pathname!=='/api/care'||url.search)return careDone(400);
  if(!['GET','POST'].includes(request.method))return careDone(405);
  const origin=request.headers.get('origin');
  if(request.headers.get('x-echo-care')!=='1'||request.headers.get('sec-fetch-site')==='cross-site'||
      (origin&&origin!=='https://echo-diary-steel.vercel.app'))return careDone(403);
  const bucket=env.BUCKET;
  if(!bucket)return careDone(503);
  try{
    if(request.method==='GET'){
      const key=await publicPushKey(bucket);
      return Response.json({key},{headers:careHeaders});
    }
    const now=Date.now();
    const input=await careInput(request);
    if(!careValid(input,now))return careDone(400);
    return careDone(await careChange(bucket,input,now));
  }catch{return careDone(503)}
}
async function careProcess(bucket,key,now,subject,send,loadConfig) {
  const [,hash,rev]=key.slice(careDue.length).split('/');
  if(!careHex(hash)||!rev)return careDrop(bucket,key);
  const item=await careRead(bucket,careDevice(hash)),job=item.doc;
  if(!job||job.rev!==rev)return careDrop(bucket,key);
  if(job.purge){
    if(await careReap(bucket,hash,item,now))await careDrop(bucket,key);
    return;
  }
  if(careQueue(hash,job)!==key)return careDrop(bucket,key);
  if(job.next>now)return;
  if(!careEndpoint(job.endpoint)||await careHash(job.endpoint)!==hash){
    await careRemove(bucket,hash,item,now);
    return;
  }
  // The previous run can have been delayed for several appointments. Coalesce
  // them into one notice if the *most recent* one is still timely.
  const due=job.times.filter(at=>at<=now).at(-1);
  const times=job.times.filter(at=>at>now);
  const attempt=due===job.times[0]?job.attempt:0;
  let status=204;
  if(now-due<=careAge){
    const config=await loadConfig();
    // Re-read after resolving the key, so an opt-out while this tick was
    // preparing cannot resurrect a reminder or its stored subscription.
    const current=await careRead(bucket,careDevice(hash));
    if(current.tag!==item.tag)return;
    try{status=await send(job.endpoint,config,subject,now,hash.slice(0,32))}
    catch{status=503}
  }
  if(status===404||status===410){
    await careRemove(bucket,hash,item,now);
    return;
  }
  const transient=status===408||status===429||status>=500;
  const next=now+Math.min(3600000,300000*2**attempt);
  if(transient&&attempt<5&&next<due+careAge&&next<(times[0]||Infinity)){
    await careReplace(bucket,hash,item,{...job,times:[due,...times],next,attempt:attempt+1});
    return;
  }
  if(!times.length)await careRemove(bucket,hash,item,now);
  else await careReplace(bucket,hash,item,{...job,times,next:times[0],attempt:0});
}
// Called by the existing capsule tick. A separate lease prevents duplicate
// delivery and a separate queue keeps the two kinds of notices independent.
export async function tickCare(bucket,now,subject,send=deliverNotice) {
  const lease=careRoot+'tick';
  const prior=await careRead(bucket,lease);
  if(prior.doc?.until>now||!await carePut(bucket,lease,{until:now+240000},prior.tag))return;
  const page=await bucket.list({prefix:careDue,limit:4});
  let config;
  const loadConfig=()=>config??=vapid(bucket);
  for(const item of page.objects) {
    if(Number(item.key.slice(careDue.length,careDue.length+16))>now)break;
    await careProcess(bucket,item.key,now,subject,send,loadConfig);
  }
}
