import {test} from 'node:test'
import assert from 'node:assert/strict'
import {create,add,change,view,tick} from '../shape-tag/engine.mjs'
import {pack,unpack,overlap,shutter,period,bars} from '../shape-tag/snap.mjs'
const start=12000
const mask=Uint8Array.from({length:4096},(_,i)=>i%3===1?1:0)
function room(n=3){
 const {r,p}=create('ABC','one',false,start)
 for(let i=1;i<n;i++)add(r,'guest'+i,start)
 const act=(seat,op,b={},time=start)=>change(r,r.players[seat],{op,turn:r.current,...b},time)

 return {r,p,act}
}
test('Masks round trip with one bit per pixel and no source images',()=>{
 assert.deepEqual(unpack(pack(mask)),mask)
 assert.equal(pack(mask).length,684)
 for(const a of [null,{},'     ', 'a'.repeat(684),'A'.repeat(683)+'='])assert.equal(unpack(a),null)
 assert.equal(pack(new Uint8Array(4096)),null)
 assert.equal(overlap(mask,mask),100)
 assert.equal(overlap([1,0,1],[1,1,0]),33)
 assert.equal(overlap([1,1,1],[0,1,0]),33)
})
test('Eight random beats, no duplicates or double-scoring, only the host starts',()=>{
 const {r,p,act}=room(8)
 assert.throws(()=>act(1,'cut'))
 act(0,'cut',{mode:'random'})
 const deck=view(r,p,start).show.cards
 assert.equal(new Set(deck).size,bars)
 for(const player of r.players)assert.deepEqual(view(r,player,start).show.cards,deck)
 assert.throws(()=>act(1,'submit',{bar:0,score:50}))
 for(let i=0;i<bars;i++){
   act(0,'submit',{bar:i,score:50},start+shutter(i))
   act(0,'submit',{bar:i,score:100},start+shutter(i))
 }
 assert.equal(p.score,400)
 tick(r,start+shutter(7)+3001)
 assert.equal(r.phase,'results')
 act(0,'cut',{},start+40000)
 assert.equal(p.score,0)
})
test('Tag takes turns, shows one transient outline and never awards a setter points',()=>{
 for(const n of [2,3,4,5,6,7,8]){
   const {r,p,act}=room(n)
   act(0,'cut',{input:'hands'})
   act(0,'cut',{mode:'tag'})
   const limit=r.take.limit
   assert.equal(limit%n,0)
   for(let i=0;i<limit;i++){
     const setter=i%n,other=(setter+1)%n
     const time=start+shutter(i*2)
     assert.throws(()=>act(other,'submit',{bar:i,outline:pack(mask)},time))
     assert.throws(()=>act(setter,'submit',{bar:i,score:100},time))
     act(setter,'submit',{bar:i,outline:pack(mask)},time)
     const t=view(r,p,time).show
     assert.equal(t.outline,pack(mask))
     assert.ok(t.hands)
     for(let j=0;j<n;j++)if(j!==setter)act(j,'submit',{bar:i,score:40},time+period)
     tick(r,time+period+1900)
     if(i<limit-1)assert.equal(r.take.outline,undefined)
   }
   tick(r,start+shutter(limit*2-1)+3001)
   assert.equal(r.phase,'results')
   assert.equal(r.take.outline,undefined)
   assert.ok(r.players.every(q=>q.score===40*(limit-limit/n)))
 }
})
test('Pause freezes the shutter. A missed setter never substitutes another target or awards points',()=>{
 const {r,p,act}=room()
 act(0,'cut',{mode:'tag'})
 act(0,'pause',{},start+3000)
 assert.equal(view(r,p,start+20000).show.elapsed,3000)
 act(0,'pause',{},start+23000)
 assert.throws(()=>act(1,'submit',{bar:0,score:60},start+20000+shutter(1)),/No pose/)
 assert.equal(r.players[1].score,0)
 act(2,'leave',{},start+30000)
 assert.equal(r.phase,'lineup')
})
test('One viewfinder in solo Snap. A partner joins only for Tag.',()=>{
 const {r,p}=create('ABC','You',true,start)
 const cut=mode=>change(r,p,{op:'cut',turn:r.current,mode},start)
 assert.equal(r.take.solo,true)
 cut('random')
 assert.equal(r.take.solo,true)
 assert.throws(()=>change(r,p,{op:'submit',turn:r.current,bar:0,bot:r.players[1].id,score:50},start+shutter(0)))
 tick(r,start+shutter(7)+3001)
 cut();cut('tag')
 assert.equal(r.take.solo,false)
 assert.equal(r.take.leaders.length,2)
})
test('Rush shares an eight-pose sequence, and a guest cannot change the camera',()=>{
 const {r,p,act}=room(2)
 assert.throws(()=>act(1,'cut',{input:'hands'}))
 act(0,'cut',{mode:'rush'})
 const a=view(r,p,start),b=view(r,r.players[1],start)
 assert.equal(a.show.mode,'rush')
 assert.deepEqual(a.show.cards,b.show.cards)
 assert.equal(a.show.limit,8)
 assert.ok(a.players.every(player=>!('token' in player)))
 act(0,'submit',{bar:0,score:71},start+shutter(0))
 assert.equal(view(r,r.players[1],start+shutter(0)).players[0].score,71)
})
