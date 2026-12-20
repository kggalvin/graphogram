import {poses,wall} from './rush.js'
import {beat,period,lead,targets,overlap,pack,unpack,side} from './snap.mjs'

// Normalized target outlines. The path painted in the viewfinder is also
// rasterized for scoring, with the same crop and orientation.
const outlines=[
 'M32 93L38 55A23 23 0 1 1 62 55L68 93Z',
 'M50 4L98 94H2Z',
 'M50 1L94 50 50 99 6 50Z',
 'M8 85Q25 75 25 40C25 4 75 4 75 40Q75 75 92 85Q50 99 8 85Z',
 'M34 8H66V34H98V62H66V99H34V62H2V34H34Z',
 'M23 10H77Q57 34 75 57Q92 83 73 96H27Q8 83 25 57Q43 34 23 10Z',
 'M16 98V43C16 -4 84 -4 84 43V98Z',
 'M12 11H88L63 52 91 96H9L37 52Z',
 'M3 21L33 51 50 8 67 51 97 21 79 91H21Z',
 'M12 97L18 40C4 14 36 0 48 25L86 84 84 98Z',
 'M88 97L82 40C96 14 64 0 52 25L14 84 16 98Z',
 'M50 3L64 36 99 37 71 60 81 96 50 75 19 96 29 60 1 37 36 36Z'
]
// Single-hand targets drawn in the same square coordinate system as the body deck.
const gestures=['Open palm','Fist','Victory','Point','Horns','Three','Thumbs up','Little finger','L shape','Four','Pinky & thumb','Two together']
const handPaths=[
 'M30 84L10 53Q7 44 15 45L30 56 20 20Q20 12 28 15L40 44 38 9Q41 1 47 8L51 43 58 12Q63 5 67 15L63 47 79 25Q87 21 86 32L72 66 62 87Q45 96 30 84Z',
 'M28 76Q21 69 20 43Q20 29 32 29Q38 20 47 25Q55 20 63 28Q76 26 77 40L80 59 67 78Q49 89 28 76Z',
 'M29 79Q17 53 29 47L21 16Q22 5 32 12L46 44 57 10Q66 3 68 14L60 45Q70 43 72 51Q82 51 75 71L65 86Q46 94 29 79Z',
 'M32 80Q17 62 28 50L28 13Q32 2 41 11L44 43Q55 37 61 46Q78 40 76 63L66 82Q50 93 32 80Z',
 'M27 78L16 20Q17 9 27 15L37 45Q50 37 60 49L74 26Q83 20 84 30L72 75Q53 99 27 78Z',
 'M30 80L16 26Q17 14 27 21L40 48 39 11Q43 3 50 10L53 46 63 16Q70 8 74 18L67 51Q88 51 67 81Q47 95 30 80Z',
 'M25 78L19 58Q19 48 28 40L37 16Q46 5 50 20L47 39 74 41Q86 47 80 58L73 77Q45 88 25 78Z',
 'M27 74Q16 47 35 46Q38 36 49 43L59 46 76 21Q85 14 86 26L71 75Q51 94 27 74Z',
 'M45 79L12 59Q6 49 15 46L37 52 36 12Q41 1 49 11L52 46Q65 41 70 50Q87 49 80 69L67 85Q53 91 45 79Z',
 'M27 78L15 22Q18 11 26 18L38 49 34 10Q39 2 45 9L50 44 54 13Q59 5 65 13L63 47 76 28Q83 23 85 32L71 74Q53 100 27 78Z',
 'M37 80L8 49Q4 40 15 41L31 51Q38 34 55 46L63 51 81 24Q89 18 92 28L73 73Q55 95 37 80Z',
 'M31 79Q17 58 29 48L27 16Q29 4 40 13Q49 5 52 16L54 44Q75 42 77 57L69 80Q54 93 31 79Z'
]

const colors=['#ff6046','#17c4ad','#f7bc19','#9e88ff','#55bbff','#f780b2','#b5db28','#ff8932']
function surface(side){
 const c=document.createElement('canvas');c.width=c.height=side
 return c
}
function silhouette(bits){
 let path=''
 const scale=100/side
 for(let y=0;y<side;y++){
   for(let x=0;x<side;){
     if(!bits[y*side+x]){x++;continue}
     const a=x
     while(x<side&&bits[y*side+x])x++
     path+='M'+a*scale+' '+y*scale+'H'+x*scale+'V'+(y+1)*scale+'H'+a*scale+'Z'
   }
 }
 return path
}
function stencil(g,path,bot){
 const scale=g.canvas.width/100
 g.save();g.scale(scale,scale)
 if(bot){g.translate(50+bot.dx,50+bot.dy);g.scale(bot.scale,bot.scale);g.translate(-50,-50)}
 g.fillStyle='#171817';g.fill(new Path2D(path))
 g.restore()
}
function sample(draw){
 const g=surface(side).getContext('2d',{willReadFrequently:true})
 draw(g)
 const data=g.getImageData(0,0,side,side).data
 return Uint8Array.from({length:side*side},(_,i)=>+(data[i*4+3]>=128))
}
function punch(ctx,n,when){
 if(!ctx||ctx.state!=='running')return
 const gain=ctx.createGain(),osc=ctx.createOscillator()
 osc.connect(gain);gain.connect(ctx.destination)
 const snap=n===3
 osc.frequency.setValueAtTime(snap?1680:520+n*105,when)
 osc.frequency.exponentialRampToValueAtTime(snap?125:300,when+(snap?.1:.045))
 gain.gain.setValueAtTime(.001,when)
 gain.gain.linearRampToValueAtTime(.17,when+.003)
 gain.gain.exponentialRampToValueAtTime(.0001,when+(snap?.15:.075))
 osc.start(when);osc.stop(when+.18)
 return osc
}
export class ShapeRound{
 constructor(grid,screens,command,audio,stage){
   Object.assign(this,{grid,screens,command,audio,stage})
   this.strip=document.createElement('div')
   this.strip.className='snapStrip'
   this.strip.innerHTML='<b></b><strong></strong><span></span>'
   grid.before(this.strip)
   this.cards=new Map()
   this.reduced=matchMedia('(prefers-reduced-motion: reduce)')
   this.draw=this.draw.bind(this)
 }
 update(s,rtt=0){
   const fresh=this.s?.turn!==s.turn||this.s?.paused!==s.paused
   const now=performance.now(),start=now-s.show.elapsed-Math.min(165,rtt/2)
   if(fresh){
     this.stop()
     this.epoch=start;this.frozen=-1;this.lastBeat=-1
     if(this.s?.turn!==s.turn){this.shots=new Set();this.previous=-1;this.outline=null}
     else this.frozen=this.previous
   }else if(!s.paused&&Math.abs(this.epoch-start)>180)this.epoch=start
   this.s=s
   this.grid.classList.add('shapeGrid')
   this.grid.classList.toggle('practice',!!s.show.solo)
   this.grid.classList.toggle('crowd',s.players.length>2)
   for(const [i,p] of s.players.entries()){
     const a=this.screens.get(p.id)
     if(!this.cards.has(p.id)){
       const el=document.createElement('div')
       el.className='pose'
       const drawing=surface(320),layer=surface(320)
       el.append(drawing,layer)
       el.insertAdjacentHTML('beforeend','<svg viewBox="0 0 100 100" aria-hidden="true"><path/></svg><span class="poseMark"></span>')
       a.el.append(el)
       this.cards.set(p.id,{el,drawing,layer,g:drawing.getContext('2d'),mark:el.lastChild,path:el.querySelector('path')})
     }
     a.el.classList.toggle('reserve',s.show.solo&&p.bot)
     if(p.bot)a.el.querySelector('.caption').textContent=s.demo&&s.players.length===2?'AI partner':p.name+' · AI'
     a.el.style.order=p.id===s.me?-1:i
   }
   for(const id of this.cards.keys())if(!s.players.some(p=>p.id===id))this.cards.delete(id)
   if(!this.frame)this.draw()
 }
 stop(){
   cancelAnimationFrame(this.frame);this.frame=null
   try{this.nextTone?.stop()}catch{}
   this.nextTone=null
 }
 close(){
   this.stop()
   this.strip.remove();this.grid.classList.remove('shapeGrid','crowd','practice')
   for(const card of this.cards.values()){card.el.parentElement?.classList.remove('reserve');card.el.parentElement?.style.removeProperty('order');card.el.remove()}
   this.cards.clear()
 }
 draw(){
   const s=this.s,t=s.show,now=performance.now()
   const time=(s.paused?t.elapsed:now-this.epoch)-lead
   const active=s.phase==='posing',ended=t.finished
   const rush=t.mode==='rush',paths=t.hands?handPaths:outlines
   const tag=t.mode==='tag',count=t.limit*(tag?2:1)
   const k=ended?count-1:active?Math.min(count-1,Math.max(0,Math.floor(time/period))):0
   const progress=time-k*period,n=Math.floor(progress/beat),i=tag?k>>1:k
   const leader=tag?t.leaders[i%t.leaders.length]:null
   const setting=tag&&k%2===0
   const person=s.players.find(p=>p.id===leader)
   const name=person?.bot&&s.demo&&s.players.length===2?'AI':person?.name
   const freeze=active&&n>=3,take=freeze&&this.frozen!==k&&!s.paused
   const [round,call,goal]=this.strip.children
   const me=t.cards[i]
   const put=(el,text)=>{if(el.textContent!==text)el.textContent=text}
   if(t.outlineBar===i&&t.outline&&this.outline!==t.outline){
     const bits=unpack(t.outline)
     this.custom=bits?silhouette(bits):null
     this.outline=t.outline
   }
   const copy=tag&&!setting&&t.outlineBar===i?this.custom:null
   const missed=tag&&!setting&&!copy
   put(round,!active&&!ended?t.solo?'Solo':s.players.length+' players':(i+1)+' / '+t.limit)
   put(call,s.paused?'Paused':ended?'Finish':missed?'No pose':!active?'Warm up':time<0?'Ready':n<3?String(3-n):n===3?'Snap!':'Hold')
   put(goal,ended?'':!tag?me==null?'':rush&&!t.hands?poses[me].name:(t.hands?gestures:targets)[me]:
     setting?leader===s.me?'Make a pose':name+' poses':!copy?'Skip':leader===s.me?'Your pose':'Match '+name)
   const step=active&&!s.paused&&n>=0?Math.min(n+1,4):0
   if(this.strip.dataset.step!==String(step))this.strip.dataset.step=step
   this.strip.classList.toggle('click',freeze&&n===3)
   if(active&&!s.paused){
     const next=Math.ceil((time-42)/beat),index=next%6
     if(next>=0&&next<count*6&&index<=3&&next!==this.lastBeat&&next*beat-time<90){
       const audio=this.audio()
       this.nextTone=punch(audio,index,(audio?.currentTime||0)+Math.max(0,next*beat-time)/1000)
       this.lastBeat=next
     }
   }
   for(const p of s.players){
     const a=this.screens.get(p.id),card=this.cards.get(p.id)
     if(!a||!card||t.solo&&p.bot)continue
     const {g,drawing,el,path,mark}=card,bot=t.bots[p.id]?.[i]
     const target=t.cards[i],shape=tag?(copy||''):rush&&!t.hands?poses[target].d:paths[target]
     const setter=leader===p.id
     if(card.target!==shape||card.k!==k||card.turn!==s.turn){
       card.target=shape;card.k=k;card.turn=s.turn
       path.setAttribute('d',shape)
       const svg=path.ownerSVGElement
       if(rush){
         // Remove the seams where limbs meet the torso. Only the outside
         // half of the dashed stroke survives this silhouette mask.
         const id='outline-'+p.id
         svg.querySelector('mask')?.remove()
         svg.insertAdjacentHTML('beforeend','<mask fill-opacity="1" id="'+id+'" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100"><rect width="100" height="100" fill="white" stroke="none"/><path fill="black" stroke="none" d="'+shape+'"/></mask>')
         path.setAttribute('mask','url(#'+id+')')
       }else{
         path.removeAttribute('mask')
         svg.querySelector('mask')?.remove()
       }
       el.classList.toggle('rush',rush)
       card.layer.hidden=!rush
       el.classList.toggle('tracing',!!copy)
       el.classList.toggle('setter',setter)
       el.style.setProperty('--target',colors[target%colors.length])
       card.result=null
     }
     const valid=bot||a.matte==='active'&&now-a.lastFrame<300
     // Keep the captured outline in the leader's pane while others match it.
     if(!s.paused&&(!freeze||take||!tag&&!rush&&n>3)&&!ended){
       g.clearRect(0,0,320,320)
       if(setter&&!setting&&copy){
         stencil(g,copy)
       }else if(bot){
         const drift=active?Math.max(0,1-progress/(3*beat)):0
         const pose=setting&&setter?paths[target]:shape
         if(pose)stencil(g,pose,{...bot,dx:bot.dx+drift*14,dy:bot.dy-drift*9})
       }else if(a.canvas&&!a.canvas.hidden){
         g.save();g.translate(320,0);g.scale(-1,1)
         g.drawImage(a.canvas,0,0);g.restore()
       }
     }
     if(rush)wall(card,shape,colors[target%colors.length],ended?1:progress/(3*beat),this.reduced.matches)
     const submit=p.id===s.me||bot&&s.me===s.host
     const key=p.id+'-'+k
     if(take&&!missed&&valid&&progress<3*beat+320&&setting===setter&&submit&&!this.stage&&!this.shots.has(key)){
       this.shots.add(key)
       const foreground=sample(ctx=>ctx.drawImage(drawing,0,0,side,side))
       const outline=pack(foreground)
       if(outline){
         const payload={bar:i,bot:bot?p.id:undefined}
         if(setting)payload.outline=outline
         else payload.score=card.result=overlap(foreground,sample(ctx=>stencil(ctx,shape)))
         this.command('submit',payload)
       }
     }
     const score=t.marks[p.id]?.[i]??card.result
     const status=ended?p.score+' pts':missed?'Skipped':setting&&!setter?'Watch':!setting&&setter?'Target':
       freeze?setting?t.outlineBar===i?'Set!':'—':score==null?'—':'+'+score:
       valid?setting?'Pose!':tag?'Match':'':!a.track?'Cam off':a.matte==='fallback'?t.hands?'Show hands':'No mask':t.hands?'Loading hands…':'Masking…'
     put(mark,status)
     el.classList.toggle('frozen',freeze||ended)
   }
   if(take)this.previous=this.frozen=k
   this.frame=null
   if(!ended&&!s.paused)this.frame=requestAnimationFrame(this.draw)
 }
}
