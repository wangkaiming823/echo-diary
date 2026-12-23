import {handleCare,tickCare} from './care.js';
import {publicPushKey,changeSubscription,enqueueCapsule,enqueueNextCapsule,tickPush} from './push.js';
import { mergeRecordPatch, normalizeMetadata, sameEnrichmentSource } from '../dist/enrichment.js'
import {enrichDiary,enrichmentProvider,EnrichmentError} from '../server/enrich.js';
// This module is deployed behind the Sites identity gateway. Only the gateway supplies identity headers.
const MB = 1024 * 1024;
const ACCOUNT_BYTES = 8 * MB;
const RECORD_MEDIA_BYTES = 4 * MB;
const MAX_ROWS = 4000;
const MAX_CLOCK_SKEW = 5 * 60 * 1000;
const safeID = /^[A-Za-z0-9_-]{1,80}$/;
const allowedMedia = /^(image|audio|video)\/[\w.+-]+(?:;[^\r\n]*)?$/i;
const encoder = new TextEncoder();

class ApiError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
function requireValue(ok, message, status) { if (!ok) throw new ApiError(message,status); }
// Limit model invocations per Worker isolate, including calls that fail upstream.
let enrichmentWindow = 0;
const enrichmentCalls = new Map();
let enrichmentTotal = 0;
function allowEnrichment(owner, now) {
  if (now >= enrichmentWindow) {
    enrichmentWindow = now + 15 * 60000;
    enrichmentCalls.clear();
    enrichmentTotal = 0;
  }
  const count = enrichmentCalls.get(owner) || 0;
  requireValue(count < 12 && enrichmentTotal < 120,'请求过多，请稍后再试',429);
  enrichmentCalls.set(owner,count+1);
  enrichmentTotal++;
}
function jsonResponse(data, status = 200) {
  return Response.json(data, {status, headers:{'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff'}});
}
async function inputJSON(request, limit = ACCOUNT_BYTES + 65536) {
  requireValue(request.headers.get('content-type')?.split(';')[0].trim()==='application/json','仅接受 JSON 请求',415);
  requireValue(Number(request.headers.get('content-length') || 0) <= limit,'请缩小备份或附件后再试',413);
  const reader = request.body?.getReader();
  requireValue(reader,'请求不能为空');
  let total = 0;
  let source = '';
  const decoder = new TextDecoder();
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {await reader.cancel(); throw new ApiError('请求过大',413);}
      source += decoder.decode(value,{stream:true});
    }
    source += decoder.decode();
    const parsed = JSON.parse(source);
    requireValue(parsed && typeof parsed==='object' && !Array.isArray(parsed),'请求格式无效');
    return parsed;
  } catch(error) {if (error instanceof ApiError) throw error; throw new ApiError('请求格式无效');}
}
function shortString(s, max) { requireValue(typeof s==='string' && s.length<=max,'文本无效或过长'); return s; }
function timestamp(n) { requireValue(Number.isSafeInteger(n) && n>=0 && n<=8640000000000000,'日期无效'); return n; }
function checkedBody(value) {
  const content = shortString(value.content ?? '',32000);
  const summary = shortString(value.summary ?? '',500);
  const response = shortString(value.response ?? value.reply ?? '',32000);
  const list = value.media ?? [];
  requireValue(Array.isArray(list) && list.length<=12,'每条记录最多 12 个附件');
  let encodedBytes = 0;
  const media = list.map(item=>{
    requireValue(item && typeof item==='object','附件格式无效');
    const type = shortString(item.type,160);
    const name = shortString(item.name ?? '',256);
    requireValue(allowedMedia.test(type),'请选择图片、视频或音频');
    const data=item.data;
    requireValue(typeof data==='string' && data.length>0 && data.length%4===0 && /^[A-Za-z0-9+/]+=*$/u.test(data) && !/={3}/.test(data),'附件编码无效');
    encodedBytes += (data.length/4)*3 - (data.endsWith('==')?2:data.endsWith('=')?1:0);
    requireValue(encodedBytes<=RECORD_MEDIA_BYTES,'线上 Demo 每条记录的附件合计最多 4 MB',413);
    return {name,type,data};
  });
  requireValue(content.trim() || media.length,'请写下内容或添加附件');
  const mood = value.mood ?? 0;
  requireValue(Number.isInteger(mood) && mood>=0 && mood<=5,'心情值无效');
  const metadata = normalizeMetadata(content, value.fields, value.themes);
  requireValue(metadata, '日记整理字段格式无效');
  return {content,summary,response,media,mood,size:content.length,fields:metadata.fields,themes:metadata.themes};
}
function createRecord(input, now, restoring) {
  requireValue(input && typeof input==='object' && !input.locked,'记录格式无效');
  const id = input.id ?? crypto.randomUUID();
  requireValue(typeof id==='string' && safeID.test(id),'记录编号无效');
  const openAt = timestamp(input.openAt ?? 0);
  requireValue(restoring ? openAt<=now : !openAt || openAt>now,restoring?'只可恢复已到期记录':'请选择未来的开封时间');
  // Match the server's creation rules without altering dates in old backups.
  const requestedTime = timestamp(input.time ?? now);
  requireValue(restoring || requestedTime<=now+MAX_CLOCK_SKEW,'记录时间不能晚于现在');
  const time = restoring ? requestedTime : Math.min(requestedTime,now);
  return {id,time,openAt,revision:1,seen:restoring && !!input.seen,...checkedBody(input)};
}
function forClient(row,now) {
  if (row.openAt<=now) return {...row,locked:false};
  const {id,time,openAt,mood,size,revision}=row;
  return {id,time,openAt,mood,size,revision,seen:false,locked:true};
}
function checkRevision(previous, input) {
  requireValue(input.revision===previous.revision,'记录已更新，请刷新后重试',409);
}
async function privateKey(owner) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(owner)));
  return 'private/diaries/'+Array.from(digest,v=>v.toString(16).padStart(2,'0')).join('')+'.json';
}
async function readSnapshot(bucket,key) {
  const object = await bucket.get(key);
  return {rows:object ? await object.json() : [],etag:object?.httpEtag};
}
async function writeSnapshot(bucket,key,rows,etag) {
  const payload=JSON.stringify(rows);
  requireValue(rows.length<=MAX_ROWS && encoder.encode(payload).byteLength<=ACCOUNT_BYTES,'账号空间已满，请先导出并整理记录',413);
  const onlyIf = new Headers(etag ? {'If-Match':etag} : {'If-None-Match':'*'});
  const saved = await bucket.put(key,payload,{onlyIf,httpMetadata:{contentType:'application/json',cacheControl:'private, no-store'}});
  requireValue(saved,'其他设备刚刚更新了日记，请刷新后重试',409);
}
async function route(request, env, provider) {
  const {pathname,origin} = new URL(request.url);
  const method = request.method;
  const owner = request.headers.get('oai-authenticated-user-id');
  const email = request.headers.get('oai-authenticated-user-email');
  const user = owner && email ? {id:owner,name:email} : null;
  const now = Date.now();
  if (pathname==='/api/session' && method==='GET') return {authType:'sites',user,now,pushKey:user && env.BUCKET?await publicPushKey(env.BUCKET):null,backgroundPush:!!env.BUCKET,aiEnabled:false,enrichEnabled:typeof provider==='function'};
  if (pathname==='/api/push/tick' && method==='POST') {
    requireValue(env.BUCKET,'存储未就绪',503);
    requireValue(!new URL(request.url).search, '此请求不接受参数');
    // The dispatch gateway can forward an empty POST as a zero-byte stream.
    if (request.body) {
      const reader = request.body.getReader();
      try {
        for (;;) {
          const {done, value} = await reader.read();
          if (done) break;
          if (value.byteLength) {
            await reader.cancel();
            throw new ApiError('此请求不接受正文');
          }
        }
      } finally { reader.releaseLock(); }
    }
    await tickPush(env.BUCKET,now,'https://github.com/wangkaiming823/echo-diary');
    await tickCare(env.BUCKET,now,'https://github.com/wangkaiming823/echo-diary');
    return {ok:true};
  }
  requireValue(user,'请先使用站点账号登录',401);
  const writes = ['POST','PATCH','DELETE'].includes(method);
  if (writes) {
    const source = request.headers.get('origin');
    requireValue((!source || source===origin) && request.headers.get('sec-fetch-site')!=='cross-site','请求来源不匹配',403);
  }
  if (pathname==='/api/ai/enrich' && method==='POST') {
    if (provider) allowEnrichment(user.id,now);
    return enrichDiary(await inputJSON(request,192*1024),provider,env);
  }
  requireValue(env.BUCKET,'站点存储尚未就绪',503);
  const key = await privateKey(user.id);
  if(pathname==='/api/push' && (method==='POST' || method==='DELETE')) {
    await changeSubscription(env.BUCKET,key,await inputJSON(request),method==='DELETE');
    if(method==='POST') {
      const {rows}=await readSnapshot(env.BUCKET,key);
      await enqueueNextCapsule(env.BUCKET,key,rows,now);
    }
    return {ok:true};
  }
  const {rows,etag} = await readSnapshot(env.BUCKET,key);
  if (method==='GET' && (pathname==='/api/records' || pathname==='/api/backup')) {
    const records=rows.map(row=>forClient(row,now)).sort((a,b)=>b.time-a.time);
    if (pathname==='/api/records') return {records,now};
    const unlocked=records.filter(row=>!row.locked);
    const visible=unlocked.filter(row=>!row.openAt || row.seen);
    return {version:1,records:visible,excludedLocked:records.length-unlocked.length,excludedUnseen:unlocked.length-visible.length};
  }
  if (pathname==='/api/records' && method==='POST') {
    const row=createRecord(await inputJSON(request),now,false);
    requireValue(!rows.some(r=>r.id===row.id),'相同编号的记录已存在',409);
    await enqueueCapsule(env.BUCKET,key,row);
    await writeSnapshot(env.BUCKET,key,[...rows,row],etag);
    return {record:forClient(row,now),now};
  }
  if (pathname==='/api/restore' && method==='POST') {
    const data=await inputJSON(request);
    requireValue(data.version===1 && Array.isArray(data.records) && data.records.length<=MAX_ROWS,'备份格式无效');
    const ids=new Set(rows.map(row=>row.id));
    let added=0;
    for (const input of data.records) {
      requireValue(input && typeof input.id==='string' && safeID.test(input.id) && !input.locked,'备份记录无效');
      if (ids.has(input.id)) continue;
      const row=createRecord(input,now,true); rows.push(row); ids.add(row.id); added++;
    }
    if (added) await writeSnapshot(env.BUCKET,key,rows,etag);
    return {added,skipped:data.records.length-added};
  }
  const match=/^\/api\/records\/([\w-]{1,80})$/.exec(pathname);
  if (match) {
    const index=rows.findIndex(row=>row.id===match[1]);
    requireValue(index>=0,'找不到记录',404);
    const record=forClient(rows[index],now);
    if (method==='GET') return {record,now};
    if (method==='DELETE') {
      checkRevision(record,await inputJSON(request)); rows.splice(index,1);
      await writeSnapshot(env.BUCKET,key,rows,etag);
      return {ok:true,now};
    }
    if (method==='PATCH') {
      requireValue(!record.locked,'胶囊到期后才能编辑',423);
      const patch=await inputJSON(request); checkRevision(record,patch);
      if (patch.ifSource !== undefined)
        requireValue(sameEnrichmentSource(record, patch.ifSource),'日记内容已更新',409);
      const seen=patch.seen ?? record.seen;
      requireValue(typeof seen==='boolean','已读状态无效');
      const updated={...rows[index],...checkedBody(mergeRecordPatch(record,patch)),seen,revision:record.revision+1};
      rows[index]=updated; await writeSnapshot(env.BUCKET,key,rows,etag);
      return {record:forClient(updated,now),now};
    }
  }
  throw new ApiError('当前站点不支持此操作',404);
}
export async function handleApi(request,env,provider=enrichmentProvider) {
  if (new URL(request.url).pathname==='/api/care') return handleCare(request,env);
  try { return jsonResponse(await route(request,env,provider)); }
  catch (error) {
    const known = error instanceof ApiError || error instanceof EnrichmentError;
    return jsonResponse({error:known || error.pushStatus ? error.message : '同步暂时不可用，请稍后重试'},known ? error.status : (error.pushStatus || 500));
  }
}
