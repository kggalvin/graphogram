// GitHub Pages edition. One game lives in the host tab. Brokers only introduce
// browsers. Room requests and media signalling travel over ordered data channels.
import {handle,alphabetPattern} from './service.mjs'
import {memoryStore} from './storage.mjs'

const label='shape-tag-v1'
const allowed=new Set(['join','resume','sync','send','leave','say','submit'])
const problem=(status,message)=>Object.assign(new Error(message),{status})
const expired=()=>problem(401,'This seat expired. Join again from the invitation.')
const missing=()=>problem(404,'The host is unavailable. Check the code and ask them to keep the original tab open.')
const lost=()=>problem(503,'Could not reach the host. Check your connection and try again.')
const status=(state,message='')=>window.dispatchEvent(new CustomEvent('shape-network',{detail:{state,message}}))
let current=null

// The broker gets a rendezvous identifier, never a seat credential.
async function address(code){
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(label+'-'+code))
  return 'shapetag-'+Array.from(new Uint8Array(hash,0,16),b=>b.toString(16).padStart(2,'0')).join('')
}

async function makePeer(s,id){
  if(current!==s)throw expired()
  // Don't hold a join open indefinitely if loading the optional PeerJS chunk stalls.
  let timer
  const timeout=new Promise((_,reject)=>{
    s.cancelLoad=()=>reject(expired())
    timer=setTimeout(()=>reject(lost()),6500)
  })
  try{
    const {Peer}=await Promise.race([import('../peer.js'),timeout])
    if(current!==s)throw expired()
    const options={secure:true,debug:0,config:{iceServers:[{urls:'stun:stun.l.google.com:19302'}]}}
    return id?new Peer(id,options):new Peer(options)
  }catch(err){throw err.status?err:lost()}
  finally{clearTimeout(timer);s.cancelLoad=null}
}

// Adapt the same request handler the standalone server uses. No HTTP request
// leaves this page and no model service or service credentials are configured.
async function local(s,body){
  const req=new Request(location.href,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  const response=await handle(req,s.db)
  const answer=await response.json()
  if(!response.ok)throw problem(response.status,answer.error||'Please try again.')
  return answer
}

function send(conn,packet){
  if(!conn.open)throw lost()
  conn.send(JSON.stringify(packet))
}

function receive(s,conn){
  if(s!==current||conn.label!==label||conn.serialization!=='binary'||s.links.size>=12){
    conn.close()
    return
  }
  s.links.add(conn)
  let bound='',last=0,queued=0,chain=Promise.resolve(),quota=0,bytes=0,reset=Date.now()
  const timeout=setTimeout(()=>{if(!bound)conn.close()},18000)
  function remove(){
    clearTimeout(timeout)
    s.links.delete(conn)
    if(bound&&s.seats.get(bound)===conn)s.seats.delete(bound)
  }
  conn.on('close',remove)
  conn.on('error',()=>{remove();conn.close()})
  async function process(raw){
    if(!conn.open||s!==current)return
    const {id,body}=JSON.parse(raw)
    if(!Number.isSafeInteger(id)||id<=last){conn.close();return}
    last=id
    try{
      const op=body?.op
      if(!allowed.has(op)||body.code!==s.code||body.token===s.owner)throw problem(403,'That action is unavailable.')
      if(bound){
        if(s.seats.get(bound)!==conn||body.token!==bound||op==='join'||op==='resume')throw expired()
      }else if(op!=='join'&&!(op==='resume'&&typeof body.token==='string'))throw expired()
      const result=await local(s,body)
      if(!bound){
        if(!result.state||result.state.me===result.state.host)throw expired()
        bound=op==='join'?result.token:body.token
        clearTimeout(timeout)
        const old=s.seats.get(bound)
        if(old&&old!==conn){
          if(old.open)send(old,{closed:'Your seat was reopened in another tab.'})
          old.close()
        }
        s.seats.set(bound,conn)
      }
      send(conn,{id,result})
    }catch(err){
      send(conn,{id,status:err.status||500,error:err.status?err.message:'The host could not process that request.'})
    }
  }
  conn.on('data',raw=>{
    const now=Date.now()
    if(now-reset>=10000){reset=now;quota=0;bytes=0}
    if(typeof raw!=='string'||raw.length>=160000||++quota>120||(bytes+=raw.length)>1200000||++queued>12){
      conn.close()
      return
    }
    chain=chain.then(()=>process(raw)).catch(()=>conn.close()).finally(()=>queued--)
  })
}

// Reserve the short code before displaying it. Offline hosts can still play with stand-ins.
// Reconnecting a disconnected broker preserves existing peer-to-peer calls.
async function advertise(s,settle=()=>{}){
  status('pending','Connecting invitations. You can play with stand-ins now.')
  const offline=()=>{
    if(s!==current)return
    clearTimeout(s.wait)
    settle('offline')
    status('offline','Remote invitations are offline. You can still play with stand-ins.')
    clearTimeout(s.again)
    s.again=setTimeout(()=>{
      if(s!==current)return
      if(!s.peer||s.peer.destroyed)advertise(s)
      else if(s.peer.disconnected){try{s.peer.reconnect()}catch{offline()}}
    },8000)
  }
  s.wait=setTimeout(offline,10000)
  try{
    const peer=await makePeer(s,await address(s.code))
    if(s!==current){peer.destroy();return}
    s.peer=peer
    peer.on('connection',conn=>receive(s,conn))
    peer.on('call',call=>call.close())
    peer.on('open',()=>{
      if(s!==current)return
      clearTimeout(s.wait);clearTimeout(s.again)
      settle('ready')
      status('open','Remote invitations ready. Keep this tab open.')
    })
    peer.on('error',err=>{
      if(s!==current)return
      if(err.type==='unavailable-id'){
        clearTimeout(s.wait);clearTimeout(s.again)
        settle('taken')
        status('offline','This invitation code is unavailable. Start a new room or play with stand-ins.')
      }else if(!peer.open)offline()
    })
    peer.on('disconnected',offline)
    peer.on('close',offline)
  }catch{offline()}
}

function failRequests(s,err){
  for(const q of s.pending.values()){
    clearTimeout(q.timer)
    q.reject(err)
  }
  s.pending.clear()
}

function request(s,body){
  return new Promise((resolve,reject)=>{
    if(current!==s||s.ended)return reject(s.ended||expired())
    if(!s.conn?.open)return reject(lost())
    const id=++s.next
    const timer=setTimeout(()=>{
      s.pending.delete(id)
      reject(lost())
      s.abort?.(lost())
    },10000)
    s.pending.set(id,{resolve,reject,timer})
    try{send(s.conn,{id,body})}
    catch(err){clearTimeout(timer);s.pending.delete(id);reject(err)}
  })
}

async function openLane(s){
  if(!window.RTCPeerConnection||!crypto.subtle)throw problem(503,'Open the HTTPS invitation in a WebRTC browser.')
  const destination=await address(s.code)
  const peer=await makePeer(s)
  if(s!==current){peer.destroy();throw expired()}
  s.peer=peer
  return new Promise((resolve,reject)=>{
    let opened=false
    const timer=setTimeout(()=>fail(lost()),15000)
    function fail(err){
      if(s.peer!==peer)return
      clearTimeout(timer)
      s.peer=null
      s.conn=null
      failRequests(s,err)
      if(!opened)reject(err)
      if(!peer.destroyed)peer.destroy()
    }
    s.abort=fail
    peer.on('error',err=>{
      if(!opened)fail(err.type==='peer-unavailable'?missing():lost())
    })
    peer.on('close',()=>fail(lost()))
    peer.on('connection',conn=>conn.close())
    peer.on('call',call=>call.close())
    peer.on('open',()=>{
      if(s.peer!==peer||opened)return
      const conn=peer.connect(destination,{label,serialization:'binary',reliable:true})
      if(!conn){fail(lost());return}
      conn.on('error',()=>fail(lost()))
      conn.on('close',()=>fail(lost()))
      conn.on('open',()=>{
        if(s.peer!==peer)return
        clearTimeout(timer)
        opened=true;s.conn=conn
        resolve()
      })
      conn.on('data',raw=>{
        if(s.peer!==peer||typeof raw!=='string')return
        let answer
        try{answer=JSON.parse(raw)}catch{return}
        if(answer?.closed){
          s.ended=problem(401,String(answer.closed))
          fail(s.ended)
          return
        }
        const q=s.pending.get(answer?.id)
        if(!q)return
        s.pending.delete(answer.id)
        clearTimeout(q.timer)
        if(answer.error)q.reject(problem(answer.status,answer.error))
        else q.resolve(answer.result)
      })
    })
  })
}

async function reconnect(s){
  try{
    await openLane(s)
    // Authenticate before forwarding queued calls on a replacement channel.
    await request(s,{code:s.code,op:'resume',token:s.token})
  }catch(err){
    s.abort?.(err)
    throw err
  }
}

export function disconnect(){
  const s=current
  if(!s)return
  current=null
  clearTimeout(s.again);clearTimeout(s.wait)
  s.cancelLoad?.()
  s.cancelReservation?.()
  if(s.db){
    for(const conn of s.links){
      if(conn.open)try{send(conn,{closed:'The host closed this room.'})}catch{}
    }
    s.peer?.destroy()
  }else{
    s.abort?.(expired())
    failRequests(s,expired())
  }
  status('closed')
}

export async function call(body){
  const {op}=body
  if(op==='create'||op==='demo'){
    for(let attempt=0;attempt<8;attempt++){
      disconnect()
      const s={db:memoryStore(),links:new Set(),seats:new Map()}
      const result=await local(s,body)
      s.code=result.state.code;s.owner=result.token
      current=s
      if(op==='demo')return result
      const reservation=await new Promise(resolve=>{
        s.cancelReservation=()=>resolve('closed')
        advertise(s,resolve)
      })
      s.cancelReservation=null
      if(current!==s)throw expired()
      if(reservation!=='taken')return result
    }
    disconnect()
    throw problem(503,'No free invitation code. Try again.')
  }
  if(op==='join'||op==='resume'){
    if(op==='resume'&&body.host)throw problem(401,'Reloading the host tab ended the room. Start a new game.')
    const code=String(body.code||'').toUpperCase().replace(/[ -]/g,'')
    if(!alphabetPattern.test(code))throw problem(400,'Enter the three letters of your invitation.')
    disconnect()
    const s=current={code,pending:new Map(),next:0}
    try{
      await openLane(s)
      const result=await request(s,{...body,code})
      s.token=result.token||body.token
      return result
    }catch(err){
      if(current===s)disconnect()
      throw err
    }
  }
  const s=current
  if(!s||s.code!==body.code)throw expired()
  if(s.db)return local(s,body)
  if(s.ended)throw s.ended
  if(!s.conn?.open||s.reconnecting){
    s.reconnecting??=reconnect(s).finally(()=>{s.reconnecting=null})
    await s.reconnecting
  }
  return request(s,body)
}
