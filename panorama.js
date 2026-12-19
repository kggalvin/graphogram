// Angles are clockwise from twelve. Lengths in plan are in circle radii.
// Near and Far are percentages of the diameter at the near plane and opposite seat.
export const wrap = a => ((a % 360) + 360) % 360
export const signed = a => wrap(a + 180) - 180
export const turnStep = 360/24
const deg = Math.PI / 180
export const symbolAt = angle => Math.floor(wrap(angle + 22.5) / 45)
export const seatNumber = n => String(n)
export const unit = a => ({ x:Math.sin(a * deg), y:-Math.cos(a * deg) })

// The bottom edge of a portrait is a chord of the ring. Its two
// corners meet the ring and the field starts halfway along the arc.
export const halfPortraitHeight=116/210
export function circleLayout(size,count,scale=1.5){
  const width=size*(count>6 ? .173 : count>4 ? .189 : .203)*scale
  // Keep even the outer corners of a rotated live camera inside the square.
  const limit=Math.sqrt((size*.497)**2-(width/2)**2)-width*halfPortraitHeight
  const radius=Math.min(size*.335,limit)
  const baseRadius=radius-width*halfPortraitHeight
  const viewRadius=Math.hypot(baseRadius,width/2)
  // The typical shoulder tips in the 210 × 232 portrait sit at
  // (18,196) and (192,196). Unroll their angle, allowing for the
  // transparent margins, so touching silhouettes still touch in Across.
  const halfShoulder=87/210
  const shoulderRadius=baseRadius+width*36/210
  const portraitDegrees=Math.atan2(width*halfShoulder,shoulderRadius)/halfShoulder/deg
  // Sample the Circle background along the arc through the eyes.
  const eyeRadius=(baseRadius+width*(232-81)/210)/viewRadius
  return {radius,width,baseRadius,viewRadius,portraitDegrees,eyeRadius,scale}
}

// The very same edge functions drive the overhead projection and the
// intersection of the viewing rays with the opposite wall.
export function frustum({angle, near=0, far=75}) {
  const eye = unit(angle)
  const a = near / 100, b = far / 100
  const halfWidth = depth => a + (b - a) * depth / 2
  const depth = p => 1 - p.x * eye.x - p.y * eye.y
  const offset = p => p.x * eye.y - p.y * eye.x
  // For a wall point d degrees from the opposite chair, depth=1+cos(d),
  // offset=sin(d). Solve offset=halfWidth(depth) using t=tan(d/2).
  // The first solution bounds the far arc. A wide near edge may also
  // intersect the wall beside the viewer; that arc is behind the frame.
  const span = 2 * Math.atan(b / (1 + Math.sqrt(Math.max(0,1-a*b)))) / deg
  const relative = bearing => signed(bearing - angle - 180)
  return {
    eye, depth, halfWidth, offset, span, relative,
    contains: bearing => Math.abs(relative(bearing)) <= span + 1e-6,
    // Horizontal coordinate in the forward frame, -1 at left to +1 at right.
    project: bearing => {
      const angle = relative(bearing)*deg
      return Math.sin(angle)/halfWidth(1 + Math.cos(angle))
    },
    sides: [depth, p=>halfWidth(depth(p))-offset(p), p=>halfWidth(depth(p))+offset(p)]
  }
}
export function canSeePanel(viewer, guest) {
  const frame = frustum(viewer)
  const bay = symbolAt(guest.angle)
  return bay !== symbolAt(viewer.angle) && frame.contains(guest.angle) && frame.contains(bay*45)
}
// Coloured lights. Add energies per channel in linear space, then
// compress the highlights and balance white against the full cast.
// Unlike source-over painting, the result is independent of drawing order.
// Yellow, blue, warm red and leaf green anchor the first four seats.
// Violet, orange, cyan and magenta fill the gaps as the room grows.
const lights=[
  [255,193,3],[29,85,255],[255,35,30],[12,175,65],
  [142,51,255],[255,96,16],[0,169,253],[247,43,155]
]
const powers=lights.map(c=>c.map(v=>(v/255)**2))
const energy=Array.from({length:256},(_,mask)=>[0,1,2].map(k=>
  powers.reduce((sum,p,i)=>sum+((mask&(1<<i))?p[k]:0),0)))
const white={rgb:[255,255,255],fill:'white'}
const mixes=new Map()
const expose=x=>-Math.expm1(-2*x)
export function mix(mask,all=255) {
  if(!mask)return white
  if(!(all&(all-1)))all=255 // A lone light retains its colour.
  if(mask===all)return white
  const key=(all<<8)|mask
  if(mixes.has(key))return mixes.get(key)
  const rgb=energy[mask].map((v,k)=>{
    const total=energy[all][k]
    const ratio=total?expose(v)/expose(total):0
    return Math.round(255*(.16+.84*Math.sqrt(ratio)))
  })
  const color={rgb,fill:'rgb('+rgb.join(',')+')'}
  mixes.set(key,color)
  return color
}

// A paint wheel for subtractive mixing. Yellow + blue land at green.
// The vector sum loses chroma as more opposing pigments enter a mixture.
const pigments = [120,240,0,189,282,56,219,328]
const wheel = [
  [255,63,69],[255,101,47],[255,151,25],[255,192,13],
  [255,220,6],[156,216,32],[42,197,92],[33,195,183],
  [48,121,255],[111,86,242],[175,76,223],[244,73,158]
]
const lerp=(a,b,t)=>a+(b-a)*t
const inks=Array.from({length:256},(_,mask)=>{
  let x=0,y=0,n=0
  const product=[255,255,255]
  pigments.forEach((h,i)=>{
    if(!(mask & (1<<i)))return
    x+=Math.cos(h*deg);y+=Math.sin(h*deg);n++
    // Multiply semi-transparent layers on white, per RGB channel.
    const base=mix(1<<i).rgb
    for(let k=0;k<3;k++)product[k]*=lerp(1,base[k]/255,.56)
  })
  const hue=wrap(Math.atan2(y,x)/deg)/30
  const index=Math.floor(hue)
  const strength=Math.min(1,Math.hypot(x,y)/Math.max(1,Math.sqrt(n*.66)))
  const paint=wheel[index].map((c,k)=>{
    const pigment=lerp(c,wheel[(index+1)%12][k],hue-index)
    return lerp(lerp(130,pigment,strength),255,.38**n)
  })
  return {paint,product,n}
})

// A signed exposure adjustment. The largest change is in the region all
// seats can see, and a single triangle always retains its original colour.
function exposure(mask,all,light) {
  return light/100*Math.sqrt((inks[mask].n-1)/Math.max(1,inks[all].n-1))
}
function adjust(channel,value) {
  return Math.round(lerp(channel,value<0?0:255,Math.abs(value)))
}
export function fieldColor(mask,all,mode='balanced',light=0) {
  if(!mask)return white
  const {paint,product,n}=inks[mask]
  const beam=mix(mask,all)
  if(n===1)return beam
  const value=exposure(mask,all,light)
  const rgb=beam.rgb.map((c,k)=>{
    if(mode==='multiply')c=product[k]
    else if(mode==='subtractive')c=paint[k]
    else if(mode==='balanced')c=lerp(paint[k],c,.32)
    return adjust(c,value)
  })
  return {rgb,fill:'rgb('+rgb.join(',')+')'}
}

// Sample a complete overlap in the same room coordinates in both views.
export function sharedSampler(seats,light=0){
  const fields=seats.map(p=>{
    const {x,y}=unit(p.angle)
    return {x,y,weight:frustum(p).halfWidth(1),rgb:lights[p.number-1]}
  })
  // A cluster of nearby seats or a wider beam shifts the balance.
  for(const f of fields){
    f.weight*=1+fields.reduce((sum,b)=>sum+f.x*b.x+f.y*b.y,0)*.75/fields.length
  }
  const ink=inks[(1<<seats.length)-1].paint
  const tone=light/100
  const tint=seats.length===2 ? .56 : .8
  const falloff=Math.max(3.2,1.5*seats.length)
  return (u,v,data,j)=>{
    let r=0,green=0,b=0,total=0
    for(const field of fields){
      const weight=field.weight*Math.exp(falloff*(u*field.x+v*field.y))
      total+=weight
      r+=weight*field.rgb[0];green+=weight*field.rgb[1];b+=weight*field.rgb[2]
    }
    data[j++]=adjust(lerp(ink[0],r/total,tint)*.88+23,tone)
    data[j++]=adjust(lerp(ink[1],green/total,tint)*.88+23,tone)
    data[j++]=adjust(lerp(ink[2],b/total,tint)*.88+23,tone)
    data[j++]=255
  }
}

// In Balanced mode, keep the colours of the individual beams visible inside
// the shared polygon. Sample a smooth field in room coordinates. Only this
// small texture is interpolated: the actual boundaries stay vector sharp.
const textures=new WeakMap()
function sharedField(g,poly,seats,light){
  let texture=textures.get(g)
  if(!texture){
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=64
    const ctx=canvas.getContext('2d')
    texture={canvas,ctx,image:ctx.createImageData(64,64)}
    textures.set(g,texture)
  }
  const {canvas,ctx,image}=texture
  const x=poly.map(p=>p.x),y=poly.map(p=>p.y)
  const left=Math.min(...x),top=Math.min(...y)
  const w=Math.max(...x)-left,h=Math.max(...y)-top
  if(w<=0||h<=0)return
  const sample=sharedSampler(seats,light)
  for(let row=0;row<64;row++)for(let col=0;col<64;col++){
    sample(left+w*(col+.5)/64,top+h*(row+.5)/64,image.data,4*(64*row+col))
  }
  ctx.putImageData(image,0,0)
  g.save()
  g.clip()
  g.drawImage(canvas,left,top,w,h)
  g.restore()
}

// Clip convex cells analytically. Each intersection is drawn after its
// constituent fields. At eight seats there are at most 255 tiny polygons.
function clip(poly, side) {
  const out=[]
  let a=poly.at(-1)
  if(!a) return out
  let da=side(a)
  for(const b of poly) {
    const db=side(b)
    if ((da<0)!==(db<0)) {
      const t=da/(da-db)
      out.push({x:a.x+(b.x-a.x)*t, y:a.y+(b.y-a.y)*t})
    }
    if (db>=0) out.push(b)
    a=b; da=db
  }
  return out
}
export function drawFields(canvas,players,layout,mode='balanced',light=0) {
  const {viewRadius:radius}=layout
  const w=canvas.clientWidth, h=canvas.clientHeight
  const dpr=Math.min(2,window.devicePixelRatio||1)
  const seats=[...players].sort((a,b)=>a.number-b.number)
  const all=(1<<seats.length)-1
  const stamp=[w,h,dpr,radius,mode,light,...seats.flatMap(p=>[p.angle,p.near,p.far])].join('/')
  if(canvas.dataset.frame===stamp || !w || !h) return
  canvas.dataset.frame=stamp
  if(canvas.width!==Math.round(w*dpr)) canvas.width=Math.round(w*dpr)
  if(canvas.height!==Math.round(h*dpr)) canvas.height=Math.round(h*dpr)
  const g=canvas.getContext('2d')
  g.setTransform(1,0,0,1,0,0)
  g.fillStyle='white'
  g.fillRect(0,0,canvas.width,canvas.height)
  g.setTransform(dpr*radius,0,0,dpr*radius,canvas.width/2,canvas.height/2)
  const X=(w/2+1)/radius, Y=(h/2+1)/radius
  const polys=[[{x:-X,y:-Y},{x:X,y:-Y},{x:X,y:Y},{x:-X,y:Y}]]
  for (const [i,seat] of seats.entries()) {
    const {sides}=frustum(seat), bit=1<<i
    for (let j=0;j<bit;j++) {
      const poly=polys[bit+j]=sides.reduce(clip,polys[j])
      if(poly.length<3) continue
      g.beginPath()
      g.moveTo(poly[0].x,poly[0].y)
      for(let p=1;p<poly.length;p++)g.lineTo(poly[p].x,poly[p].y)
      g.closePath()
      if(mode==='balanced'&&bit+j===all&&seats.length>1)sharedField(g,poly,seats,light)
      else {
        g.fillStyle=fieldColor(bit+j,all,mode,light).fill
        g.fill()
      }
    }
  }
  // The axes are already normalized to the field origins.
  g.beginPath()
  g.arc(0,0,1,0,2*Math.PI)
  g.strokeStyle='rgba(33,33,33,.62)'
  g.lineWidth=1/radius
  g.stroke()
}

export const symbols=['Moon','Star','Eye','Key','Flame','Heart','Crown','Spiral']
const glyphs=[
  'M13 2a10 10 0 1 0 9 13A9 9 0 0 1 13 2Z',
  'M12 2l3 6.5 7 1-5 5 1.2 7L12 18l-6.2 3.5 1.2-7-5-5 7-1Z',
  'M1 12q11-16 22 0Q12 28 1 12ZM16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  'M12 11a5 5 0 1 1 1 1L4 21M8 17l3 3M5 20l2 2',
  'M12 2c8 6 10 12 7 16a8.4 8.4 0 0 1-14-1q-2-4 2-10l2 5q4-4 3-10ZM12 13q-6 9 0 9t0-9',
  'M12 21C9 18 2 14 2 8a5.5 5.5 0 0 1 10-3 5.5 5.5 0 0 1 10 3c0 6-7 10-10 13Z',
  'M2 6l5 5 5-8 5 8 5-5-3 11H5ZM5 21h14',
  'M12 12c2-2 4 3 0 4-6 1-8-9 0-10 11-1 12 16-1 16A10 10 0 0 1 13 2'
]
export function symbol(i) {
  return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5"><path d="'+glyphs[i]+'"/></svg>'
}
