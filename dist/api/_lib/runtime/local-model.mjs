import {reading,grammarFor,grounded} from './grounding.mjs'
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
  return {llama,LlamaCompletion,model}
}
// Create an independent context for each completion. Only the weights are
// reused. Text is tokenized separately with special tokens turned off.
export async function infer({entries,mode},signal) {
  if (busy) throw fail('busy')
  busy=true
  try {
    signal?.throwIfAborted()
    instance??=load().catch(err=>{instance=undefined;throw err})
    const {llama,LlamaCompletion,model}=await instance
    const ctx=reading({entries,mode})
    const prefix='<|im_start|>system\n'+ctx.system+'<|im_end|>\n<|im_start|>user\n'
    const suffix='<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n'
    const tokens=[...model.tokenize(prefix,true),...model.tokenize(ctx.prompt,false),...model.tokenize(suffix,true)]
    if(tokens.length+160>=2048)throw fail('length')
    for(const narrow of [false,true]){
      signal?.throwIfAborted()
      const grammar=await llama.createGrammar({grammar:grammarFor(ctx,narrow)})
      const context=await model.createContext({contextSize:2048,threads:1,batchSize:128,sequences:1}).catch(()=>{throw fail('context')})
      try {
        const gen=new LlamaCompletion({contextSequence:context.getSequence()})
        const {response,metadata}=await gen.generateCompletionWithMeta(tokens,{
          signal,disableContextShift:true,maxTokens:158,grammar,temperature:narrow?.86:.55,topK:32,topP:.95,
          repeatPenalty:{penalty:1.04,frequencyPenalty:.08},
        })
        const text=response.trim()
        const complete=['eogToken','stopGenerationTrigger'].includes(metadata.stopReason)
        if(complete&&text.endsWith('？')&&(narrow||grounded(text.split('\n').at(-1),ctx)))return text
      } finally {await context.dispose()}
    }
    throw fail('incomplete')
  } finally {busy=false}
}
