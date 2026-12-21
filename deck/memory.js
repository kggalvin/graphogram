// One actor, one relationship. The browser owns the short record. Sending a
// snapshot is a separate opt-in by the player. No second inference is needed.
const limit=2400
const trim=(s,n)=>typeof s==='string'?s.replace(/[\p{Cc}\p{Cf}\s]+/gu,' ').trim().slice(0,n):''
function turn(player,actor,event){
  return {player:trim(player,200),actor:trim(actor,192),event:trim(event,58)}
}
// Keep one explicit change of terms beyond the recent window. Preserve the
// words so a model can distinguish an offer, a refusal and an actual deal.
const changed=/\b(promise[ds]?|owe[ds]?|deal|agreed?|instead|changed?|refuse[ds]?|return|forgive|trust|never|won't|will not|decided?|no longer|actually|from now on|on condition|remember)\b/i
export class GameMemory {
  constructor(scope,{persist=false}={}){
    this.key='gamebrain.scene.v1.'+scope
    this.persist=persist
    this.stored=persist
    this.turns=[]
    this.count=0
    if(!persist)return
    try{
      const saved=JSON.parse(localStorage.getItem(this.key))
      if(!Array.isArray(saved?.turns)||!Number.isSafeInteger(saved.count)||saved.count<0)return
      this.turns=saved.turns.slice(-4).map(t=>turn(t?.player,t?.actor,t?.event)).filter(t=>t.actor)
      this.count=saved.count
    }catch{}
  }
  get size(){return this.turns.length}
  snapshot(){
    return this.size?JSON.stringify({count:this.count,turns:this.turns}):''
  }
  record(player,actor,event=''){
    const next=turn(player,actor,event)
    if(!next.actor)return
    this.count++
    const all=[...this.turns,next]
    if(all.length>4){
      const early=all.slice(0,-3)
      const anchor=early.findLast(t=>changed.test(t.player))??early[0]
      this.turns=[anchor,...all.slice(-3)]
    }else this.turns=all
    while(this.size>1&&this.snapshot().length>limit)this.turns.shift()
    if(this.persist){
      try{localStorage.setItem(this.key,this.snapshot())}
      catch{this.persist=false}
    }
  }
  clear(){
    this.turns=[]
    this.count=0
    if(this.stored)try{localStorage.removeItem(this.key)}catch{}
  }
}
