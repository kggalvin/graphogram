import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter,once} from 'node:events'
import {newCode,validCode,startInbox,sendFeedback} from '../games/inbox.js'

function channel(label='gamebrain-feedback-v1',serialization='raw'){
  const c=new EventEmitter()
  c.label=label
  c.serialization=serialization
  c.out=[]
  c.send=raw=>c.out.push(raw)
  c.close=()=>{
    if(c.closed)return
    c.closed=true
    c.emit('close')
  }
  return c
}

function network(){
  const broker=new EventEmitter()
  class Peer extends EventEmitter {
    constructor(id){
      super()
      this.id=id
      broker.emit('peer',this)
    }
    connect(destination,options){
      this.destination=destination
      return this.client=channel(options.label,options.serialization)
    }
    destroy(){this.destroyed=true;this.emit('close')}
  }
  return {load:async()=>({Peer}),next:async()=>(await once(broker,'peer'))[0]}
}

async function inbox(t,receive){
  const net=network(),code=newCode(),states=[]
  const stop=startInbox(code,receive,state=>states.push(state),net.load)
  t.after(stop)
  const host=await net.next()
  host.emit('open')
  assert.deepEqual(states,['opening','ready'])
  assert.ok(!host.id.includes(code))
  return {host,net,code,stop,states}
}

test('only complete lowercase invitation codes are accepted',async()=>{
  const codes=new Set(Array.from({length:40},newCode))
  assert.equal(codes.size,40)
  for(const code of codes)assert.ok(validCode(code))
  for(const bad of [null,false,1,{},['a'.repeat(32)],' ABC','a'.repeat(31),'A'.repeat(32),'a'.repeat(33),'a'.repeat(32)+'\n'])
    assert.equal(validCode(bad),false)
  let touched=false
  const unreachable=()=>{touched=true;throw Error('Network touched')}
  await assert.rejects(sendFeedback('short',{},unreachable))
  await assert.rejects(sendFeedback(newCode(),{note:'🌒'.repeat(2100)},unreachable),/oversized/)
  assert.equal(touched,false)
})

test('one independent sender per submission, resolved only on a positive storage receipt',async t=>{
  const records=[]
  const {host,net,code}=await inbox(t,record=>{records.push(record);return record.save})
  const ids=new Set()
  for(const save of [true,false]){
    const record={save,rating:4}
    const result=sendFeedback(code,record,net.load)
    const guest=await net.next()
    guest.emit('open')
    assert.equal(guest.destination,host.id)
    ids.add(guest.id)
    const incoming=channel()
    host.emit('connection',incoming)
    guest.client.emit('open')
    guest.client.emit('open')
    assert.deepEqual(guest.client.out,[JSON.stringify(record)])
    incoming.emit('data',guest.client.out[0])
    assert.deepEqual(incoming.out,[save?'saved':'rejected'])
    incoming.emit('data',guest.client.out[0])
    assert.equal(incoming.closed,true)
    guest.client.emit('data',incoming.out[0])
    if(save)await result
    else await assert.rejects(result)
    assert.ok(guest.destroyed&&guest.client.closed)
  }
  assert.equal(ids.size,2)
  assert.equal(records.length,2)
})

test('malformed messages, media and foreign channels cannot reach the receiver',async t=>{
  let received=0
  const {host}=await inbox(t,()=>{received++;throw Error('storage unavailable')})
  for(const c of [channel('gameplay'),channel(undefined,'json')]){
    host.emit('connection',c)
    assert.ok(c.closed)
  }
  const call=channel()
  host.emit('call',call)
  assert.ok(call.closed)
  for(const data of [null,{},new Uint8Array(4),'[1,2]','null','{','"invalid"',JSON.stringify({x:'🌒'.repeat(2100)}),'{}']){
    const c=channel()
    host.emit('connection',c)
    c.emit('data',data)
    assert.ok(c.closed||c.out[0]==='rejected')
    c.emit('data','{}')
    assert.ok(c.closed)
  }
  assert.equal(received,1)
})

test('concurrency, burst and idle limits bound each host, stop releases all channels',async t=>{
  t.mock.timers.enable({apis:['setTimeout','Date']})
  const {host,stop}=await inbox(t,()=>assert.fail('stopped inbox accepted data'))
  const connect=()=>{const c=channel();host.emit('connection',c);return c}
  const pending=Array.from({length:12},connect)
  assert.ok(pending.every(c=>!c.closed))
  assert.ok(connect().closed)
  t.mock.timers.tick(12000)
  assert.ok(pending.every(c=>c.closed))
  for(let i=0;i<36;i++)connect().close()
  assert.ok(connect().closed)
  t.mock.timers.tick(10001)
  const accepted=connect()
  assert.ok(!accepted.closed)
  stop()
  stop()
  assert.ok(accepted.closed&&host.destroyed)
  accepted.emit('data','{}')
  assert.ok(connect().closed)
})

test('interrupted signaling, duplicate host and slow library load terminate cleanly',async t=>{
  const {host,states}=await inbox(t,()=>false)
  host.emit('error',{type:'webrtc'})
  assert.ok(!host.destroyed)
  host.emit('disconnected')
  assert.ok(host.destroyed)
  assert.deepEqual(states,['opening','ready','offline'])

  const code=newCode(),net=network(),duplicate=[]
  startInbox(code,()=>false,s=>duplicate.push(s),net.load)
  const other=await net.next()
  other.emit('error',{type:'unavailable-id'})
  assert.deepEqual(duplicate,['opening','taken'])
  assert.ok(other.destroyed)

  t.mock.timers.enable({apis:['setTimeout']})
  const stalled=()=>new Promise(()=>{})
  const result=sendFeedback(code,{rating:4},stalled)
  const opening=[]
  startInbox(code,()=>false,s=>opening.push(s),stalled)
  t.mock.timers.tick(12000)
  await assert.rejects(result)
  assert.deepEqual(opening,['opening','offline'])
})
