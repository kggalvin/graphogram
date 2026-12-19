// Inward view from a unit-radius track. The wall is a surface of revolution:
// two quarter circles meet the flat floor and ceiling tangentially. Both
// caps continue to the axis, so there is no inner wall or opening.
import {frustum,fieldColor} from './panorama.js?v=6d4e9a1ddbb1'

const rad=Math.PI/180
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v))
const cove=.76, cap=.64
const ring=phi=>({radius:cap+cove*Math.cos(phi*rad),height:cove*Math.sin(phi*rad)})
const falloff=x=>1-x*x*(3-2*x)

export function interior(viewer,w,h,scale=1){
  const frame=frustum(viewer)
  const horizon=.435*h
  const size=Math.min(w*.425,h*.39)*clamp(Math.pow(75/(viewer.far??75),.44),.62,1.18)*scale
  const focal=h*clamp(1.08*Math.sqrt(75/(viewer.far??75)),.85,1.27)
  // Project a point anywhere on the enclosing surface. The horizontal
  // projection is exactly the section of the POV field at this depth.
  function surface(delta,radius,height){
    const t=delta*rad,z=1+radius*Math.cos(t)
    if(z<.04)return null
    return {
      x:w*.5*(1+radius*Math.sin(t)/frame.halfWidth(z)),
      y:horizon-height*focal/z
    }
  }
  // Continue past the two crop edges until the shoulders have left the
  // viewport. This also prevents the near side of a wide lens reappearing.
  const t=frame.span*rad
  const edge=frame.halfWidth(1+Math.cos(t))
  const tangent=(Math.cos(t)+frame.halfWidth(1)-frame.halfWidth(0))/edge
  function screenX(delta){
    const beyond=Math.abs(delta)-frame.span
    if(beyond<=0)return surface(delta,1,0).x
    return w*.5*(1+Math.sign(delta)*(1+beyond*rad*Math.max(.35,tangent)))
  }
  function project(player,others){
    const delta=frame.relative(player.angle)
    const z=1+Math.cos(delta*rad)
    // A small continuous depth offset breaks ties when people coincide.
    // Nobody moves sideways to make room for a neighbour.
    let overlap=0
    for(const other of others){
      if(other.number>=player.number)continue
      const d=Math.abs(frame.relative(other.angle)-delta)
      if(d<13)overlap+=falloff(d/13)
    }
    const front=overlap/(1+overlap*.45)
    const depth=z-.22*front
    const scale=1+.60*(2-z)/(.72+z)+.11*front
    const width=size*scale,x=screenX(delta)
    const foot=horizon+size*.56*scale+h*.065*front+h*.059*(2-z)
    return {player,delta,x,depth,width,foot,visible:Math.abs(delta)<174&&x+width/2>0&&x-width/2<w}
  }
  return {...frame,w,h,view:viewer.angle,horizon,surface,screenX,project}
}

// The lines of longitude stay fixed in the room as the observer turns.
// Meridians curve around the cove and run all the way across both caps.
const profile=[]
for(let i=0;i<8;i++)profile.push({radius:i*cap/8,height:-cove})
for(let i=-90;i<=90;i+=3)profile.push(ring(i))
for(let i=7;i>=0;i--)profile.push({radius:i*cap/8,height:cove})

// The viewer counts towards the angular width but never sees their own band.
// Sweep edges in bearing order so overlapping bands use the same seat mask
// as Circle, independent of depth, paint order, or the zero-degree seam.
export function wallBands(room,people){
  const half=180/(people.length+1)
  const edges=[]
  for(const {player,delta} of people){
    const bit=1<<(player.number-1)
    for(const center of [delta-360,delta,delta+360]){
      const left=Math.max(-room.span,center-half)
      const right=Math.min(room.span,center+half)
      if(left<right)edges.push({at:left,bit},{at:right,bit})
    }
  }
  edges.sort((a,b)=>a.at-b.at)
  const bands=[]
  let mask=0,left=-room.span
  for(const {at,bit} of edges){
    if(mask&&at-left>1e-8)bands.push({left,right:at,mask})
    mask^=bit
    left=at
  }
  return bands
}

export function drawRoom(canvas,room,people,{blend,light,grid=false}={}){
  const {w,h,surface,view}=room
  const dpr=Math.min(window.devicePixelRatio||1,2)
  const key=[w,h,dpr,view,room.span,room.halfWidth(0),blend,light,grid,...people.flatMap(p=>[p.player.number,p.delta])].join('/')
  if(canvas.dataset.frame===key)return
  canvas.dataset.frame=key
  if(canvas.width!==Math.round(w*dpr))canvas.width=Math.round(w*dpr)
  if(canvas.height!==Math.round(h*dpr))canvas.height=Math.round(h*dpr)
  const g=canvas.getContext('2d')
  g.setTransform(1,0,0,1,0,0)
  g.fillStyle='#fff'
  g.fillRect(0,0,canvas.width,canvas.height)
  const all=(1<<(people.length+1))-1
  const edge=d=>Math.round(room.screenX(d)*dpr)
  for(const {left,right,mask} of wallBands(room,people)){
    const x=edge(left)
    g.fillStyle=fieldColor(mask,all,blend,light).fill
    g.fillRect(x,0,edge(right)-x,canvas.height)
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
