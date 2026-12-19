import test from 'node:test'
import assert from 'node:assert/strict'
import {circleLayout, frustum, unit, turnStep} from '../panorama.js'
import {bust} from '../people.js'
import {interior,wallBands} from '../interior.js'
import {demoCode, Roster} from '../room.js'

test('Both bottom corners meet the field ring at every size and bearing',()=>{
  for(let count=1;count<=8;count++)for(let pct=70;pct<=180;pct+=5){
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

test('Default equals the previous 150% and wider sizes keep the ring clear',()=>{
  for(let n=2;n<=8;n++){
    const layout=circleLayout(512,n)
    assert.deepEqual(layout,circleLayout(512,n,1.5))
    assert.ok(circleLayout(512,n,1).width<layout.width)
    const largest=circleLayout(512,n,1.8)
    assert.ok(largest.width>layout.width && largest.baseRadius>0)
  }
})

test('Shoulder contact survives changes of screen size, POV and bearing',()=>{
  for(const [w,h] of [[390,240],[1366,210],[1800,335]]){
    for(const n of [2,4,6,8])for(const scale of [.7,1,1.5,1.8])for(const far of [20,75,220]){
      const layout=circleLayout(500,n,scale)
      const room=interior({angle:179,far},w,h,layout)
      // Two facing neighbors straddle the 360° seam. Their outer
      // shoulder tips meet on the circle at this half-angle.
      const pixel=layout.width/210
      const half=Math.atan2(87*pixel,layout.baseRadius+36*pixel)*180/Math.PI
      for(const ratio of [.8,1,1.15]){
        const players=[-1,1].map((side,i)=>({number:i+2,angle:(359+ratio*side*half)%360}))
        const [a,b]=players.map(p=>room.project(p,players))
        assert.equal(a.width,b.width)
        assert.ok(Math.abs((b.x-a.x)/(a.width*174/210)-ratio)<1e-8)
        assert.ok(a.foot<=h && a.foot-a.width*232/210>=0)
      }
    }
  }
})

test('Across samples beams behind the heads, including the viewer and overlaps',()=>{
  const viewer={number:1,angle:0,near:0,far:75}
  const opposite={number:2,angle:180,near:0,far:75}
  const neighbor={number:3,angle:90,near:0,far:75}
  const layout=circleLayout(512,3)
  const room=interior(viewer,1200,250,layout)
  const players=[viewer,opposite,neighbor]
  for(const dpr of [1,1.5,2]){
    const mask=angle=>{
      const x=room.screenX(angle)*dpr
      return wallBands(room,players,dpr).find(b=>b.left<=x&&b.right>x)?.mask||0
    }
    assert.equal(mask(0),1)
    assert.equal(mask(90),4)
    assert.equal(mask(45),0)
    neighbor.angle=15
    assert.equal(mask(0),5)
    assert.deepEqual(wallBands(room,players,dpr),wallBands(room,[...players].reverse(),dpr))
    neighbor.angle=90
  }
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
