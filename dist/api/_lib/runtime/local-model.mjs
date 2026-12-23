import {createHash} from 'node:crypto'
import {createWriteStream} from 'node:fs'
import {mkdir,rename,rm,stat} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pipeline} from 'node:stream/promises'
import {Readable} from 'node:stream'

const source='https://huggingface.co/unsloth/Qwen3.5-0.8B-GGUF/resolve/6ab461498e2023f6e3c1baea90a8f0fe38ab64d0/Qwen3.5-0.8B-Q4_0.gguf'
const hash='444406ddd926550c724ec18d5120a9d40ded44908a063b0e66e9a7e5464c652c'
const size=507154688
const root=join(tmpdir(),'echo-inference')
const path=join(root,hash+'.gguf')
let instance, busy=false
const fail=code=>new Error(code)

// All users request the same pinned public file. Hugging Face sees no diary
// text, session information or forwarded browser headers. No prompt cache.
async function weights() {
  await mkdir(root,{recursive:true,mode:0o700})
  if ((await stat(path).catch(()=>null))?.size===size) return path
  const partial=path+'.partial'
  const signal=AbortSignal.timeout(150000)
  try {
    const response=await fetch(source,{signal,credentials:'omit',referrerPolicy:'no-referrer'})
    if (!response.ok||!response.body||new URL(response.url).protocol!=='https:') throw fail('download')
    const sha=createHash('sha256')
    let count=0
    async function *checked(chunks) {
      for await (const chunk of chunks) {
        count+=chunk.length
        if(count>size) throw fail('size')
        sha.update(chunk)
        yield chunk
      }
    }
    await pipeline(Readable.fromWeb(response.body),checked,createWriteStream(partial,{mode:0o600}),{signal})
    if (count!==size||sha.digest('hex')!==hash) throw fail('integrity')
    await rename(partial,path)
    return path
  } finally {
    await rm(partial,{force:true}).catch(()=>{})
  }
}
async function load() {
  const {getLlama,LlamaCompletion}=await import('node-llama-cpp').catch(e=>{
    if(e.code==='ERR_MODULE_NOT_FOUND') throw fail(e.message?.includes("package 'node-llama-cpp'")?'module':'dependency')
    throw fail('binding')
  })
  const llama=await getLlama({gpu:process.platform==='darwin'?'metal':false,build:'never',
    usePrebuiltBinaries:true,skipDownload:true,maxThreads:1,progressLogs:false,logLevel:'disabled'}).catch(()=>{throw fail('native')})
  const model=await llama.loadModel({modelPath:await weights().catch(e=>{
    if(e.code==='ENOSPC') throw fail('disk')
    if(e.message==='integrity') throw e
    throw fail('download')
  }),gpuLayers:0,useMmap:true}).catch(()=>{throw fail('model')})
  return {LlamaCompletion,model}
}
const instructions={
  reply:'你是我的朋友。我刚给你看了我的日记。请接着最新的一个细节，用第二人称跟我说一句贴心的话，或问我一个简单、具体的问题。不要假设结果或代我回答。只说一句口语。',
  revisit:'这是我前几天写的日记。请具体问问我事情的后续。只输出一句中文疑问句，不要假设事情的结果。',
  review:'请用“你”称呼我，说说从早到晚最让你印象深刻的一处变化。选择同一件事对照当时和后来的具体细节。不加原文没说的结果或情节。最后留一个小问题。两三句话，120字以内。',
}
// Call only after validating consent, lengths, mode, daysAgo, and group.
// Do not expose upstream exceptions or return markup in the API.
export async function infer({entries,mode},signal) {
  if (busy) throw fail('busy')
  busy=true
  let ctx
  try {
    signal?.throwIfAborted()
    instance??=load().catch(err=>{instance=undefined; throw err})
    const {LlamaCompletion,model}=await instance
    signal?.throwIfAborted()
    const body=entries.map(({daysAgo,text,group})=>
      (mode==='review'?'第'+group+'件事，':'')+(daysAgo?daysAgo+'天前':'今天')+'写下：'+text).join('\n')
    const tokens=[...model.tokenize('<|im_start|>user\n',true),...model.tokenize(body,false),
      ...model.tokenize('\n'+instructions[mode]+'<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n',true)]
    const maxTokens=mode==='review'?172:88
    if(tokens.length+maxTokens>=2048)throw fail('length')
    ctx=await model.createContext({contextSize:2048,threads:1,batchSize:128,sequences:1}).catch(()=>{throw fail('context')})
    const gen=new LlamaCompletion({contextSequence:ctx.getSequence()})
    const {response,metadata}=await gen.generateCompletionWithMeta(tokens,{
      signal,disableContextShift:true,maxTokens,temperature:.48,topK:20,topP:.92,repeatPenalty:{penalty:1.07,frequencyPenalty:.06},
    })
    if (!['eogToken','stopGenerationTrigger'].includes(metadata.stopReason))throw fail('incomplete')
    return response.trim()
  } finally {
    try{await ctx?.dispose()}finally{busy=false}
  }
}
