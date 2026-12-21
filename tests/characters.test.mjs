import test from 'node:test'
import assert from 'node:assert/strict'
import {Conversation,stageDirection} from '../conversation.js'
import {characters} from '../characters.mjs'
import {agentNames} from '../agents.js'
import {AgentMemory} from '../agent-memory.js'

function stage(t) {
  const conversation = new Conversation()
  const requests = [], prompts = []
  const session = {url:'https://adapter.invalid',code:'temporary',until:Date.now()+60000}
  const before = globalThis.fetch
  const memory = new Map()
  globalThis.localStorage={getItem:k=>memory.get(k)??"[]",setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)}
  const adapter = {
    paired:true,
    reply:()=>'Minute '+requests.length+' is missing. Can you spare one?',
    conversation, requests, prompts, memory
  }
  globalThis.sessionStorage = {getItem:()=>adapter.paired ? JSON.stringify(session) : null}
  globalThis.fetch = async (url,{body,signal})=>{
    requests.push(JSON.parse(body))
    const text = await adapter.reply(signal)
    return {ok:true,json:async()=>({text})}
  }
  conversation.model = {
    async createChatCompletion(messages) {
      prompts.push(messages)
      return prompts.length===1?'Try the clock by the stairs.':'Look, the walking minute hand is here.'
    },exit(){}
  }
  t.after(()=>{
    conversation.close()
    globalThis.fetch=before
    delete globalThis.sessionStorage
    delete globalThis.localStorage
  })
  return adapter
}

test('each paired portrait gets a generated opening followed by its own short replies',async t=>{
  const {conversation,requests}=stage(t)
  assert.equal(characters.length,agentNames.length)
  assert.equal(new Set(characters).size,8)
  for (const seat of characters.keys()) {
    const scene={count:8,angle:180,multiple:true}
    const opening=await conversation.ask(seat,'',undefined,scene)
    const start=requests.at(-1)
    assert.equal(start.task,'character')
    assert.match(start.input.context,/8 seats.*opposite each other.*First contact/)
    assert.deepEqual(start.input,{
      seat:String(seat),moment:'opening',text:'',previous:'',context:start.input.context
    })
    await conversation.ask(seat,'I only have thirty seconds.',undefined,{...scene,angle:10,change:'nearer'})
    const turn=requests.at(-1).input
    assert.match(turn.context,/side by side.*moved closer/)
    assert.deepEqual(turn,{
      seat:String(seat),moment:'reply',text:'I only have thirty seconds.',previous:opening,context:turn.context
    })
  }
})

test('no previous player text, pairing code or other seat’s memory enters a request',async t=>{
  const adapter=stage(t)
  const {conversation,requests}=adapter
  adapter.reply=()=>'Round '+requests.length+' '+'A'.repeat(260)
  await conversation.ask(1,'First private line.')
  await conversation.ask(1,'B'.repeat(1300))
  assert.equal(requests[1].input.text.length,1200)
  assert.ok(requests[1].input.previous.length<=192)
  assert.doesNotMatch(JSON.stringify(requests[1]),/First private|temporary/)
  await conversation.ask(2,'A different partner.')
  assert.equal(requests[2].input.previous,'')
  conversation.reset()
  await conversation.ask(2,'New connection.')
  assert.equal(requests[3].input.previous,'')
})

test('offline replies use the matching card without replaying human history or uploading local memory',async t=>{
  const adapter=stage(t)
  const {conversation,requests,prompts}=adapter
  adapter.paired=false
  assert.equal(await conversation.ask(5,''),'')
  await conversation.ask(5,'I am keeping the windows closed.')
  await conversation.ask(5,'Why?')
  assert.equal(requests.length,0)
  assert.equal(prompts.length,2)
  assert.ok(prompts[1][0].content.includes(characters[5]))
  assert.ok(prompts[1][0].content.includes('Try the clock by the stairs.'))
  assert.doesNotMatch(JSON.stringify(prompts[1]),/windows closed/)
  adapter.paired=true
  await conversation.ask(5,'Can the forest hear me?')
  assert.equal(requests[0].input.previous,'')
})

test('a failed paired opening falls back immediately, and replies still work locally',async t=>{
  const adapter=stage(t)
  adapter.reply=()=>{throw Error('Offline')}
  const {conversation,prompts}=adapter
  assert.equal(await conversation.ask(0,''),'')
  assert.equal(prompts.length,0)
  assert.equal(await conversation.ask(0,'Is it time for applause?'),'Try the clock by the stairs.')
  assert.equal(prompts.length,1)
})

test('switching away aborts the old request and discards a response already in flight',async t=>{
  const adapter=stage(t)
  const {conversation,requests}=adapter
  const started=Promise.withResolvers(), response=Promise.withResolvers()
  adapter.reply=signal=>{
    started.resolve(signal)
    return response.promise
  }
  const cancelled=conversation.ask(4,'Please turn left.')
  const signal=await started.promise
  conversation.reset()
  assert.ok(signal.aborted)
  response.resolve('This line is too late.')
  assert.equal(await cancelled,undefined)
  assert.equal(conversation.previous,null)
  adapter.reply=()=>'Stand perfectly still.'
  assert.equal(await conversation.ask(4,'Another take.'),'Stand perfectly still.')
  assert.equal(requests[1].input.previous,'')
})

test('an opening keeps the invitation after a short interjection',async t=>{
  const adapter=stage(t)
  const line='Listen! A cough. Will you clap before the machine starts?'
  adapter.reply=()=>line
  assert.equal(await adapter.conversation.ask(0,''),line)
})

test('context uses public events, excludes room secrets, and varies its playable action on retry',()=>{
  const scene={count:5,angle:70,returning:true,change:'joined',step:'guess',
    name:'private name',id:'private id',code:'private code',mic:'private mic',symbol:'private answer'}
  const context=stageDirection(scene,true,0,1)
  assert.match(context,/5 seats.*Reconnected.*joined.*Blind Spot/)
  assert.doesNotMatch(context,/private (?:name|id|code|mic|answer)/)
  assert.ok(context.length<=420)
  assert.notEqual(stageDirection(scene,true,1,1),context)
  assert.match(stageDirection({hum:true},true,0,1),/held a note/)
})

test('openings stay fresh across reconnections, new clients, seats and repeated model output',async t=>{
  const adapter=stage(t), {conversation,requests,memory}=adapter
  const original='The musicians have dropped every single page of music.'
  adapter.reply=()=>original
  assert.equal(await conversation.ask(0,''),original)
  conversation.reset()
  const next=new Conversation()
  t.after(()=>next.close())
  adapter.reply=()=>'THE MUSICIANS HAVE DROPPED EVERY SINGLE chair!'
  assert.equal(await next.ask(7,'',undefined,{returning:true}),'')
  assert.equal(requests.length,3)
  assert.notEqual(requests[1].input.context,requests[2].input.context)
  assert.match(requests[1].input.context,/Reconnected/)
  assert.doesNotMatch(JSON.stringify([...memory]),/musicians|chair/i)
  adapter.reply=()=>requests.length===4?original:'Which instrument gets the last seat?'
  assert.equal(await next.ask(0,''),'Which instrument gets the last seat?')
  assert.equal(requests.length,5)
})

test('a local answer cannot repeat a paired opening and never starts on its own',async t=>{
  const adapter=stage(t), {conversation,prompts,requests}=adapter
  adapter.reply=()=>'Try the clock by the stairs.'
  await conversation.ask(4,'')
  adapter.paired=false
  assert.equal(await conversation.ask(4,''),'')
  assert.equal(prompts.length,0)
  assert.equal(await conversation.ask(4,'What now?'),'Look, the walking minute hand is here.')
  assert.equal(prompts.length,2)
  assert.equal(requests.length,1)
})

test('solo memory requires consent, follows the character across visits, pauses and forgets',async t=>{
  const {conversation,requests,memory}=stage(t)
  const seat={id:'first-visit',agent:true,portrait:2}
  const book=new AgentMemory(true)
  assert.equal(book.active(seat),null)
  assert.equal(memory.size,0)
  await conversation.ask(2,'Before consent',undefined,{},book.active(seat))
  assert.equal('memory' in requests.at(-1).input,false)
  book.set(seat,true)
  await conversation.ask(2,'We agreed to split the proceeds.',undefined,{change:'nearer'},book.active(seat))
  assert.equal('memory' in requests.at(-1).input,false)
  assert.equal(book.active(seat).size,1)
  assert.ok(memory.has('gamebrain.scene.v1.graphogram.solo.2'))
  assert.equal(book.active({...seat,portrait:1}),null)
  book.close()
  conversation.reset()
  const again=new AgentMemory(true)
  const newSeat={...seat,id:'another-visit'}
  await conversation.ask(2,'',undefined,{returning:true},again.active(newSeat))
  const recalled=requests.at(-1).input
  assert.equal(recalled.previous,'')
  assert.ok(recalled.memory.includes('split the proceeds'))
  assert.doesNotMatch(recalled.memory,/Before consent|first-visit|another-visit/)
  assert.equal(JSON.parse(recalled.memory).turns[0].event,'Moved closer')
  again.set(newSeat,false)
  assert.equal(new AgentMemory(true).active(newSeat),null)
  conversation.reset()
  await conversation.ask(2,'Paused.',undefined,{},again.active(newSeat))
  assert.equal('memory' in requests.at(-1).input,false)
  again.forgetAll()
  assert.equal(new AgentMemory(true).get(newSeat),undefined)
  assert.ok(![...memory.values()].some(v=>v.includes('split the proceeds')))
})

test('a shared room never loads solo history or mixes two private partners',async t=>{
  const {conversation,requests,memory}=stage(t)
  const a={id:'one',agent:true,portrait:5}, b={...a,id:'two'}
  const solo=new AgentMemory(true)
  solo.set(a,true)
  solo.active(a).record('Solo private line','Solo answer.')
  const persisted=[...memory]
  const room=new AgentMemory(false)
  assert.equal(room.active(a),null)
  room.set(a,true)
  room.set(b,true)
  room.active(a).record('The trees are watching.','Can they keep quiet?')
  assert.equal(room.active(b).size,0)
  assert.notEqual(room.active(a).key,room.active(b).key)
  assert.equal(room.active({...a,agent:false}),null)
  assert.deepEqual([...memory],persisted)
  await conversation.ask(5,'',undefined,{returning:true},room.active({...a}))
  assert.match(requests.at(-1).input.memory,/trees are watching/)
  assert.doesNotMatch(requests.at(-1).input.memory,/Solo private/)
  const prior=room.active(a)
  room.close()
  assert.equal(prior.size,0)
  const next=new AgentMemory(false)
  assert.equal(next.active(a),null)
  next.set(a,true)
  assert.equal(next.active(a).size,0)
  assert.notEqual(next.active(a).key,prior.key)
  assert.deepEqual([...memory].filter(([k])=>!k.startsWith('gamebrain.recent.')),persisted)
})

test('a forgotten turn cannot be restored by a delayed model response',async t=>{
  const adapter=stage(t)
  const {conversation,requests}=adapter
  const q={id:'old',agent:true,portrait:7}
  const book=new AgentMemory(true)
  book.set(q,true)
  const started=Promise.withResolvers(), late=Promise.withResolvers()
  adapter.reply=()=>{started.resolve();return late.promise}
  const result=conversation.ask(7,'The erased line.',undefined,{},book.active(q))
  await started.promise
  conversation.reset()
  book.forget(q)
  late.resolve('Too late.')
  assert.equal(await result,undefined)
  assert.equal(requests.length,1)
  book.set(q,true)
  assert.equal(book.active(q).size,0)
})

test('failed and rejected duplicate generations never enter remembered history',async t=>{
  const adapter=stage(t)
  const seat={id:'agent',agent:true,portrait:0}
  const book=new AgentMemory(false)
  book.set(seat,true)
  const {conversation}=adapter
  const active=book.active(seat)
  adapter.reply=()=>{throw Error('Offline')}
  assert.equal(await conversation.ask(0,'',undefined,{},active),'')
  assert.equal(active.size,0)
  adapter.reply=()=>'Somebody unplugged the applause.'
  await conversation.ask(0,'',undefined,{},active)
  assert.equal(active.size,1)
  assert.equal(await conversation.ask(0,'Duplicate.',undefined,{},active),'')
  assert.equal(active.size,1)
})

test('a gesture continues the last exchange without a new opening or a fabricated player line',async t=>{
  const {conversation,requests}=stage(t)
  let previous=await conversation.ask(2,'')
  for(const scene of [{gesture:'nearer',change:'nearer',count:2,angle:45},{hum:true}]){
    const response=await conversation.ask(2,'',undefined,scene)
    const input=requests.at(-1).input
    assert.equal(input.moment,'gesture')
    assert.equal(input.previous,previous)
    assert.equal(input.text,'')
    assert.match(input.context,scene.hum?/held a note/:/moved closer/)
    assert.doesNotMatch(input.context,/First contact/)
    previous=response
  }
  assert.equal(stageDirection({},false,0,1),stageDirection({},false,0,2))
})
