import test from 'node:test'
import assert from 'node:assert/strict'
import {setImmediate as nextTurn} from 'node:timers/promises'
import {askDevice, deviceRoute, deviceStatus, prepareDevice} from '../../dist/device-companion.js'

const input={system:'用中文回应当前日记。',user:'今天和小舒一起看了一场展览。'}
const response='哪幅画让你们一起停下了脚步？'
const key=options=>options.expectedOutputs?.[0].languages[0] || options.sourceLanguage+'-'+options.targetLanguage
const code=value=>error=>{
  assert.equal(error.code,value)
  assert.ok(!error.message.includes('小舒'))
  return true
}
function browser(t,status={zh:'available'}) {
  function replace(target,property,value) {
    const previous=Object.getOwnPropertyDescriptor(target,property)
    Object.defineProperty(target,property,{configurable:true,writable:true,value})
    t.after(()=>{if (previous) Object.defineProperty(target,property,previous);else delete target[property]})
  }
  const calls=[],released=[],prompts=[]
  const availability=async options=>status[key(options)] || 'unavailable'
  const model={availability,async create(options) {
    const language=key(options)
    calls.push(options)
    assert.deepEqual(options.expectedInputs,[{type:'text',languages:[language]}])
    assert.deepEqual(options.expectedOutputs,[{type:'text',languages:[language]}])
    assert.ok(!('tools' in options))
    return {
      async prompt(value,{signal}) {
        assert.equal(signal,options.signal)
        prompts.push(value)
        return language==='zh' ? response : 'Which painting made you stop together?'
      },
      destroy(){released.push(language)},
    }
  }}
  const translator={availability,async create(options){
    calls.push(options)
    return {
      async translate(value,{signal}){
        assert.equal(signal,options.signal)
        if (key(options)==='en-zh') {
          assert.equal(value,'Which painting made you stop together?')
          return response
        }
        return value===input.system?'Reply in Chinese.':'I visited the exhibition with a friend.'
      },
      destroy(){released.push(key(options))},
    }
  }}
  const activation={isActive:true}
  replace(globalThis.navigator,'userActivation',activation)
  replace(globalThis,'LanguageModel',model)
  replace(globalThis,'Translator',translator)
  const network=t.mock.method(globalThis,'fetch',()=>{throw new Error('unexpected network')})
  t.after(()=>assert.equal(network.mock.callCount(),0))
  return {calls,released,prompts,model,translator,activation}
}

test('availability is silent and requires either Chinese I/O or all three local components',async t=>{
  const status={en:'available','zh-en':'available'}
  const {calls}=browser(t,status)
  assert.equal(await deviceStatus(),'unavailable')
  assert.equal(await deviceRoute(),null)
  await assert.rejects(askDevice(input),code('unavailable'))
  status['en-zh']='downloadable'
  assert.equal(await deviceStatus(),'downloadable')
  assert.equal(await deviceRoute(),'translate')
  await assert.rejects(askDevice(input),code('prepare'))
  status['en-zh']='downloading'
  assert.equal(await deviceStatus(),'downloading')
  await assert.rejects(askDevice(input),code('prepare'))
  globalThis.LanguageModel=undefined
  assert.equal(await deviceStatus(),'unavailable')
  assert.deepEqual(calls,[])
})

test('prepare requires user activation, uses monotonic progress, and can resume only the missing pack on another click',async t=>{
  const status={en:'downloadable','zh-en':'downloadable','en-zh':'downloadable'}
  const {activation,model,translator}=browser(t,status)
  const events=[],created=[]
  let refused=true
  model.create=translator.create=async options=>{
    const id=key(options)
    created.push(id)
    assert.equal(options.initialPrompts,undefined)
    if (id==='en-zh' && refused) throw new DOMException(input.user,'NotAllowedError')
    const target=new EventTarget()
    options.monitor(target)
    for(const loaded of [.25,.10,.80]) target.dispatchEvent(Object.assign(new Event('downloadprogress'),{loaded}))
    status[id]='available'
    return {destroy(){}}
  }
  activation.isActive=false
  await assert.rejects(prepareDevice(),code('gesture'))
  assert.deepEqual(created,[])
  activation.isActive=true
  await assert.rejects(prepareDevice(n=>events.push(n)),code('gesture'))
  assert.deepEqual(created,['en','zh-en','en-zh'])
  assert.ok(events.every((n,i)=>n>0 && n<=1 && (!i || n>=events[i-1])))
  refused=false
  assert.equal(await prepareDevice(n=>events.push(n)),true)
  assert.deepEqual(created,['en','zh-en','en-zh','en-zh'])
  assert.equal(events.at(-1),1)
  assert.equal(await deviceStatus(),'available')
})

test('the activation must still be live after checking support, which itself has a deadline',async t=>{
  const {model,activation,calls}=browser(t)
  model.availability=async()=>{activation.isActive=false;return 'downloadable'}
  await assert.rejects(prepareDevice(),code('gesture'))
  t.mock.timers.enable({apis:['setTimeout']})
  model.availability=()=>new Promise(()=>{})
  const status=deviceStatus()
  t.mock.timers.tick(3001)
  assert.equal(await status,'unavailable')
  assert.deepEqual(calls,[])
})

test('native Chinese sessions never share prompts or context with another entry',async t=>{
  const {calls,released,prompts}=browser(t)
  assert.equal(await deviceRoute(),'zh')
  const second='周五要参加一场马拉松。'
  assert.equal(await askDevice(input),response)
  assert.equal(await askDevice({...input,user:second,mode:'revisit'}),response)
  assert.deepEqual(prompts,[input.user,second])
  assert.equal(calls.length,2)
  for (const call of calls) {
    assert.deepEqual(call.initialPrompts,[{role:'system',content:input.system}])
    assert.equal(call.signal.aborted,true)
  }
  assert.deepEqual(released,['zh','zh'])
})

test('desktop translation fallback uses the requested pair in each direction and sends no Chinese to an English-only model',async t=>{
  const {calls,released,prompts}=browser(t,{en:'available','zh-en':'available','en-zh':'available'})
  assert.equal(await deviceRoute(),'translate')
  assert.equal(await askDevice({...input,mode:'review'}),response)
  assert.deepEqual(calls.map(key),['zh-en','en-zh','en'])
  assert.deepEqual(released,['zh-en','en-zh','en'])
  assert.deepEqual(prompts,['I visited the exhibition with a friend.'])
  assert.match(calls.at(-1).initialPrompts[0].content,/English only/)
  assert.doesNotMatch(calls.at(-1).initialPrompts[0].content,/\p{Script=Han}/u)
})

test('late results from a cancelled translation cannot start a prompt',async t=>{
  const {calls,translator}=browser(t,{en:'available','zh-en':'available','en-zh':'available'})
  const ctl=new AbortController()
  let resolveInput,destroyed=0
  translator.create=async()=>({
    translate:text=>text===input.system?'Reply in English.':new Promise(resolve=>{resolveInput=resolve}),
    destroy(){destroyed++},
  })
  const pending=askDevice({...input,signal:ctl.signal})
  await nextTurn()
  ctl.abort()
  await assert.rejects(pending,code('cancelled'))
  assert.equal(destroyed,2)
  resolveInput('I visited the exhibition with a friend.')
  await nextTurn()
  assert.deepEqual(calls,[])
})

test('request cancellation is immediate, including an uncooperative model that creates a session late',async t=>{
  const {model}=browser(t)
  let finish,destroyed=0,used=0
  model.create=()=>new Promise(resolve=>{finish=resolve})
  const ctl=new AbortController()
  const pending=askDevice({...input,signal:ctl.signal})
  await nextTurn()
  ctl.abort(new Error(input.user))
  await assert.rejects(pending,code('cancelled'))
  finish({destroy(){destroyed++},prompt(){used++}})
  await nextTurn()
  assert.equal(destroyed,1)
  assert.equal(used,0)
  await assert.rejects(askDevice({...input,signal:ctl.signal}),code('cancelled'))
})

test('timeouts abort a stalled prompt or download without returning private failures or output',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const status={zh:'available'}
  const {model}=browser(t,status)
  let destroyed=0,signal
  model.create=async options=>{
    signal=options.signal
    return {prompt:()=>new Promise(()=>{}),destroy(){destroyed++}}
  }
  const pending=askDevice(input)
  await nextTurn()
  t.mock.timers.tick(30001)
  await assert.rejects(pending,code('timeout'))
  assert.equal(signal.aborted,true)
  assert.equal(destroyed,1)
  status.zh='downloadable'
  model.create=()=>new Promise(()=>{})
  const setup=prepareDevice()
  await nextTurn()
  t.mock.timers.tick(15*60000+1)
  await assert.rejects(setup,code('timeout'))
})

test('oversized or malformed answers, leaked exception messages, and exhausted context never appear as replies',async t=>{
  const {model}=browser(t)
  let output
  model.create=async()=>({prompt:async()=>output,destroy(){}})
  for (output of [undefined,'','English reply only','问'.repeat(121)]) await assert.rejects(askDevice(input),code('invalid'))
  output='字'.repeat(420)
  assert.equal(await askDevice({...input,mode:'review'}),output)
  output+='。'
  await assert.rejects(askDevice({...input,mode:'review'}),code('invalid'))
  model.create=async()=>{throw Error(input.user)}
  await assert.rejects(askDevice(input),code('failed'))
  let prompted=false
  model.create=async()=>({contextUsage:3,contextWindow:10,measureContextUsage:async()=>8,prompt(){prompted=true},destroy(){}})
  await assert.rejects(askDevice(input),code('quota'))
  assert.equal(prompted,false)
})
