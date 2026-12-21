import {interior,drawRoom} from './interior.js?v=0c571e3f0fe6'
import {Tubes,connectionsFor} from './tubes.js?v=audio4'
import {portrait} from './people.js?v=0c571e3f0fe6'
import {Portraits} from './portrait-feed.js?v=995bac9b348a'
import {symbol,symbols,symbolAt,seatNumber,wrap,signed,unit,drawFields,mix,circleLayout,halfPortraitHeight,turnStep} from './panorama.js?v=0c571e3f0fe6'
export {portrait,symbol,symbols,symbolAt,turnStep}
export {canSeePanel} from './panorama.js?v=0c571e3f0fe6'

const clamp=(v,a,b)=>Math.min(Math.max(v,a),b)
const px=n=>n.toFixed(2)+'px'
const place=(el,x,y,w)=>{el.style.left=px(x);el.style.top=px(y);if(w!==undefined)el.style.width=px(w)}
const make=(type,name,parent)=>{
 const el=document.createElement(type);el.className=name;parent.append(el);return el
}
const numberLabel=q=>seatNumber(q.number)
// Heads and fields share a true bearing even in a pileup. Only their small
// grab handles spread along the inner circle, keeping every number reachable.
function tagAngles(players,m){
 const ring=players.map(q=>({...q})).sort((a,b)=>a.angle-b.angle||a.number-b.number)
 function gap(i){return (ring[(i+1)%ring.length].angle+(i===ring.length-1?360:0))-ring[i].angle}
 const spacing=Math.min(43,Math.max(19,13400/m))
 for(let pass=0;pass<24;pass++){
   let diff=0
   for(let i=0;i<ring.length;i++){
     const delta=(spacing-gap(i))*.5
     if(delta<=0)continue
     diff+=delta
     ring[i].angle-=delta
     ring[(i+1)%ring.length].angle+=delta
   }
   if(diff<.01)break
 }
 return new Map(ring.map(q=>[q.id,q.angle]))
}

export class Stage {
 slots=new Map()
 moveId=0
 constructor(root,panorama,callbacks={}){
   this.root=root;this.panorama=panorama;this.cb=callbacks
   this.cuts=new Portraits((id,state)=>{
     const slot=this.slots.get(id)
     if(!slot)return
     slot.el.dataset.camera=state
     if(slot.facing)slot.facing.el.dataset.camera=state
     this.cb.onCutout?.(id,state)
   })
   this.scene=make('div','hcScene',root)
   this.top=make('canvas','hcField',this.scene)
   this.dial=make('span','hcDial',root)
   this.dial.title='Your seat angle'
   this.wall=make('div','hcScene hcRoom',panorama)
   this.grid=make('canvas','hcMesh',this.wall)
   this.grid.setAttribute('aria-hidden','true')
   this.reduced=matchMedia('(prefers-reduced-motion: reduce)')

   this.panels=symbols.map((name,k)=>{
     const panel=make('div','hcBay',this.wall)
     const emblem=make('div','hcSigil',panel)
     emblem.setAttribute('role','img')
     const bearing=make('span','hcBearing',panel)
     bearing.textContent=k*45+'°'
     return {panel,k,name,emblem,bearing}
   })
   this.cords=make('canvas','hcCords',root)
   this.farCords=make('canvas','hcCords',panorama)
   this.tubes=new Tubes(callbacks.voice,callbacks.sendMeter)
   this.farLayer=make('div','hcLayer',panorama)
   this.layer=make('div','hcLayer',root)
   this.keys=make('div','hcKeys',panorama)
   this.keys.setAttribute('role','group')
   this.keys.setAttribute('aria-label','Move your chair')
   for(const step of [-1,1]){
     const arrow=make('button','hcArrow',this.keys)
     arrow.type='button'
     arrow.setAttribute('aria-label',step<0?'Move counterclockwise':'Move clockwise')
     arrow.title=arrow.getAttribute('aria-label')
     arrow.innerHTML=`<svg viewBox="0 0 32 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path transform="translate(${step<0?32:0} 0) scale(${step} 1)" d="M4 17Q14 8 27 12M20 4L28 12L19 18"/></svg>`
     arrow.onclick=e=>this.step(step*(e.shiftKey?5:turnStep))
   }
   this.events=new AbortController()
   this.resize=new ResizeObserver(()=>this.arrange())
   for(const view of [root,panorama]){
     const bind=(name,fn)=>view.addEventListener(name,fn.bind(this),{signal:this.events.signal})
     bind('pointerdown',this.down);bind('pointermove',this.drag)
     for(const name of ['pointerup','pointercancel','lostpointercapture'])bind(name,this.up)
     bind('keydown',this.keyboard)
     this.resize.observe(view)
   }
 }
 keyboard(e){
   if(!this.s||!e.target.closest('.hcSeat,.hcArrow'))return
   const n=({ArrowLeft:-1,ArrowRight:1,ArrowUp:1,ArrowDown:-1})[e.key]
   if(n){e.preventDefault();this.step(n*(e.shiftKey?5:turnStep))}
 }
 bearing(e){
   const r=this.root.getBoundingClientRect()
   return wrap(Math.atan2(e.clientX-r.left-r.width/2,r.top+r.height/2-e.clientY)*180/Math.PI)
 }
 down(e){
   if(this.pointer||!this.s||!e.isPrimary||e.button!==0||e.target.closest('.hcKeys'))return
   const node=e.target.closest('.hcSeat')
   const who=node?.dataset.seat
   const across=e.currentTarget===this.panorama
   const agent=!across&&this.s.host&&this.s.players.find(q=>q.id===who&&q.bot)
   if(!across&&!agent&&who!==this.s.me)return
   const target=node||this.wall
   target.setPointerCapture(e.pointerId)
   const angle=this.slots.get(agent?.id||this.s.me)?.bearing??this.angle()
   this.pointer={id:e.pointerId,view:e.currentTarget,across,agent:agent?.id,start:e.clientX,startY:e.clientY,angle,delta:signed(angle-this.bearing(e))}
   e.currentTarget.classList.add('hcTurning')
 }
 pointerAngle(ptr,e){
   return ptr.across?ptr.angle-(e.clientX-ptr.start)/this.pxPerDegree:this.bearing(e)+ptr.delta
 }
 drag(e){
   const ptr=this.pointer
   if(ptr?.id!==e.pointerId)return
   const diff=e.clientX-ptr.start
   if(!ptr.moved&&Math.hypot(diff,ptr.across?0:e.clientY-ptr.startY)<4)return
   ptr.moved=true
   ptr.last=this.pointerAngle(ptr,e)
   if(ptr.agent){
     this.arrange()
     this.cb.onMoveAgent?.(ptr.agent,ptr.last,false)
   }else this.move(ptr.last,false)
 }
 up(e){
   const p=this.pointer
   if(p?.id!==e.pointerId)return
   if(e.type==='pointerup'&&(p.moved||Math.hypot(e.clientX-p.start,p.across?0:e.clientY-p.startY)>=4)){
     p.moved=true
     p.last=this.pointerAngle(p,e)
   }
   this.pointer=null
   p.view.classList.remove('hcTurning')
   if(p.moved){
     this.cancelClick=performance.now()+300
     if(p.agent)this.cb.onMoveAgent?.(p.agent,p.last,true)
     else this.move(p.last,true)
   }
 }
 angle(){return this.local??this.self?.angle??0}
 step(delta){
   this.move(this.angle()+delta,true)
 }
 move(angle,commit){
   if(!this.s||!this.self)return
   if(!commit){
     this.arrange()
     this.cb.onMove?.(angle,false)
     return
   }
   // Only the newest release may settle our local prediction. A host
   // can confirm synchronously. The timer covers older host versions.
   this.local=wrap(Math.round(angle*10)/10)
   const id=++this.moveId
   clearTimeout(this.hold)
   this.hold=setTimeout(()=>{this.local=null;this.arrange()},1000)
   this.cb.onMove?.(this.local,id)
   this.arrange()
 }
 seat(q,layer){
   const el=make('button','hcSeat',layer)
   el.type='button';el.dataset.seat=q.id
   const bust=make('span','clubBust',el)
   const art=make('span','hcMask',bust)
   const camera=make('canvas','hcCamera',bust)
   const name=make('span','hcLabel',el)
   const meter=make('span','hcMeter',name)
   meter.setAttribute('aria-hidden','true')
   const number=make('b','hcNum',name),who=make('span','hcWho',name)
   el.addEventListener('click',e=>{
     if(e.detail&&performance.now()<this.cancelClick)return
     if(this.s.me!==q.id)this.cb.onSelect?.(q.id)
   })
   if(!q.bot&&q.id!==this.s.me&&this.cb.personIcon){
     const badge=make('span','hcPerson',name)
     badge.innerHTML=this.cb.personIcon
   }
   return {el,bust,art,camera,name,number,who}
 }
 add(q){
   const slot=this.seat(q,this.layer)
   const {bust}=slot
   const video=make('video','hcSource',bust)
   video.muted=video.defaultMuted=true;video.autoplay=video.playsInline=true
   video.hidden=true
   slot.video=video
   // Both projections share one decoder. Only other seats appear across the room.
   if(q.id!==this.s.me)slot.facing=this.seat(q,this.farLayer)
   this.slots.set(q.id,slot)
   return slot
 }
 meter(id,level,to){
   const slot=this.slots.get(id)
   if(!slot)return
   clearTimeout(slot.expire)
   if(level>=0)slot.expire=setTimeout(()=>this.meter(id,-1,[]),1400)
   this.tubes.level(id,level,to)
   if(slot.level===level)return
   slot.level=level
   for(const view of [slot,slot.facing]){
     if(!view)continue
     if(level<0)delete view.name.dataset.level
     else view.name.dataset.level=String(level)
     view.name.style.setProperty('--level',String(Math.max(0,level)/15))
     view.name.title=level<0?'Mic off':level?'Mic active':'Mic on'
   }
 }
 discard(id){
   const q=this.slots.get(id)
   clearTimeout(q.expire)
   this.tubes.level(id,-1,[])
   this.cuts.remove(id)
   q.video.srcObject=null
   q.el.remove();q.facing?.el.remove();this.slots.delete(id)
 }
 set(s){
   if(!s?.players)return
   const entering=s.mode!==this.s?.mode
   const reset=this.s&&s.reset!==this.s.reset
   if(reset||s.confirm===this.moveId){
     clearTimeout(this.hold)
     this.local=null
   }
   if(reset){
     this.pointer?.view.classList.remove('hcTurning')
     this.pointer=null
     for(const slot of this.slots.values())slot.bearing=undefined
   }
   this.s=s
   this.across=s.mode==='across'
   this.self=s.players.find(q=>q.id===s.me)
   this.connected=new Set(connectionsFor(this.self,s.pair))
   if(entering&&!this.across)for(const {emblem} of this.panels){
     emblem.hidden=true;emblem.replaceChildren()
     emblem.removeAttribute('aria-label');delete emblem.dataset.symbol
   }
   for(const id of this.slots.keys())if(!s.players.some(q=>q.id===id))this.discard(id)
   for(const [index,q] of s.players.entries()){
     const a=this.slots.get(q.id)||this.add(q)
     const self=q.id===s.me
     const connected=!self&&this.connected.has(q.id)
     const focused=!s.floor&&connected&&s.pair===q.id
     const avatar=q.avatar??q.portrait??index
     const artKey=[s.skin,avatar,q.number].join('/')
     const ink=mix(1<<(q.number-1)).fill
     this.root.closest('#club')?.style.setProperty('--seat'+q.number,ink)
     const status=s.floor?(s.floor.kind==='all'?'Everyone · ':q.id===s.floor.by?'Talk to all · ':'Audience · '):
       connected?'Disconnect from ':q.avail?'Connect to ':'Occupied · '
     const title=self?numberLabel(q)+' YOU. Drag or use the arrow keys to move.':status+numberLabel(q)+(q.bot?' · AI voice':' · Person')
     if(a.facing){
       if(!this.across)a.facing.el.remove()
       else if(!a.facing.el.parentNode)this.farLayer.append(a.facing.el)
     }
     for(const view of this.across&&a.facing?[a,a.facing]:[a]){
       const {el}=view
       el.classList.toggle('hcOwn',self)
       el.classList.toggle('hcCanMove',!!(view===a&&s.host&&q.bot))
       el.classList.toggle('hcHot',connected)
       el.classList.toggle('hcSpeaking',!!q.speaking)
       if(view.artKey!==artKey){
         view.art.innerHTML=portrait(avatar,undefined,q.number,s.skin)
         view.artKey=artKey
       }
       view.who.textContent=self?'YOU':''
       view.number.textContent=numberLabel(q)
       el.classList.toggle('hcHuman',!self&&!q.bot)
       el.style.setProperty('--ink',ink)
       el.setAttribute('aria-pressed',String(connected))
       el.setAttribute('aria-current',String(focused))
       el.classList.toggle('hcBusy',!s.floor&&!self&&!q.avail&&!connected)
       el.title=title;el.setAttribute('aria-label',title)
     }
     const track=q.stream?.getVideoTracks().find(t=>t.readyState==='live'&&t.enabled)
     if(a.track!==track){
       this.cuts.remove(q.id)
       a.track=track
       a.video.srcObject=track?q.stream:null
       if(track){
         a.video.muted=true
         a.video.play().catch(()=>{})
         this.cuts.bind(q.id,a.video,a.camera,a.facing?.camera)
       }
     }
   }
   this.arrange()
 }
 arrange(){
   const root=this.root
   const w=root.clientWidth,h=root.clientHeight,m=Math.min(w,h)
   if(!m||!this.s||!this.self)return
   // Move the eye and all remote figures through the same intermediate
   // bearings. Dragging remains direct. Network updates arrive in steps.
   const now=performance.now()
   let moving=false
   const players=this.s.players.map(q=>{
     const slot=this.slots.get(q.id),own=q.id===this.s.me
     const dragging=this.pointer?.moved&&q.id===(this.pointer.agent||this.s.me)
     const goal=dragging?wrap(this.pointer.last):own?this.angle():q.angle
     const placed=q.placed!==slot.placed
     slot.placed=q.placed
     if(slot.bearing===undefined||this.reduced.matches||dragging||placed||(own&&this.local!=null)){
       slot.bearing=goal
       slot.goal=goal
     }else if(goal!==slot.goal){
       slot.start=now
       slot.from=slot.bearing
       slot.turn=signed(goal-slot.from)
       slot.duration=65
       slot.goal=goal
     }
     if(slot.bearing!==goal){
       const t=Math.min(1,(now-slot.start)/slot.duration)
       slot.bearing=t>=1?goal:wrap(slot.from+slot.turn*(1-(1-t)**2))
       if(t<1)moving=true
     }
     return {...q,angle:slot.bearing}
   })
   if(moving&&!this.frame)this.frame=requestAnimationFrame(()=>{this.frame=null;this.arrange()})
   const view=this.slots.get(this.s.me).bearing
   const degrees=wrap(Math.round(view))
   if(this.dial.textContent!==degrees+'°'){
     this.dial.textContent=degrees+'°'
     this.dial.style.setProperty('--turn',degrees+'deg')
   }
   this.dial.style.setProperty('--marker','var(--seat'+this.self.number+')')
   const anchors=new Map()
   const layout=circleLayout(m,players.length,this.s.avatarScale)
   const {radius,width,baseRadius}=layout
   drawFields(this.top,players,layout,this.s.blend,this.s.light)
   const tags=tagAngles(players,m)
   const labelRadius=Math.max(baseRadius+Math.max(8,m*.022),Math.min(46,m*.20))
   for(const q of players){
     const angle=q.angle,vec=unit(angle),tag=unit(tags.get(q.id))
     const x=w*.5+vec.x*radius,y=h*.5+vec.y*radius
     const lx=w*.5+tag.x*labelRadius,ly=h*.5+tag.y*labelRadius
     this.position(q,x,y,width,angle,lx,ly)
     anchors.set(q.id,{x:lx,y:ly})
   }
   const views=[{canvas:this.cords,anchors,w,h,across:false}]
   if(this.across){
     const w=this.panorama.clientWidth,h=this.panorama.clientHeight
     if(w&&h){
       const anchors=new Map()
       this.drawAcross(players,view,w,h,Math.min(w,h),anchors,layout)
       views.push({canvas:this.farCords,anchors,w,h,across:true})
     }
   }
   this.tubes.set(this.s,views)
 }
 drawAcross(players,view,w,h,m,anchors,layout){
   const frame=interior({...this.self,angle:view},w,h,layout)
   this.pxPerDegree=frame.pxPerDegree
   const crop='inset(0 '+px(frame.inset)+')'
   this.grid.style.clipPath=this.farLayer.style.clipPath=crop
   const margin=px(Math.max(8,frame.inset-58))
   const tight=frame.inset<62
   for(const arrow of this.keys.children)arrow.style.top=tight?'27px':'50%'
   this.keys.firstElementChild.style.left=margin
   this.keys.lastElementChild.style.right=margin
   const others=players.filter(q=>q.id!==this.s.me)
   const people=others.map(q=>frame.project(q,others))
   drawRoom(this.grid,frame,players,this.s)
   // World-fixed bearings replace the game symbols outside Blind Spot.
   // They leave the screen by cropping, never by jumping to the next bay.
   const panelSize=clamp(m*.072,25,56)
   const bearingInset=Math.max(frame.inset,tight?55:0)+panelSize*.65
   for(const {panel,k,name,emblem,bearing} of this.panels){
     const delta=frame.relative(k*45)
     const point=frame.surface(delta,1.22,.54)
     const visible=point&&Math.abs(point.x-w/2)<w/2-bearingInset
     const play=this.s.game&&frame.contains(k*45)&&symbolAt(view)!==k
     panel.hidden=!visible&&!play
     bearing.hidden=!!this.s.game
     emblem.hidden=!play
     if(!play&&emblem.dataset.symbol){
       emblem.removeAttribute('aria-label');delete emblem.dataset.symbol
       emblem.removeAttribute('title');emblem.replaceChildren()
     }
     if(panel.hidden)continue
     if(!this.s.game){
       place(panel,point.x,clamp(h*.065,11,18),panelSize)
       continue
     }
     if(!play)continue
     // Puzzle marks are directly above their track positions.
     const x=frame.screenX(delta)
     place(panel,x,(.125+.035*(x*2/w-1)**2)*h,panelSize)
     const residents=people.filter(p=>frame.contains(p.player.angle)&&symbolAt(p.player.angle)===k)
     if(!emblem.dataset.symbol){
       emblem.dataset.symbol=name
       emblem.innerHTML=symbol(k)+'<span class="hcResidents"></span>'
     }
     const ids=residents.map(p=>numberLabel(p.player)).join(' · ')
     emblem.lastChild.textContent=ids
     emblem.title=name+(ids?' behind '+ids:'')
     emblem.setAttribute('aria-label',emblem.title)
     emblem.classList.toggle('hcLinked',residents.some(p=>this.connected.has(p.player.id)))
   }
   const visible=people.filter(p=>p.visible).sort((a,b)=>a.player.number-b.player.number)
   for(const p of people)this.slots.get(p.player.id).facing.el.hidden=!p.visible
   const tagHeight=clamp(m*.035,21,30)
   const tagX=p=>clamp(p.x,frame.inset+21,w-frame.inset-21)
   // Continue each connected seat through the crop. Its bearing selects
   // a different height along the edge, then it trails below the viewer
   // when directly behind. These anchors are for our own lines only.
   for(const partner of people){
     if(partner.visible||!this.connected.has(partner.player.id))continue
     const {x,width,delta,foot}=partner
     const past=Math.max(0,Math.abs(x-w/2)+frame.inset-(w+width)/2)
     const t=clamp(past/(.3*w),0,1)
     const side=clamp((Math.abs(delta)-frame.edge)/(165-frame.edge),0,1)
     const behind=clamp((Math.abs(delta)-150)/28,0,1)
     const y=Math.min(foot+tagHeight*.56,h-tagHeight)*(1-t)+h*(.42+.36*side)*t
     anchors.set(partner.player.id,{
       x:w*.5+Math.sign(delta)*(1-behind)*((w+width)/2+t*w*.12),
       y:y+(h*1.22-y)*behind,offscreen:true
     })
   }
   for(const p of visible){
     const {player:q,x,width,foot,depth}=p
     // Only the number tags make room for each other. Silhouettes can
     // brush, overlap and pass directly in front of one another.
     let y=foot+tagHeight*.56
     let ahead=0,nearby=0
     for(const b of visible){
       if(b===p)continue
       const d=Math.abs(tagX(b)-tagX(p))/(tagHeight*2.5)
       if(d>=1.5)continue
       const t=clamp((1.5-d)/.6,0,1)
       const weight=t*t*(3-2*t)
       y=Math.max(y,foot+tagHeight*.56+(b.foot-foot)*weight)
       nearby+=weight
       if(b.player.number>q.number)ahead+=weight
     }
     const pitch=tagHeight*1.12
     y=Math.min(y,h-tagHeight-nearby*pitch)+ahead*pitch
     this.position(q,x,foot-width*halfPortraitHeight,width,0,tagX(p),y,depth)
     anchors.set(q.id,{x:tagX(p),y})
   }
 }
 position(q,x,y,width,angle,lx,ly,depth){
   const slot=this.slots.get(q.id)
   const a=depth===undefined?slot:slot.facing
   a.el.hidden=false
   // Separate stacking contexts for heads and labels keep both numbers
   // reachable at a shared position.
   place(a.el,x-width/2,y-width*halfPortraitHeight,width)
   // The newest placement is in front on every screen, including when
   // two people deliberately share a bearing.
   const front=this.pointer?.moved&&(this.pointer.agent||this.s.me)
   const below=this.s.players.filter(other=>(other.placed||0)<(q.placed||0)).length
   a.bust.style.zIndex=String(a===slot.facing?Math.round(10000*(3-depth)):
     q.id===front?100:below*10+q.number)
   a.el.style.setProperty('--head-angle',angle+'deg')
   place(a.name,width/2+lx-x,width*halfPortraitHeight+ly-y)
 }
 close(){
   cancelAnimationFrame(this.frame)
   this.resize.disconnect();this.events.abort();clearTimeout(this.hold)
   for(const key of this.slots.keys())this.discard(key)
   this.tubes.close();this.cuts.close()
   for(const node of [this.scene,this.layer,this.keys,this.cords,this.wall,this.farCords,this.farLayer])node.remove()
   this.connected?.clear()
   this.s=this.self=this.pointer=null
 }
}
