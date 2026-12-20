const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
// Fill the palm, then stroke each phalanx as a tapered, rounded capsule.
// Return nothing if a tracker fails, even when another person is in shot.
export function traceHands(g,hands){
 const side=g.canvas.height
 g.clearRect(0,0,side,side)
 g.save()
 g.scale(side,side)
 g.lineJoin=g.lineCap='round'
 g.strokeStyle=g.fillStyle='#191918'
 for(const h of hands){
   if(h.length!==21)continue
   const palm=Math.max(distance(h[5],h[17]),distance(h[0],h[9])*.77)
   const point=(i,move=false)=>g[move?'moveTo':'lineTo'](h[i].x,h[i].y)
   g.beginPath()
   const order=[0,1,2,5,9,13,17,0]
   order.forEach((v,i)=>point(v,i===0))
   g.closePath();g.fill();g.lineWidth=palm*.24;g.stroke()
   for(const start of [1,5,9,13,17]){
     for(let j=0;j<3;j++){
       g.beginPath();point(start+j,true);point(start+j+1)
       g.lineWidth=palm*(start===1?.32:start===17?.22:.26)*(1-j*.13)
       g.stroke()
     }
   }
 }
 g.restore()
}
// Shared local input. Pass a playing <video> and a frame callback.
// Coordinates cover its centered square, x and y normalized to [0,1].
// Consumers own their video and call the returned function to stop.
export function trackHands(video,onHands,onError){
 const worker=new Worker(new URL('./hand-worker.js',import.meta.url))
 let timer,closed=false,watchdog
 function finish(){
   closed=true;worker.terminate();clearTimeout(timer);clearTimeout(watchdog)
 }
 function failed(){
   if(closed)return
   finish()
   onError?.()
 }
 async function process(){
   if(closed)return
   if(video.readyState<2||document.hidden){timer=setTimeout(process,120);return}
   try{
     const w=video.videoWidth,h=video.videoHeight,d=Math.min(w,h)
     const bitmap=await createImageBitmap(video,(w-d)>>1,(h-d)>>1,d,d)
     if(closed){bitmap.close();return}
     worker.postMessage(bitmap,[bitmap])
     watchdog=setTimeout(failed,30000)
   }catch{failed()}
 }
 worker.onmessage=({data})=>{
   clearTimeout(watchdog)
   if(closed)return
   if(data.failed){console.warn('Hand tracking',data.reason);failed();return}
   onHands(data.hands)
   timer=setTimeout(process,22)
 }
 worker.onerror=failed
 process()
 return finish
}

export function handFeed(camera,status){
 const video=document.createElement('video')
 video.playsInline=video.muted=true
 video.srcObject=new MediaStream([camera])
 const frame=document.createElement('canvas')
 frame.width=640;frame.height=320
 const g=frame.getContext('2d')
 const [track]=frame.captureStream(20).getVideoTracks()
 function paint(hands){
   traceHands(g,hands)
   // Match the synchronized portrait + matte format of portrait-feed.js.
   g.clearRect(320,0,320,320)
   g.drawImage(frame,0,0,320,320,320,0,320,320)
   g.globalCompositeOperation='source-atop'
   g.fillStyle='white';g.fillRect(320,0,320,320)
   g.globalCompositeOperation='destination-over'
   g.fillStyle='black';g.fillRect(0,0,640,320)
   g.globalCompositeOperation='source-over'
   g.fillStyle=hands.length?'white':'#777';g.fillRect(628,0,12,12)
 }
 function failed(){
   if(track.readyState!=='live')return
   paint([]);track.dispatchEvent(new Event('ended'))
   status('Hand tracker unavailable. Camera off.')
 }
 const stop=trackHands(video,paint,failed)
 video.play().catch(failed)
 return {track,close(){stop();video.srcObject=null;track.stop()}}
}
