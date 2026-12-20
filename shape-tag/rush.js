// A head, a continuous torso and four tapered arm segments. Each capsule
// runs clockwise so overlaps stay filled under the nonzero winding rule.
function disc(x,y,r){
 return 'M'+(x-r)+' '+y+'a'+r+' '+r+' 0 1 1 '+(r*2)+' 0a'+r+' '+r+' 0 1 1 '+(-r*2)+' 0Z'
}
function limb([x,y],[X,Y],w,v){
 const d=Math.hypot(X-x,Y-y)||1,nx=(Y-y)/d,ny=(x-X)/d
 return 'M'+[x+nx*w,y+ny*w,X+nx*v,Y+ny*v,X-nx*v,Y-ny*v,x-nx*w,y-ny*w].join(' ')+'Z'+disc(X,Y,v)
}
function pose(left,right,lean=0){
 const x=50+lean,y=23+Math.abs(lean)*.35
 let d=disc(x,y,12.2)+'M'+(x-7)+' '+(y+6)+'h14v12Q'+(x+24)+' 42 '+(x+21)+' 52L68 101H32L'+(x-21)+' 52Q'+(x-24)+' 42 '+(x-7)+' '+(y+18)+'Z'
 for(const [arm,sign] of [[left,-1],[right,1]]){
   const joint=[x+sign*16,48]
   d+=disc(...joint,6.5)+limb(joint,arm,6.8,5.5)+limb(arm,arm.slice(2),5.5,4.4)+disc(...arm.slice(2),5.6)
 }
 return d
}
const raised=[18,31,22,8],level=[20,48,7,48],hip=[18,61,32,76],low=[20,68,9,87],bend=[11,49,11,23]
const mirror=arm=>arm.map((v,i)=>i%2?v:100-v)
export const poses=[
 ['Goalposts',bend,mirror(bend)],['Reach',raised,mirror(raised)],['Crossbar',level,mirror(level)],
 ['Lean left',hip,mirror(raised),-11],['Lean right',raised,mirror(hip),11],
 ['Arms down',low,mirror(low)],['Hands on hips',hip,mirror(hip)],
 ['Halfway',level,mirror(bend)],['Diagonal',low,mirror(raised)],['Reverse',raised,mirror(low)],
 ['Signal',bend,mirror(hip)],['Balance',level,mirror(level),-8]
].map(([name,...parts])=>({name,d:pose(...parts)}))

// The camera and dashed target stay in scoring coordinates throughout.
// Perspective is depth-dependent. Freeze the comparison on contact.
export function wall(card,shape,ink,progress,reduced){
 const {layer,drawing}=card
 const g=layer.getContext('2d'),w=layer.width
 g.clearRect(0,0,w,w)
 const t=Math.max(0,Math.min(1,progress))
 const size=reduced?1:1/(1+1.8*(1-t))
 const d=size*w
 g.save()
 g.translate((w-d)/2,(w-d)/2);g.scale(d/100,d/100)
 g.fillStyle=ink;g.globalAlpha=.32+t*.27
 g.fillRect(-3,-3,106,106)
 g.globalAlpha=1;g.globalCompositeOperation='destination-out'
 g.fill(new Path2D(shape));g.restore()
 g.strokeStyle='#191918';g.lineWidth=1.1
 if(!reduced&&t<1){
   for(const [x,y] of [[0,0],[1,0],[1,1],[0,1]]){
     g.beginPath();g.moveTo(w*x,w*y);g.lineTo((w-d)/2+d*x,(w-d)/2+d*y);g.stroke()
   }
   g.strokeRect((w-d)/2,(w-d)/2,d,d)
 }
 if(t===1){
   // Tint only actual foreground pixels outside the exact scoring path.
   const spill=card.spill??=document.createElement('canvas')
   if(spill.width!==w)spill.width=spill.height=w
   const x=spill.getContext('2d')
   x.clearRect(0,0,w,w)
   x.drawImage(drawing,0,0)
   x.globalCompositeOperation='source-in'
   x.fillStyle='rgba(245,38,21,.86)';x.fillRect(0,0,w,w)
   x.globalCompositeOperation='destination-out'
   x.save();x.scale(w/100,w/100);x.fill(new Path2D(shape));x.restore()
   x.globalCompositeOperation='source-over'
   g.drawImage(spill,0,0)
 }
}
