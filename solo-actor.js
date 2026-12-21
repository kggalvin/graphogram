import {agentNames} from './agents.js?v=memory1'

const roles=['Theatre critic','Detective','Camera repairer','Understudy','Dancer','Gardener','Dream mender','Time traveler']
export const actorLabels=agentNames.map((name,i)=>name+' · '+roles[i])

// A deliberate step changes the actual seat angle. Stay on the same side
// of the other actor even when a gesture crosses zero on the ring.
export function stepTowardActor(mine,theirs,nearer){
  const offset=((mine-theirs+540)%360)-180
  const distance=Math.abs(offset)
  if(nearer?distance<=15:distance>=180)return null
  const next=nearer?Math.max(15,distance-45):Math.min(180,distance+45)
  return (theirs+(offset<0?-next:next)+360)%360
}

// Actor links use one-based portrait numbers, independent of room seat order.
export function soloPortrait(args){
  const value=args.get('actor')
  if(!args.has('solo')||['join','enter','private'].some(k=>args.has(k))||
      args.getAll('actor').length!==1||!/^[1-8]$/.test(value))return null
  return Number(value)-1
}

export function connectPortrait(room,portrait){
  if(!room?.soloMode||!room.board||!room.state.solo||room.state.floor||
      !Number.isInteger(portrait)||!actorLabels[portrait])return false
  const find=()=>room.state.seats.find(q=>q.agent&&q.portrait===portrait)
  let actor=find()
  if(!actor){
    // Keep a two-seat conversation across switches. Leave a larger ensemble
    // assembled by the player untouched, including its active connections.
    const current=room.state.seats.find(q=>q.agent)
    if(current&&room.state.seats.length===2&&!room.state.multiple)room.removeBot(current.id)
    if(!room.addBot(portrait))return false
    actor=find()
  }
  if(!actor)return false
  if(room.state.connections.includes(actor.id)){
    if(room.state.pair!==actor.id)room.focus(actor.id)
    return room.state.pair===actor.id
  }
  return room.connect(actor.id)
}
