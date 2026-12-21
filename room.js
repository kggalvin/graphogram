// Only the host tab maintains the roster. PeerJS introduces control channels.
// Camera tracks, audio, text and game moves go directly between seats.
import {Lines} from './lines.js?v=995bac9b348a'
import {agentNames} from './agents.js?v=995bac9b348a'

const iceServers=[{urls:'stun:stun.l.google.com:19302'}]
const label='graphogram-v1'
const chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const roll=n=>[...crypto.getRandomValues(new Uint8Array(n))].map(b=>chars[b%32]).join('')
// Short, typeable invitations. Seat IDs and private route receipts
// continue to use their original independent identifiers.
export function inviteCode(){
  const letters='ABCDEFGHJKLMNPQRSTUVWXYZ'
  let result=''
  while(result.length<3){
    for(const b of crypto.getRandomValues(new Uint8Array(4))){
      if(b>=240)continue
      result+=letters[b%letters.length]
      if(result.length===3)break
    }
  }
  return result
}
const clean=(s,n=24)=>typeof s==='string'?s.replace(/[<>\p{Cc}\p{Cf}]/gu,' ').replace(/\s+/g,' ').trim().slice(0,n):''
const require=(ok,message)=>{if(!ok)throw Error(message)}
const degrees=n=>((Math.round(n*10)/10%360)+360)%360
const inRange=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max
const noop=()=>{}
const free=s=>!!s&&!s.links.size
// The most recent edge also supplies the legacy single-partner view.
function latest(seat){
  const [id,edge]=[...seat.links].at(-1)||[]
  seat.pair=id??null
  seat.line=edge?.line??null
  seat.ticket=edge?.ticket??null
}
// A shared floor changes the visible connections for every seat, including
// agent-to-agent edges. Keep the private links and chat receipts untouched.
export function audioConnections(s,id){
  const seat=s.seats.find(q=>q.id===id)
  if(!seat)return []
  if(!s.floor)return seat.connections||[]
  const {kind,by}=s.floor
  return s.seats.filter(q=>q.id!==id&&(kind==='all'||id===by||q.id===by)).map(q=>q.id)
}
// Public audio requires human WebRTC peers. Listen-only endpoints still
// need a matching route for the speaker, independently of their own mic.
export function audience(s,id){
  if(!s.floor)return audioConnections(s,id)
  const peers=new Set(audioConnections(s,id))
  return s.seats.filter(q=>!q.agent&&peers.has(q.id)).map(q=>q.id)
}
// Bots can be visual destinations of a human speaker's level, but never
// originate meter packets, receive media or process the broadcast.
export function visualAudience(s,id){
  if(s.floor&&s.seats.find(q=>q.id===id)?.agent)return []
  return audioConnections(s,id)
}
const emptySeat='That seat is no longer here.'
const closed='This club has closed. Ask the host for a new link.'

function gap(seats){
  const sorted=seats.map(q=>q.angle).sort((a,b)=>a-b)
  let width=0,angle=0
  sorted.forEach((a,i)=>{
    const arc=(sorted[i+1]??sorted[0]+360)-a
    if(arc>width){width=arc;angle=(a+arc/2)%360}
  })
  return angle
}
function distribute(seats){
  const n=seats.length
  // Clockwise from twelve o’clock. Mirror the left and right seats.
  const order=[[],[0],[0,1],[0,2,1],[0,2,3,1],[0,3,4,1,2],
    [0,3,5,1,4,2],[0,4,5,2,6,1,3],[0,4,6,2,7,1,5,3]][n]
  seats.forEach((s,i)=>{s.angle=360*order[i]/n})
}

// Authority for local and shared games alike. A socket owns one immutable id.
// Requests never carry a trusted sender, host flag or permission to capture.
export class Roster {
  constructor(name,count=0){
    this.seats=[]
    this.serial=0
    this.floor=null
    this.multiple=false
    this.revision=0
    this.sequence=0
    this.placement=0
    this.reset=0
    this.syncAgents=false
    this.host=this.add(name).id
    for(let i=0;i<Math.min(7,count);i++)this.bot()
  }
  find(id){return this.seats.find(q=>q.id===id)}
  name(raw,except){
    const name=clean(raw)
    require(name,'Enter a name.')
    require(!this.seats.some(q=>q!==except&&q.name.toLowerCase()===name.toLowerCase()),'That name is taken. Try another.')
    return name
  }
  add(raw,portrait=null){
    require(this.seats.length<8,'The club is full. The host can free an agent seat.')
    // Allocate anonymous identities on the host, never from a guest's possibly
    // stale seat count. The visible seat number comes from roster order.
    if(portrait==null&&!clean(raw)){
      do{raw='Seat '+(++this.serial)}
      while(this.seats.some(q=>q.name.toLowerCase()===raw.toLowerCase()))
    }
    const name=this.name(raw)
    const available=[7,6,5,4,3,2,1,0].find(i=>!this.seats.some(q=>q.portrait===i))
    const agent=portrait!=null
    if(agent){
      const occupied=this.seats.find(q=>q.portrait===portrait)
      if(occupied)occupied.portrait=available
    }
    const seat={id:roll(12),name,portrait:portrait??available,agent,angle:gap(this.seats),near:0,far:75}
    if(agent&&this.syncAgents){
      const host=this.find(this.host)
      seat.near=host.near;seat.far=host.far
    }
    seat.links=new Map()
    latest(seat)
    this.seats.push(seat)
    if(!this.manual)distribute(this.seats)
    return seat
  }
  admit(name,demo=false){
    if(!demo)return this.add(name)
    // Keep occupied connections intact. Only a free agent can yield its seat.
    if(this.seats.length>=8){
      const spare=this.seats.findLast(q=>q.agent&&free(q))
      require(spare,'The shared club is full. Try again when a seat opens.')
      this.remove(spare)
    }
    return this.add('')
  }
  bot(index){
    const options=agentNames.map((_,i)=>i).filter(i=>!this.seats.some(q=>q.name.toLowerCase()===agentNames[i].toLowerCase()||(q.agent&&q.portrait===i)))
    const pick=index??options[0]
    require(options.includes(pick),'Choose an available agent.')
    return this.add(agentNames[pick],pick)
  }
  unlink(seat,id){
    const other=this.find(id)
    seat.links.delete(id)
    other.links.delete(seat.id)
    latest(seat);latest(other)
  }
  release(seat){
    for(const id of seat.links.keys())this.unlink(seat,id)
  }
  setMultiple(enabled){
    require(typeof enabled==='boolean','Choose a valid audio mode.')
    if(enabled===this.multiple)return
    this.multiple=enabled
    this.revision++
    if(enabled)return
    // Keep the newest compatible pairs. Never create a new route as a
    // side effect of changing modes, even for a fully connected room.
    const edges=[]
    for(const seat of this.seats)for(const [id,edge] of seat.links){
      if(seat.id<id)edges.push({seat,id,order:edge.order})
    }
    const kept=new Set()
    for(const {seat,id} of edges.sort((a,b)=>b.order-a.order)){
      if(kept.has(seat.id)||kept.has(id))this.unlink(seat,id)
      else {kept.add(seat.id);kept.add(id)}
    }
  }
  remove(seat){
    if(this.floor?.by===seat.id)this.floor=null
    this.release(seat)
    this.seats=this.seats.filter(q=>q!==seat)
    if(!this.manual)distribute(this.seats)
  }
  act(id,a){
    const me=this.find(id)
    require(me&&!me.agent,emptySeat)
    const host=()=>require(id===this.host,'Only the host can do that.')
    const other=this.find(a.id)
    switch(a.op){
      case 'floor':
        require(['all','one','off'].includes(a.kind),'Unknown audio mode.')
        require((this.floor?.key??null)===(a.previous??null),'The room mode changed.')
        this.floor=a.kind==='off'?null:{kind:a.kind,by:id,key:roll(20)}
        break
      case 'mode':
        host();this.setMultiple(a.multiple)
        break
      case 'connect': {
        require(other&&other!==me,emptySeat)
        require((a.revision??0)===this.revision,'Audio mode changed. Try again.')
        require(!me.links.has(other.id),'Already connected.')
        if(!this.multiple){
          require((a.previous??null)===me.line,'Your connection changed. Try again.')
          require(free(other),'That seat is busy.')
          this.release(me)
        }
        const ticket=typeof a.ticket==='string'&&a.ticket.length===20?a.ticket:null
        const line=roll(20),order=++this.sequence
        me.links.set(other.id,{line,ticket,order})
        other.links.set(me.id,{line,ticket:null,order})
        latest(me);latest(other)
        break
      }
      case 'disconnect':
        require(me.links.has(a.id)&&me.links.get(a.id).line===a.line,'That connection already ended.')
        this.unlink(me,a.id)
        break
      case 'move':
      case 'placeAgent': {
        const seat=a.op==='move'?me:other
        if(a.op==='placeAgent'){
          host()
          require(seat?.agent,'Only agents can be placed by the host.')
        }
        require(Number.isFinite(a.angle),'Choose a position on the ring.')
        // A late drag from before Re-space cannot undo the host's reset.
        if(a.reset!==undefined&&a.reset!==this.reset)break
        seat.angle=degrees(a.angle)
        this.manual=true
        if(a.commit){
          seat.placed=++this.placement
          if(Number.isSafeInteger(a.commit))seat.confirm=a.commit
        }
        break
      }
      case 'pov':
        require(inRange(a.near,0,45)&&inRange(a.far,20,220),'Choose a valid viewing range.')
        require(a.agents===undefined||typeof a.agents==='boolean','Invalid agent setting.')
        if(a.agents)host()
        me.near=a.near;me.far=a.far
        if(id===this.host){
          this.syncAgents=a.agents===true
          if(this.syncAgents)for(const q of this.seats)if(q.agent){
            q.near=me.near;q.far=me.far
          }
        }
        break
      case 'rename':me.name=this.name(a.name,me);break
      case 'space':host();this.manual=false;this.reset++;distribute(this.seats);break
      case 'add':host();this.bot(a.portrait);break
      case 'remove':host();require(other?.agent,'Choose an agent to remove.');this.remove(other);break
      default:throw Error('Invalid club action.')
    }
  }
  view(id){
    const me=this.find(id)
    return {host:this.host,me:id,floor:this.floor,reset:this.reset,confirm:me.confirm,pair:me.pair,avail:free(me),syncAgents:this.syncAgents,
      multiple:this.multiple,revision:this.revision,connections:[...me.links.keys()],
      seats:this.seats.map(q=>({id:q.id,name:q.name,agent:q.agent,portrait:q.portrait,angle:q.angle,placed:q.placed??0,
        near:q.near,far:q.far,pair:q.pair,connections:[...q.links.keys()],
        avail:this.multiple?q!==me&&!me.links.has(q.id):free(q)}))}
  }
}

async function peerAddress(code){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(label+code))
  return 'hclub-'+[...new Uint8Array(bytes).slice(0,16)].map(n=>n.toString(16).padStart(2,'0')).join('')
}
// The shared test room has a public address. A private invite uses an
// independent random code, even on a page that defaults to the test room.
export async function demoCode({origin,pathname}){
  const path=pathname.replace(/\/index\.html$/,'/').replace(/\/*$/,'/')
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(origin+path))
  return [...new Uint8Array(bytes).slice(0,8)].map(n=>chars[n%32]).join('')
}
function wire(conn,message){
  if(!conn?.open)return false
  try{conn.send(JSON.stringify(message));return true}catch{return false}
}
function packet(data){
  if(typeof data!=='string'||data.length>40000)return null
  try{return JSON.parse(data)}catch{return null}
}
function game(data){
  if(data?.kind==='ask')return {kind:'ask'}
  if(['clue','guess'].includes(data?.kind)&&Number.isInteger(data.pick)&&data.pick>=0&&data.pick<=7)
    return {kind:data.kind,pick:data.pick}
}
const bounded=(q,n,ms)=>{
  const now=Date.now()
  while(q[0]<=now-ms)q.shift()
  if(q.length>=n)return false
  q.push(now);return true
}

export class Room {
  constructor({onState=noop,onLocal=noop,onStream=noop,onMessage=noop,onGame=noop,onMeter=noop,onCue=noop,onStatus=noop}={}){
    Object.assign(this,{onState,onLocal,onStream,onMessage,onGame,onMeter,onCue,onStatus})
    this.links=new Set()
    this.inbox=[];this.outbox=[]
    this.pending=[]
    this.channels=new Map()
    this.openingLines=new Map()
    this.closingLines=new Map()
    this.adjustments=new Map()
    this.snapshot=0
    this.attempt=0
    this.closed=false;this.ready=false
  }
  async demo(){
    require(!this.closed&&!this.started,'Open a new room first.')
    require(globalThis.crypto?.subtle,'The shared club needs HTTPS or localhost.')
    this.started=true
    this.demoMode=true
    this.name=''
    this.code=await demoCode(location)
    require(!this.closed,closed)
    this.deadline=Date.now()+18000
    return new Promise((resolve,reject)=>{
      this.accept=resolve;this.reject=reject
      this._network(true)
    })
  }
  async solo(name,count=3){return this._start(name,count,true)}
  async host(name,count=0){return this._start(name,count,false)}
  _start(name,count,solo){
    require(!this.closed&&!this.started,'Open a new room first.')
    this.board=new Roster(name,count)
    this.started=true;this.soloMode=solo;this.code=inviteCode()
    this._broadcast()
    if(!solo)this.publish()
    return this.state
  }
  publish(){
    if(!this.board||this.closed||this.peer||this.opening)return this.state
    this.soloMode=false
    this._broadcast()
    this._network(true)
    return this.state
  }
  join(code,name=''){
    if(this.started||this.closed)return Promise.reject(Error('Open a new room first.'))
    this.code=String(code||'').toUpperCase().replace(/[ -]/g,'')
    this.name=clean(name)
    if(!/^(?:[A-Z]{3}|[A-Z2-9]{8})$/.test(this.code))return Promise.reject(Error('Enter the three letters of the club code.'))
    this.started=true
    return new Promise((resolve,reject)=>{
      this.accept=resolve;this.reject=reject
      this._network(false)
    })
  }
  async _network(host){
    this.opening=true
    const attempt=++this.attempt
    this.onStatus('pending',this.demoMode?'Joining the shared club…':host?'Opening invitations…':'Joining the club…')
    const ms=this.demoMode?Math.min(this.deadline-Date.now(),host?5000:7500):16000
    this.timeout=setTimeout(()=>this._networkError('The host or signalling service is unavailable. Please try again.'),ms)
    try{
      const [{Peer},id]=await Promise.all([import('./peer.js?v=995bac9b348a'),peerAddress(this.code)])
      if(this.closed||!this.opening||attempt!==this.attempt)return
      const options={secure:true,debug:0,config:{iceServers}}
      const peer=this.peer=host?new Peer(id,options):new Peer(options)
      peer.on('call',call=>call.close())
      peer.on('connection',c=>host&&this.peer===peer&&this.board?this._incoming(c):c.close())
      peer.on('open',()=>{
        if(this.peer!==peer||this.closed)return
        if(host){
          clearTimeout(this.timeout)
          this.opening=false;this.ready=true
          if(this.demoMode&&!this.board)this.board=new Roster('',3)
          this._broadcast()
          this.accept?.(this.state)
          this.accept=this.reject=null
          this.onStatus('open',this.demoMode?'Joined the shared club.':'Invitations are open.')
        }else if(!this.conn)this._outgoing(peer.connect(id,{label,serialization:'binary',reliable:true}))
      })
      peer.on('disconnected',()=>{
        if(this.closed||this.peer!==peer)return
        if(host){
          // A broker disconnect releases the public address. Do not let
          // two host tabs keep independent versions of the shared club.
          if(this.demoMode)return this._networkError('The shared club lost its host. Rejoin the club.')
          this.ready=false;this._broadcast()
          this.onStatus('offline','Invitations are offline. Existing connections can continue.')
          clearTimeout(this.reconnect)
          this.reconnect=setTimeout(()=>{try{if(!this.closed&&peer.disconnected)peer.reconnect()}catch{}},2500)
        }
      })
      peer.on('error',e=>{
        if(this.peer!==peer||this.closed)return
        if(this.demoMode&&host&&this.opening&&e.type==='unavailable-id')return this._retryDemo(false)
        // The broker owns the reservation. Never reuse an occupied code
        // or change an invitation that people are already using.
        if(host&&this.opening&&!this.demoMode&&e.type==='unavailable-id'&&attempt<7){
          clearTimeout(this.timeout);clearInterval(this.clock)
          this.peer=null
          peer.destroy()
          this.code=inviteCode()
          return this._network(true)
        }
        if(this.opening)this._networkError(e.type==='peer-unavailable'?'That club is unavailable. Ask the host to keep it open.':'Could not reach the club network. Try again.')
      })
      peer.on('close',()=>{
        if(!this.closed&&this.peer===peer)this._networkError(closed)
      })
      this.clock=setInterval(()=>this._heartbeat(),2000)
    }catch{if(this.opening&&this.attempt===attempt)this._networkError('Invitations need WebRTC and HTTPS or localhost.')}
  }
  _retryDemo(host){
    // Exactly one broker registration wins. Others connect to its owner.
    // If it leaves before admission, restart the election with jitter.
    this.opening=false
    clearTimeout(this.timeout);clearInterval(this.clock)
    const peer=this.peer
    this.conn=this.peer=null
    peer?.destroy()
    if(this.attempt>=6||Date.now()>=this.deadline)return this.close('Could not join the shared club. Try again.')
    this.reconnect=setTimeout(()=>{
      if(!this.closed)this._network(host)
    },(host?350:70)+Math.random()*240)
  }
  _networkError(message){
    if(this.closed)return
    if(this.demoMode){
      if(!this.state&&this.opening)return this._retryDemo(true)
      return this.close(message)
    }
    if(this.board){
      this.ready=this.opening=false
      clearTimeout(this.timeout);clearInterval(this.clock);clearTimeout(this.reconnect)
      const peer=this.peer;this.peer=null
      for(const link of [...this.links])this._remove(link)
      peer?.destroy()
      this._broadcast()
      this.onStatus('offline',message)
    }else this.close(message)
  }
  _incoming(conn){
    if(this.closed||conn.label!==label||conn.serialization!=='binary'||this.links.size>=12){conn.close();return}
    const link={conn,last:Date.now(),rate:[],controls:[],meters:[]}
    this.links.add(link)
    const lost=()=>this._remove(link)
    conn.on('close',lost);conn.on('error',lost)
    conn.on('open',()=>this._watch(conn,lost))
    conn.on('data',raw=>{
      if(this.closed||!this.links.has(link)||!conn.open)return
      const m=packet(raw)
      // Joining seven existing browsers can generate a burst of hundreds of
      // ICE candidates. Keep room actions on their own, much smaller budget.
      if(!m||!bounded(link.rate,640,1000)){lost();return}
      link.last=Date.now()
      try{
        if(!link.id){
          require(m.type==='join','Sign in to the club.')
          link.id=this.board.admit(m.name,this.demoMode).id
          wire(conn,{type:'ping',t:link.ping=Date.now()})
          this._broadcast()
        }else if(m.type==='leave')lost()
        else if(m.type==='cue')this._cue(link.id,m.kind)
        else if(m.type==='pong'&&m.t===link.ping)link.delay=Math.min(200,(Date.now()-m.t)/2)
        else if(m.type==='action'){
          if(m.action?.op!=='disconnect')require(bounded(link.controls,48,1000),'Slow down for a moment.')
          this._action(link.id,m.action)
        }
        else if(m.type==='meter'&&bounded(link.meters,20,1000))this._meter(link.id,m)
        else if(m.type==='signal')this._relay(link.id,m.to,m.data)
      }catch(e){
        const connect=m.action?.op==='connect'
        const ticket=connect&&typeof m.action.ticket==='string'?m.action.ticket.slice(0,20):undefined
        const disconnect=m.action?.op==='disconnect'?m.action.id:undefined
        wire(conn,{type:'error',message:e.message,connect,ticket,disconnect})
        if(!link.id)setTimeout(lost,350)
      }
    })
  }
  _outgoing(conn){
    this.conn=conn
    this.last=Date.now()
    const lost=()=>{
      if(this.closed||this.conn!==conn)return
      if(this.demoMode&&this.opening)this._retryDemo(true)
      else this.close(closed)
    }
    conn.on('close',lost);conn.on('error',lost)
    conn.on('open',()=>{
      if(this.closed||this.conn!==conn)return
      this._watch(conn,lost);wire(conn,{type:'join',name:this.name})
    })
    conn.on('data',raw=>{
      if(this.closed||this.conn!==conn)return
      const m=packet(raw)
      if(!m)return
      this.last=Date.now()
      if(m.type==='state'){
        if(m.state?.snapshot!==undefined&&m.state.snapshot<=this.snapshot)return
        this.snapshot=m.state?.snapshot??this.snapshot
        if(this.state&&this.state.me!==m.state.me)return lost()
        if(this.demoMode&&(!m.state?.demo||!m.state.ready||m.state.code!==this.code))return lost()
        this._apply(m.state,m.line,m.ticket,m.channels)
        if(this.opening){
          clearTimeout(this.timeout)
          this.opening=false
          this.accept(this.state)
          this.accept=this.reject=null
          this.onStatus('open','Joined the club.')
        }
      }else if(m.type==='closed')lost()
      else if(m.type==='ping')wire(conn,{type:'pong',t:m.t})
      else if(m.type==='cue'&&this.state)this.onCue(m.kind,m.delay,m.from)
      else if(m.type==='meter')this._meter(m.from,m)
      else if(m.type==='signal'&&this.state?.seats.some(q=>q.id===m.from&&!q.agent))this.lines?.signal(m.from,m.data)
      else if(m.type==='error'){
        if(m.connect)this._rejected(m.ticket)
        if(m.disconnect&&this.closingLines.delete(m.disconnect))this._route()
        if(!this.state)this.close(m.message)
        else this.onStatus('error',m.message)
      }
    })
  }
  _watch(conn,lost){
    const pc=conn.peerConnection
    pc?.addEventListener('connectionstatechange',()=>{
      if(['disconnected','failed','closed'].includes(pc.connectionState))lost()
    })
  }
  _heartbeat(){
    const now=Date.now()
    if(this.board){
      for(const link of this.links){
        if(now-link.last>12000)this._remove(link)
        else if(link.id)wire(link.conn,{type:'ping',t:link.ping=now})
      }
    }else if(this.state){
      if(now-this.last>12000)this.close('Lost contact with the host.')
      else wire(this.conn,{type:'pong'})
    }
  }
  _remove(link){
    if(!this.links.delete(link))return
    link.conn.close()
    const seat=this.board.find(link.id)
    if(seat){this.board.remove(seat);this._broadcast()}
  }
  _broadcast(){
    if(this.closed)return
    const snapshot=++this.snapshot
    const apply=id=>{
      const state={...this.board.view(id),snapshot,code:this.code,ready:this.ready,solo:!!this.soloMode,demo:!!this.demoMode}
      // Only the two endpoints receive their edge token. The roster
      // exposes numbers and connections, never another pair's receipts.
      const {line,ticket,links}=this.board.find(id)
      const channels=this.board.multiple?[...links].map(([id,{line,ticket}])=>({id,line,ticket})):undefined
      return {type:'state',state,line,ticket,channels}
    }
    for(const link of this.links)if(link.id)wire(link.conn,apply(link.id))
    const m=apply(this.board.host)
    this._apply(m.state,m.line,m.ticket,m.channels)
  }
  // Only a coarse loudness value travels on the room channel. Use the
  // connection's identity and the host's actual routes, never a claimed id.
  sendMeter(level,to){
    if(this.closed||!this.state)return
    const message={type:'meter',level,to}
    this._meter(this.state.me,message)
    if(!this.board)wire(this.conn,message)
  }
  _meter(from,{level,to}){
    if(!Number.isInteger(level)||level< -1||level>15||!Array.isArray(to)||to.length>7)return
    const seat=this.state?.seats.find(s=>s.id===from&&!s.agent)
    if(!seat)return
    const targets=level<0||this.state.floor?.kind==='one'&&this.state.floor.by!==from?[]:
      visualAudience(this.state,from).filter(id=>to.includes(id))
    this.onMeter(from,level,targets)
    if(this.board)for(const link of this.links){
      if(link.id&&link.id!==from)wire(link.conn,{type:'meter',from,level,to:targets})
    }
  }
  _relay(from,to,data){
    const sender=this.board.find(from),recipient=this.board.find(to)
    if(!data||typeof data!=='object'||!sender||sender.agent||!recipient||recipient.agent||from===to)return
    if(to===this.board.host)this.lines?.signal(from,data)
    else wire([...this.links].find(l=>l.id===to)?.conn,{type:'signal',from,data})
  }
  _apply(s,line,ticket,channels){
    const prev=this.state
    if(prev&&s.reset!==prev.reset)this.cancelAdjustment('move')
    this.state=s
    if(!this.lines){
      this.lines=new Lines({selfId:s.me,iceServers,onStream:this.onStream,onLocal:this.onLocal,
        send:(to,data)=>this.board?this._relay(s.me,to,data):wire(this.conn,{type:'signal',to,data}),
        onData:(id,p)=>this._data(id,p),
        onStatus:(id,state)=>{
          if(['failed','disconnected'].includes(state)&&this.channels.has(id)&&!this.closed){
            this.disconnect(id)
            this.onStatus('error','Your connection dropped. Try connecting again.')
          }
        }})
    }
    const mic=this.lines.tracks.audio
    const armed=!!mic||this.lines.waiting?.has('audio')
    if(prev?.floor?.key!==s.floor?.key){
      // Capture belongs to the player. Room changes affect senders only.
      // A different player cannot promote a live or pending private mic.
      const own=s.floor?.by===s.me&&s.floor.kind===this.floorRequest?.kind&&
        mic&&this.floorRequest.track===mic
      this.holdBroadcast=!!(s.floor&&armed&&!own)
      this.floorRequest=null
    }
    let cancel=false
    const changedMode=prev&&prev.multiple!==s.multiple
    if(changedMode){
      this.intent=null;this.ending=false;this.openingLines.clear()
    }
    if(s.multiple){
      const next=new Map()
      let focus=prev?.pair
      for(const {id,line,ticket} of channels){
        const old=this.channels.get(id)
        if(old?.line===line){next.set(id,old);continue}
        const request=this.openingLines.get(id)
        const clicked=!!(ticket&&request?.ticket===ticket)
        if(clicked){focus=id;this.openingLines.delete(id)}
        // A newly arriving person never acquires an already open mic.
        // A pending permission can only apply to seats present at the tap.
        const sendMic=!armed||!!(clicked&&mic&&request.mic===mic)
        next.set(id,{line,sendMic})
      }
      if(!s.floor&&this.channels.size&&!next.size)this.lines.stopMic()
      this.channels=next
      if(!next.has(focus))focus=s.connections.at(-1)??null
      s.pair=focus
      line=next.get(focus)?.line??null
    }else{
      // Preserve the exact Send choice across mode changes and later
      // snapshots. In particular, a muted line cannot become audible just
      // because it was the newest line when the host chose One at a time.
      const kept=this.channels.get(s.pair)
      let sendMic=kept&&kept.line===line?kept.sendMic:!armed
      if(!changedMode&&prev&&(this.line!==line||prev.pair!==s.pair)){
        const clicked=s.pair&&ticket&&this.intent?.ticket===ticket&&this.intent.id===s.pair
        cancel=!!(clicked&&this.ending)
        if(clicked&&!cancel&&mic&&this.intent.mic===mic)sendMic=true
        this.intent=null
        this.ending=cancel
        if(!s.floor&&!s.pair)this.lines.stopMic()
      }
      this.channels=new Map(s.pair?[[s.pair,{line,sendMic}]]:[])
    }
    for(const [id,nonce] of this.closingLines){
      if(this.channels.get(id)?.line!==nonce)this.closingLines.delete(id)
    }
    this.line=line
    this.lines.sync(s.seats.filter(q=>!q.agent).map(q=>q.id))
    this._route()
    this.onState(s)
    if(cancel)this._do({op:'disconnect',id:s.pair,line})
  }
  _route(){
    const s=this.state
    if(s.floor){
      const routes=new Map()
      const live=this.canBroadcast()
      const targets=new Set(audience(s,s.me))
      for(const q of s.seats){
        if(q.id===s.me||q.agent)continue
        const edge=this.channels.get(q.id)
        // Preserve a private data channel, even when its voice is off.
        if(edge||targets.has(q.id))routes.set(q.id,{
          line:edge?.line||s.floor.key+':'+[s.me,q.id].sort().join(':'),
          sendMic:live&&targets.has(q.id)
        })
      }
      return this.lines.route(routes)
    }
    if(!s.multiple){
      const human=s.seats.find(q=>q.id===s.pair&&q.pair===s.me&&!q.agent)
      if(human&&this.line&&!this.ending&&!this.intent&&!this.closingLines.has(human.id))this.lines.route(this.channels)
      else this.lines.pair(null,null)
      return
    }
    const routes=new Map()
    for(const q of s.seats){
      if(!q.agent&&q.connections.includes(s.me)&&this.channels.has(q.id)&&!this.closingLines.has(q.id)){
        routes.set(q.id,this.channels.get(q.id))
      }
    }
    this.lines.route(routes)
  }
  // These two choices belong to this browser. Changing the chat target
  // never renegotiates audio, and nobody else can turn on our mic.
  focus(id){
    if(!this.state?.multiple||!this.channels.has(id)||this.closingLines.has(id))return
    this.line=this.channels.get(id).line
    this.state={...this.state,pair:id}
    this.onState(this.state)
  }
  shareMic(id,enabled){
    const route=this.channels.get(id)
    if(!route||this.state?.floor||this.closingLines.has(id))return
    route.sendMic=enabled===true
    this._route()
    this.onState(this.state)
  }
  canBroadcast(){
    const s=this.state
    return !s?.floor||!this.holdBroadcast&&(s.floor.kind==='all'||s.floor.by===s.me)
  }
  broadcastPending(){
    const s=this.state
    return !!(this.holdBroadcast&&this.lines?.tracks.audio&&s?.floor&&
      (s.floor.kind==='all'||s.floor.by===s.me))
  }
  joinBroadcast(){
    if(!this.broadcastPending())return
    this.holdBroadcast=false
    this._route()
    this.onState(this.state)
  }
  floor(kind){
    this.floorRequest={kind,track:this.lines?.tracks.audio}
    if(!this._do({op:'floor',kind,previous:this.state.floor?.key??null}))this.floorRequest=null
  }
  cue(kind){
    if(this.closed||!this.state)return
    if(this.board)this._cue(this.state.me,kind)
    else wire(this.conn,{type:'cue',kind})
  }
  _cue(from,kind){
    if(!['bell','knock','count'].includes(kind)||!this.board.find(from)||Date.now()<this.nextCue)return
    this.nextCue=Date.now()+(kind==='count'?1900:550)
    // A short lead-in minus each peer's estimated one-way latency. Events
    // are never saved in room snapshots, so late joiners hear no old cues.
    for(const link of this.links)if(link.id)wire(link.conn,{type:'cue',kind,from,delay:240-(link.delay||0)})
    this.onCue(kind,240,from)
  }
  sendsTo(id){
    if(this.state?.floor)return this.canBroadcast()&&audience(this.state,this.state.me).includes(id)
    return !!this.channels.get(id)?.sendMic&&!this.closingLines.has(id)
  }
  setMultiple(multiple){return this._do({op:'mode',multiple})}
  _rejected(ticket){
    for(const [id,request] of this.openingLines){
      if(request.ticket===ticket){this.openingLines.delete(id);return}
    }
    if(!this.intent||(ticket&&ticket!==this.intent.ticket))return
    this.intent=null
    // If the target was taken during the round trip, our original tube
    // survived. Resume it unless the user also pressed disconnect.
    if(this.ending)this._do({op:'disconnect',id:this.state.pair,line:this.line})
    else this._route()
  }
  _action(id,a){
    this.board.act(id,a)
    this._broadcast()
  }
  _do(action){
    try{
      require(!this.closed&&this.state,closed)
      if(this.board)this._action(this.board.host,action)
      else require(wire(this.conn,{type:'action',action}),closed)
      return true
    }catch(e){this.onStatus('error',e.message);return false}
  }
  rename(name){return this._do({op:'rename',name:clean(name)})}
  addBot(portrait){return this._do({op:'add',portrait})}
  removeBot(id){return this._do({op:'remove',id})}
  cancelAdjustment(key){
    clearTimeout(this.adjustments.get(key)?.timer)
    this.adjustments.delete(key)
  }
  placeAgent(id,angle,commit=false){
    if(!this.board?.find(id)?.agent||!Number.isFinite(angle))return false
    const action={op:'placeAgent',id,angle:degrees(angle),commit,reset:this.state.reset}
    if(!commit)return this._adjust(action)
    this.cancelAdjustment(action.op)
    return this._do(action)
  }
  space(){
    this.cancelAdjustment('move')
    this.cancelAdjustment('placeAgent')
    return this._do({op:'space'})
  }
  move(angle,commit=false){
    if(!Number.isFinite(angle)||!this.state)return false
    const action={op:'move',angle:degrees(angle),commit,reset:this.state.reset}
    if(!commit)return this._adjust(action)
    // Flush the actual release immediately, never the last queued preview.
    this.cancelAdjustment('move')
    return this._do(action)
  }
  pov(near,far,agents=false){
    if(!Number.isFinite(near)||!Number.isFinite(far)||typeof agents!=='boolean')return false
    if(agents&&this.state?.me!==this.state?.host)return false
    return this._adjust({op:'pov',near:Math.max(0,Math.min(45,near)),far:Math.max(20,Math.min(220,far)),agents})
  }
  // Keep the newest slider and drag independently. Sending a final input
  // after pointer release must not be lost under a stream of move events.
  _adjust(action){
    if(!this.state||this.closed)return false
    const key=action.op,slot=this.adjustments.get(key)
    if(slot){slot.next=action;return true}
    const pending={}
    this.adjustments.set(key,pending)
    const flush=()=>{
      const next=pending.next
      if(!next){this.adjustments.delete(key);return}
      pending.next=null
      pending.timer=setTimeout(flush,65)
      this._do(next)
    }
    pending.timer=setTimeout(flush,65)
    return this._do(action)
  }
  connect(id){
    const s=this.state
    if(!s||this.ending||this.intent||id===s.me||!s.seats.some(q=>q.id===id&&q.avail))return false
    const ticket=roll(20)
    if(s.multiple){
      if(this.openingLines.has(id)||this.channels.has(id))return false
      this.openingLines.set(id,{ticket,mic:this.lines.tracks.audio})
      if(this._do({op:'connect',id,ticket,revision:s.revision}))return true
      this.openingLines.delete(id)
      return false
    }
    this.intent={id,ticket,mic:this.lines.tracks.audio}
    // Stop the old sender immediately, retaining the local capture only.
    // An intervening snapshot cannot restart it while the switch is pending.
    if(s.pair)this.lines.pair(null,null)
    if(this._do({op:'connect',id,ticket,previous:this.line,revision:s.revision}))return true
    this._rejected(ticket)
    return false
  }
  disconnect(id=this.state?.pair){
    if(!id||this.ending||this.closingLines.has(id))return false
    if(this.state.multiple){
      const edge=this.channels.get(id)
      if(!edge)return false
      this.closingLines.set(id,edge.line)
      this._route()
      if(!this.state.floor&&this.channels.size===this.closingLines.size)this.lines.stopMic()
      if(this._do({op:'disconnect',id,line:edge.line}))return true
      this.closingLines.delete(id)
      this._route()
      return false
    }
    if(id!==this.state.pair)return false
    this.ending=true
    // Losing a private peer while broadcasting must not silence the room.
    if(!this.state.floor){
      this.lines.pair(null,null)
      this.lines.stopMic()
    }
    if(this.intent)return true // Disconnect whichever tube the host confirms.
    return this._do({op:'disconnect',id,line:this.line})
  }
  toggleMic(){
    if(this.ending||!this.lines)return
    // Muting is always allowed, even when someone else has the floor.
    if(!this.lines.tracks.audio&&this.state?.floor){
      if(this.state.floor.kind==='one'&&this.state.floor.by!==this.state.me)return
      // Switching a mic on while the group is open is an explicit opt-in.
      this.holdBroadcast=false
      this._route()
    }
    return this.lines.toggleMic()
  }
  toggleCam(){return this.lines?.toggleCam()}
  _data(from,m){
    if(this.closed||this.closingLines.has(from)||!this.channels.has(from)||
      this.channels.get(from).line!==m.line||!bounded(this.inbox,8,2500))return
    if(m.type==='say'&&clean(m.text,240))this.onMessage({from,text:clean(m.text,240)})
    if(m.type==='game'&&game(m))this.onGame({from,...game(m)})
  }
  _private(data){
    const id=this.state?.pair
    if(!data||!id||!this.line||this.closed||this.ending||this.intent||
      this.closingLines.has(id)||!this.lines.routes.has(id))return false
    if(!bounded(this.outbox,8,2500)){this.onStatus('error','Give the line a moment.');return false}
    // Keep the original destination and nonce, even if focus changes.
    this.pending.push({id,line:this.line,data,expires:Date.now()+3000})
    this._flush()
    return true
  }
  _flush(){
    clearTimeout(this.retry)
    if(this.closed)return
    this.pending=this.pending.filter(({id,line,data,expires})=>{
      if(this.lines.routes.get(id)?.line!==line)return false
      if(expires<Date.now()){
        this.onStatus('error','That message did not reach the other line. Try again.')
        return false
      }
      return !this.lines.send(data,id)
    })
    if(this.pending.length)this.retry=setTimeout(()=>this._flush(),60)
  }
  send(value){const text=clean(value,240);return this._private(text&&{type:'say',text})}
  game(value){const m=game(value);return this._private(m&&{type:'game',...m})}
  close(reason){
    if(this.closed)return
    const notify=!this.demoMode||!!this.state
    this.closed=true
    clearInterval(this.clock);clearTimeout(this.timeout);clearTimeout(this.reconnect)
    for(const slot of this.adjustments.values())clearTimeout(slot.timer)
    this.adjustments.clear()
    clearTimeout(this.retry);this.pending.length=0
    this.lines?.close()
    if(this.conn)wire(this.conn,{type:'leave'})
    for(const link of this.links)wire(link.conn,{type:'closed'})
    this.links.clear()
    this.conn?.close()
    this.peer?.destroy()
    this.reject?.(Error(reason||closed))
    this.accept=this.reject=null
    this.state=null
    if(reason&&notify)this.onStatus('closed',reason)
  }
}
