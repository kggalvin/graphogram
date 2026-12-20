import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {Room,Roster,inviteCode,audience} from '../room.js'
import {bust} from '../people.js'
import {micLevel} from '../tubes.js'

test('invite codes consist of three easy-to-type letters',()=>{
  for(let i=0;i<100;i++)assert.match(inviteCode(),/^[A-HJ-NP-Z]{3}$/)
})

function connection(){
  const c=new EventEmitter()
  Object.assign(c,{open:true,label:'graphogram-v1',serialization:'binary',packets:[]})
  c.send=raw=>c.packets.push(JSON.parse(raw))
  c.deliver=message=>c.emit('data',JSON.stringify(message))
  c.close=()=>{c.open=false}
  return c
}

test('Bright and Wireframe use separate topologies and share the same pose',()=>{
  for(let i=0;i<8;i++){
    const bright=bust(i)
    const detail=bust(i,{},'wireframe')
    assert.deepEqual(bright.eyes,detail.eyes)
    assert.ok(detail.points.length>bright.points.length*5)
    assert.equal(detail.faces.length%4,0)
    assert.ok(detail.faces.every(id=>id<detail.points.length/3))
    assert.ok(detail.points.every(Number.isFinite))
    assert.equal(bust(i).faces,bright.faces)
  }
})

test('Release cancels queued drag previews and commits the final angle immediately',()=>{
  const room=new Room()
  room.state={reset:3}
  room.conn=connection()
  room.move(40)
  room.move(200)
  room.move(-.37,7)
  assert.deepEqual([...room.adjustments.keys()],[])
  assert.deepEqual(room.conn.packets.map(p=>p.action.angle),[40,359.6])
  assert.equal(room.conn.packets.at(-1).action.commit,7)
})

test('Host and guest agree on final placement and ignore old moves after re-spacing',()=>{
  const board=new Roster('Host',2)
  const guest=board.add('Guest').id
  const bot=board.seats[1].id
  board.act(guest,{op:'move',angle:366.19,reset:0,commit:7})
  board.act(board.host,{op:'placeAgent',id:bot,angle:-40,commit:true})
  assert.equal(board.view(guest).confirm,7)
  assert.deepEqual(board.view(guest).seats,board.view(board.host).seats)
  assert.ok(Math.abs(board.find(guest).angle-6.2)<1e-7)
  assert.equal(board.find(bot).angle,320)
  assert.ok(board.find(bot).placed>board.find(guest).placed)
  board.act(board.host,{op:'space'})
  const before=board.find(guest).angle
  board.act(guest,{op:'move',angle:2,reset:0,commit:8})
  assert.equal(board.find(guest).angle,before)
})

test('Old room snapshots cannot rewind the view',()=>{
  const room=new Room(),conn=connection(),applied=[]
  room._apply=s=>{applied.push(s.snapshot);room.state=s}
  room._outgoing(conn)
  for(const snapshot of [2,5,3,5,6])conn.deliver({type:'state',state:{snapshot,me:'a'}})
  assert.deepEqual(applied,[2,5,6])
})

test('Mic readings are bounded with a floor for silence',()=>{
  assert.equal(micLevel([0,0,0]),0)
  assert.equal(micLevel([-.002,.002]),0)
  assert.ok(micLevel([.01])<micLevel([.12]))
  assert.equal(micLevel([-1,1]),15)
})

test('Meter relay binds sender identity and forwards only authorized activity metadata',()=>{
  const room=new Room()
  const board=room.board=new Roster('Host')
  const guest=board.add('Speaker').id,observer=board.add('Observer').id
  board.act(guest,{op:'connect',id:board.host})
  room.state=board.view(board.host)
  const sender=connection(),listener=connection()
  room._incoming(sender)
  const [link]=room.links
  link.id=guest
  room.links.add({id:observer,conn:listener})
  sender.deliver({type:'meter',from:observer,level:10,to:[observer,board.host],samples:[1,2,3]})
  assert.deepEqual(listener.packets,[{type:'meter',from:guest,level:10,to:[board.host]}])
  for(const level of [16,-10,.5,null,'11'])sender.deliver({type:'meter',level,to:[]})
  assert.equal(listener.packets.length,1)
  sender.deliver({type:'meter',level:-1,to:[board.host]})
  assert.deepEqual(listener.packets.at(-1),{type:'meter',from:guest,level:-1,to:[]})
  assert.equal(sender.packets.length,0)
})

test('Guests can open and end room audio without mutating private connections',()=>{
  const board=new Roster('Host',1)
  const speaker=board.add('Speaker'),listener=board.add('Listener')
  board.act(listener.id,{op:'connect',id:board.host})
  const line=listener.line
  board.act(listener.id,{op:'floor',kind:'all'})
  assert.deepEqual(audience(board.view(board.host),board.host),[speaker.id,listener.id])
  board.act(speaker.id,{op:'floor',kind:'one',by:listener.id,previous:board.floor.key})
  assert.deepEqual(audience(board.view(listener.id),listener.id),[speaker.id])
  assert.throws(()=>board.act(board.host,{op:'floor',kind:'off',previous:'stale'}))
  board.remove(speaker)
  assert.equal(board.floor,null)
  assert.equal(listener.line,line)
  assert.deepEqual(audience(board.view(board.host),board.host),[listener.id])
})

test('Cue requests are bounded, ephemeral and attributed to the sending seat',()=>{
  const cues=[]
  const room=new Room({onCue:(...a)=>cues.push(a)})
  const board=room.board=new Roster('Host')
  const guest=board.add('Guest')
  const sender=connection()
  room._incoming(sender)
  ;[...room.links][0].id=guest.id
  for(const kind of ['other','count','count'])sender.deliver({type:'cue',kind,from:board.host})
  assert.deepEqual(cues,[['count',240,guest.id]])
  assert.equal(sender.packets.length,1)
  assert.equal(sender.packets[0].from,guest.id)
  assert.equal('cue' in board.view(guest.id),false)
})
