import test from 'node:test'
import assert from 'node:assert/strict'
import {Room} from '../room.js'
import {actorLabels,soloPortrait,connectPortrait,stepTowardActor} from '../solo-actor.js'

test('only explicit solo links can select one of eight characters',()=>{
  const read=query=>soloPortrait(new URLSearchParams(query))
  for(let n=1;n<=8;n++)assert.equal(read('?solo&actor='+n),n-1)
  for(const query of ['?actor=1','?solo','?solo&actor=0','?solo&actor=9','?solo&actor=01',
    '?solo&actor=1&actor=2','?solo&join=XXX&actor=1','?solo&enter&actor=1','?solo&private&actor=1']){
    assert.equal(read(query),null)
  }
})

test('switching an actor keeps a two-seat solo room and opens no devices',async t=>{
  globalThis.window={}
  const room=new Room()
  t.after(()=>{room.close();delete globalThis.window})
  await room.solo('',0)
  for(let n=0;n<8;n++){
    assert.equal(connectPortrait(room,n),true)
    const state=room.state,actor=state.seats.find(q=>q.id===state.pair)
    assert.equal(state.seats.length,2)
    assert.equal(actor.portrait,n)
    assert.ok(actorLabels[n].startsWith(actor.name))
    assert.equal(room.lines.tracks.video,null)
    assert.equal(room.lines.tracks.audio,null)
    assert.equal(connectPortrait(room,n),true)
    assert.equal(room.state.pair,actor.id)
  }
  assert.equal(connectPortrait(room,8),false)
  assert.equal(connectPortrait(room,-1),false)
  assert.equal(room.state.seats.length,2)
  room.soloMode=false
  assert.equal(connectPortrait(room,1),false)
})

test('switching in a larger cast respects the existing seats and audio connections',async t=>{
  globalThis.window={}
  const room=new Room()
  t.after(()=>{room.close();delete globalThis.window})
  await room.solo('',3)
  const seats=room.state.seats.map(q=>q.id)
  room.setMultiple(true)
  assert.ok(connectPortrait(room,0))
  assert.ok(connectPortrait(room,2))
  assert.ok(connectPortrait(room,0))
  assert.deepEqual(room.state.seats.map(q=>q.id),seats)
  assert.deepEqual(room.state.connections,[seats[1],seats[3]])
  assert.equal(room.state.pair,seats[1])
})

test('wordless moves around zero stay on the same side of the other person',()=>{
  assert.equal(stepTowardActor(320,20,true),5)
  assert.equal(stepTowardActor(5,20,true),null)
  assert.equal(stepTowardActor(5,20,false),320)
  assert.equal(stepTowardActor(80,20,true),35)
  assert.equal(stepTowardActor(170,0,false),180)
  assert.equal(stepTowardActor(180,0,false),null)
})
