import test from 'node:test'
import assert from 'node:assert/strict'
import {Tubes} from '../tubes.js'

// Simulate a single audio capture and two simultaneous canvas projections.
function draw(t,players,me,pair){
  const noop=()=>{}
  let tubes
  t.after(()=>tubes?.close())
  const globals={
    devicePixelRatio:1,
    matchMedia:()=>({matches:false,addEventListener:noop,removeEventListener:noop}),
    requestAnimationFrame:()=>1,cancelAnimationFrame:noop,MediaStream:class {}
  }
  for(const [name,value] of Object.entries(globals)){
    const original=Object.getOwnPropertyDescriptor(globalThis,name)
    Object.defineProperty(globalThis,name,{value,configurable:true})
    t.after(()=>original?Object.defineProperty(globalThis,name,original):delete globalThis[name])
  }
  const audio={
    createMediaStreamSource:()=>({connect:noop,disconnect:noop}),
    createAnalyser:()=>({context:audio,disconnect:noop,getFloatTimeDomainData:samples=>samples.fill(.1)})
  }
  const meters=[]
  tubes=new Tubes({audio},(level,to)=>meters.push({level,to}))
  const anchors=new Map(players.map(({id},i)=>[id,{x:60+i*90,y:i%2?380:40}]))
  const views=[false,true].map(across=>{
    const g={clearRect:noop,setTransform:noop,beginPath:noop,moveTo:noop,bezierCurveTo:noop,
      quadraticCurveTo:noop,stroke:noop,createLinearGradient:()=>({addColorStop:noop})}
    return {across,anchors,w:600,h:440,canvas:{getContext:()=>g}}
  })
  const state={players,me,pair}
  const update=()=>tubes.set(state,views)
  update()
  return {tubes,state,meters,update}
}

for(const bot of [true,false]){
  test('one mic animates three '+(bot?'agent':'human')+' lines in both views independent of chat focus',t=>{
    const track={readyState:'live',enabled:true}
    const ids=['a','b','c']
    const others=ids.map(id=>({id,bot,sendMic:true,connections:bot?[]:['me']}))
    const players=[{id:'me',connections:ids,stream:{getAudioTracks:()=>[track]}},...others]
    const {tubes,state,meters,update}=draw(t,players,'me',bot?'c':null)
    tubes.tick(20)
    assert.deepEqual(meters[0].to,ids)
    for(const view of tubes.views){
      assert.equal(view.links.length,3)
      assert.ok(view.links.every(line=>line.channel.active&&line.channel.outgoing.power[0]>0))
    }
    state.pair='a'
    others[1].sendMic=false
    update()
    tubes.readMeter()
    tubes.tick(40)
    assert.deepEqual(meters.at(-1).to,['a','c'])
    assert.equal(tubes.channels.get('b').active,false)
    assert.equal(tubes.channels.get('c').active,true)
  })
}

test('observers see remote waves to agents on either side of the speaker ID and no duplicate human line',t=>{
  const {tubes}=draw(t,[
    {id:'me',connections:['m']},{id:'m',connections:['me','a','x','z']},
    {id:'a',bot:true,connections:[]},{id:'x',connections:['m']},{id:'z',bot:true,connections:[]}
  ],'me',null)
  tubes.level('m',12,['me','a','x','z'])
  tubes.tick(20)
  for(const view of tubes.views){
    assert.equal(view.links.length,4)
    assert.ok(view.links.every(line=>line.channel.active))
  }
})
