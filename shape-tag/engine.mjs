import * as snap from './snap.mjs'

export class Fault extends Error {
 constructor(message,status=400){super(message);this.status=status}
}
export const check=(ok,message='That turn has ended.',status=400)=>{if(!ok)throw new Fault(message,status)}
export const text=(s,n=160)=>String(s??'').replace(/[<>\p{Cc}\p{Cf}]/gu,' ').replace(/\s+/g,' ').trim().slice(0,n)
const key=bytes=>Array.from(crypto.getRandomValues(new Uint8Array(bytes)),b=>b.toString(16).padStart(2,'0')).join('')
function seat(r,raw,bot,now){
 check(r.players.length<8,'Room full.')
 const name=text(raw,20)
 check(name&&!r.players.some(p=>p.name.toLowerCase()===name.toLowerCase()),'Choose a different name.')
 const p={id:key(6),name,token:key(18),bot,score:0,seen:now}
 r.players.push(p)
 return p
}
function lineup(r,now){
 const hands=r.take?.hands
 snap.begin(r,now)
 r.take.hands=!!hands
}
export function create(code,name,demo,now){
 const r={players:[],code,demo,round:0,chat:[]}
 const p=seat(r,name,false,now)
 r.host=p.id
 if(demo)seat(r,'Partner',true,now)
 lineup(r,now)
 return {p,r}
}
export function add(r,name,now){
 check(!r.demo&&r.phase==='lineup','Wait for the host to return to warm-up.')
 const p=seat(r,name,false,now)
 lineup(r,now)
 return p
}
export function change(r,p,b,now){
 const host=()=>check(r.host===p.id,'Only the host can do that.',403)
 if(b.op==='say'){
   const line=text(b.line)
   if(line)r.chat=[...r.chat.slice(-23),{name:p.name,line}]
   return
 }
 if(b.op==='leave'||b.op==='remove'){
   if(b.op==='remove')host()
   const id=b.op==='leave'?p.id:b.id
   check(b.op==='leave'||!r.demo&&r.players.some(q=>q.id===id&&q.bot))
   if(id===r.host){r.closed=true;return}
   r.players=r.players.filter(q=>q.id!==id)
   lineup(r,now);return
 }
 if(b.op==='bot'){
   host();check(!r.demo&&r.phase==='lineup')
   let n=1
   while(r.players.some(p=>p.name==='AI '+n))n++
   seat(r,'AI '+n,true,now)
   lineup(r,now);return
 }
 if(b.op==='reset'){host();lineup(r,now);return}
 if(b.op==='pause'){
   host();check(r.phase==='posing')
   if(r.paused){r.since+=now-r.paused;r.paused=false}else r.paused=now
   return
 }
 check(b.turn===r.current&&!r.paused)
 if(b.op==='cut'){
   host()
   if(!r.take.finished&&!b.input){
     check(['random','rush','tag'].includes(b.mode),'Choose a mode.')
     check(r.players.length>1,'Invite someone or add an AI first.')
   }
 }else check(b.op==='submit')
 try{snap.command(r,p,b,now)}catch(e){throw new Fault(e.message)}
}
export const tick=(r,now)=>!r.paused&&snap.tick(r,now)
export function view(r,p,now){
 return {code:r.code,demo:r.demo,me:p.id,host:r.host,turn:r.current,paused:!!r.paused,
   phase:r.phase,chat:r.chat,players:r.players.map(({id,name,bot,score})=>({id,name,bot,score})),
   show:snap.view(r,p,now)}
}
