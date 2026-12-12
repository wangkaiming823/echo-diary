import {test} from 'node:test';
import assert from 'node:assert/strict';
import {handleApi} from '../api.js';
import {analyzeMood,summarizeText} from '../../dist/compose.js';

function createBucket() {
  const items = new Map();
  let version = 0;
  return {
    async get(key) {
      const item=items.get(key);
      return item ? {httpEtag:item.tag,json:async()=>JSON.parse(item.data)} : null;
    },
    async put(key,data,{onlyIf}) {
      const existing=items.get(key);
      if ((onlyIf.get('If-None-Match')==='*' && existing) ||
          (onlyIf.has('If-Match') && existing?.tag!==onlyIf.get('If-Match'))) return null;
      const tag=`"${++version}"`;
      items.set(key,{tag,data});
      return {httpEtag:tag};
    },
  };
}
function setup() {
  const env={BUCKET:createBucket()};
  return async (path,method='GET',body,owner='a',extra={})=>{
    const headers={'Content-Type':'application/json',...extra};
    if(owner){headers['oai-authenticated-user-id']=owner;headers['oai-authenticated-user-email']=owner+'@example.test';}
    return handleApi(new Request('https://echo.example/api/'+path,{method,headers,body:body?JSON.stringify(body):undefined}),env);
  };
}

test('封存正文、摘要、语音和回应在到期前不返回，备份排除封存项',async()=>{
  const call=setup();
  const originalNow=Date.now;
  const time=originalNow();
  Date.now=()=>time;
  try {
    const secret={id:'sealed',time,openAt:time+15000,content:'未来的记录',summary:'私密摘要',response:'秘密回应',media:[{type:'audio/webm',name:'秘密附件',data:'YQ=='}]};
    const created=await (await call('records','POST',secret)).json();
    assert.equal(created.record.locked,true);
    const sealed=await (await call('records/sealed')).json();
    for(const k of ['media','content','summary','response'])assert.equal(k in sealed.record,false);
    assert.equal((await call('records/sealed','PATCH',{revision:1,openAt:0})).status,423);
    assert.deepEqual((await (await call('backup')).json()).records,[]);
    assert.equal((await call('records/sealed','GET',undefined,'b')).status,404);
    Date.now=()=>time+16000;
    const opened=await (await call('records/sealed')).json();
    assert.equal(opened.record.content,secret.content);
    assert.equal(opened.record.media[0].data,'YQ==');
    const saved=await (await call('records/sealed','PATCH',{revision:1,response:'打开了'})).json();
    assert.equal(saved.record.response,'打开了'); assert.equal(saved.record.revision,2);
    assert.equal((await call('records/sealed','DELETE',{revision:1})).status,409);
    assert.equal((await call('records/sealed','DELETE',{revision:2})).status,200);
  } finally {Date.now=originalNow;}
});

test('拒绝匿名访问、跨站写入并在恢复失败时保留原数据',async()=>{
  const call=setup();
  assert.equal((await (await call('session','GET',undefined,null)).json()).user,null);
  assert.equal((await call('records','GET',undefined,null)).status,401);
  const seed={id:'one',content:'恢复测试'};
  assert.equal((await call('records','POST',seed,'a',{Origin:'https://other.example'})).status,403);
  assert.equal((await call('restore','POST',{version:1,records:[seed,{id:'bad'}]})).status,400);
  assert.equal((await (await call('records')).json()).records.length,0);
  const backup={version:1,records:[seed,seed]};
  assert.deepEqual(await (await call('restore','POST',backup)).json(),{added:1,skipped:1});
  assert.deepEqual(await (await call('restore','POST',backup)).json(),{added:0,skipped:2});
  assert.equal((await call('backup')).headers.get('cache-control'),'private, no-store');
});

test('同一版本的两个设备并发更新不能覆盖彼此',async()=>{
  const call=setup();
  await call('records','POST',{id:'first',content:'第一版'});
  const results=await Promise.all(['第二版','第三版'].map(content=>call('records/first','PATCH',{content,revision:1})));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
});

test('否定、转折和摘要',()=>{
  assert.equal(analyzeMood('今天不开心'),3);
  assert.equal(analyzeMood('没有那么紧张'),0);
  assert.equal(analyzeMood('早上担心，不过现在很期待'),2);
  assert.equal(analyzeMood('好累。'),5);
  assert.equal(summarizeText('今天出门。终于见到小时候的朋友！'),'终于见到小时候的朋友');
});

test('调度器可接收网关转发的零字节 POST，拒绝非空正文', async () => {
  const bucket = createBucket();
  bucket.list = async () => ({objects:[]});
  const url = 'https://echo.example/api/push/tick';
  const empty = await handleApi(new Request(url,{method:'POST',body:new Uint8Array()}), {BUCKET:bucket});
  assert.deepEqual(await empty.json(), {ok:true});
  const invalid = await handleApi(new Request(url,{method:'POST',body:'unexpected'}), {BUCKET:bucket});
  assert.equal(invalid.status, 400);
});
