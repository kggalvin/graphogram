// Bald human heads. The rest surface and three shape keys below are derived
// from MakeHuman hm08 and its macrodetails (CC0 1.0), normalized to the eyes,
// cropped to a bust, mirrored and packed for this renderer.
// Original geometry © 2014 Manuel Bastioni, © 2020 Data Collection AB,
// Joel Palmius and Jonas Hauquier. https://creativecommons.org/publicdomain/zero/1.0/
// https://github.com/makehumancommunity/makehuman/tree/master/makehuman/data
// No MakeHuman application code is included.
import {mix} from './panorama.js?v=eb557acb261f'

import * as detailed from './wireframe.js?v=61d4713cf8c3'

// Both skins use the same poses, projection and facial controls. Decode
// only the selected surface, reflecting each face in reverse winding.
const meshes=new Map()
function geometry(wire){
 if(meshes.has(wire))return meshes.get(wire)
 const {VCOUNT,FCOUNT,packed}=wire?detailed:bright
 const stride=wire?4:3
 const bytes=atob(packed)
 let cursor=0
 function next(){
   let n=0,b=0,shift=0
   do{b=bytes.charCodeAt(cursor++);n|=(b&127)<<shift;shift+=7}while(b&128)
   return n&1?-(n+1)/2:n/2
 }
 const v=new Float32Array(VCOUNT*12),prev=new Int32Array(12)
 for(let i=0;i<v.length;i++){
   const k=i%12
   prev[k]+=next()
   v[i]=prev[k]/(k<3?10000:2200)
 }
 const count=FCOUNT*stride,faces=new Uint16Array(count*2)
 let index=0
 for(let i=0;i<count;i++){
    faces[i]=index+=next()
    faces[count+i+stride-1-2*(i%stride)]=index+VCOUNT
 }
 const base={v,faces,VCOUNT}
 meshes.set(wire,base)
 return base
}

// Each row controls age, jaw/neck build, facial proportions, head turn (deg),
// tilt (deg), mouth corner lift and left/right gaze. Age is normalized between
// the adult and older shape keys. Small asymmetries come from the pose.
const presets=[
  [.16,-.43,-.37, 11, 1,.54,-.12],
  [.73, .50, .08,-13, 2,.04, .13],
  [.06,-.30, .57, -8,-2,.19, .08],
  [.84,-.45,-.18, 10,-3,.24,-.12],
  [.24, .38,-.56, 15, 0,.33,-.11],
  [.42, .02, .27, -9,-1,.36, .04],
  [.43,-.48, .52,  6, 3,.19,-.06],
  [.23, .48,-.14, -4,-2,.06, .06]
]
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
const smooth=t=>t<=0?0:t>=1?1:t*t*(3-2*t)
const sq=t=>t*t
const radians=d=>d*Math.PI/180

// Eye centers are the origin of the rig. Positive z points toward the viewer.
// Pose the cranium about the upper neck, attenuating into the shoulders.
export function bust(index=0,control={},skin='bright'){
 const [age,build,shape,yaw,pitch,smile,gaze]=presets[(index>>>0)%8]
 const p={age,build,shape,yaw,pitch,smile,gaze,blink:0,brow:0,jaw:0,...control}
 const {v,faces,VCOUNT}=geometry(skin==='wireframe'),points=new Float32Array(VCOUNT*2*3)
 const eyes=[],s=Math.sin(radians(p.yaw)),c=Math.cos(radians(p.yaw))
 const a=Math.sin(radians(p.pitch)),b=Math.cos(radians(p.pitch))
 const eyeX=.29076+.00463*p.build-.00947*p.shape
 const headWidth=1+.036*p.build
 function pose(x,y,z,weight,out,id){
   const px=c*x+s*(z+.62)
   const pz=c*(z+.62)-s*x
   const py=b*(y+.34)-a*pz-.34
   const depth=a*(y+.34)+b*pz-.62
   out[id]=x+weight*(px-x)
   out[id+1]=y+weight*(py-y)
   out[id+2]=z+weight*(depth-z)
 }
 for(let side=0;side<2;side++){
   const sign=side?-1:1
   const eye=[]
   pose(eyeX*sign*headWidth,0,0,1,eye,0)
   eyes.push(eye)
   for(let i=0;i<VCOUNT;i++){
     const j=i*12
     let x=v[j]+v[j+3]*p.age+v[j+6]*p.build+v[j+9]*p.shape
     let y=v[j+1]+v[j+4]*p.age+v[j+7]*p.build+v[j+10]*p.shape
     let z=v[j+2]+v[j+5]*p.age+v[j+8]*p.build+v[j+11]*p.shape
     const head=smooth((y+1.54)/.82)
     const front=smooth((z+.12)/.23)
     if(front){
       // Soft attachment weights for the eyelids, brow and lips.
       const eye=Math.exp(-sq((x-eyeX)/.155))
       const lip=Math.exp(-sq((x-.205)/.115)-sq((y+.60)/.13))*front
       y+=lip*.087*p.smile
       x+=lip*.029*p.smile
       y+=front*eye*p.brow*.08*Math.exp(-sq((y-.155)/.105))
       y-=front*eye*p.blink*.095*Math.exp(-sq((y-.04)/.057))
       y-=p.jaw*.135*smooth((-y-.59)/.085)*front
       z+=p.jaw*.026*smooth((-y-.59)/.085)*front
     }
     x*=headWidth*head+(1-head)*(.77+p.build*.07)
     // The base of a sculptural bust narrows to an elliptical cut.
     if(y<-1.18)y+=skin==='wireframe'
       ?smooth((-y-1.18)/.73)*(.074+p.build*.18)
       :.05*smooth((-y-1.18)/.75)
     pose(sign*x,y,z,head,points,3*(side*VCOUNT+i))
   }
 }
 return {points,faces,eyes,pose:p}
}

// The detailed skin shades each vertex and outlines the original quads.
function vertexLight(points,faces){
 const normals=new Float32Array(points.length)
 for(let i=0;i<faces.length;i+=4){
   const a=3*faces[i],b=3*faces[i+1],c=3*faces[i+2],d=3*faces[i+3]
   const x=points[c]-points[a],y=points[c+1]-points[a+1],z=points[c+2]-points[a+2]
   const u=points[d]-points[b],v=points[d+1]-points[b+1],w=points[d+2]-points[b+2]
   const nx=y*w-z*v,ny=z*u-x*w,nz=x*v-y*u
   const inv=1/(Math.sqrt(nx*nx+ny*ny+nz*nz)||1)
   for(let j=i;j<i+4;j++){
     const k=3*faces[j]
     normals[k]+=nx*inv;normals[k+1]+=ny*inv;normals[k+2]+=nz*inv
   }
 }
 const values=new Float32Array(points.length/3)
 for(let i=0;i<points.length;i+=3){
   const nx=normals[i],ny=normals[i+1],nz=normals[i+2]
   const light=(-nx*.43+ny*.55+nz*.72)/(Math.sqrt(nx*nx+ny*ny+nz*nz)||1)
   values[i/3]=clamp(217+light*46,156,254)
 }
 return values
}

function project({points,faces,eyes,pose},ink,wire){
 const values=wire?vertexLight(points,faces):null
 const D=3,W=210*D,H=232*D,scale=68*D
 const originX=W*.5,originY=81*D
 const depth=new Float32Array(W*H).fill(-1000)
 const pixels=new Uint8ClampedArray(W*H)
 const projected=new Float32Array(points.length)
 for(let i=0;i<points.length;i+=3){
   projected[i]=originX+points[i]*scale
   projected[i+1]=originY-points[i+1]*scale
   projected[i+2]=points[i+2]*scale
 }
 // Round eye geometry lies behind the eyelid loops. No painted features.
 for(const [x,y,z] of eyes){
    const cx=originX+x*scale,cy=originY-y*scale,r=.149*scale
    for(let Y=Math.floor(cy-r);Y<=cy+r;Y++)for(let X=Math.floor(cx-r);X<=cx+r;X++){
      const dx=(X-cx)/r,dy=(Y-cy)/r
      const f=1-dx*dx-dy*dy
      if(f<=0)continue
      const k=Y*W+X
      depth[k]=z*scale+Math.sqrt(f)*r
      const iris=Math.hypot(dx-pose.gaze-Math.sin(radians(pose.yaw)),dy-.06-Math.sin(radians(pose.pitch)))
      pixels[k]=wire?(iris<.148?60:iris<.33?145:iris<.38?90:201+38*f):(iris<.36?52:117+50*f)
    }
 }
 function triangle(ai,bi,ci){
   const a=ai*3,b=bi*3,c=ci*3
   const x0=projected[a],x1=projected[b],x2=projected[c]
   const y0=projected[a+1],y1=projected[b+1],y2=projected[c+1]
   const u=x1-x0,v=y1-y0,s=x2-x0,t=y2-y0
   const area=u*t-v*s
   if(area>=-.001)return
   const minX=Math.max(1,Math.floor(Math.min(x0,x1,x2)))
   const maxX=Math.min(W-2,Math.ceil(Math.max(x0,x1,x2)))
   const minY=Math.max(1,Math.floor(Math.min(y0,y1,y2)))
   const maxY=Math.min(H-2,Math.ceil(Math.max(y0,y1,y2)))
   const z0=projected[a+2],z1=projected[b+2],z2=projected[c+2]
   const nx=t*(z1-z0)-v*(z2-z0),ny=s*(z1-z0)-u*(z2-z0),nz=-area
   const light=(-nx*.42+ny*.55+nz*.72)/Math.hypot(nx,ny,nz)
   const flat=255*clamp(.59+.53*light,.35,1)
   const weight=wire?clamp(Math.sqrt(-area)/16,.36,1):0
   const ha=-area/Math.hypot(x2-x1,y2-y1)
   const hb=-area/Math.hypot(s,t)
   const hc=-area/Math.hypot(u,v)
   const stroke=D*(wire ? .14+.17*weight:.21)
   const edge=wire?82+(1-weight)*32:flat*.52
   for(let Y=minY;Y<=maxY;Y++)for(let X=minX;X<=maxX;X++){
     const dy=Y-y0,dx=X-x0
     const B=(dx*t-dy*s)/area,C=(u*dy-v*dx)/area,A=1-B-C
     if(A<-.000001||B<-.000001||C<-.000001)continue
     const z=A*z0+B*z1+C*z2,k=Y*W+X
     if(z<=depth[k])continue
     if(Y>155*D&&Y>(225-39*Math.pow(Math.abs(X-originX)/(97*D),2.9))*D)continue
     depth[k]=z
     // AC is the diagonal inside a quad, never a visible wire.
     const fill=wire?A*values[ai]+B*values[bi]+C*values[ci]:flat
     const dist=wire?Math.min(A*ha,C*hc):Math.min(A*ha,B*hb,C*hc)
     const alpha=clamp(stroke+.5-dist,0,1)
     pixels[k]=fill+(edge-fill)*alpha
   }
 }
 const stride=wire?4:3
 for(let i=0;i<faces.length;i+=stride){
   triangle(faces[i],faces[i+1],faces[i+2])
   if(wire)triangle(faces[i+2],faces[i+3],faces[i])
 }
 const canvas=document.createElement('canvas')
 canvas.width=W;canvas.height=H
 const ctx=canvas.getContext('2d'),image=ctx.createImageData(W,H)
 for(let k=W;k<depth.length-W;k++){
   const z=depth[k]
   if(z===-1000)continue
   const i=k*4
   if(wire){
     const cliff=z-Math.min(depth[k-1],depth[k+1],depth[k-W],depth[k+W])
     const shade=cliff>7?63:pixels[k]
     const reveal=ink ? .46*smooth((shade-110)/110) : 0
     const backing=reveal*.85
     const alpha=1-reveal+backing
     for(let c=0;c<3;c++)image.data[i+c]=shade*(1-reveal+backing*(ink?.[c]??0)/255)/alpha
     image.data[i+3]=255*alpha
     continue
   }
   const cliff=z-Math.min(depth[k-D]??-1000,depth[k+D]??-1000,depth[k-W*D]??-1000,depth[k+W*D]??-1000)
   const value=cliff>18 ? .23 : pixels[k]/255
   for(let c=0;c<3;c++)image.data[i+c]=ink[c]*value
   image.data[i+3]=255
 }
 ctx.putImageData(image,0,0)
 return canvas.toDataURL('image/png')
}
const cache=new Map()
export function portrait(index=0,control,number=(index>>>0)%8+1,skin='bright',agent=false){
 const wire=skin==='wireframe'
 const ink=wire&&!agent?null:mix(1<<(number-1)).rgb
 const id=(index>>>0)%8
 const key=[wire,id,ink?number:0].join('/')
 if(!control&&cache.has(key))return cache.get(key)
 const data=project(bust(id,control,skin),ink,wire)
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 210 232" aria-hidden="true"><image width="210" height="232" href="${data}"/></svg>`
 if(!control)cache.set(key,svg)
 return svg
}
// One side of the simplified rig. XYZ and three displacement vectors
// per vertex, then triangle indices. All values use signed delta varints.
const VCOUNT=233, FCOUNT=397
const packed='AIADsCcAMQIA6wGjAgDTAYUDAKIrvAEAGA4AK6wBAAeeAQD7dKgKAEFNAEEWAKIBxQIAsRGMBAAZgwEAeQ0AE0EAnRLTBwBYHgAwHgBBIwDeBM0GABcSABFbAJIBmgEAtxCLBABIJgBXjgEASyUA7CzfAQAUCwBCBQA7BgCjPosYACcYAKUCIQA3HgCiXrMoAEYAAMADYQB+0AEAiWGpCQBdOwCXBhYAhQJtALpdzRUAYB4A0gVXAPYBpgEA8XCVHQCrASIAtwTQAQATdgDKY5ACAKwBOwCuBIsCAKIBfQCVUM8PAIkBIQBXCQByLACWOpsBAH4OAEwdAKsBEADfL9iMAQBtJABh1gIAPPECANUoj0QAmwF+AK0DugIALDIAlxGfGQAlYgBO8QIAGpIBAOVG7RUAuAE0APcEfwDkA4QBAMCcAb98AKwCCACiC60HANEEhAMA3yceABUeAA4SAJYBGQC6sALkNABJCQDkAf4GALMD8gEAjgSAMAA1UACLAcACAAr7AQD5BPglACNHAEEnABAZAJsyqE4ATz8AlQEVAGQYAMXdA6EjAHv/AgCHDosDANQItQQAlFi9NwCQAfoCAKIDLACHAjIAjTOEIwBzyQEAIVcAwAEVANKZAs5rAC98APwH4AIAgwlOAKNigxwAfq8BABliAJYCwQEAjxXlEABwIQAjRQB2igEAtLUC+doBAIAB0AIAtgeHAwD3At4GAGHatQEAvwEJAMcDsgQA1AGBA9Y404sBgigbbYkBSiyhAUEGd7kE1QwFBkQjHBAeHh4fgRLSCicUCBoRDxYuADK0Gp8SwQcGARwENIcBWxQqkSiECJAHBQIVHRkSTmlPgAS6D8AEAgEABQQeEipT5ALVONwEAwAtJXFN3QEtJYwXmkzeAQsHIm4MLH5vUagZy0GLFh5HLzFYaTHyAdABmwLKQYoFNwg0TACeAS3FARr7MYoSwhYsOBJhnQEzuAFnywHbAu1mlgsRASUHdQNhNmP0BJEGnREKIjEdOCcxTqwByAipJsEHKBcHYMUBGUgsxwGfFq4P1ho5cWNFAxoyBKUC3AfjHLcLILIBPAAwGilYMtANxiyLEBwaAQkKHmZ1wgF7zTSdCg8NRxZPZycQE7ASlh25DjhTMCwATgAXPIUpsyiODEUmNk2rARYAE4EBjB64UZsRIEIWCJYDMx1uoAGXGcoLiAQVBAQrIggQCQeUKuEalyQsLSVunQFBDhk4tgHjEccCBTMAGmkLJBMI1QyiJuQFDWQKReIBDDM0ALMg2A38ARkKBD0aAAcFA+gUxV3TCA5FLVTVBCgmwQEJ3BeiOMEcFDYEPpgDbQakATyJDMASpAMHDAIvOgMTAwCCAo08/wMAGRAMpwEJEDAHgx3kSfgFFSYLScoBChM1DsAUxWKFEwZZETqlAQwEZgCwCow0sRISOhUmWFEQHSrTCOoVhgcFEgodGggPaB+9Bt8o1QkHHQ0RMwMEVR6JC7wu/A0DKhgRLBoHJCGbBYNL5Q4BfTkPSxUEIBSwEuwwzwQMaB4sTCMESxidEsYI0AEPBAQnCAYDCwCmNpEzpBURJnJu2wG5ArcBFm/dBMsv6xY0IyDAApUBiAJE/gGuAeQQxTKtFHyqAYYC+gN0rwEPxAJBtyvOPIBEcZEDvwG5BjTgAnSlBLEBlQOPIMERJxQXPt8BlgExkgK8AaQn/k+tM1fqARDoAdICiQZp0wEqwQKJJ5MMWCqIATZ1FgSiASiCCPsijQ4odm6yAzgIMpoBFLAJ8xHTBwNYQMYBugEALpwBFekbylGLBDe7AU3zBitJVcUChAGCBvUl3QYqVkDqATFFFCBf7Q7sKOEFFUUd8QJ4DBNLdsACwxW1AhcqIGZOHQwaUYALhzj/GAOKAkSMAdUCaVrEAiCfH8wnlAcM2wFdxQLkAhkPoQIY7EmuvwGCTS2RAuEBatwC3gQhD2aBLspk40Io1gE8MM4BTEbVA5wC7iHFyAHOaSLPASsh2wInKoYEnwOABvIw+zTHAQ0PND5bCyKiAdEK1IkBJKYBqAEmW3j6AVnrA2z7HsAhpwoACiQEJjo8VUraEfGMApReCC2xAR3DBc0CuQGiAsUEuAu0HP0NBwkPDIwCmgFUnAGoAes/n0jeHAjXAS8gpQTSA05lyQOkJ+VNwUFUkAHoAuwDkwHBAi+CBLQCohjk0QGdQV2EAb8CpQPuCNUDEtMClAK/EroCgSMAOCLBAfYBqwEwf3DcIKJQxi0QIT6WAcUB2AKlAZUBqAHfH6op8zMNLDpxEnKmAakBQm/aM4ZtAHMoGrsB4AIJNbsB5QOhAu4gACUFDU9YAh1vgBSHEdEiACYLCkqVAQkKZMQM3xs1AAIbGwNPKVQJ2zeEF7RkBFciMvUB3AJ6OzWUJesDmy0DIA8jXMEBVRR1vAzNGLMOEA4PbWYDDzhw5AW3FP0ICgwrKBFfEEIsxTX4SPQhGSlSSjOeAihZed0VghLzbwB0HgOMAqsCEF+8As8Di9oC0FcErQKzAUK7B9gBGewC7wW4CeTXAqUCA9YBqAFl7AUoENkC9gOjC7etApuIAQ+YAYIBLEWFCTOYAzv8D5KxAuxkEHN9FZIBnAgwmwOsAbYdgacB9mwZa3tMcRlHugLRAq8dtwu6CR4AUyMWngFaIwlUwBmCAgMLMgM5GgIjNuQO6R75CAMKIQhQJxlEI4kC/CifAwYHMAtHSB11UuUTmSiBAwEOIwxUS0KEAUGpCewNOwACDgoVGhQrKLweixG3CQAIDRUwC0dKA7UErCq7BgAEIAhFQgpzaqUF7SWZBAAEGwBQNQCAAUGxCvwhtAQABRoKSywodTiqGpEThQgADg0RQh1LXA3fHfAB9AEAAwAMBwRMDQGWsAKTwQLtd8sE/AOzAdIGyQNq/QWWBskBz2bpOpBZ6ALBAsUCuAG/BIcE/gFmyQGpE5UcrhHeAWExwwLNAaUBND4j7wvFIPwSCQcVBCMDGlApllXogAHPTqMDogGeAi/+A+AC5QGVAqgB+hfwDZMscaABOtwB7gF6MRN01XSfSsRkvAPfA/EBMesFiwGcApYB8QG1EOcywCJUAYsBjwG3A70BOHBHmk+KhgGbX7cEmgHCA8EB1Ahi3wGpAswByBP0C5cmAKQCNTNuXCkTYPVs+zyiUc4D5QRakAGjBg2KApgB2QGnFek06Cl8hgHJAnytBtQBTGpBqCqIZYdRzwKAAa4EkALUC68C3wHBAWqaK9YaiyqVAYYC4wHrAogCIw1V2gGhVLEwqkD0AfsCtgEVzQW+AagBdI0C2yO/ceZU5gGxAekF7QHHCHuWAfQBaYAztJIB135X0gS8B4oF7gv5AZsBlQLqAdFFixbILzebBOUB3QOhA7QCnAEUS+TxAZVzpxK/AcAKlQIRsAJthQS4AUibQ7UQyQmUA/8C4gLsA4cCQZgBLhD2ZpEfzgWfAowCQYsDkAKvAeEBQg+fKtxnuwKFAqcC/wPKASTwBDzHARC7Tdkr+h6qAq0BJpYC3wHjAsoBTEOdHKMmxAxSvwEmiwGvAQ5IYCOpBpkRxAgWOwkRQlgUJhuEWLYJ4zcu0gWWBFMn+QS7AUOIAcsbugGJE+QCswKuAa8BHnEuFijXGLAC+wUEI3aMA78B/gIuChCdCIsJ9wRJGXRtjQLCAgoUBppTmoEBmgurBsEB8QaVAeAG8gLTAf0BFZU4nCzTASfHAXClAzj7AnxzBdHmAeoLiiOCBbcC9gKDAeEERaAEJVOIjQGYFclvFOgF8gGiA4AJ9QH3ASSSAsQCwQf4Iy2TAZkCdfsBfDsKW5krnhDVGvQBwAHCApADygOjAtICG1bDC+AGyRxdB8oBuwOzAusBNQ8exRf6DtoMBLMBuQG8AZUBbUItLawG5QqkI1R5WcIDdK4DKQo/4S+rSoRogQKLBc8C/QetCMICQaIB6wHOKN49xU/6AdIEwALIBuwG9QEGjQGeAcQOtx72EmNJMKUBzwER3wEjfYAPvA+BFS66AXMZ4AIEMhZm2TmVkwGOjAG3AdUEwQapBfMPzgKkAeYCgwL+AeA9oScLjwHUAyeYAzYNcz6GkQH6U+WgAeUBoAfAA84C1AyRA8ECwwGQA7wLgwLIKukB4wHXAr4BB3QnEVvkIq8OmRmEAcwBWmF7mgFfJD70JpkUkBMKkwFr6gI+xAJXOjGMDucTmR4NdOwBOaYBqQEHNjKYDOkClBpDSXdgkwGeAgsKPfNvhYcBlUWUBKQCmAR9ywqDDfQBtAGKAcx4vnLOKM8ErwGfAjXYDKILjwKFAVnbTul5jATgBKEBngPBAe8F2wp8iAI88ASiBIIvpgFspwGgAe0B1AE4N48Bww+QAZ0YOwBGXFu4AQoeRN0KtwObG7cBAh4EpwNFGgAyqgKOHMh6P1ynBtwBngSGCApdiwKMItQOxwLTAcwBTSswU0UvAKWDAYkhtGLQAasK8QOtBccGgwK6AnbjAfNI3rgBzXt25gPiB+QCwAeEAXaZA+wB5QyGea5KR0uZA/0EmAKzAS2lBf0BykmFlQGhPfkCTMQCyAf9AsADafYFsgGKZuEq9hQEQv0De6IBxQHbAUIa3hnfGI4BHowCxwGOATPGATEsEJQTnxjBBROsAlowpwERIzAQrh3DKtkIjgH+AtQB+QES+QIrRhSyJucwzwiEAR3aAg1GswJRdA7biQLcywP4V0aXCPkBiQbEB54F9ATvCNQClyifS8AdKx1POOMDNVJp1wS6CssOkQscD5QBChlJYwQ+giWqNfEdDUQbQbgCSxJG1gLIBfIS5wsYEBYwVAdCMELBSqFznjU9J3kviwS0ATUIpwOUNtDjAY0iQA7aAYwBjAN8dOsBzgSFH+oOlhQBFRRBBCgyWiCjEYgEvAQCBQYNABAGCQecQaVXoSUvOmluzAHRAYcBhAEN3RXlU4ObARw8WjehBOMDDuQBX/sUW70WEFAy9QHSAe0CBA0K0RGLU+rNAQOrAfsBXOsBsgaLAZcBxwOIIr4fixciYy4iCa8BAZUBIp8R2oYB9QoZeF4gpgTKA5ABfNQDvSC9TtY3ECR7PbcDmQGOAaEBgQS6T9KpAe3LAQ983gFUpgalA98BM4AGlzK0JfkZABYmNCsodkF+oiyZf/ECAA6DAbMBL+UBKaACqwGwDo0KjiYCAAfCAasBA0U+R6sI6ziqIlX5AVgRpwE+btwBUdgbrED0CwZEtwEOapIBGUtmcakdjxZhKSVCHQ00FCa3CIEwoCPGAXnoAUE9QR04sQGCCdQbxR61AWCvAR4oLCwZsAGPDpcJpCOYAQWeAVsRAzsezwHzK6SuAaBJCEg8BDX+BAztAwmyPNmeAatkgQE/xwE+TPEEFN4DngHHD/wL+A8+EFIvEhUVBUH5BYERkwghFwEMFQMoCCT8EbYksQQBNI8BOiY+Ch8s9wylF5YYUhu4AXEZLzUekQHiAvgb8QMRLDcWKAgjHT6ZAgHHFUsbBU4EETIJIsIBlwfrBhcAEwoLBycAGOsFmRKWL3A+ZFMNHjQzqQGNA+Es9xYKrQESBD0lFDBWADogWVJPAVoNSVbAApEDBFZXGEJZWgNTVKwC/QJSCFNcXwRkB1kDaGNkCmtqCV1qCnN0bwFwCWEBcG1ydQYc1gLxAvICrwI/ngHgAfsCvAEfmQEQigKZAroBuwEEvAG5AQS4AQetARKaAasBtgG3AQTmAsMBmwEDpAKfApYCDYcCoAIJkwI1Vh0C1ALTAhv+At8CE7IBmwGSAQiXAQIEBQSkAacBCgUDqAEEqwHEArECDwGkAaEBAgQDAaQBnwEGBAkKtAK7Ag4JAU1MAgEDBgRRUAkGBAUDCgoCC7oCtQIBAwkOxAK9AgEDDRKyAhLDAr4CAr8CwALDAgZVUAhVWAJTnAPHAlEDWFsCWgNXXqgCqwIEsAIFpwIFyALBAsICuQIFAgoLBF1cCQYEAwwHAQcMWQNeAxINDmdcAgYHBAsIugK3AgIDCAMCCQgEBgcBCgcMFw4CCgljBGABBQwCCgsKEQoBBQgECgsLEgUFERgECQYGBAdpBGYDBw5pA24DCgUGBAcCCAcBCQ4DCgUGAQFvdgUDCRAEcXIJBAYDAgIBBwwGAgciCisqvgHnASwBKegB4QEDBigtCgsECgEHDAEJLLYB4QG6AQOzAeIBuQElBQEKCQwBAgYFCQIIAgYFAqgBpwELtgGnAQIEBYwCkwIKAQUKAjo79AEUhwL2AQHxAQEDBgICAQEDBp4BAZkBNjkGmAICmQKaAgKZAvYB3QEVmgKPAgmcAhn/AQ7qAfcB+AEekwICEhEH+AHvASQIK+4B9QEKAuQB4wHSAQHNAZ0BAp4BKwEuJ6YBfX44swEN+gHrAQLmAecB7AET1QHWAQLVAQLeAd8BCiEaAeQB3wECAgMEFxQWEwAIBQIZGAIJ4AHVAQEGAwYCBwgpJJEBD6QBB+4B5QECBQYBvgG7AbwBBr8BwAE08wHuAZcCLAfoAd8BBrEBrgGxAQKwAcwB6QKgAbkBdEZHKCBFAUoVGgMFDRa7AYABPDWDAbwBtQGyAQQZES6jAawBBwKjAaQBAQYDCKkBpAGjAawBBQUOBwQHBgMQCw4VCgKrAawBAQgFCA8KBAsKBwwDBKgBqwGsAbMBCgcDDAYLCg20AaUBBw0WAwMIAgUGAwcMAaYBowGkAacBBmIDWwIqK3wBdwEKBwIqKQEKBXQCczIBL1RLBQIJCHBrAQEKBQQHBCwhB0oBRQMMBwIJCghWXV5lCgIGBwQLCgEHCkAXJQUBCANiWwc+MyIQMVphCioKM1gpKwQCBV4CXUo5CxACEVQCVVZbCFQBTwEpLAIICUJDBAEpLlIBTQFAPQI2NQENEgE6NzYBMzhBDDkKMjMiEjEIKisHNCkIJIkCAogCpQFznAICGBchBSgBBAACAgMODwQBAwijAQWqAZ0BBaQBAgUGAacBqgEEBAUpVCkqNxAoJQACAwImUzANBggBLzQCowKkAj8GOjkGNAE9QgICAwQEBT8HSAEXHElMAFMJXgIDBAEEAAQFBAgCBQICADUCNAE1PAIODUsOPgFJTBABCSe5AeYBWTAqVwVgcwhsbwl8eypSUyF4U0QSXVwCDz9SWwNiwwIGvgIGAgW5AgyuAq0CBKoCqQJVggO3ArYCAgGnAqoCArkCuAIGDhEFswK6AgEWExTjAdIB0QGQAj0KEQy9AsQCBb0B5gElAr8CwALlAi+WAwHBAcYBvwEBwgEJPjHVAQHaAfUBf/gC3wG6ASYlKAEN0wLiAgIVFie9AeoBmwMEmAOXA2C6Au8BGtYB7QEB8gHLASPyAQLpAeoBAeMB6AGdAgqUAosCBIgC+QH+AQMgvQKgAgIYGRoBFQESDxwfBgSFAoQCAwoFARoVAwICAQYDBAQHDAgR7QEO4AHnAcIBJiUBKgICAwYDAgEGAREOBAUJEhMWAQsIBAUNFgYHBAEVGoMCF5wCHeUBhAIX/QGYApkChgIUBe0B9gGbAiG+AhsE'
const bright={VCOUNT,FCOUNT,packed}
