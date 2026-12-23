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


test('only consented bounded own-origin posts reach the model',async()=>{
  let calls=0
  const reject=async r=>{
    const res=await respond(r,{run(){calls++}})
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
  if(process.env.VERCEL!=='1') assert.equal((await handler.fetch(make(data))).status,503)
  assert.equal((await respond(make(data),{check:()=>false})).status,429)
})

test('the model only receives the confirmed input and no identifying headers',async()=>{
  for (const mode of ['reply','review','revisit']) {
    let calls=0
    const response=await respond(make({mode,entries:[row]},{Origin:'null','sec-fetch-site':'same-origin',
      Cookie:'session=fake',Authorization:'user-secret','x-session':'private-user'}),{
      run:async(payload,signal)=>{
        calls++
        assert.deepEqual(payload,{mode,entries:[row]})
        assert.ok(signal instanceof AbortSignal)
        return ok
      }})
    assert.equal(calls,1)
    assert.equal(response.status,200)
    assert.deepEqual(await response.json(),{text:ok})
  }
})
test('inference failures and unsafe generations are never turned into stock replies or leaked',async()=>{
  for (const run of [()=>{throw Error('secret')},()=>'secret',()=>'露出邮箱 a@diary.example',
      ()=>row.text,()=>'恶意的 <a>',()=>'长'.repeat(149),()=>null,()=>{throw Error('busy')}]) {
    const res=await respond(make(data),{run,check:()=>true})
    assert.ok(res.status>=400)
    const body=await res.json()
    assert.deepEqual(Object.keys(body),['code'])
    assert.ok(!body.code.includes('secret'))
  }
})
test('the server runtime fetches only public, pinned model weights',async()=>{
  const {readFile}=await import('node:fs/promises')
  const code=await readFile(new URL('../../dist/api/_lib/runtime/local-model.mjs',import.meta.url),'utf8')
  assert.equal(code.match(/fetch\(/g).length,1)
  assert.match(code,/fetch\(source,/)
  assert.match(code,/huggingface\.co\/unsloth\/Qwen3-0\.6B-GGUF\/resolve\/[a-f0-9]{40}\//)
  assert.match(code,/sha\.digest\('hex'\)!==hash/)
  assert.ok(!code.includes('console.'))
})
test('the small adapters are packaged, pinned and kept out of the public worker bundle',async()=>{
  const {readFile}=await import('node:fs/promises')
  const {createHash}=await import('node:crypto')
  const base=new URL('../../dist/api/_lib/runtime/',import.meta.url)
  const code=await readFile(new URL('local-model.mjs',base),'utf8')
  const build=await readFile(new URL('../../worker/build.mjs',import.meta.url),'utf8')
  for(const name of ['cloud','quiet','review','return']){
    const blob=await readFile(new URL(name+'.gguf',base))
    assert.equal(blob.toString('ascii',0,4),'GGUF')
    assert.ok(code.includes(createHash('sha256').update(blob).digest('hex')))
    assert.ok(build.includes("'api/_lib/runtime/"+name+".gguf'"))
  }
})
