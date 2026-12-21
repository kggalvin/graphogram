// One explicit playtest submission per data channel. The game room is never used.
// Both sides must be online. A "saved" reply means the host persisted the record.
const label='gamebrain-feedback-v1'
const streamLabel='gamebrain-events-v1'
const loadPeer=()=>import('../peer.js?v=995bac9b348a')
const options={secure:true,debug:0,config:{iceServers:[{urls:'stun:stun.l.google.com:19302'}]}}
const deadline=12000
const utf8=new TextEncoder()
const fits=s=>typeof s==='string'&&s.length<=8192&&utf8.encode(s).length<=8192
const isRecord=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')

export function newCode(){
  return hex(crypto.getRandomValues(new Uint8Array(16)))
}
export function validCode(code){
  return typeof code==='string'&&/^[0-9a-f]{32}$/.test(code)
}

async function prepare(code,load){
  if(!validCode(code))throw Error('Invalid playtest invitation.')
  // Keep raw invitation codes out of the signaling service's address space.
  const [{Peer},digest]=await Promise.all([load(),crypto.subtle.digest('SHA-256',utf8.encode(label+code))])
  return {Peer,address:label+'-'+hex(new Uint8Array(digest,0,16))}
}

export function startInbox(code,receive,status,load=loadPeer,events){
  let peer,stopped=false,ready=false
  const active=new Set(),recent=[]
  const timer=setTimeout(()=>stop('offline'),deadline)
  function stop(reason){
    if(stopped)return
    stopped=true
    clearTimeout(timer)
    for(const close of active)close()
    peer?.destroy()
    if(reason)status(reason)
  }
  function incoming(conn){
    const now=Date.now()
    while(recent.length&&recent[0]<=now-10000)recent.shift()
    const stream=events&&conn.label===streamLabel
    if(stopped||!ready||(!stream&&conn.label!==label)||conn.serialization!=='raw'||
      active.size>=12||recent.length>=36)return conn.close()
    recent.push(now)
    let used=false,session,burst=0,since=now
    let expiry=setTimeout(close,deadline)
    function close(){
      if(!active.delete(close))return
      clearTimeout(expiry)
      conn.close()
    }
    active.add(close)
    conn.on('close',close)
    conn.on('error',close)
    conn.on('data',raw=>{
      if(stopped||!active.has(close)||used||!fits(raw))return close()
      // Timeline connections are separate from the one-shot rating protocol.
      // Each must introduce a consenting participant before sending events.
      if(stream){
        try{
          if(Date.now()-since>=1000){since=Date.now();burst=0}
          if(++burst>30)return close()
          const message=JSON.parse(raw)
          if(!session){
            session=events(message)
            if(!session)return close()
            conn.send('ready')
          }else if(!session(message))return close()
          clearTimeout(expiry)
          expiry=setTimeout(close,6*60*60*1000)
        }catch{close()}
        return
      }
      used=true
      let saved=false
      try{
        const record=JSON.parse(raw)
        saved=isRecord(record)&&receive(record)===true
      }catch{} // Invalid JSON, schema or storage failure cannot be acknowledged.
      if(!active.has(close))return
      // The sender closes on receipt. The expiry also collects abandoned channels.
      try{conn.send(saved?'saved':'rejected')}catch{close()}
    })
  }

  status('opening')
  prepare(code,load).then(({Peer,address})=>{
    if(stopped)return
    peer=new Peer(address,options)
    peer.on('call',call=>call.close())
    peer.on('connection',incoming)
    peer.on('open',()=>{
      if(stopped)return
      clearTimeout(timer)
      ready=true
      status('ready')
    })
    peer.on('disconnected',()=>stop('offline'))
    peer.on('close',()=>stop('offline'))
    peer.on('error',error=>{
      // An individual failed negotiation should not shut down other senders.
      if(ready&&['peer-unavailable','webrtc'].includes(error.type))return
      stop(error.type==='unavailable-id'?'taken':'error')
    })
  }).catch(()=>stop('error'))
  return ()=>stop()
}

export function sendFeedback(code,record,load=loadPeer){
  return new Promise((resolve,reject)=>{
    const raw=JSON.stringify(record)
    if(!isRecord(record)||!fits(raw))return reject(Error('Invalid or oversized feedback.'))
    let peer,conn,done=false,sent=false
    const timer=setTimeout(fail,deadline)
    function finish(saved){
      if(done)return
      done=true
      clearTimeout(timer)
      conn?.close()
      peer?.destroy()
      if(saved)resolve()
      else reject(Error('The playtest inbox did not confirm receipt.'))
    }
    function fail(){finish(false)}
    prepare(code,load).then(({Peer,address})=>{
      if(done)return
      peer=new Peer('gamebrain-guest-'+newCode(),options)
      peer.on('call',call=>call.close())
      peer.on('connection',c=>c.close())
      peer.on('error',fail)
      peer.on('disconnected',fail)
      peer.on('close',fail)
      peer.on('open',()=>{
        if(done||conn)return
        try{
          conn=peer.connect(address,{label,serialization:'raw',reliable:true})
          conn.on('error',fail)
          conn.on('close',fail)
          conn.on('data',reply=>finish(sent&&reply==='saved'))
          conn.on('open',()=>{
            if(done||sent)return
            sent=true
            try{conn.send(raw)}catch{fail()}
          })
        }catch{fail()}
      })
    }).catch(fail)
  })
}

// Only connect after opt-in. A closed channel stops capture, including when
// the host ends the playtest. Do not queue or replay events from offline pages.
export function streamEvents(code,hello,ready,offline,load=loadPeer){
  let peer,conn,stopped=false,live=false
  const timer=setTimeout(fail,deadline)
  function close(){
    if(stopped)return
    stopped=true
    clearTimeout(timer)
    conn?.close()
    peer?.destroy()
  }
  function fail(){
    if(stopped)return
    close()
    offline()
  }
  function send(data){
    if(stopped)return
    try{
      const raw=JSON.stringify(data)
      if(!fits(raw))return
      conn.send(raw)
    }catch{fail()}
  }
  prepare(code,load).then(({Peer,address})=>{
    if(stopped)return
    peer=new Peer('gamebrain-guest-'+newCode(),options)
    peer.on('call',call=>call.close())
    peer.on('connection',c=>c.close())
    for(const event of ['error','disconnected','close'])peer.on(event,fail)
    peer.on('open',()=>{
      if(stopped||conn)return
      try{
        conn=peer.connect(address,{label:streamLabel,serialization:'raw',reliable:true})
        conn.on('error',fail)
        conn.on('close',fail)
        conn.on('open',()=>send(hello))
        conn.on('data',reply=>{
          if(stopped||live||reply!=='ready')return fail()
          live=true
          clearTimeout(timer)
          ready(send)
        })
      }catch{fail()}
    })
  }).catch(fail)
  return close
}
