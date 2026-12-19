'use strict'
// Private to this worker. No remote API and no storage of inputs or outputs.
importScripts('./ort.js?v=995bac9b348a')
async function bytes(name){
 const r=await fetch(new URL(name,self.location.href))
 if(!r.ok)throw Error('Missing speech asset: '+name)
 const stream=r.body.pipeThrough(new DecompressionStream('gzip'))
 return new Uint8Array(await new Response(stream).arrayBuffer())
}
async function load(){
 const [wasm,weights,dictionary]=await Promise.all(['ort.bin','voice.bin','dictionary.bin'].map(bytes))
 const [ids,words]=JSON.parse(new TextDecoder().decode(dictionary))
 const path=URL.createObjectURL(new Blob([wasm],{type:'application/wasm'}))
 ort.env.logLevel='error'
 ort.env.wasm.numThreads=1
 ort.env.wasm.proxy=false
 ort.env.wasm.simd=true
 ort.env.wasm.wasmPaths={'ort-wasm-simd.wasm':path}
 try{
   const session=await ort.InferenceSession.create(weights,{executionProviders:['wasm'],graphOptimizationLevel:'all',enableCpuMemArena:true})
   return {session,ids,words}
 }finally{URL.revokeObjectURL(path)}
}
function pronounce(text,words){
 const digits=['zero','one','two','three','four','five','six','seven','eight','nine']
 const parts=text.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/’/g,"'").replace(/\d/g,n=>' '+digits[n]+' ').match(/[a-z]+(?:'[a-z]+)?|[,.!?;:]/g)||[]
 const sequence=[]
 for(let i=0;i<parts.length;i++){
   const word=parts[i]
   if(/^[,.!?;:]$/.test(word)){
     if(sequence.length)sequence[sequence.length-1]+=word
     continue
   }
   if(word==='the'&&/^[aeiou]/.test(parts[i+1]||'')){sequence.push('ði');continue}
   if(Object.hasOwn(words,word)){sequence.push(words[word]);continue}
   const root=word.replace(/'s$/,'')
   if(Object.hasOwn(words,root)){sequence.push(words[root]+'z');continue}
   sequence.push([...root].map(c=>Object.hasOwn(words,c)?words[c]:'').join(' '))
 }
 if(!sequence.length)throw Error('English text required')
 const ipa=sequence.join(' ')
 return /[?!.]$/.test(ipa)?ipa:ipa+'.'
}
async function speak(text){
 const {session,ids,words}=await loaded
 const ipa=pronounce(text,words)
 const tokens=[ids['^'],ids._]
 for(const phoneme of ipa){
   if(Object.hasOwn(ids,phoneme))tokens.push(ids[phoneme],ids._)
 }
 tokens.push(ids.$)
 if(tokens.length>540)throw Error('Shorten this spoken line')
 const N=tokens.length
 const response=await session.run({
   input:new ort.Tensor('int64',BigInt64Array.from(tokens,x=>BigInt(x)),[1,N]),
   input_lengths:new ort.Tensor('int64',new BigInt64Array([BigInt(N)]),[1]),
   scales:new ort.Tensor('float32',new Float32Array([.5,1.04,.32]),[3])
 })
 const data=response.output.data.slice()
 let peak=0
 for(let i=0;i<data.length;i++)peak=Math.max(peak,Math.abs(data[i]))
 if(!(peak>1e-4&&Number.isFinite(peak)))throw Error('No speech generated')
 const gain=.82/peak
 for(let i=0;i<data.length;i++)data[i]*=gain
 return data
}
let loaded=null,queue=Promise.resolve()
self.onmessage=({data:{id,text}})=>{
 queue=queue.then(async()=>{
   try{
     loaded??=load()
     await loaded
     const pcm=text?await speak(text):null
     self.postMessage({id,pcm},pcm?[pcm.buffer]:[])
   }catch(error){
     loaded=null
     self.postMessage({id,error:String(error?.message||error).slice(0,240)})
   }
 })
}
