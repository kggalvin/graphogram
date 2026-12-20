// Render short percussion samples once, then schedule from the audio clock.
const banks=new WeakMap()
function strike(ctx,kind){
  if(!banks.has(ctx))banks.set(ctx,{})
  const bank=banks.get(ctx)
  if(bank[kind])return bank[kind]
  const bell=kind==='bell',wood=kind==='knock'
  const duration=bell?1.9:wood?.22:.095
  const buffer=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*duration),ctx.sampleRate)
  const data=buffer.getChannelData(0)
  const partials=bell?[[554,3.4],[1109,4.2],[1518,7],[2206,10],[3208,13]]:
    wood?[[363,29],[522,46],[1040,48]]:[[980,55],[2010,65]]
  for(let i=0;i<data.length;i++){
    const t=i/ctx.sampleRate
    let level=0
    for(const [k,[hz,decay]] of partials.entries()){
      level+=Math.sin(t*2*Math.PI*hz)*Math.exp(-t*decay)/(1+k*.66)
    }
    data[i]=level*Math.min(1,t*700)*.26
  }
  return bank[kind]=buffer
}
export const sounds={bell:'Bell',knock:'Knock',count:'Count in'}
export class CuePlayer {
  timers=new Set()
  sources=new Set()
  stop(){
    for(const t of this.timers)clearTimeout(t)
    for(const src of this.sources)src.stop()
    this.sources.clear();this.timers.clear()
  }
  play(kind,delay,ctx,notify){
    if(!Object.hasOwn(sounds,kind)||!Number.isFinite(delay)||delay>1000||delay< -500)return
    const at=ctx?.currentTime
    const beats=kind==='count'?[0,500,1000,1500]:kind==='knock'?[0,170]:[0]
    beats.forEach((ms,i)=>{
      const wait=Math.max(0,delay+ms)
      const timer=setTimeout(()=>{
        this.timers.delete(timer)
        notify(kind==='count'?String(i+1):sounds[kind])
      },wait)
      this.timers.add(timer)
      if(ctx?.state!=='running')return
      const src=ctx.createBufferSource()
      src.buffer=strike(ctx,kind)
      if(kind==='count'&&!i)src.playbackRate.value=1.5
      src.connect(ctx.destination)
      this.sources.add(src)
      src.onended=()=>{src.disconnect();this.sources.delete(src)}
      src.start(at+wait/1000)
    })
  }
}
