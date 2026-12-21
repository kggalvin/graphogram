import {clean} from './signals.js?v=2'
import {newCode, validCode} from './inbox.js?v=2'

// Increment when a prototype changes so the previous test remains comparable.
export const build = '2026.12.20.2'
export const prefix = 'gamebrain.response.v1.'
const invitation = 'gamebrain.playtest.v1'
const ownKey = game => prefix + 'mine.' + build + '.' + game

function read(storage, key) {
  try { return clean(JSON.parse(storage.getItem(key))) }
  catch { return null }
}

export function mine(game) {
  try { return read(localStorage, ownKey(game)) }
  catch { return null }
}

export function save(game, answers) {
  const key = ownKey(game)
  const previous = mine(game)
  if (!previous && loadRows().length >= 2000) throw Error('Inbox full.')
  const record = clean({...answers, v:1, id:previous?.id || newCode(), game, build,
    updated:new Date().toISOString()})
  if (!record) throw Error('Check the rating and answers.')
  localStorage.setItem(key, JSON.stringify(record))
  return record
}

// Local entries and other people's responses have separate namespaces.
// One key per record avoids losing unrelated ratings when two tabs save.
export function loadRows(storage = localStorage) {
  const rows = []
  for (const key of Object.keys(storage)) {
    if (!key.startsWith(prefix)) continue
    const record = read(storage, key)
    if (record) rows.push({key, source:key.slice(prefix.length).split('.')[0], record})
  }
  return rows
}

export function collect(records, source, storage = localStorage) {
  if (!['file','live'].includes(source) || !Array.isArray(records) || !records.length || records.length > 2000)
    throw Error('Choose a Game Deck export with 1–2,000 answers.')
  const batch = records.map(clean)
  if (batch.includes(null)) throw Error('Invalid response. Nothing imported.')
  const known = new Map(loadRows(storage).map(row => [row.record.id,row]))
  const writes = new Map()
  for (const record of batch) {
    const previous = known.get(record.id)
    if (previous) {
      const prior = previous.record
      if (prior.game !== record.game || prior.build !== record.build) throw Error('Conflicting response ID.')
      if (previous.source === 'mine' || record.updated <= prior.updated) {
        // Only acknowledge a duplicate live delivery when the saved content matches.
        if (source === 'live' && JSON.stringify(prior) !== JSON.stringify(record)) throw Error('Stale or conflicting answer.')
        continue
      }
    } else if (known.size >= 2000) throw Error('Inbox full. Back up and remove old responses.')
    const key = previous?.key || prefix + source + '.' + record.id
    writes.set(key,JSON.stringify(record))
    known.set(record.id,{key,source,record})
  }
  const undo = new Map()
  try {
    for (const [key,value] of writes) {
      const before = storage.getItem(key)
      storage.setItem(key,value)
      undo.set(key,before)
    }
  } catch (error) {
    for (const [key,prior] of [...undo].reverse()) {
      if (prior === null) storage.removeItem(key)
      else storage.setItem(key,prior)
    }
    throw error
  }
  return writes.size
}

export function download(filename, value) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}))
  const a = document.createElement('a')
  a.download = filename
  a.href = url
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}

// Invitation fragments only appear on the lobby. Gameplay owns its URLs.
// Forget the link after six hours or when this browser tab is closed.
export function acceptInvite(code,timeline=false) {
  if (!validCode(code)) throw Error('Invalid playtest link.')
  sessionStorage.setItem(invitation, JSON.stringify({code, timeline, player:newCode().slice(0,10), share:'', until:Date.now() + 6*60*60*1000}))
}
export function leaveTest() {
  sessionStorage.removeItem(invitation)
}
export function currentInvite() {
  try {
    const invite = JSON.parse(sessionStorage.getItem(invitation))
    if (validCode(invite?.code) && invite.until > Date.now()) return invite
  } catch {}
  return null
}
export function playtest() {
  return currentInvite()?.code || null
}
export function sharing(mode) {
  const invite=currentInvite()
  if(!invite?.timeline || !['','actions','text'].includes(mode)) throw Error('Invalid invitation.')
  sessionStorage.setItem(invitation,JSON.stringify({...invite,share:mode}))
}
