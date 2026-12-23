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
function setup(provider) {
  const env={BUCKET:createBucket()};
  return async (path,method='GET',body,owner='a',extra={})=>{
    const headers={'Content-Type':'application/json',...extra};
    if(owner){headers['oai-authenticated-user-id']=owner;headers['oai-authenticated-user-email']=owner+'@example.test';}
    return handleApi(new Request('https://echo.example/api/'+path,{method,headers,body:body?JSON.stringify(body):undefined}),env,provider);
  };
}

test('封存正文、摘要、语音和回应在到期前不返回，备份排除封存项',async()=>{
  const call=setup();
  const originalNow=Date.now;
  const time=originalNow();
  Date.now=()=>time;
  try {
    const secret={id:'sealed',time,openAt:time+15000,content:'未来的记录',summary:'私密摘要',fields:[['记下的事',['未来的记录']]],themes:['写信'],response:'秘密回应',media:[{type:'audio/webm',name:'秘密附件',data:'YQ=='}]};
    const created=await (await call('records','POST',secret)).json();
    assert.equal(created.record.locked,true);
    const sealed=await (await call('records/sealed')).json();
    for(const k of ['media','content','summary','response','fields','themes'])assert.equal(k in sealed.record,false);
    assert.equal((await call('records/sealed','PATCH',{revision:1,openAt:0})).status,423);
    assert.deepEqual(await (await call('backup')).json(),{version:1,records:[],excludedLocked:1,excludedUnseen:0});
    assert.equal((await call('records/sealed','GET',undefined,'b')).status,404);
    Date.now=()=>time+16000;
    const opened=await (await call('records/sealed')).json();
    assert.equal(opened.record.content,secret.content);
    assert.deepEqual(opened.record.fields,secret.fields);
    assert.deepEqual(opened.record.themes,secret.themes);
    assert.equal(opened.record.media[0].data,'YQ==');
    assert.deepEqual(await (await call('backup')).json(),{version:1,records:[],excludedLocked:0,excludedUnseen:1});
    const saved=await (await call('records/sealed','PATCH',{revision:1,response:'打开了',seen:true})).json();
    assert.equal(saved.record.response,'打开了'); assert.equal(saved.record.revision,2);
    assert.deepEqual(await (await call('backup')).json(),{version:1,records:[saved.record],excludedLocked:0,excludedUnseen:0});
    assert.equal((await call('records/sealed','DELETE',{revision:1})).status,409);
    assert.equal((await call('records/sealed','DELETE',{revision:2})).status,200);
  } finally {Date.now=originalNow;}
});

test('补记保留原日期，未来时钟误差受限，补记不能绕过胶囊期限',async t=>{
  const call=setup();
  let now=Date.UTC(2026,11,12);
  t.mock.method(Date,'now',()=>now);
  const save=(id,time,openAt=0)=>call('records','POST',{id,content:id,time,openAt});
  const old=Date.UTC(2024,1,29,9,30);
  assert.equal((await (await save('leap',old)).json()).record.time,old);
  assert.equal((await (await save('epoch',0)).json()).record.time,0);
  assert.equal((await save('negative',-1)).status,400);
  assert.equal((await (await save('drift',now+300000)).json()).record.time,now);
  assert.equal((await save('future',now+300001)).status,400);
  assert.equal((await save('stale',old,old+1)).status,400);
  assert.equal((await (await save('unread',old,now+1000)).json()).record.locked,true);
  assert.equal((await (await save('locked',old,now+2000)).json()).record.locked,true);
  now+=1000;
  const mixed=await (await call('backup')).json();
  assert.deepEqual(mixed.records.map(row=>row.id),['drift','leap','epoch']);
  assert.equal(mixed.excludedLocked,1);
  assert.equal(mixed.excludedUnseen,1);
  const legacy={id:'legacy',content:'来自旧设备的记录',time:now+86400000};
  assert.equal((await (await call('restore','POST',{version:1,records:[legacy]})).json()).added,1);
  assert.equal((await (await call('records/legacy')).json()).record.time,legacy.time);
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

test('更新正文清除过期整理，迟到的整理结果不能覆盖新内容',async()=>{
  const call=setup();
  const original={id:'run',content:'我去夜跑',fields:[['记下的事',['我去夜跑']]],themes:['跑步'],summary:'我去夜跑'};
  const {record}=await (await call('records','POST',original)).json();
  const {records}=await (await call('backup')).json();
  assert.deepEqual(records[0].themes,['跑步']);
  const {record:changed}=await (await call('records/run','PATCH',{revision:record.revision,content:'今天要答辩'})).json();
  assert.equal(changed.fields,undefined);
  assert.equal(changed.themes,undefined);
  assert.equal(changed.summary,'');
  const late=await call('records/run','PATCH',{revision:changed.revision,ifSource:record,summary:'我去夜跑'});
  assert.equal(late.status,409);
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

test('日记整理使用同源鉴权、共享模型适配器与返回格式', async () => {
  const content = '今天夜跑。'
  const result = {fields:[['记下的事',[content]]],themes:['跑步'],summary:'今天夜跑'}
  const disabled = setup()
  assert.equal((await disabled('ai/enrich','POST',{content})).status,503)
  const call = setup(async input => {
    assert.equal(input,content)
    return result
  })
  assert.equal((await (await call('session')).json()).enrichEnabled,true)
  assert.equal((await call('ai/enrich','POST',{content},null)).status,401)
  assert.equal((await call('ai/enrich','POST',{content},'a',{Origin:'https://other.example'})).status,403)
  assert.deepEqual(await (await call('ai/enrich','POST',{content})).json(),result)
})
