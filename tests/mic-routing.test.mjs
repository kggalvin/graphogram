import test from 'node:test'
import assert from 'node:assert/strict'
import {Room,Roster,visualAudience} from '../room.js'

// Exercise real room transitions and Lines routing, without hardware or ICE.
function setup(t){
  globalThis.window={}
  const room=new Room()
  t.after(()=>{room.close();delete globalThis.window})
  const roster=room.board=new Roster('Host')
  const others=['A','B','C'].map(name=>roster.add(name).id)
  room._broadcast()
  room.lines.local={getTracks:()=>[]}
  const mic=room.lines.tracks.audio={stop(){this.stopped=true}}
  const speakingTo=()=>[...room.lines.routes].filter(([,r])=>r.sendMic).map(([id])=>id)
  const check=(...ids)=>{
    assert.equal(room.lines.tracks.audio,mic)
    assert.ok(!mic.stopped)
    assert.deepEqual(speakingTo(),ids)
  }
  return {room,roster,others,check}
}

test('Mic stays live without a partner, through mode changes and returning from a broadcast',t=>{
  const {room,others,check}=setup(t)
  room.setMultiple(true)
  room.setMultiple(false)
  check()
  room.connect(others[0])
  room.setMultiple(true)
  room.connect(others[1])
  room.connect(others[2])
  room.focus(others[0])
  room.pov(0,90)
  check(...others)
  room.shareMic(others[1],false)
  room.floor('all')
  check(...others)
  room.floor('one')
  check(...others)
  room.floor('off')
  check(others[0],others[2])
  room.setMultiple(false)
  check(others[2])
  room.disconnect()
  assert.equal(room.lines.tracks.audio,null)
})

test('A muted line stays muted after switching to one seat and through later updates',t=>{
  const {room,others:[a,b],check}=setup(t)
  room.setMultiple(true)
  room.connect(a)
  room.connect(b)
  room.shareMic(b,false)
  room.setMultiple(false)
  room.space()
  check()
  assert.equal(room.sendsTo(b),false)
  room.shareMic(b,true)
  check(b)
})

test('Another seat cannot widen a private mic or release it by changing the room mode',async t=>{
  const {room,roster,others,check}=setup(t)
  const [a,b]=others
  const remote=kind=>room._action(b,{op:'floor',kind,previous:roster.floor?.key})
  room._action(a,{op:'connect',id:roster.host})
  check()
  room.shareMic(a,true)
  check(a)
  remote('all')
  assert.ok(room.broadcastPending())
  room.space()
  check()
  room.joinBroadcast()
  check(...others)
  remote('off')
  check(a)
  remote('one')
  room.joinBroadcast()
  check()
  await room.toggleMic()
  assert.equal(room.lines.tracks.audio,null)
  remote('off')
  assert.equal(room.lines.tracks.audio,null)
})

test('Pending permission granted after another player opens Everyone still needs local approval',t=>{
  const {room,others,check}=setup(t)
  const mic=room.lines.tracks.audio
  room.lines.tracks.audio=null
  room.lines.waiting.set('audio',{})
  room._action(others[0],{op:'floor',kind:'all'})
  room.lines.waiting.clear()
  room.lines.tracks.audio=mic
  check()
  assert.ok(room.broadcastPending())
  room.joinBroadcast()
  check(...others)
})

test('Broadcast meters reach all visual endpoints, while only people receive media',t=>{
  const {room,roster,others,check}=setup(t)
  room.addBot()
  const agent=roster.seats.at(-1).id
  const visible=[...others,agent]
  for(const kind of ['all','one']){
    room.floor(kind)
    check(...others)
    assert.equal(room.sendsTo(agent),false)
    assert.deepEqual(visualAudience(room.state,roster.host),visible)
    assert.deepEqual(visualAudience(room.state,agent),[])
    let observed
    room.onMeter=(_id,_level,to)=>observed=to
    room.sendMeter(8,[...visible,roster.host])
    assert.deepEqual(observed,visible)
  }
})

test('Dropping the last private link under room audio leaves other routes live',t=>{
  const {room,others,check}=setup(t)
  for(const multiple of [false,true]){
    room.setMultiple(multiple)
    room.connect(others[0])
    room.floor('all')
    room.disconnect(others[0])
    check(...others)
    room.floor('off')
    check()
  }
})
