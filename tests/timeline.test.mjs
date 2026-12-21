import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createLog,logs,deleteLog,eventRow} from '../deck/timeline.js'
import {acceptInvite,currentInvite,leaveTest,sharing} from '../deck/responses.js'

class Storage{
  getItem(k){return this[k]??null}
  setItem(k,v){this[k]=String(v)}
  removeItem(k){delete this[k]}
}
const player='fa34bd930a'
const intro={player,game:'lobby',text:false}

test('invitation consent is per session and starts off, including when reopening the same invitation',()=>{
  globalThis.sessionStorage=new Storage()
  try{
    const code='c'.repeat(32)
    acceptInvite(code)
    assert.throws(()=>sharing('text'))
    acceptInvite(code,true)
    const guest=currentInvite()
    assert.equal(guest.share,'')
    sharing('actions')
    assert.equal(currentInvite().share,'actions')
    sharing('text')
    assert.equal(currentInvite().share,'text')
    acceptInvite(code,true)
    assert.notEqual(currentInvite().player,guest.player)
    assert.equal(currentInvite().share,'')
    leaveTest()
    assert.equal(currentInvite(),null)
  }finally{delete globalThis.sessionStorage}
})

test('two guests share one timeline with separate text permissions and no unapproved fields',()=>{
  const storage=new Storage()
  const host=createLog(storage)
  assert.equal(logs(storage).length,0)
  for(const bad of [null,{},'broken',{...intro,text:1},{...intro,player:'host'},{...intro,game:'constructor'}])
    assert.equal(host.connect(bad),undefined)
  const a=host.connect(intro),b=host.connect({...intro,player:'bcde123456',text:true})
  const click={type:'click',game:'green',detail:'Hat',token:'secret',player:'host',at:'fake'}
  a(click)
  const line={type:'text',game:'improv',detail:'A new story'}
  a(line)
  b(line)
  const log=logs(storage)[0]
  assert.equal(log.events.length,4)
  assert.equal(log.events[2].title,'Green Screen')
  assert.equal(log.events[2].player,player)
  assert.ok(Number.isFinite(Date.parse(log.events[2].at)))
  assert.ok(!JSON.stringify(log).includes('secret'))
  assert.equal(log.events[3].player,'bcde123456')
  host.close()
  assert.equal(a(click),false)
  deleteLog(log.id,storage)
  assert.equal(logs(storage).length,0)
})

test('timeline rejects secrets, invalid types, disallowed text and failed writes',()=>{
  for(const detail of ['sk-privateKEY','https://example.test/','a'.repeat(32),'Bearer abc','password=test','secret=123','me@example.com']){
    assert.equal(eventRow({game:'improv',type:'text',detail},player,true),undefined)
  }
  assert.equal(eventRow({game:'lobby',type:'url',detail:'hi'},player,true),undefined)
  assert.equal(eventRow({game:'lobby',type:'ai',detail:'my private line'},player,false),undefined)
  const host=createLog({setItem(){throw Error('full')}})
  assert.throws(()=>host.connect(intro),/storage full/)
  assert.equal(host.log.events.length,0)
})

test('older guests and saved timelines show generic routing without changing text consent',()=>{
  const storage=new Storage()
  const message={game:'improv',type:'ai',detail:'improv · studio/private-model · ok · 90 ms'}
  const withReply={...message,detail:message.detail+' · First act · Second act'}
  const meta='improv · gateway · ok · 90 ms'
  assert.equal(eventRow(message,player,false).detail,meta)
  assert.equal(eventRow(withReply,player,false),undefined)
  assert.equal(eventRow(withReply,player,true).detail,meta+' · First act · Second act')
  const log={v:1,id:'old',events:[message,withReply]}
  storage.setItem('gamebrain.timeline.v1.old',JSON.stringify(log))
  assert.deepEqual(logs(storage)[0].events.map(e=>e.detail),[meta,meta+' · First act · Second act'])
  assert.equal(storage.getItem('gamebrain.timeline.v1.old'),JSON.stringify(log))
})
