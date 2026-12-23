import {reading,grounded,groundedReview,style} from './grounding.mjs'
import {createHash} from 'node:crypto'
import {createWriteStream} from 'node:fs'
import {mkdir,readFile,rename,rm,stat} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {pipeline} from 'node:stream/promises'
import {Readable} from 'node:stream'

const source='https://huggingface.co/unsloth/Qwen3-0.6B-GGUF/resolve/50968a4468ef4233ed78cd7c3de230dd1d61a56b/Qwen3-0.6B-Q6_K.gguf'
const hash='1c15a88244c9e852516e5ba0e394fc97f2182f1f2757413fb99fe6a9214c033b'
const size=495107776
const variants={
  cloud:{path:fileURLToPath(new URL('./cloud.gguf',import.meta.url)),digest:'500ace17cd1467830b0872c482b458954017daf1fe229db4b0c934ddadc62e6a'},
  review:{path:fileURLToPath(new URL('./review.gguf',import.meta.url)),digest:'00a359659630f491f5479e9ba1724f50f53f566a8525aa724c9118ed00457074'},
  return:{path:fileURLToPath(new URL('./return.gguf',import.meta.url)),digest:'384d50f35b221f3d86f8a9e2bd977a76c3c8ba1c2a423de4844cb83e90b18a84'},
  quiet:{path:fileURLToPath(new URL('./quiet.gguf',import.meta.url)),digest:'bc27999d62d3cb1b2eec2d49a9a68400c72d340a462dfc1bfded0255d104408c'},
}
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
  for(const {path,digest} of Object.values(variants)){
    const adapter=await readFile(path).catch(()=>{throw fail('integrity')})
    if(createHash('sha256').update(adapter).digest('hex')!==digest)throw fail('integrity')
  }
  const {getLlama,LlamaCompletion,TokenBias}=await import('node-llama-cpp').catch(e=>{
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
  return {TokenBias,LlamaCompletion,model}
}
// Create an independent context for each completion. Only the weights are
// reused. Text is tokenized separately with special tokens turned off.
export async function infer({entries,mode},signal) {
  if (busy) throw fail('busy')
  busy=true
  try {
    signal?.throwIfAborted()
    instance??=load().catch(err=>{instance=undefined;throw err})
    const {TokenBias,LlamaCompletion,model}=await instance
    const ctx=reading({entries,mode})
    if(!ctx.source)throw fail('incomplete')
    const sequence=style(ctx)
    for (const plan of sequence) {
      signal?.throwIfAborted()
      const {system,body,echo,temperature,seed,statement,avoid,prefer}=plan
      const prefix='<|im_start|>system\n'+system+'<|im_end|>\n<|im_start|>user\n'
      const suffix='<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n'
      const tokens=[...model.tokenize(prefix,true),...model.tokenize(body,false),...model.tokenize(suffix,true)]
      if(echo)tokens.push(...model.tokenize((plan.anchor||ctx.source)+'\n',false))
      if(tokens.length+80>=1024)throw fail('length')
      const tokenBias=TokenBias.for(model)
      for(const [words,bias] of [[avoid,'never'],[prefer,{logit:plan.boost??.8}]]){
        for(const word of words||[]) if(model.tokenize(word,false).length===1)tokenBias.set(word,bias)
      }
      const lora={adapters:[{filePath:variants[plan.adapter||'cloud'].path,scale:1}]}
      const context=await model.createContext({contextSize:1024,threads:1,batchSize:128,sequences:1,lora})
        .catch(()=>{throw fail('context')})
      try {
        const end=statement?'。':'？'
        const gen=new LlamaCompletion({contextSequence:context.getSequence()})
        const {response,metadata}=await gen.generateCompletionWithMeta(tokens,{
          signal,disableContextShift:true,maxTokens:plan.adapter==='review'?76:48,temperature,topK:25,topP:.93,seed,tokenBias,
          repeatPenalty:{penalty:1.015,frequencyPenalty:.015},customStopTriggers:[end],
        })
        const text=response.trim()+(metadata.stopReason==='customStopTrigger'?end:'')
        const selected={...ctx,prompt:body}
        if(plan.adapter==='review'){
          const two=groundedReview(text,selected)
          if(two&&ctx.source.length+two.length<140)return ctx.source+'\n'+two
        }else if(grounded(text,selected,statement))return ctx.source+'\n'+text
      } finally {await context.dispose()}
    }
    throw fail('incomplete')
  } finally {busy=false}
}
