// Endpoints draw their direct audio. Everyone else draws an illustrative
// waveform from the sender's 4-bit volume meter, never audio samples.
export function connectionsFor(seat,focus){
  if(Array.isArray(seat?.connections))return seat.connections
  const pair=seat?.pair??focus
  return pair==null?[]:[pair]
}

class Input {
  set(ctx, stream) {
    const track=ctx&&stream?.getAudioTracks().find(t=>t.enabled && t.readyState==='live')
    if(!this.track&&!track)return false
    if(this.track===track && this.analyser?.context===ctx)return false
    this.source?.disconnect()
    this.analyser?.disconnect()
    this.track=this.source=this.analyser=null
    if(!track)return true
    try {
      this.analyser=ctx.createAnalyser()
      this.analyser.fftSize=1024
      this.source=ctx.createMediaStreamSource(new MediaStream([track]))
      this.source.connect(this.analyser)
      this.track=track
    } catch { this.source=this.analyser=null }
    return true
  }
  sample(samples){
    if(!this.analyser||!this.track.enabled||this.track.muted||this.track.readyState!=='live')samples.fill(0)
    else this.analyser.getFloatTimeDomainData(samples)
  }
}

export function micLevel(raw){
  let sum=0
  for(const v of raw)sum+=v*v
  const rms=Math.sqrt(sum/raw.length)
  return rms<.004?0:Math.min(15,Math.ceil(15*Math.sqrt(rms/.18)))
}

// Both traces start at their own speaker. The signed peaks shape the line
// and each matching block's RMS travels with it as colour.
const BLOCK=6, FRAMES=30, STEPS=BLOCK*FRAMES
class Signal {
  raw=new Float32Array(512)
  trace=new Float32Array(STEPS)
  power=new Float32Array(FRAMES)
  clear(){
    this.raw.fill(0)
    this.trace.fill(0)
    this.power.fill(0)
  }
  // The room only gets amplitude. Generate a carrier locally and let its
  // envelope travel down the same curve as the endpoint traces.
  envelope(level){
    this.phase=((this.phase||0)+1)%12
    const gain=.23*level/15
    for(let i=0;i<BLOCK;i++){
      this.raw[i]=gain*Math.sin((this.phase*BLOCK+i)*Math.PI/4)
    }
    this.push(this.raw.subarray(0,BLOCK))
  }
  push(raw=this.raw){
    const {trace,power}=this
    trace.copyWithin(BLOCK,0,STEPS-BLOCK)
    power.copyWithin(1,0,FRAMES-1)
    let energy=0
    for(let i=0;i<BLOCK;i++){
      let peak=0
      const stop=Math.floor((i+1)*raw.length/BLOCK)
      for(let j=Math.floor(i*raw.length/BLOCK);j<stop;j++){
        energy+=raw[j]*raw[j]
        if(Math.abs(raw[j])>Math.abs(peak))peak=raw[j]
      }
      trace[BLOCK-1-i]=Math.abs(peak)<.008?0:Math.tanh(peak*2.5)
    }
    const rms=Math.sqrt(energy/raw.length)
    power[0]=rms<.004?0:rms
  }
}

// Histories belong to a single edge. A newly approved route must start
// empty even if other seats have already heard the microphone.
class Channel {
  incoming=new Signal()
  outgoing=new Signal()
  remote=new Input()
  active=false
  set(ctx,seat,send,agent,micChanged,receive){
    if(this.send!==send||micChanged)this.outgoing.clear()
    const changed=this.remote.set(ctx,!receive||seat.bot?null:seat.stream)
    if(changed||this.agent!==agent||this.receive!==receive)this.incoming.clear()
    this.send=send
    this.agent=agent
    this.receive=receive
  }
  sample(mic,voice,level){
    if(this.send)this.outgoing.push(mic)
    // A previous private stream may still be draining after a floor change.
    if(!this.receive){
      this.active=this.outgoing.trace.some(Boolean)
      return
    }
    if(this.agent){
      if(voice?.sample&&(!voice.playing||voice.playing.id===this.agent))voice.sample(this.incoming.raw,this.agent)
      else this.incoming.raw.fill(0)
      this.incoming.push()
    }else if(this.remote.analyser?.context.state==='running'){
      this.remote.sample(this.incoming.raw)
      this.incoming.push()
    }else this.incoming.envelope(level)
    this.active=this.incoming.trace.some(Boolean)||this.outgoing.trace.some(Boolean)
  }
  clear(){
    this.outgoing.clear()
    this.incoming.clear()
    this.active=false
  }
  close(){
    this.remote.set(null)
    this.clear()
  }
}

// One pair of histories per bystander line, shared between both views.
class Monitor {
  outgoing=new Signal()
  incoming=new Signal()
  constructor(a,b){this.a=a;this.b=b}
  sample(level){
    this.outgoing.envelope(level(this.a,this.b))
    this.incoming.envelope(level(this.b,this.a))
    this.active=this.incoming.trace.some(Boolean)||this.outgoing.trace.some(Boolean)
  }
  clear(){this.outgoing.clear();this.incoming.clear();this.active=false}
}

const inks=[[53,27,236],[107,14,247],[206,0,192],[252,16,91],[255,94,0]]
const colours=Array.from({length:101},(_,i)=>{
  const v=i/25,k=Math.min(3,Math.floor(v))
  const rgb=inks[k].map((c,j)=>Math.round(c+(inks[k+1][j]-c)*(v-k)))
  return 'rgb('+rgb.join(',')+')'
})

// Parameterise the arc along its chord. Adjacent labels bow inward. When
// the seats cross a diameter, a shallow S bend avoids a sudden side flip.
function arc(a,b,w,h,across,order,mine){
  const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||1
  const nx=-dy/d,ny=dx/d,m=Math.min(w,h)
  const inward=((w/2-a.x)*nx+(h/2-a.y)*ny)/m
  const side=across?(mine?Math.tanh((.25-dx/w)*7):Math.sign(dx)||1):Math.tanh((inward+order*.08)/.036)
  const bend=across?Math.min(d*.16,m*.075):Math.min(12+d*.27,m*.073)
  const wave=Math.min(d*.115,m*.023,22)
  // Silent edges use the exact cubic.
  const bias=(1-side*side)*1.45
  const start=4*bend*(side-bias)/3,end=4*bend*(side+bias)/3
  const curve=[a.x+dx/3+nx*start,a.y+dy/3+ny*start,
               b.x-dx/3+nx*end,b.y-dy/3+ny*end,b.x,b.y]
  // Subsample short links by an exact divisor of a moving PCM block.
  const stride=d>600?1:d>310?2:d>175?3:6
  const points=[]
  for(let k=0;k<=STEPS;k+=stride){
    const t=k/STEPS
    const offset=4*t*(1-t)*bend*(side+bias*(2*t-1))
    const envelope=Math.min(1,t*8,(1-t)*8)
    points.push({x:a.x+dx*t+nx*offset,y:a.y+dy*t+ny*offset,
      vx:nx*wave*envelope,vy:ny*wave*envelope})
  }
  return {a,b,points,stride,mine,curve}
}

// Draw a single continuous path. A moving average of adjacent points rounds
// the waveform without creating a separate baseline underneath it.
function stroke(g,link){
  const {a,b,points,stride,channel}=link
  let x=a.x,y=a.y
  g.beginPath()
  g.moveTo(x,y)
  if(!channel?.active){
    g.bezierCurveTo(...link.curve)
    g.stroke()
    return
  }
  const {outgoing,incoming}=channel
  for(let i=1;i<points.length-1;i++){
    const p=points[i]
    let value=0,peak=0
    for(let j=i*stride;j<(i+1)*stride;j++){
      const sample=outgoing.trace[j]+incoming.trace[STEPS-1-j]
      value+=sample
      if(Math.abs(sample)>Math.abs(peak))peak=sample
    }
    // Keep brief consonants while softening the jumps between peaks.
    value=Math.max(-1,Math.min(1,.55*peak+.45*value/stride))
    const px=p.x+p.vx*value,py=p.y+p.vy*value
    g.quadraticCurveTo(x,y,(x+px)/2,(y+py)/2)
    x=px;y=py
  }
  g.quadraticCurveTo(x,y,b.x,b.y)
  g.stroke()
}

export class Tubes {
  constructor(voice,sendMeter){
    this.sendMeter=sendMeter
    this.levels=new Map()
    this.monitors=new Map()
    this.voice=voice
    this.local=new Input()
    this.mic=new Float32Array(512)
    this.channels=new Map()
    this.views=[]
    this.reduced=matchMedia('(prefers-reduced-motion: reduce)')
    this.reduced.addEventListener('change',this.motion)
  }
  level(id,value,to){
    if(value<0)this.levels.delete(id)
    else this.levels.set(id,{value,to})
    if(value>0&&!this.frame&&!this.reduced.matches&&this.monitors.size)this.frame=requestAnimationFrame(this.tick)
  }
  routed=(from,to)=>{
    const meter=this.levels.get(from)
    return meter?.to.includes(to)?meter.value:0
  }
  // The meter runs independently of animation and playback. An open
  // microphone remains visible even with no audio destination selected.
  readMeter=()=>{
    this.local.sample(this.mic)
    const value=micLevel(this.mic)
    const now=performance.now()
    const to=this.destinations
    if(value===this.sent&&to.join()===this.sentTo&&now-this.sentAt<400)return
    this.sent=value;this.sentAt=now;this.sentTo=to.join()
    this.sendMeter?.(value,to)
  }
  set(s,views){
    const roster=new Map(s.players.map(q=>[q.id,q]))
    const me=roster.get(s.me)
    const partners=new Set(connectionsFor(me,s.pair))
    const seats=s.players.filter(q=>q!==me&&partners.has(q.id))
    const ctx=this.voice?.audio
    const floorChanged=this.floorKey!==s.floor?.key
    if(floorChanged){
      // A private waveform must never carry over into a room-wide link
      // with the same endpoints, even if that edge keeps its data channel.
      this.floorKey=s.floor?.key
      this.levels.clear()
      this.monitors.clear()
      for(const ch of this.channels.values())ch.clear()
      this.sent=null
    }
    // Only legacy snapshots imply mic consent from the pair. On modern
    // snapshots a missing grant never opens a new route.
    // Chat focus selects the agent that talks back. Every enabled line
    // still gets a copy of the same outgoing waveform.
    const canSend=!s.floor||s.floor.kind==='all'||s.floor.by===s.me
    const sending=q=>canSend&&(q.sendMic??(!s.floor&&!Array.isArray(me.connections)))
    this.me=s.me
    this.destinations=seats.filter(sending).map(q=>q.id)
    const micChanged=this.local.set(ctx,me.stream)
    if(micChanged){
      clearInterval(this.meterTimer)
      this.mic.fill(0)
      this.sent=null
      if(this.local.track){
        this.readMeter()
        this.meterTimer=setInterval(this.readMeter,80)
      }else this.sendMeter?.(-1,[])
    }else if(this.local.track&&(floorChanged||this.destinations.join()!==this.sentTo))this.readMeter()
    for(const [id,ch] of this.channels){
      if(partners.has(id)&&roster.has(id))continue
      ch.close()
      this.channels.delete(id)
    }
    // Private focus is not part of the shared audio graph.
    if(!s.floor)seats.sort((a,b)=>Number(a.id===s.pair)-Number(b.id===s.pair))
    for(const q of seats){
      const ch=this.channels.get(q.id)??new Channel()
      this.channels.set(q.id,ch)
      const agent=!s.floor&&q.bot&&(q.id===s.pair||this.voice?.ensemble?.has(q.id))
      const receive=!s.floor||(!q.bot&&(s.floor.kind==='all'||s.floor.by===q.id))
      ch.set(ctx,q,sending(q),agent?q.id:null,micChanged,receive)
    }
    // One analyser and history per connection, projected into both views.
    const monitors=new Map()
    for(const q of s.players){
      if(q===me)continue
      for(const id of connectionsFor(q)){
        if(id===s.me||id===q.id||!roster.has(id))continue
        // Broadcasts to agents may have no reverse edge. Draw them even
        // when the agent's ID sorts before the speaker's, once per pair.
        const [a,b]=q.id<id?[q.id,id]:[id,q.id]
        const key=a+'/'+b
        if(!monitors.has(key))monitors.set(key,this.monitors.get(key)??new Monitor(a,b))
      }
    }
    this.monitors=monitors
    this.views=views.map(view=>this.project(view,s,me,seats,roster))
    this.motion()
  }
  project({canvas,anchors,w,h,across},s,me,seats,roster){
    const dpr=Math.min(devicePixelRatio||1,2)
    if(canvas.width!==Math.round(w*dpr))canvas.width=Math.round(w*dpr)
    if(canvas.height!==Math.round(h*dpr))canvas.height=Math.round(h*dpr)
    const g=canvas.getContext('2d')
    g.setTransform(dpr,0,0,dpr,0,0)
    const links=[]
    // Draw each bystander edge once. Never pass its streams to an analyser.
    for(const monitor of this.monitors.values()){
      const a=anchors.get(monitor.a),b=anchors.get(monitor.b)
      if(!a||!b||a.offscreen||b.offscreen)continue
      const order=roster.get(monitor.a).number<roster.get(monitor.b).number?1:-1
      const link=arc(a,b,w,h,across,order,false)
      link.channel=monitor
      links.push(link)
    }
    for(const q of seats){
      const b=anchors.get(q.id)
      if(!b)continue
      // Fan several Across connections out of the bottom of the view.
      const spread=seats.length>1?Math.min(112,w*.13)*Math.tanh(2*(b.x/w-.5)):0
      const a=across?{x:w*.5+spread,y:h+3}:anchors.get(me.id)
      if(!a)continue
      const link=arc(a,b,w,h,across,me.number<q.number?1:-1,true)
      link.id=q.id
      link.channel=this.channels.get(q.id)
      links.push(link)
    }
    return {g,w,h,links}
  }
  animated(){
    if(this.reduced.matches)return false
    if(this.channels.size)return true
    for(const m of this.monitors.values()){
      if(m.active||this.routed(m.a,m.b)||this.routed(m.b,m.a))return true
    }
    return false
  }
  motion=()=>{
    if(!this.views.length)return
    if(!this.animated()){
      cancelAnimationFrame(this.frame)
      this.frame=null
      for(const ch of this.channels.values())ch.clear()
      for(const m of this.monitors.values())m.clear()
    }else if(!this.frame)this.frame=requestAnimationFrame(this.tick)
    this.draw()
  }
  tick=now=>{
    if(!this.animated()){this.frame=null;return}
    this.frame=requestAnimationFrame(this.tick)
    if(now-(this.last||0)<15)return
    const tooLate=now-this.last>350
    this.last=now
    // A single capture and animation clock serve every approved direction.
    this.local.sample(this.mic)
    let dirty=false
    for(const [id,ch] of this.channels){
      if(ch.active)dirty=true
      if(tooLate)ch.clear()
      ch.sample(this.mic,this.voice,this.routed(id,this.me))
      if(ch.active)dirty=true
    }
    for(const m of this.monitors.values()){
      if(m.active)dirty=true
      if(tooLate)m.clear()
      m.sample(this.routed)
      if(m.active)dirty=true
    }
    if(dirty)this.draw()
  }
  tint(g,{a,b,channel}){
    if(channel instanceof Monitor&&!channel.active)return 'rgba(64,49,156,.52)'
    if(!channel.active)return colours[0]
    const gradient=g.createLinearGradient(a.x,a.y,b.x,b.y)
    for(let i=0;i<FRAMES;i++){
      const rms=Math.hypot(channel.outgoing.power[i],channel.incoming.power[FRAMES-1-i])
      const level=Math.min(1,(rms*5)**.78)
      gradient.addColorStop(i/(FRAMES-1),colours[Math.round(100*level)])
    }
    return gradient
  }
  draw(){
    for(const view of this.views)this.drawView(view)
  }
  drawView({g,w,h,links}){
    g.clearRect(0,0,w,h)
    g.lineCap=g.lineJoin='round'
    const weight=Math.min(3,Math.max(2.15,Math.min(w,h)*.0036))
    for(const link of links){
      g.lineWidth=link.mine||link.channel.active?weight:1.5
      g.strokeStyle=this.tint(g,link)
      stroke(g,link)
    }
  }
  close(){
    cancelAnimationFrame(this.frame)
    this.reduced.removeEventListener('change',this.motion)
    clearInterval(this.meterTimer)
    this.levels.clear();this.monitors.clear()
    this.local.set(null)
    this.mic.fill(0)
    for(const ch of this.channels.values())ch.close()
    this.channels.clear()
    for(const {g,w,h} of this.views)g.clearRect(0,0,w,h)
    this.views=[]
    this.frame=this.voice=null
  }
}
