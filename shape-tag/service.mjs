import {create,add,view,change,tick,check,Fault,text} from './engine.mjs'
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ'
const newCode=()=>[...crypto.getRandomValues(new Uint8Array(3))].map(n=>alphabet[n%alphabet.length]).join('')
const reply=(obj,status=200)=>Response.json(obj,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})
const allowedMail=['hello','ice','media','answer','offer','retry']
export const alphabetPattern=/^[A-Z]{3}$/
function iceConfig(value){
  if(value)try{const config=JSON.parse(value);if(Array.isArray(config))return config}catch{}
  return [{urls:'stun:stun.l.google.com:19302'}]
}
async function run(b,db,ice,runtime){
  const visible=view
  const {op,token}=b
  const guest=op==='join',now=Date.now()
  if(op==='create'||op==='demo'){
    await db.trim()
    for(let retry=0;retry<4;retry++){
      const code=newCode(),{r,p}=create(code,b.name,op==='demo',now)
      if(await db.put(code,r,null))return {state:visible(r,p,now),token:p.token,ice:iceConfig(ice)}
    }
    throw new Fault('Too many new rooms. Try again.',503)
  }
  const code=text(b.code,16).toUpperCase().replace(/[ -]/g,'')
  check(alphabetPattern.test(code),'Enter the three letters of your invitation.')
  for(let retry=0;retry<12;retry++){
    const old=await db.get(code)
    check(old&&!old.room.closed,'No open room with that code.',404)
    const {room:r,version}=old
    if(guest){
      const p=add(r,b.name,now)
      if(await db.put(code,r,version))return {state:visible(r,p,now),token:p.token,ice:iceConfig(ice)}
      continue
    }
    const p=token&&r.players.find(q=>!q.gone&&!q.bot&&q.token===token)
    check(p,'Your seat is no longer active.',401)
    if(op==='send'){
      check(Array.isArray(b.messages)&&b.messages.length>0&&b.messages.length<=24)
      for(const m of b.messages){
        check(allowedMail.includes(m?.data?.kind)&&JSON.stringify(m.data).length<=30000,'Invalid connection message.')
        if(!r.players.some(q=>!q.bot&&q.id===m.to&&!q.gone&&q!==p))continue
        await db.mail(code,p.id,m.to,m.data)
      }
      return {sent:true}
    }
    const poll=op==='sync'||op==='resume'
    let dirty=now-p.seen>11000
    if(dirty)p.seen=now
    if(poll){dirty=tick(r,now)||dirty}
    else{change(r,p,b,now);dirty=true}
    if(dirty&&!(await db.put(code,r,version)))continue
    if(op==='leave')return {left:true}
    if(poll&&Math.random()<.003)await db.trim()
    const out={state:visible(r,p,now)}
    if(op==='resume')out.ice=iceConfig(ice)
    if(poll&&r.players.some(q=>!q.bot&&q!==p&&!q.gone)){
      out.messages=await db.read(code,p.id,Number.isSafeInteger(b.after)?b.after:0)
    }
    return out
  }
  throw new Fault('The room is busy. Try again.',409)
}
export async function handle(req,db,ice='',runtime=null){
  try{
    check(req.method==='POST'&&/^application\/json\b/i.test(req.headers.get('content-type')||''),'JSON required.',415)
    check(!['cross-site','same-site'].includes(req.headers.get('sec-fetch-site')),'Open Shape Tag directly.',403)
    check(Number(req.headers.get('content-length')||0)<160000,'Request too large.',413)
    const raw=await req.text()
    check(raw.length<160000,'Request too large.',413)
    let b
    try{b=JSON.parse(raw)}catch{}
    check(b&&typeof b.op==='string','Invalid input.')
    return reply(await run(b,db,ice,runtime))
  }catch(e){
    if(e instanceof Fault)return reply({error:e.message},e.status)
    console.error('Room error',e.name,e.message?.slice(0,150))
    return reply({error:'The room could not process that. Please retry.'},500)
  }
}
