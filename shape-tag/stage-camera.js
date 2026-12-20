// Reuse the local Graphogram segmenter. Only its portrait + matte track
// goes to WebRTC. Keep the video element playing for chat audio.
import {Portraits,portraitFeed} from '../portrait-feed.js'
export {portraitFeed}
export class StageCameras extends Portraits {
 constructor(){
   super()
   this.links=new Map()
 }
 sync(seat){
   const track=seat.stream?.getVideoTracks()[0]
   if(seat.track===track)return
   this.remove(seat.id)
   if(!track)return
   const canvas=seat.canvas??=document.createElement('canvas')
   canvas.className='cutout'
   canvas.hidden=true
   seat.film.after(canvas)
   seat.track=track
   this.bind(seat.id,seat.film,canvas)
   this.links.set(seat.id,seat)
 }
 draw(job){
   const state=super.draw(job)
   const seat=this.links.get(job.video.parentElement?.dataset.player)
   if(!seat)return state
   seat.lastFrame=performance.now()
   seat.matte=state
   seat.canvas.hidden=state==='loading'
   return state
 }
 remove(id){
   super.remove(id)
   const seat=this.links.get(id)
   if(!seat)return
   this.links.delete(id)
   seat.track=seat.matte=seat.lastFrame=seat.head=undefined
   seat.canvas.hidden=true
 }
}
