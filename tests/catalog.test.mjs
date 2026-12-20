import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {games} from '../games/signals.js'

const lobby = readFileSync(new URL('../games/index.html', import.meta.url), 'utf8')

test('Every game and experiment opens its own rating from the lobby', () => {
  const ids = []
  for (const [row,id] of lobby.matchAll(/<tr class="game" id="([^"]+)"[^>]*>[\s\S]*?<\/tr>/g)) {
    assert.ok(row.includes('data-rate="' + id + '"'))
    assert.ok(row.includes(games[id].title))
    ids.push(id)
  }
  assert.equal(ids.length, 15)
  for (const [row,id] of lobby.matchAll(/<li><a href="[^"]*#([^"]+)"[\s\S]*?<\/li>/g)) {
    assert.ok(row.includes('data-rate="' + id + '"'))
    assert.ok(row.includes(games[id].title))
    ids.push(id)
  }
  assert.deepEqual(ids.sort(), Object.keys(games).sort())
  assert.equal(lobby.match(/data-rate="/g).length, ids.length)
})
