import {publicAIDetail} from './interaction.js?v=2'
import {games} from './signals.js?v=2'
import {newCode} from './inbox.js?v=2'

const prefix='gamebrain.timeline.v1.'
const validPlayer=id=>typeof id==='string'&&/^[a-f0-9]{10}$/.test(id)
const validGame=id=>typeof id==='string'&&(id==='lobby'||Object.hasOwn(games,id))
export const gameTitle=id=>games[id]?.title||'Game Deck'
export const playerTitle=id=>id==='host'?'Host':'Player '+id.slice(0,6).toUpperCase()

// Only these fields ever enter storage. Never include invitation strings,
// form contents, URLs or the participant's PeerJS address as metadata.
export function eventRow(message,player,text){
  const {game,type}=message||{}
  if(!validGame(game)||(!validPlayer(player)&&player!=='host'))return
  if(!['enter','click','text','ai','recording','stop'].includes(type))return
  if(!text&&type==='text')return
  const detail=type==='ai'?publicAIDetail(message.detail,text):message.detail
  if(typeof detail!=='string'||!detail.trim()||detail.length>500)return
  if(/(?:https?:|www\.|#playtest=|bearer\s|password|api.?key|secret|token\b|(?:sk|ghp|github_pat|[a-z0-9]*api)[_-][\w-]{6,}|[a-f\d]{32}|[A-Z\d_-]{32,}|\S+@\S+\.\S+)/i.test(detail))return
  return {at:new Date().toISOString(),player,game,title:gameTitle(game),type,detail:detail.trim()}
}

export function recordingDetail({action,seconds,audio}){
  return action==='started'?'Screen recording started'+(audio?' with audio':''):
    'Screen recording stopped · '+Math.max(0,Math.round(seconds)||0)+' s'
}

export function logs(storage=localStorage){
  const list=[]
  for(const key of Object.keys(storage)){
    if(!key.startsWith(prefix))continue
    try{
      const value=JSON.parse(storage.getItem(key))
      if(value?.v===1&&key===prefix+value.id&&Array.isArray(value.events)){
        // Normalize on read for both the viewer and export, keeping originals intact.
        for(const row of value.events){
          if(row?.type==='ai')row.detail=publicAIDetail(row.detail,true)||'AI activity'
        }
        list.push(value)
      }
    }catch{}
  }
  return list.sort((a,b)=>b.started.localeCompare(a.started))
}

export function deleteLog(id,storage=localStorage){storage.removeItem(prefix+id)}

// One random local ID per playtest, unrelated to the invitation. Stamp on
// receipt so that actions from different clocks sort consistently.
export function createLog(storage=localStorage){
  const log={v:1,id:newCode(),started:new Date().toISOString(),events:[]}
  let open=true
  function add(row){
    if(!open||!row)return false
    if(log.events.length>=3000)throw Error('Timeline full. Stop the playtest to download and clear this timeline.')
    log.events.push(row)
    try{storage.setItem(prefix+log.id,JSON.stringify(log))}
    catch{log.events.pop();throw Error('Timeline storage full. Free space or download and delete older timelines.')}
    return true
  }
  function connect(hello,changed=()=>{}){
    const {player,text,game}=hello||{}
    if(!open||!validPlayer(player)||typeof text!=='boolean'||!validGame(game))return
    const enter=eventRow({game,type:'enter',detail:text?'Sharing actions and gameplay text':'Sharing actions'},player,text)
    if(!add(enter))return
    changed()
    return message=>{
      if(!open||message?.type==='enter')return false
      const row=eventRow(message,player,text)
      if(row&&add(row))changed()
      return true
    }
  }
  return {log,connect,add,close(){open=false}}
}
