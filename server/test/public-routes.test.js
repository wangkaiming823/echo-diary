import test from 'node:test'
import assert from 'node:assert/strict'
import pulse from '../../dist/api/diary-pulse.mjs'
import week from '../../dist/api/week.mjs'
import {handlePulseRelay} from '../../analytics/relay.mjs'

// Every external hop is a local stub. No runtime credentials or network.
const now=Date.parse('2026-12-31T15:59:52Z')
const origin='https://echo-diary-steel.vercel.app'
const bridge='https://echo-capsule-diary-261211.wangkaiming823.chatgpt.site/api/diary-pulse'
const counter='https://echo-diary-pulse-261223.wangkaiming823.chatgpt.site/api/count'
const env={PULSE_ACCESS:'test-only-backend-marker'}
const privateText='test-only-browser-marker'
const id='af'.repeat(16)
const sample={id,days:[{date:'2026-12-31',flags:15}]}
const forget={id,forget:true}
const sensitive={cookie:privateText,authorization:privateText,referer:privateText,'x-forwarded-for':privateText}
const plain='text/plain;charset=UTF-8'
const wire={'content-type':plain,'x-echo-wire':'1'}
const ok=()=>new Response(null,{status:204})
function offline(t,handler=()=>{throw Error('offline')},time=now) {
  t.mock.method(Date,'now',()=>time)
  return t.mock.method(globalThis,'fetch',handler).mock
}
function post(body=JSON.stringify(sample),headers={}) {
  return {method:'POST',url:'/api/diary-pulse',body,
    headers:{origin,'content-type':plain,...sensitive,...headers}}
}
const get={method:'GET',url:'/api/week',headers:sensitive}
async function run(route,req) {
  const request=new Request(origin+req.url,{
    method:req.method,
    headers:Object.entries(req.headers).filter(([,v])=>v!==undefined),
    body:req.method==='GET' ? undefined : req.body,
  })
  const res=await route.fetch(request)
  const body=await res.text()
  const headers=Object.fromEntries(res.headers)
  assert.equal(headers['x-content-type-options'],'nosniff')
  assert.equal(JSON.stringify({headers,body}).includes(privateText),false)
  assert.equal(JSON.stringify({headers,body}).includes(env.PULSE_ACCESS),false)
  if (route===pulse || res.status!==200) {
    assert.equal(body,'')
    assert.match(headers['cache-control'],/no-store/)
  }
  return {status:res.status,headers,body}
}
async function checkRelay(res,expected) {
  assert.equal(res.status,expected)
  assert.equal(await res.text(),'')
  assert.deepEqual(Object.fromEntries(res.headers),{
    'cache-control':'private, no-store','x-content-type-options':'nosniff',
  })
}

test('POST passes only a reconstructed anonymous packet through both fixed write-only hops',async t=>{
  const writes=[]
  const outbound=offline(t,async(url,init)=>{
    const result=await handlePulseRelay(new Request(url,init),env,async(...args)=>{
      writes.push(args)
      return new Response(null,{status:204,headers:{'X-Private':env.PULSE_ACCESS}})
    })
    await checkRelay(result.clone(),204)
    return result
  })
  const formatted=JSON.stringify(sample,null,2)
  const requests=[
    post(formatted),
    post(Buffer.from(formatted),{'sec-fetch-site':'same-origin',origin:'null'}),
    post(JSON.stringify(forget),{'sec-fetch-site':'same-origin',origin:undefined}),
  ]
  for (const req of requests) assert.equal((await run(pulse,req)).status,204)
  assert.equal(outbound.callCount(),3)
  assert.equal(writes.length,3)
  for (const [i,payload] of [sample,sample,forget].entries()) {
    const [toBridge,publicInit]=outbound.calls[i].arguments
    const [toCounter,privateInit]=writes[i]
    assert.equal(toBridge,bridge)
    assert.equal(toCounter,counter)
    for (const init of [publicInit,privateInit]) {
      assert.equal(init.method,'POST')
      assert.equal(init.redirect,'error')
      assert.equal(init.body,JSON.stringify(payload))
      assert.ok(init.signal instanceof AbortSignal)
      assert.equal(JSON.stringify(init).includes(privateText),false)
    }
    assert.deepEqual(Object.fromEntries(new Headers(publicInit.headers)),wire)
    assert.deepEqual(Object.fromEntries(new Headers(privateInit.headers)),{
      'content-type':plain,'oai-sites-authorization':'Bearer '+env.PULSE_ACCESS,
    })
  }
})

test('the public route drops unsafe origins, query strings, extra content and invalid requests before fetch',async t=>{
  const outgoing=offline(t)
  for (const [req,code] of [
    [{...post(),method:'GET'},405],
    [post(undefined,{origin:undefined}),403],
    [post(undefined,{origin:'null'}),403],
    [post(undefined,{origin:origin+'.example','sec-fetch-site':'same-origin'}),403],
    [post(undefined,{'sec-fetch-site':'cross-site'}),403],
    [{...post(),url:'/api/diary-pulse?text='+privateText},400],
    [post(undefined,{'content-type':'application/json'}),400],
    [post(undefined,{'content-length':'513'}),400],
    [post(' '.repeat(513)),400],[post('not-json'),400],[post(sample),400],
    [post(JSON.stringify({...sample,body:privateText})),400],
    [post(JSON.stringify({...forget,search:privateText})),400],

  ]) assert.equal((await run(pulse,req)).status,code)
  const interrupted=new Request(origin+'/api/diary-pulse',{method:'POST',headers:post().headers,duplex:'half',
    body:new ReadableStream({start(c){c.error(Error(privateText))}})})
  assert.equal((await pulse.fetch(interrupted)).status,400)
  assert.equal(outgoing.callCount(),0)
})

function relayPost(body=sample,headers={},query='') {
  return new Request(bridge+query,{method:'POST',headers:{...wire,...headers},body:JSON.stringify(body)})
}
test('the relay independently validates input and refuses to run without its server credential',async t=>{
  const outgoing=offline(t)
  for(const [request,status,config=env] of [
    [new Request(bridge),405],
    [relayPost(sample,{'x-echo-wire':'wrong'}),403],
    [relayPost(sample,{'sec-fetch-site':'cross-site'}),403],
    [relayPost(sample,{},'?search='+privateText),400],
    [relayPost({...sample,content:privateText}),400],
    [relayPost({id,days:[{...sample.days[0],title:privateText}]}),400],
    [relayPost({...forget,id:privateText}),400],
    [relayPost(),503,{}],
  ]) await checkRelay(await handlePulseRelay(request,config),status)
  assert.equal(outgoing.callCount(),0)
})

test('unexpected successes, redirects, errors and exceptions cannot expose upstream responses',async t=>{
  let status
  const outgoing=offline(t,async()=>{
    if (!status) throw Error(env.PULSE_ACCESS)
    return new Response(env.PULSE_ACCESS,{status,headers:{Location:counter,'Set-Cookie':env.PULSE_ACCESS}})
  })
  for (status of [200,302,401,429,500,0]) {
    assert.equal((await run(pulse,post())).status,503)
    await checkRelay(await handlePulseRelay(relayPost(),env),503)
  }
  assert.equal(outgoing.callCount(),12)
})

test('rate limiting leaves withdrawal available and resets in the next minute',async t=>{
  let clock=now-120000
  t.mock.method(Date,'now',()=>clock)
  const outgoing=t.mock.method(globalThis,'fetch',ok).mock
  for (let i=0;i<1200;i++) assert.equal((await handlePulseRelay(relayPost(),env)).status,204)
  await checkRelay(await handlePulseRelay(relayPost(),env),429)
  await checkRelay(await handlePulseRelay(relayPost(forget),env),204)
  assert.equal(outgoing.callCount(),1201)
  clock+=60000
  await checkRelay(await handlePulseRelay(relayPost(),env),204)
})

test('weekly public results never forward browser headers and expire at Beijing midnight',async t=>{
  const title='公园里的樱花'
  const outgoing=offline(t,async()=>Response.json([
    {title,url:'/weibo?q='+encodeURIComponent('#'+title+'#')+'&t=31&band_rank=5&Refer=top'},
  ]))
  const {status,headers,body}=await run(week,get)
  assert.equal(status,200)
  assert.equal(headers['cache-control'],'public, max-age=0, s-maxage=8, stale-while-revalidate=0')
  assert.match(headers['content-type'],/^application\/json/)
  const result=JSON.parse(body)
  assert.equal(result.start,'2026-12-25')
  assert.equal(result.end,'2026-12-31')
  assert.equal(result.items[0].title,title)
  assert.equal(result.items[0].hitDays,7)
  assert.equal(outgoing.callCount(),7)
  for(const {arguments:[url,init]} of outgoing.calls) {
    assert.match(url,/^https:\/\/raw\.githubusercontent\.com\/justjavac\/weibo-trending-hot-search\/master\/raw\/2026-12-(2[5-9]|3[01])\.json$/)
    assert.equal(init.credentials,'omit')
    assert.equal(init.referrerPolicy,'no-referrer')
    assert.equal(init.redirect,'error')
    assert.equal(init.body,undefined)
    assert.equal(JSON.stringify(init).includes(privateText),false)
  }
})

test('weekly rejects search terms and non-GET before fetch; empty or failed sources are never cached',async t=>{
  const outgoing=offline(t)
  for(const query of ['?','?q='+privateText,'?id='+id]) {
    assert.equal((await run(week,{...get,url:get.url+query})).status,400)
  }
  assert.equal((await run(week,{...get,method:'POST',body:privateText})).status,405)
  assert.equal(outgoing.callCount(),0)
  assert.equal((await run(week,get)).status,503)
  assert.ok(outgoing.callCount()>0)
  outgoing.mockImplementation(async()=>Response.json([]))
  assert.equal((await run(week,get)).status,503)
})
