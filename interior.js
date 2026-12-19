// Inward view from a unit-radius track. The wall is a surface of revolution:
// two quarter circles meet the flat floor and ceiling tangentially. Both
// caps continue to the axis, so there is no inner wall or opening.
import {frustum,fieldColor,unit,halfPortraitHeight,sharedSampler} from './panorama.js?v=0c571e3f0fe6'

const rad=Math.PI/180
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v))
const cove=.76, cap=.64
const ring=phi=>({radius:cap+cove*Math.cos(phi*rad),height:cove*Math.sin(phi*rad)})
const falloff=x=>1-x*x*(3-2*x)

// Unroll the ring with one horizontal scale. A short panorama needs a
// tighter cluster of portraits, even on a very wide screen.
export function interior(viewer,w,h,layout){
  const frame=frustum(viewer)
  const {portraitDegrees,eyeRadius,scale}=layout
  // Leave one portrait of peripheral space on either side of the POV.
  // On a narrow screen fit the whole group at the same relative spacing.
  const edge=Math.min(150,frame.span+portraitDegrees)
  const pxPerDegree=Math.min(h*.455*scale/portraitDegrees,w/(2*edge))
  const width=pxPerDegree*portraitDegrees
  const screenX=delta=>w*.5+pxPerDegree*delta
  const inset=Math.max(0,screenX(-edge))
  const horizon=.5*h
  const focal=h*clamp(1.08*Math.sqrt(75/(viewer.far??75)),.85,1.27)
  function surface(delta,radius,height){
    const z=1+radius*Math.cos(delta*rad)
    if(z<.04)return null
    return {x:screenX(delta),y:horizon-height*focal/z}
  }
  function project(player,others){
    const delta=frame.relative(player.angle)
    const z=1+Math.cos(delta*rad)
    // Offset coincident bodies vertically. Preserve their true bearings.
    let overlap=0
    for(const other of others){
      if(other.number>=player.number)continue
      const d=Math.abs(frame.relative(other.angle)-delta)
      if(d<13)overlap+=falloff(d/13)
    }
    const front=overlap/(1+overlap*.45)
    const depth=z-.22*front
    const x=screenX(delta)
    const foot=Math.min(h*.98,horizon+width*halfPortraitHeight+h*.042*front)
    const visible=Math.abs(delta)<174&&x+width/2>inset&&x-width/2<w-inset
    return {player,delta,x,depth,width,foot,visible}
  }
  return {...frame,w,h,view:viewer.angle,horizon,surface,screenX,project,pxPerDegree,eyeRadius,inset,edge}
}

// The lines of longitude stay fixed in the room as the observer turns.
// Meridians curve around the cove and run all the way across both caps.
const profile=[]
for(let i=0;i<8;i++)profile.push({radius:i*cap/8,height:-cove})
for(let i=-90;i<=90;i+=3)profile.push(ring(i))
for(let i=7;i>=0;i--)profile.push({radius:i*cap/8,height:cove})

// Unwrap the same fields as Circle at eye level. The viewer's own
// color lands on the opposite wall. A mask makes overlaps order-independent.
function wallPoint(room,x,dpr){
  const delta=((x+.5)/dpr-room.w/2)/room.pxPerDegree
  const v=unit(room.view+180+delta)
  return {x:v.x*room.eyeRadius,y:v.y*room.eyeRadius}
}

export function wallBands(room,players,dpr=1){
  const beams=players.map(p=>({bit:1<<(p.number-1),sides:frustum(p).sides}))
  const start=Math.round(room.inset*dpr),end=Math.round((room.w-room.inset)*dpr)
  const bands=[]
  let previous=0,left=start
  for(let x=start;x<end;x++){
    const p=wallPoint(room,x,dpr)
    let mask=0
    for(const beam of beams)if(beam.sides.every(side=>side(p)>=0))mask|=beam.bit
    if(mask===previous)continue
    if(previous)bands.push({left,right:x,mask:previous})
    left=x
    previous=mask
  }
  if(previous)bands.push({left,right:end,mask:previous})
  return bands
}

export function drawRoom(canvas,room,players,{blend,light,grid=false}={}){
  const {w,h,surface,view}=room
  const dpr=Math.min(window.devicePixelRatio||1,2)
  const key=[w,h,dpr,view,room.span,room.inset,room.pxPerDegree,room.eyeRadius,blend,light,grid,...players.flatMap(p=>[p.number,p.angle,p.near,p.far])].join('/')
  if(canvas.dataset.frame===key)return
  canvas.dataset.frame=key
  if(canvas.width!==Math.round(w*dpr))canvas.width=Math.round(w*dpr)
  if(canvas.height!==Math.round(h*dpr))canvas.height=Math.round(h*dpr)
  const g=canvas.getContext('2d')
  g.setTransform(1,0,0,1,0,0)
  g.fillStyle='#fff'
  g.fillRect(0,0,canvas.width,canvas.height)
  const all=(1<<players.length)-1
  for(const {left,right,mask} of wallBands(room,players,dpr)){
    if(blend==='balanced'&&mask===all&&players.length>1){
      const sample=sharedSampler(players,light)
      const rgba=new Uint8ClampedArray(4)
      for(let x=left;x<right;x++){
        const p=wallPoint(room,x,dpr)
        sample(p.x,p.y,rgba,0)
        g.fillStyle='rgb('+rgba[0]+','+rgba[1]+','+rgba[2]+')'
        g.fillRect(x,0,1,canvas.height)
      }
      continue
    }
    g.fillStyle=fieldColor(mask,all,blend,light).fill
    g.fillRect(left,0,right-left,canvas.height)
  }
  if(!grid)return
  g.setTransform(dpr,0,0,dpr,0,0)
  g.lineJoin='round'
  function line(points,major=false){
    let open=false
    g.beginPath()
    for(const p of points){
      if(!p){open=false;continue}
      if(open)g.lineTo(p.x,p.y)
      else {g.moveTo(p.x,p.y);open=true}
    }
    g.lineWidth=major?1:.8
    g.strokeStyle=major?'rgba(48,55,64,.36)':'rgba(53,61,70,.21)'
    g.stroke()
  }
  for(let bearing=0;bearing<360;bearing+=5){
    const d=room.relative(bearing)
    line(profile.map(p=>surface(d,p.radius,p.height)),bearing%30===0)
  }
  for(let a=-90;a<=90;a+=7.5){
    const {radius,height}=ring(a)
    const points=[]
    for(let d=-180;d<=180;d+=1.5)points.push(surface(d,radius,height))
    line(points,a===0||Math.abs(a)===90)
  }
  for(let i=1;i<8;i++)for(const sign of [-1,1]){
    const points=[]
    for(let d=-180;d<=180;d+=2)points.push(surface(d,cap*i/8,sign*cove))
    line(points)
  }
}
