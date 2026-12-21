// Run once on the camera owner's device. portrait-feed.js only transmits
// composited pixels and the silhouette, never the raw camera track.
const local=file=>new URL('./vision/'+file,import.meta.url).href
let library
function load(){
 if(window.SelfieSegmentation)return Promise.resolve()
 return library??=new Promise((resolve,reject)=>{
  const script=document.createElement('script')
  script.src=local('selfie_segmentation.js')
  script.onload=resolve;script.onerror=reject
  document.head.append(script)
 })
}
// Sticky Fingers can run this in parallel with a hand detector on one frame.
export async function createSegmenter(onResults){
 await load()
 const model=new window.SelfieSegmentation({locateFile:local})
 model.setOptions({modelSelection:0,selfieMode:false,useCpuInference:true})
 model.onResults(onResults)
 try{await model.initialize();return model}
 catch(e){model.close()?.catch(()=>{});throw e}
}
const size=320
function canvas(w,h=w){
 const c=document.createElement('canvas')
 c.width=w;c.height=h
 return c
}

export class Cutouts{
 jobs=new Map()
 source=canvas(size)
 probe=canvas(18).getContext('2d',{willReadFrequently:true})
 stopped=false
 constructor(onChange,onFrame){this.onChange=onChange;this.onFrame=onFrame}
 status(job,what){
   if(job.state===what||!this.jobs.has(job.id))return
   job.state=what
   this.onChange?.(job.id,what)
 }
 bind(id,video,target){
   target.width=target.height=size
   const job={id,video,target,ctx:target.getContext('2d')}
   this.jobs.set(id,job)
   this.status(job,'loading')
   if(!this.setup)this.setup=this.start()
   this.wake()
 }
 remove(id){
   const job=this.jobs.get(id)
   if(job)this.status(job,'off')
   this.jobs.delete(id)
 }
 close(){
   this.stopped=true
   clearTimeout(this.timer)
   for(const id of this.jobs.keys())this.remove(id)
   if(!this.running)this.release()
 }
 release(){
   try{this.model?.close()?.catch(()=>{})}catch{}
   this.model=null
 }
 async start(){
   try{
     const model=await createSegmenter(r=>this.draw(r.segmentationMask))
     if(this.stopped){await model.close();return}
     this.model=model
   }catch{this.failed=true}
 }
 wake(delay=0){
   if(this.timer||this.running||this.stopped||!this.jobs.size)return
   this.timer=setTimeout(()=>{this.timer=null;this.next()},delay)
 }
 async next(){
   const ready=Array.from(this.jobs.values()).filter(j=>j.video.readyState>=2&&j.video.videoWidth>0&&j.video.videoHeight>0)
   if(document.hidden||!ready.length){this.wake(150);return}
   const job=this.running=ready[(this.index||0)%ready.length]
   this.index=(this.index||0)+1
   const video=job.video,w=video.videoWidth,h=video.videoHeight,d=Math.min(w,h)
   const start=performance.now()
   try{
     this.source.getContext('2d').drawImage(video,(w-d)*.5,(h-d)*.35,d,d,0,0,size,size)
     if(this.model){
       try{await this.model.send({image:this.source})}
       catch{this.failed=true;this.release();this.draw()}
     }else this.draw()
   }catch{this.status(job,'fallback')}
   this.running=null
   if(this.stopped){this.release();return}
   this.wake(Math.max(4,Math.max(23,57/ready.length)-(performance.now()-start)))
 }
 draw(mask){
   const job=this.running
   if(!job||this.jobs.get(job.id)!==job)return
   const g=job.ctx
   let enough=false
   if(mask){
     const p=this.probe
     p.clearRect(0,0,18,18)
     p.drawImage(mask,0,0,18,18)
     const rgba=p.getImageData(0,0,18,18).data
     let coverage=0
     for(let i=3;i<rgba.length;i+=4)coverage+=rgba[i]/255
     enough=coverage>9&&coverage<319
   }
   g.save()
   g.clearRect(0,0,size,size)
   if(enough){
     g.drawImage(this.source,0,0)
     g.globalCompositeOperation='destination-in'
     g.drawImage(mask,0,0,size,size)
   }else{
     // Fixed portrait matte if the GPU is unavailable or nobody is detected.
     g.beginPath()
     g.moveTo(0,317)
     g.bezierCurveTo(13,240,69,251,88,216)
     g.bezierCurveTo(45,95,67,6,160,6)
     g.bezierCurveTo(255,6,273,95,232,216)
     g.bezierCurveTo(251,251,307,240,320,317)
     g.closePath();g.clip()
     g.drawImage(this.source,0,0)
   }
   g.restore()
   this.status(job,enough?'active':mask||this.failed?'fallback':'loading')
   this.onFrame?.(job.target,job.state)
 }
}
