import assert from 'node:assert/strict'
import test from 'node:test'
import {Room,Roster,audioConnections,visualAudience} from '../room.js'
import {Tubes} from '../tubes.js'

function edgeCount(s){
  let directed=0
  for(const q of s.seats){
    const targets=audioConnections(s,q.id)
    assert.equal(new Set(targets).size,targets.length)
    for(const id of targets){
      assert.notEqual(q.id,id)
      assert.ok(audioConnections(s,id).includes(q.id))
    }
    directed+=targets.length
  }
  return directed/2
}

test('Talk to all makes a star and Everyone makes a complete graph on every screen',()=>{
  const board=new Roster('Host',4)
  const speaker=board.add('Speaker')
  const listener=board.add('Listener')
  board.act(listener.id,{op:'connect',id:board.host})
  const receipt=listener.line
  const mode=kind=>board.act(speaker.id,{op:'floor',kind,previous:board.floor?.key})
  function check(links){
    for(const {id} of board.seats){
      const s=board.view(id)
      assert.equal(edgeCount(s),links)
      if(s.floor?.kind==='one'&&id!==speaker.id)assert.deepEqual(audioConnections(s,id),[speaker.id])
      if(s.floor)assert.equal(audioConnections(s,speaker.id).length,s.seats.length-1)
      assert.equal(JSON.stringify(s).includes(receipt),false)
    }
  }
  mode('one')
  check(6)
  const late=board.add('Guest')
  check(7)
  mode('all')
  check(28)
  board.remove(late)
  check(21)
  board.remove(board.seats.find(q=>q.agent))
  check(15)
  mode('off')
  check(1)
  assert.equal(listener.line,receipt)
  assert.deepEqual(audioConnections(board.view(listener.id),listener.id),[board.host])
  mode('one')
  board.remove(speaker)
  assert.equal(board.floor,null)
  check(1)
})

test('room routes agree on both ends, keep mic consent and never authorize room-wide chat',t=>{
  globalThis.window={}
  const host=new Room(),guest=new Room(),third=new Room()
  t.after(()=>{for(const r of [host,guest,third])r.close();delete globalThis.window})
  const board=host.board=new Roster('Host',2)
  const a=board.add('A'),b=board.add('B')
  const sync=()=>{
    for(const [room,q] of [[guest,a],[third,b]])room._apply(board.view(q.id),q.line,q.ticket)
  }
  host._broadcast()
  host.connect(a.id)
  sync()
  const receipt=host.line
  for(const r of [host,guest]){
    r.lines.tracks.audio={stop(){}}
    r.lines.local={getTracks:()=>[]}
  }
  host.floor('one')
  sync()
  const h=board.host
  assert.deepEqual([...host.lines.routes.keys()],[a.id,b.id])
  assert.equal(host.lines.routes.get(a.id).line,receipt)
  assert.equal(guest.lines.routes.get(h).line,receipt)
  assert.equal(host.lines.routes.get(b.id).line,third.lines.routes.get(h).line)
  assert.equal(guest.lines.routes.get(h).sendMic,false)
  assert.equal(host.lines.routes.get(a.id).sendMic,true)
  assert.equal(guest.lines.routes.has(b.id),false)
  assert.equal(third.lines.tracks.audio,null)
  host.floor('all')
  sync()
  for(const r of [host,guest,third]){
    assert.equal(r.lines.routes.size,2)
    assert.ok([...r.lines.routes.keys()].every(id=>!board.find(id).agent))
  }
  assert.equal(guest.lines.routes.get(b.id).line,third.lines.routes.get(a.id).line)
  assert.ok(guest.broadcastPending())
  assert.ok([...guest.lines.routes.values()].every(q=>!q.sendMic))
  guest.joinBroadcast()
  assert.ok([...guest.lines.routes.values()].every(q=>q.sendMic))
  const sent=[],received=[]
  host.lines.send=(data,id)=>{sent.push(id);return true}
  host.onMessage=m=>received.push(m)
  assert.equal(host.send('private'),true)
  assert.deepEqual(sent,[a.id])
  assert.equal(third.send('should fail'),false)
  host._data(b.id,{type:'say',line:third.lines.routes.get(h).line,text:'no'})
  host._data(a.id,{type:'say',line:receipt,text:'yes'})
  assert.deepEqual(received,[{from:a.id,text:'yes'}])
  host.floor('off')
  sync()
  assert.deepEqual([...host.lines.routes.keys()],[a.id])
  assert.equal(host.line,receipt)
  assert.equal(third.lines.routes.size,0)
})

test('both canvas views show all agent links and only current speakers drive waves',t=>{
  const noop=()=>{}
  let tubes
  t.after(()=>tubes?.close())
  for(const [name,value] of Object.entries({
    devicePixelRatio:1,matchMedia:()=>({matches:false,addEventListener:noop,removeEventListener:noop}),
    requestAnimationFrame:()=>1,cancelAnimationFrame:noop,MediaStream:class {}
  })){
    const was=Object.getOwnPropertyDescriptor(globalThis,name)
    Object.defineProperty(globalThis,name,{value,configurable:true})
    t.after(()=>was?Object.defineProperty(globalThis,name,was):delete globalThis[name])
  }
  const board=new Roster('Host',2)
  const speaker=board.add('Speaker').id
  const change=kind=>board.act(speaker,{op:'floor',kind,previous:board.floor?.key})
  const anchors=new Map(board.seats.map((q,i)=>[q.id,{x:50+i*100,y:50+(i%2)*200}]))
  const g={setTransform:noop,clearRect:noop,beginPath:noop,moveTo:noop,stroke:noop,bezierCurveTo:noop,
    quadraticCurveTo:noop,createLinearGradient:()=>({addColorStop:noop})}
  const views=[false,true].map(across=>({anchors,canvas:{getContext:()=>g},across,w:500,h:400}))
  tubes=new Tubes()
  function render(n){
    const state=board.view(board.host)
    const players=state.seats.map((q,i)=>({...q,bot:q.agent,number:i+1,connections:audioConnections(state,q.id)}))
    tubes.set({...state,players},views)
    for(const view of tubes.views)assert.equal(view.links.length,n)
    assert.equal(tubes.channels.size+tubes.monitors.size,n)
    return state
  }
  change('all')
  const all=render(6)
  tubes.level(speaker,12,visualAudience(all,speaker))
  tubes.tick(30)
  for(const view of tubes.views)assert.equal(view.links.filter(link=>link.channel.active).length,3)
  change('one')
  const star=render(3)
  for(const view of tubes.views)assert.ok(view.links.every(link=>!link.channel.active))
  tubes.level(speaker,14,visualAudience(star,speaker))
  tubes.tick(60)
  for(const view of tubes.views)assert.ok(view.links.every(link=>link.channel.active))
  change('off')
  render(0)
})
