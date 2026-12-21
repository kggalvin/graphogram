import {GameMemory} from './deck/memory.js'

const consent='gamebrain.graphogram.remember.v1.'
const validRole=n=>Number.isInteger(n)&&n>=0&&n<8

// One instance per visit. A solo portrait can be recognized on another day.
// A shared seat is identified only within the local room, even if its agent
// has the same portrait as a solo character or a previous room's guest.
export class AgentMemory {
  entries=new Map()
  next=0
  constructor(solo){
    this.solo=solo
    if(!solo){
      this.scope='graphogram.room.'+crypto.getRandomValues(new Uint32Array(2)).join('-')
      return
    }
    for(let role=0;role<8;role++){
      let flag
      try{flag=localStorage.getItem(consent+role)}catch{}
      if(flag==='on'||flag==='paused')this.entries.set(role,{
        enabled:flag==='on',memory:new GameMemory('graphogram.solo.'+role,{persist:true})
      })
    }
  }

  key(q){
    if(!q?.agent||!validRole(q.portrait))return
    return this.solo?q.portrait:q.id+'/'+q.portrait
  }

  get(q){return this.entries.get(this.key(q))}

  active(q){
    const entry=this.get(q)
    return entry?.enabled?entry.memory:null
  }

  set(q,enabled){
    const id=this.key(q)
    if(id==null)return
    let entry=this.entries.get(id)
    if(!enabled&&!entry)return
    let persist=this.solo
    if(persist){
      try{localStorage.setItem(consent+id,enabled?'on':'paused')}catch{persist=false}
    }
    if(!entry){
      const scope=this.solo?'graphogram.solo.'+id:this.scope+'.'+(this.next++)
      entry={memory:new GameMemory(scope,{persist})}
      this.entries.set(id,entry)
    }
    entry.enabled=enabled
  }

  forget(q){
    const id=this.key(q)
    this.entries.get(id)?.memory.clear()
    this.entries.delete(id)
    if(this.solo&&id!=null)try{localStorage.removeItem(consent+id)}catch{}
  }

  forgetAll(){
    if(!this.solo)return
    for(const portrait of this.entries.keys())this.forget({agent:true,portrait})
  }

  consentChanged(key){
    return this.solo&&(key===null||key.startsWith(consent))
  }

  close(){
    if(!this.solo)for(const {memory} of this.entries.values())memory.clear()
    this.entries.clear()
  }
}
