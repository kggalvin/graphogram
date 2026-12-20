import {games, summarize, brief} from './signals.js?v=1'
import {collect, loadRows, download, prefix} from './responses.js?v=1'
import {newCode, startInbox} from './inbox.js?v=1'

const $ = id => document.getElementById(id)
const element = (tag, text = '') => {
  const el = document.createElement(tag)
  el.textContent = text
  return el
}
const groups = {solo:'Solo', pair:'Two people', group:'Three or more'}
const sources = {mine:'This browser', live:'Playtest link', file:'Imported'}
const status = message => $('notice').textContent = message
const again = r => r.replayCount ? r.replayYes + '/' + r.replayCount : '–'
const number = (n, word) => n + ' ' + word + (n === 1 ? '' : 's')
let rows = [], summary, stop, code

for (const [id,game] of Object.entries(games)) $('game').add(new Option(game.title,id))
for (const id of ['source','game','build']) $(id).onchange = () => { status(''); refresh() }

function renderSignals(key) {
  const panel = $(key)
  panel.replaceChildren()
  for (const {label,count,answered} of summary[key]) {
    const line = element('div')
    line.className = 'stat'
    line.append(element('span',label),element('b',count + ' / ' + answered))
    panel.append(line)
  }
  if (!panel.children.length) panel.append(element('p','No selections yet.'))
}

function perGame(result) {
  const tr = element('tr'),th = element('th'),detail = element('details')
  th.scope = 'row'
  detail.append(element('summary',result.title))
  for (const cut of [...result.groups,...result.builds]) {
    const label = groups[cut.group] || 'Build ' + cut.build
    detail.append(element('p', label + ' · ' + number(cut.count,'rating') + ' · ' + cut.average + '/5' +
      (cut.replayCount ? ' · ' + again(cut) + ' would play again' : '')))
  }
  th.append(detail)
  tr.append(th,element('td',result.count),element('td',result.average + '/5'),element('td',again(result)))
  return tr
}

function renderAnswers() {
  $('answers').replaceChildren()
  if (!$('view').parentElement.open) return
  for (const {source,key,record:r} of rows) {
    const row = element('div'),cell = element('div'),remove = element('button','Remove')
    row.className = 'answer'
    const title = games[r.game].title
    cell.append(element('strong',title + ' · ' + r.stars + '/5'))
    cell.append(element('p',[sources[source],new Date(r.updated).toLocaleString(),groups[r.group],
      r.replay && 'Play again? ' + r.replay].filter(Boolean).join(' · ')))
    for (const [q, choices] of [['Keep',r.keep],['Friction',r.snag],['Try',r.wish]]) {
      if (choices.length) cell.append(element('p',q + ' · ' + choices.join(', ')))
    }
    if (r.note) cell.append(element('p',r.note))
    remove.setAttribute('aria-label','Remove response for ' + title)
    remove.onclick = () => {
      if (!confirm('Remove this ' + title + ' response from this browser? This cannot recall shared copies.')) return
      localStorage.removeItem(key)
      refresh()
    }
    row.append(cell,remove)
    $('answers').append(row)
  }
}
$('view').parentElement.ontoggle = renderAnswers

function refresh() {
  let all
  try { all = loadRows() }
  catch { status('Browser storage unavailable. Allow storage to collect answers.'); return }
  const build = $('build').value
  $('build').replaceChildren(new Option('All builds',''))
  for (const version of [...new Set(all.map(r => r.record.build))].sort().reverse()) {
    $('build').add(new Option('Build ' + version,version,false,version === build))
  }
  rows = all.filter(({record,source}) => (!$('game').value || record.game === $('game').value) &&
    (!$('source').value || source === $('source').value) && (!$('build').value || record.build === $('build').value))
    .sort((a,b) => b.record.updated.localeCompare(a.record.updated))
  summary = summarize(rows.map(row => row.record))
  $('empty').hidden = !!rows.length
  $('empty').querySelector('h2').textContent = all.length ? 'No matches' : 'No ratings yet'
  $('report').hidden = !rows.length
  $('view').textContent = 'Review ' + number(rows.length,'response')
  renderAnswers()
  $('brief').value = brief(summary)
  $('count').textContent = summary.responses
  $('average').textContent = rows.length ? (rows.reduce((sum,x) => sum + x.record.stars,0) / rows.length).toFixed(1) : '–'
  const answered = rows.filter(x => x.record.replay)
  $('again').textContent = answered.length ? answered.filter(x => x.record.replay === 'yes').length + ' / ' + answered.length : '–'
  $('rows').replaceChildren(...summary.games.map(perGame))
  const ideas = [...summary.tests]
  if (summary.remix) ideas.push(summary.remix)
  if (!ideas.length && summary.keep.length) ideas.push('Keep “' + summary.keep[0].label + '” while you try a single change.')
  if (!ideas.length && summary.wish.length) ideas.push('Test a variation with ' + summary.wish[0].label.toLowerCase() + '.')
  if (!ideas.length) ideas.push('Ask which action to keep and what got in the way in the next playtest.')
  $('ideas').replaceChildren(...ideas.map(text => element('p',text)))
  for (const key of ['keep','snag','wish']) renderSignals(key)
}
window.addEventListener('pageshow', refresh)
window.addEventListener('storage', e => { if (!e.key || e.key.startsWith(prefix)) refresh() })
refresh()

function receive(raw) {
  try {
    const saved = collect([raw], 'live')
    if (saved) {
      refresh()
      status('Answer received for ' + games[raw.game].title + '.')
    }
    return true
  } catch {
    status('Could not save an answer. Check for an older edit or a full inbox.')
    return false
  }
}

function closeInbox() {
  stop?.()
  stop = code = null
  $('live').hidden = $('share').hidden = true
  $('intro').hidden = $('start').hidden = false
  $('start').textContent = 'Start playtest'
  $('url').value = ''
}

function start() {
  try {
    const probe = 'gamebrain.write-test'
    localStorage.setItem(probe,'1')
    localStorage.removeItem(probe)
  } catch {
    status('Could not start. Allow browser storage and check available space.')
    return
  }
  stop?.()
  code ||= newCode()
  $('start').hidden = $('intro').hidden = true
  $('live').hidden = false
  $('share').hidden = true
  status('')
  stop = startInbox(code,receive,state => {
    if (state === 'opening') $('state').textContent = 'Connecting…'
    else if (state === 'ready') {
      $('state').textContent = 'Open · ' + code.slice(0,6)
      $('share').hidden = false
      const lobby = document.querySelector('meta[name="playtest-lobby"]')?.content || new URL('./', location.href).href
      $('url').value = lobby + '#playtest=' + code
      $('copyInvite').textContent = 'Copy link'
    } else if (state === 'taken') {
      closeInbox()
      status('Link already in use. Start a new playtest and share the new link.')
    } else {
      $('state').textContent = 'Inbox offline. Reconnect or import files.'
      $('start').hidden = false
      $('start').textContent = 'Reconnect'
      $('share').hidden = true
    }
  })
}
$('start').onclick = start
$('stop').onclick = closeInbox
window.addEventListener('pagehide', closeInbox)

async function copy(button, input) {
  try {
    await navigator.clipboard.writeText(input.value)
    const previous = button.textContent
    button.textContent = 'Copied'
    button.disabled = true
    setTimeout(() => { button.textContent = previous; button.disabled = false }, 1600)
  } catch {
    if (input === $('brief')) input.parentElement.open = true
    input.focus()
    input.select()
    status('Select Copy in your browser to copy the highlighted text.')
  }
}
$('copyInvite').onclick = () => copy($('copyInvite'),$('url'))
$('copy').onclick = () => copy($('copy'),$('brief'))
$('export').onclick = () => download('gamebrain-summary.json',{v:1,...summary})
$('backup').onclick = () => download('gamebrain-answers.json',loadRows().map(row => row.record))
$('import').onclick = () => $('file').click()
$('file').onchange = async () => {
  const files = [...$('file').files]
  $('file').value = ''
  if (!files.length) return
  try {
    if (files.length > 100 || files.reduce((sum,f) => sum + f.size,0) > 8000000) throw Error()
    const records = []
    for (const file of files) {
      const data = JSON.parse(await file.text())
      if (!Array.isArray(data) || !data.length || records.length + data.length > 2000) throw Error()
      for (const record of data) records.push(record)
    }
    const n = collect(records,'file')
    status(number(n,'answer') + ' added or updated. Existing answers counted once.')
  } catch {
    status('Check the answer files and storage space. Import up to 2,000 answers or 8 MB at once. Use original answers, not a summary.')
  }
  refresh()
}
