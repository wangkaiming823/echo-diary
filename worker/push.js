// All keys live in the private R2 binding. The HTTP API never exposes queue entries or subscription endpoints.
const PUSH_ROOT = 'private/push/';
const QUEUE = PUSH_ROOT+'due/';
const LEASE = PUSH_ROOT+'tick';
const KEYPAIR = PUSH_ROOT+'vapid';
const cadence = 240000;
const deviceLimit = 3;
const jobsPerTick = 3;
const utf8 = new TextEncoder();
const to64 = bytes=>btoa(String.fromCharCode(...bytes)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
const timestampKey = ms=>String(ms).padStart(16,'0');

async function readItem(bucket,key) {
  const o=await bucket.get(key);
  return o ? {value:await o.json(),etag:o.httpEtag} : {value:null,etag:null};
}
async function conditionalPut(bucket,key,value,etag) {
  const onlyIf=new Headers(etag?{'If-Match':etag}:{'If-None-Match':'*'});
  return bucket.put(key,JSON.stringify(value),{onlyIf});
}
function invalid(message,status) { const e = new Error(message); e.pushStatus=status; throw e; }
export async function publicPushKey(bucket) {
  return (await vapid(bucket)).publicKey;
}
async function vapid(bucket) {
  const existing=await readItem(bucket,KEYPAIR);
  if(existing.value)return existing.value;
  const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
  const privateKey=await crypto.subtle.exportKey('jwk',pair.privateKey);
  const publicKey=to64(new Uint8Array(await crypto.subtle.exportKey('raw',pair.publicKey)));
  const candidate={privateKey,publicKey};
  if(await conditionalPut(bucket,KEYPAIR,candidate,null))return candidate;
  const actual=await readItem(bucket,KEYPAIR);
  if(!actual.value)throw Error('VAPID key is unavailable');
  return actual.value;
}
function webPushURL(endpoint) {
  if(typeof endpoint!=='string'||endpoint.length>4096)invalid('通知地址无效',400);
  let u;try{u=new URL(endpoint)}catch{invalid('通知地址无效',400)}
  const hosts=['fcm.googleapis.com','updates.push.services.mozilla.com','push.apple.com','notify.windows.com'];
  if(u.protocol!=='https:' || u.port || u.hash || u.username || u.password || u.pathname==='/' || !hosts.some(h=>u.hostname===h||u.hostname.endsWith('.'+h)))invalid('不支持此推送服务',400);
  return u;
}
async function endpointKey(endpoint) {
  return to64(new Uint8Array(await crypto.subtle.digest('SHA-256',utf8.encode(endpoint))));
}
const subKey=ownerKey=>PUSH_ROOT+'sub/'+ownerKey;
const mapping=hash=>PUSH_ROOT+'device/'+hash;
async function change(bucket,key,fn) {
  for(let attempt=0;attempt<3;attempt++) {
    const {value,etag}=await readItem(bucket,key);
    const next=fn(value);
    if(next===undefined || await conditionalPut(bucket,key,next,etag))return;
  }
  invalid('通知设置刚刚更新，请重试',409);
}
export async function changeSubscription(bucket,ownerKey,input,remove) {
  const endpoint=webPushURL(remove?input.endpoint:input.subscription?.endpoint).href;
  const hash=await endpointKey(endpoint);
  if(remove) {
    // Clear the routing pointer first. An older device cannot remove a later owner's subscription.
    await change(bucket,mapping(hash),old=>old?.owner===ownerKey ? {owner:null} : undefined);
    await change(bucket,subKey(ownerKey),old=>(old||[]).filter(s=>s.hash!==hash));
    return;
  }
  await change(bucket,subKey(ownerKey),old=>{
    const other=(old||[]).filter(s=>s.hash!==hash);
    if(other.length>=deviceLimit)invalid('线上 Demo 最多支持三个通知设备，请先在旧设备关闭通知',409);
    return [...other,{hash,endpoint}];
  });
  await change(bucket,mapping(hash),old=>old?.owner===ownerKey?undefined:{owner:ownerKey});
}
export async function enqueueNextCapsule(bucket,ownerKey,rows,now) {
  const next=rows.reduce((best,r)=>r.openAt>now && !r.seen && (!best || r.openAt<best.openAt) ? r : best,null);
  if(next)await enqueueCapsule(bucket,ownerKey,next);
}
export async function enqueueCapsule(bucket,ownerKey,record) {
  if(!record.openAt)return;
  const key=QUEUE+timestampKey(record.openAt)+'/'+ownerKey.split('/').pop()+'/'+record.id;
  await conditionalPut(bucket,key,{ownerKey,id:record.id,due:record.openAt,attempt:0,delivered:[]},null);
}
async function deliverNotice(endpoint,config,subject,now,topic) {
  const url=webPushURL(endpoint);
  const part = obj=>to64(utf8.encode(JSON.stringify(obj)));
  const jwt=part({typ:'JWT',alg:'ES256'})+'.'+part({aud:url.origin,exp:Math.floor(now/1000)+3600,sub:subject});
  const signer=await crypto.subtle.importKey('jwk',config.privateKey,{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
  const signature=new Uint8Array(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},signer,utf8.encode(jwt)));
  const response=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),headers:{TTL:'3600',Topic:topic,Authorization:'vapid t='+jwt+'.'+to64(signature)+', k='+config.publicKey}});
  await response.body?.cancel();return response.status;
}
async function processJob(bucket,key,now,subject,send) {
  const item=await readItem(bucket,key);
  if(!item.value)return;
  const job=item.value;
  const {value:records}=await readItem(bucket,job.ownerKey);
  if(records)await enqueueNextCapsule(bucket,job.ownerKey,records,now);
  const row=records?.find(r=>r.id===job.id);
  if(!row && now<job.due+30000)return; // The save can still be committing while this job first becomes due.
  if(!row||row.seen||row.openAt!==job.due||!row.openAt){await bucket.delete(key);return;}
  if(row.openAt>now)return;
  const {value:devices}=await readItem(bucket,subKey(job.ownerKey));
  let retry=false;
  let config;
  const topic=(await endpointKey(job.ownerKey+'/'+job.id)).slice(0,32);
  for(const device of (devices||[]).slice(0,deviceLimit)) {
    if(job.delivered.includes(device.hash))continue;
    const pointer=await readItem(bucket,mapping(device.hash));
    if(pointer.value?.owner!==job.ownerKey)continue;
    if(!config)config=await vapid(bucket);
    let status;try{status=await send(device.endpoint,config,subject,now,topic)}catch{status=503}
    if(status>=200 && status<300){
      job.delivered.push(device.hash);
      await bucket.put(key,JSON.stringify(job));
    }else if(status===404||status===410){
      await changeSubscription(bucket,job.ownerKey,{endpoint:device.endpoint},true);
    }else retry=true;
  }
  if(retry && job.attempt<8){
    job.attempt++;
    const next=now+Math.min(3600000,300000*2**(job.attempt-1));
    const retryKey=QUEUE+timestampKey(next)+'/'+job.ownerKey.split('/').pop()+'/'+job.id;
    await conditionalPut(bucket,retryKey,job,null);
  }
  await bucket.delete(key);
}
export async function tickPush(bucket,now,subject,send=deliverNotice) {
  const previous=await readItem(bucket,LEASE);
  if(previous.value?.until>now || !await conditionalPut(bucket,LEASE,{until:now+cadence},previous.etag))return;
  const page=await bucket.list({prefix:QUEUE,limit:jobsPerTick});
  // Sorted timestamps put due jobs first, with a fixed upper bound on R2 reads and outbound requests.
  for(const item of page.objects){
    if(Number(item.key.slice(QUEUE.length,QUEUE.length+16))>now)break;
    await processJob(bucket,item.key,now,subject,send);
  }
}

export {vapid,deliverNotice};
