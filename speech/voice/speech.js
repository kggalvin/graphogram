// The worker is loaded only on demand. Pass the returned buffer to the
// existing voice mixer, which handles gain, cancellation and output routing.
let worker,counter=0
const pending=new Map()
function run(text){
 if(!worker){
   worker=new Worker(new URL('./engine.js?v=995bac9b348a',import.meta.url))
   worker.onmessage=({data:{id,pcm,error}})=>{
     const p=pending.get(id)
     if(!p)return
     clearTimeout(p.timer)
     pending.delete(id)
     if(error)p.reject(Error(error))
     else p.resolve(pcm)
   }
   worker.onerror=()=>release()
 }
 return new Promise((resolve,reject)=>{
   const id=++counter
   pending.set(id,{resolve,reject,timer:setTimeout(release,45000)})
   worker.postMessage({id,text})
 })
}
export async function warmup(){await run('')}
export function release(){
 worker?.terminate()
 worker=null
 for(const p of pending.values()){
   clearTimeout(p.timer)
   p.reject(Error('Voice engine stopped'))
 }
 pending.clear()
}
export async function synthesize(text,context){
 if(typeof text!=='string'||!text.trim()||text.length>220)throw Error('Use a short English reply')
 const samples=await run(text.trim())
 const output=context.createBuffer(1,samples.length,22050)
 output.copyToChannel(samples,0)
 return output
}
