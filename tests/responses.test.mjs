import {test} from 'node:test'
import assert from 'node:assert/strict'
import {loadRows,collect,build} from '../games/responses.js'

const make = (id,stars = 3) => ({
  v:1, id:String(id).padStart(32,'0'), stars, build, game:'mafia', updated:'2026-12-20T11:01:00.000Z'
})
class Storage {
  getItem(k) {return this[k] ?? null}
  setItem(k,v) {this[k] = v}
  removeItem(k) {delete this[k]}
}

test('one copy after edits, retries, imports, and a stale invitation delivery',() => {
  const storage = new Storage(), a = make(1), newer = {...a,updated:'2026-12-20T11:02:00.000Z',stars:4}
  assert.equal(collect([a],'live',storage),1)
  assert.equal(collect([a],'live',storage),0)
  assert.equal(collect([a],'file',storage),0)
  assert.equal(collect([newer],'live',storage),1)
  assert.equal(collect([a],'file',storage),0)
  assert.throws(() => collect([a],'live',storage),/Stale/)
  assert.deepEqual(loadRows(storage).map(x=>x.record.stars),[4])
})

test('ID conflicts, invalid responses or full storage do not silently alter a previous test',() => {
  const storage = new Storage()
  collect([make(1)],'file',storage)
  const before = loadRows(storage)
  assert.throws(() => collect([make(2),{...make(1),game:'hmm'}],'file',storage))
  assert.throws(() => collect([make(2),make(3,9)],'file',storage))
  let writes = 0
  storage.setItem = (k,v) => {
    if (++writes === 2) throw Error('full')
    storage[k] = v
  }
  assert.throws(() => collect([make(2),make(3)],'file',storage),/full/)
  assert.deepEqual(loadRows(storage),before)
})

test('unrelated browser state and unknown answer fields never enter the playtest records',() => {
  const storage = new Storage()
  storage.setItem('gamebrain.elsewhere',JSON.stringify(make(2)))
  collect([{...make(1),token:'discard',name:'discard',room:'discard'}],'live',storage)
  assert.equal(loadRows(storage).length,1)
  assert.ok(!JSON.stringify(loadRows(storage)).includes('discard'))
})
