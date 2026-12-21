// Local opt-in only. Never listen for keystrokes, scrape visible dialogue or
// inspect requests. Games can report a committed public line or time a model.
let recording
export function listenForTurns({emit,text}) {
  const owner={emit,text:text===true}
  recording=owner
  return ()=>{if(recording===owner)recording=null}
}

const tasks=new Set(['agent','character','improv','cue','design','semantic','trivia'])
const outcomes=new Set(['ok','error','cancelled','empty'])
// Expose only where the request ran, even when reading old recordings.
const knownModel=id=>['browser','gateway'].includes(id)
const publicPath=id=>id==='browser'||id==='smollm2-135m-q4'?'browser':'gateway'
export function validAIMetadata(detail) {
  if(typeof detail!=='string'||detail.length>140)return false
  const [task,model,status,elapsed,...extra]=detail.split(' · ')
  return !extra.length && tasks.has(task) && knownModel(model) && outcomes.has(status) && /^\d{1,7} ms$/.test(elapsed)
}

// Guests and saved timelines can still use the old "task · alias · status · time" format.
export function publicAIDetail(detail,text) {
  if(typeof detail!=='string'||detail.length>500)return
  const [task,model,status,elapsed,...reply]=detail.split(' · ')
  if(!model||(!text&&reply.length))return
  const meta=[task,publicPath(model),status,elapsed].join(' · ')
  if(validAIMetadata(meta))return [meta,...reply].join(' · ')
}

// These checks are a second line of defence for accidentally pasted private
// material in a performance. No names, codes, chats or settings are sources.
function publicText(raw) {
  if(typeof raw!=='string'||raw.length>500)return ''
  const line=raw.normalize('NFKC').replace(/[\s\p{Cc}\p{Cf}]+/gu,' ').trim()
  if(/[:/\\]{2}|[#@]|[?&]\w+=|\b(?:https?|www|localhost|invite|pass(?:word|code)|bearer|secret|authorization|token|api[\s_-]?key|room[\s_-]?code|my name is)\b|[\w-]+\.[a-z]{2,}\b|[a-z0-9_-]{20,}|(?:\d[\s()-]*){5}/i.test(line))return ''
  if(/\b[A-Z]{3,8}\b|^[a-zA-Z]{3}$/.test(line))return ''
  if(/\b(?:sk-|[a-z0-9]*api[_-]|gh[pousr]_|github_pat_)|\b(?:join|room|code)\W+[a-z]{3}\b/i.test(line))return ''
  return line.slice(0,360)
}

const published={semantic:'Line',improv:'Offer',charades:'Guess'}
function deliver(owner,type,detail) {
  // A full, offline or closed timeline must not interrupt gameplay.
  try { owner.emit({type,detail}) } catch {}
}
export function publicLine(kind,line) {
  if(!recording?.text||!Object.hasOwn(published,kind))return
  const value=publicText(line)
  if(value)deliver(recording,'text',published[kind]+' · '+value)
}

const noop=()=>{}
export function beginAI(task) {
  if(!recording||!tasks.has(task))return noop
  const owner=recording,started=performance.now()
  let ended=false
  return (status,model,output)=>{
    // An old response cannot enter a later recording or survive withdrawal.
    if(ended||recording!==owner||!outcomes.has(status))return
    ended=true
    const ms=Math.min(9999999,Math.max(0,Math.round(performance.now()-started)))
    const meta=[task,publicPath(model),status,ms+' ms'].join(' · ')
    const reply=owner.text&&status==='ok'&&['trivia','semantic','improv'].includes(task)?publicText(output):''
    deliver(owner,'ai',reply?meta+' · '+reply:meta)
  }
}
