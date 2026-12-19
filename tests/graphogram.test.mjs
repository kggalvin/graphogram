import test from 'node:test'
import assert from 'node:assert/strict'
import {circleLayout, frustum, unit, turnStep} from '../panorama.js'
import {bust} from '../people.js'
import {wallBands} from '../interior.js'
import {demoCode, Roster} from '../room.js'

test('Both bottom corners meet the field ring at every size and bearing',()=>{
  for(let count=1;count<=8;count++)for(let pct=70;pct<=150;pct+=5){
    const {radius,width,viewRadius}=circleLayout(512,count,pct/100)
    const base=radius-width*116/210
    for(let angle=0;angle<360;angle+=turnStep){
      const {x,y}=unit(angle)
      for(const sign of [-1,1]){
        const d=Math.hypot(base*x-sign*y*width/2,base*y+sign*x*width/2)
        assert.ok(Math.abs(d-viewRadius)<1e-8)
      }
      assert.ok(Math.abs(frustum({angle}).depth({x,y}))<1e-8)
    }
  }
  assert.equal(turnStep*24,360)
})

test('Every wall band spans one seat and overlaps mix both seats',()=>{
  for(let n=2;n<=8;n++){
    const people=Array.from({length:n-1},(_,i)=>({player:{number:i+2},delta:(i+1)*360/n-180}))
    const bands=wallBands({span:180},people)
    assert.equal(bands.length,n-1)
    for(const b of bands)assert.ok(Math.abs(b.right-b.left-360/n)<1e-8)
  }
  const pair=[{player:{number:2},delta:-15},{player:{number:3},delta:15}]
  const result=wallBands({span:90},pair)
  assert.deepEqual(result.map(x=>x.mask),[2,6,4])
  assert.deepEqual(result,wallBands({span:90},pair.reverse()))
})

test('Solo starts with three agents and can grow to eight seats',()=>{
  const table=new Roster('Guest',3)
  assert.equal(table.seats.length,4)
  while(table.seats.length<8)table.act(table.host,{op:'add'})
  assert.equal(table.seats.filter(q=>q.agent).length,7)
})

test('Room identity is stable across the directory and index URLs',async()=>{
  const path='https://example.org/graphogram/'
  const code=await demoCode(new URL(path))
  assert.equal(await demoCode(new URL(path+'index.html')),code)
  assert.notEqual(await demoCode(new URL('https://example.org/other/')),code)
})

test('All eight placeholder poses use a compact, valid triangle mesh',()=>{
  for(let i=0;i<8;i++){
    const {points,faces}=bust(i)
    assert.ok(points.every(Number.isFinite))
    assert.equal(faces.length%3,0)
    assert.ok(faces.length>0 && faces.length/3<1000)
    assert.ok(faces.every(index=>index<points.length/3))
  }
})
