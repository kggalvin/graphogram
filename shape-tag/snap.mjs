// One shared schedule. No network transaction advances an individual beat.
export const beat=600, bars=8, beatsPerBar=6, lead=1800, period=beat*beatsPerBar
export const targets=['Keyhole','Pyramid','Diamond','Bell','Cross','Vase','Arch','Hourglass','Crown','Leaning left','Leaning right','Star']
export const shutter=i=>lead+i*period+3*beat
const roll=n=>crypto.getRandomValues(new Uint32Array(1))[0]%n
const seats=r=>r.players.filter(p=>!p.gone)
function deck(){
 const cards=targets.map((_,i)=>i)
 for(let i=cards.length-1;i>0;i--){
   const j=roll(i+1)
   ;[cards[i],cards[j]]=[cards[j],cards[i]]
 }
 return cards
}
export function overlap(foreground,target){
 let union=0,intersection=0
 for(let i=0;i<target.length;i++){
   if(target[i]||foreground[i])union++
   if(target[i]&&foreground[i])intersection++
 }
 return union?Math.round(100*intersection/union):0
}
// One bit per pixel. Only the current setter's mirrored silhouette travels
// with the game state, separate from normal WebRTC video.
export const side=64
export function pack(bits){
 if(bits.length!==side*side)return null
 let bytes='',count=0
 for(let i=0;i<bits.length;i+=8){
   let byte=0
   for(let j=0;j<8;j++)if(bits[i+j]){byte|=1<<j;count++}
   bytes+=String.fromCharCode(byte)
 }
 return count<64||count>bits.length*.95?null:btoa(bytes)
}
export function unpack(encoded){
 if(typeof encoded!=='string'||!/^[A-Za-z0-9+/]{683}=$/.test(encoded))return null
 const bytes=atob(encoded)
 const bits=Uint8Array.from({length:side*side},(_,i)=>bytes.charCodeAt(i>>3)>>(i%8)&1)
 return pack(bits)===encoded?bits:null
}
export function begin(r,now){
 r.round++;r.paused=false;r.since=now;r.phase='lineup'
 r.current='snap-'+r.round
 // One deck per room. Bar i means exactly the same outline to every seat.
 const players=seats(r),leaders=players.map(p=>p.id)
 const cards=deck().slice(0,bars),marks={},bots={}
 const solo=r.demo&&players.length===2&&players[1].bot
 for(const p of players){
   p.score=0;p.vote=null
   marks[p.id]=Array(bars).fill(null)
   if(p.bot)bots[p.id]=Array.from({length:bars},()=>({dx:roll(29)-14,dy:roll(21)-10,scale:.68+roll(39)/100}))
 }
 r.take={solo,cards,marks,bots,leaders,mode:'random',limit:bars,finished:false}
}
export function command(r,p,b,now){
 const t=r.take
 if(b.op==='cut'){
   if(t.finished){begin(r,now);r.take.hands=t.hands;return}
   if(r.phase!=='lineup')throw Error('The countdown is running.')
   if(b.mode==='rush')t.mode='rush'
   if(b.mode==='tag'){
     t.mode='tag';t.solo=false
     t.limit=t.leaders.length*(t.leaders.length<4?2:1)
   }
   if(b.input==='hands'||b.input==='body'){t.hands=b.input==='hands';return}
   r.phase='posing';r.since=now;r.current+='-play'
   return
 }
 const i=b.bar,id=b.bot||p.id
 if(b.bot&&(t.solo||p.id!==r.host||!t.bots[id]||!t.leaders.includes(id)))throw Error('Invalid stand-in.')
 if(b.op!=='submit'||r.phase!=='posing'||!Number.isInteger(i)||i<0||i>=t.limit)throw Error('Missed the shutter.')
 const tag=t.mode==='tag',setting=tag&&id===t.leaders[i%t.leaders.length]
 const age=now-r.since-shutter(tag?2*i+(setting?0:1):i)
 if(age< -180||age>(setting?1350:3000))throw Error('Missed the shutter.')
 if(setting){
   if(t.outlineBar===i)return
   if(!unpack(b.outline))throw Error('No clear silhouette.')
   t.outline=b.outline;t.outlineBar=i
   return
 }
 if(tag&&t.outlineBar!==i)throw Error('No pose captured.')
 // As in a parlor game we trust each browser to report its own score.
 if(!Number.isInteger(b.score)||b.score<0||b.score>100)throw Error('Invalid score.')
 if(t.marks[id][i]!==null)return
 t.marks[id][i]=b.score
 seats(r).find(q=>q.id===id).score+=b.score
}
export function tick(r,now){
 const t=r.take
 if(r.phase!=='posing')return false
 if(t.outline&&t.outlineBar<t.limit-1&&now-r.since>=lead+2*(t.outlineBar+1)*period){
   delete t.outline;delete t.outlineBar
   return true
 }
 if(now-r.since<shutter(t.limit*(t.mode==='tag'?2:1)-1)+3000)return false
 delete t.outline;delete t.outlineBar
 r.phase='results';t.finished=true;r.current+='-end';r.since=now
 return true
}
export function view(r,p,now){
 return {...r.take,elapsed:Math.max(0,(r.paused||now)-r.since)}
}
