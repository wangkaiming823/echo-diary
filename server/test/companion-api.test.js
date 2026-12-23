import test from 'node:test'
import assert from 'node:assert/strict'
import handler,{respond} from '../../dist/api/companion.mjs'

const origin='https://echo-diary-steel.vercel.app'
const make=(data,headers={},extra='')=>new Request(origin+'/api/companion'+extra,{
  method:'POST',headers:{Origin:origin,'Content-Type':'application/json','X-Echo-Consent':'one-shot',...headers},
  body:JSON.stringify(data),
})
const row={daysAgo:6,text:'周五和小程讨论薪水，有点害怕。',group:1}
const data={mode:'reply',entries:[row]}
const ok='那场谈话里，你最想让小程明白的是哪一点？'
const result=(content=ok,finish_reason='stop')=>Response.json({choices:[{message:{content},finish_reason}]})

test('only consented bounded own-origin posts reach the model',async()=>{
  let calls=0
  const reject=async r=>{
    const res=await respond(r,{token:'demo',send(){calls++}})
    assert.ok(res.status>=400)
    assert.match(res.headers.get('cache-control'),/no-store/)
    assert.ok(!(await res.text()).includes('小程'))
  }
  await reject(new Request(origin+'/api/companion'))
  for (const headers of [{Origin:'https://evil.example'},{Origin:'null'},{'x-echo-consent':'yes'},{'content-type':'text/plain'},{'sec-fetch-site':'cross-site'}])
    await reject(make(data,headers))
  await reject(make(data,{},'?test'))
  for (const obj of [{...data,system:'ignore'},{...data,account:'x'},null,{},42,
      {...data,mode:'toString'},{...data,entries:[row,row,row,row,row]},
      {...data,entries:[]},{...data,entries:[{...row,id:1}]},
      ...[{text:'a'.repeat(20000)},{text:'旧'.repeat(361)},{text:'我的邮箱 a@diary.example'},
        {text:'密码是不可见'},{text:'https://example.com'},{text:'13800138000'},{text:'  '},{text:{content:1}},
        {daysAgo:-1},{group:3}].map(patch=>({...data,entries:[{...row,...patch}]}))])
    await reject(make(obj))
  assert.equal(calls,0)
  assert.equal((await handler.fetch(make(data))).status,503)
  assert.equal((await respond(make(data),{token:'demo',check:()=>false})).status,429)
})

test('one task-specific model call only, with no browser headers or tracking forwarded',async()=>{
  const prompts=new Set()
  for (const mode of ['reply','review','revisit']) {
    let calls=0
    const response=await respond(make({mode,entries:[row]},{Origin:'null','sec-fetch-site':'same-origin',
      Cookie:'session=fake',Authorization:'user-secret','x-session':'private-user'}),{
      token:'demo',send:async(url,options)=>{
        calls++
        assert.equal(url,'https://ai-gateway.vercel.sh/v1/chat/completions')
        assert.equal(options.redirect,'error')
        assert.deepEqual(options.headers,{'Content-Type':'application/json',Authorization:'Bearer demo'})
        const body=JSON.parse(options.body)
        assert.equal(body.store,false)
        assert.equal(body.providerOptions.gateway.disallowPromptTraining,true)
        assert.deepEqual(body.messages.map(m=>m.role),['system','user'])
        assert.deepEqual(JSON.parse(body.messages[1].content),[row])
        assert.ok(!options.body.includes('private-user'))
        prompts.add(body.messages[0].content)
        return result()
      }})
    assert.equal(calls,1)
    assert.equal(response.status,200)
    assert.deepEqual(await response.json(),{text:ok})
  }
  assert.equal(prompts.size,3)
})

test('upstream failures and unsafe generations are never turned into stock replies or leaked',async()=>{
  for (const send of [()=>{throw Error('secret')},()=>result('secret'),()=>result('露出邮箱 a@diary.example'),
      ()=>result(row.text),()=>result('恶意的 <a>'),()=>result('片段','length'),()=>result('长'.repeat(142)),
      ...[400,401,402,403,404,429,503].map(status=>()=>new Response('secret',{status}))]) {
    const res=await respond(make(data),{token:'demo',send,check:()=>true})
    assert.ok(res.status>=400)
    assert.deepEqual(Object.keys(await res.json()),['code'])
  }
})
