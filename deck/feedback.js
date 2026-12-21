import {games, snags, wishes} from './signals.js?v=2'
import {acceptInvite, currentInvite, leaveTest, playtest, save, mine, download, prefix} from './responses.js?v=3'
import {sendFeedback} from './inbox.js?v=2'

const banner = document.getElementById('testBanner')
let inviteError = false, removeGuest, joining
function detach(){
  removeGuest?.()
  removeGuest=joining=null
}
async function mountGuest(){
  const invite=currentInvite()
  if(!invite?.timeline||joining===invite.player)return
  joining=invite.player
  const game=()=>banner?'lobby':activeGame(document.querySelector('[data-rate]')?.dataset.rate||'')
  const {participant}=await import('./participant.js')
  if(currentInvite()?.player===joining&&invite.player===joining&&!removeGuest)
    removeGuest=participant(invite,game,!!banner)
}
window.addEventListener('pagehide', detach)
window.addEventListener('pageshow', mountGuest)

function showInvite() {
  if (!banner) return
  const code = playtest()
  if (inviteError) {
    banner.hidden = false
    banner.textContent = 'Could not join this playtest. Check the link and allow browser storage.'
    return
  }
  banner.hidden = !code
  if (!code) return
  const exit = document.createElement('button')
  exit.textContent = 'Leave playtest'
  exit.onclick = () => { detach(); leaveTest(); showInvite() }
  banner.replaceChildren('Playtest ' + code.slice(0,6) + ' · Choose Rate to send feedback to your host. ', exit)
}

function readInvite() {
  if (!banner || !location.hash.startsWith('#playtest=')) return
  try {
    detach()
    leaveTest()
    const match=location.hash.match(/^#playtest=([a-f0-9]{32})(&events=1)?$/)
    acceptInvite(match?.[1],!!match?.[2])
    inviteError = false
    history.replaceState(null, '', location.pathname + location.search)
  } catch {
    inviteError = true
  }
  showInvite()
  mountGuest()
}
readInvite()
window.addEventListener('hashchange', readInvite)

function activeGame(id) {
  if (id === 'hmm' && new URLSearchParams(location.search).get('game') === 'ants') return 'trail'
  if (id === 'assemblage' && !banner) {
    const hash = location.hash.slice(1)
    if (Object.hasOwn(games, hash)) return hash
  }
  return id
}

function refresh() {
  if (!banner) return
  showInvite()
  for (const button of document.querySelectorAll('[data-rate]')) {
    const id = button.dataset.rate
    const rating = mine(id)?.stars
    const [icon, text] = button.querySelectorAll('span')
    if (icon && text) {
      icon.textContent = rating ? '★' : '☆'
      text.textContent = rating ? rating + '/5' : 'Rate'
    }
    button.setAttribute('aria-label', rating ? 'Edit ' + games[id].title + ' rating, ' + rating + ' of 5' : 'Rate ' + games[id].title)
  }
}
refresh()
window.addEventListener('pageshow', refresh)
window.addEventListener('storage', e => { if (!e.key || e.key.startsWith(prefix)) refresh() })

document.addEventListener('click', e => {
  const button = e.target.closest?.('[data-rate]')
  if (!button) return
  e.preventDefault()
  e.stopPropagation()
  const game = activeGame(button.dataset.rate)
  if (Object.hasOwn(games, game)) openSurvey(game, button)
}, true)

// Use native dialog focus/escape behavior and isolate the form from each game's CSS.
function openSurvey(game, trigger) {
  const el = document.createElement('div')
  const root = el.attachShadow({mode:'open'})
  const old = mine(game)
  const host = inviteError ? null : playtest()
  const {title, mechanics} = games[game]
  const style = document.createElement('style')
  style.textContent = styles
  const dialog = document.createElement('dialog')
  dialog.setAttribute('aria-labelledby', 'question')
  dialog.innerHTML = `
    <form>
      <header>
        <div><small>Game Deck</small><h1 id="question">${title}</h1></div>
        <button type="button" aria-label="Close" id="close">×</button>
      </header>
      <div id="scroll">
        <fieldset id="score">
          <legend>How was it?</legend>
          <div class="stars">${[1,2,3,4,5].map(i => `<label><input type="radio" name="stars" value="${i}" required aria-label="${i} ${i === 1 ? 'star' : 'stars'}" ${old?.stars === i ? 'checked' : ''}><svg viewBox="0 0 32 32" aria-hidden="true"><path d="m16 2 4.3 9 9.8 1.3-7.1 6.9 1.8 9.8-8.8-4.7L7.2 29 9 19.2l-7.1-6.9 9.8-1.3Z"/></svg></label>`).join('')}</div>
          <div class="ends"><span>Missed me</span><span>Loved it</span></div>
        </fieldset>
        <fieldset><legend>Play again?</legend><div id="replay"></div></fieldset>
        <fieldset><legend>What would you keep in a new game?</legend><div id="keep"></div></fieldset>
        <label for="note">Thoughts &amp; improvements</label>
        <textarea id="note" name="note" maxlength="400" placeholder="What worked? What would you change?" rows="2"></textarea>
        <details ${old?.group || old?.snag.length || old?.wish.length ? 'open' : ''}>
          <summary>Short survey <span>Optional</span></summary>
          <fieldset><legend>How many people played?</legend><div id="group"></div></fieldset>
          <fieldset><legend>What got in the way?</legend><div id="snag"></div></fieldset>
          <fieldset><legend>What would you like next?</legend><div id="wish"></div></fieldset>
        </details>
      </div>
      <footer>
        <p id="privacy">${host ? 'Send shares this rating and your answers, including your note, with host ' + host.slice(0,6) + ' over a direct connection. Only send to someone you trust.' : 'Only the stars are required. Saved in this browser. Nothing is sent.'}</p>
        <p role="status" id="status"></p>
        <div class="actions">
          <button type="submit" class="${host ? '' : 'primary'}" value="save">${host ? 'Save here only' : old ? 'Update rating' : 'Save rating'}</button>
          ${host ? '<button type="submit" class="primary" value="send">Send to host</button>' : ''}
        </div>
      </footer>
    </form>`
  root.append(style, dialog)
  document.body.append(el)
  const $ = selector => dialog.querySelector(selector)
  const form = $('form')
  const select = (id, options, multiple = false) => {
    for (const option of options) {
      const [value, label] = Array.isArray(option) ? option : [option,option]
      const tag = document.createElement('label')
      const input = document.createElement('input')
      input.type = multiple ? 'checkbox' : 'radio'
      input.name = id
      input.value = value
      input.checked = multiple ? old?.[id]?.includes(value) : old?.[id] === value
      tag.append(input, label)
      $('#'+id).append(tag)
    }
  }
  select('replay', [['yes','Yes'],['maybe','Maybe'],['no','No']])
  select('keep', mechanics, true)
  select('group', [['solo','Just me'],['pair','Two'],['group','Three or more']])
  select('snag', snags, true)
  select('wish', wishes, true)
  $('#note').value = old?.note || ''
  for (const type of ['keydown','keyup','keypress','click','pointerdown','pointerup']) {
    dialog.addEventListener(type, e => e.stopPropagation())
  }
  $('#close').onclick = () => dialog.close()
  dialog.onclose = () => { el.remove(); trigger.focus({preventScroll:true}) }
  $('details').ontoggle = e => {
    if (e.target.open && e.target.matches(':focus-within')) $('summary').scrollIntoView({block:'start'})
  }
  function finish(record, message, failed = false) {
    const main = $('#scroll')
    main.replaceChildren()
    main.className = 'done'
    const heading = document.createElement('h2')
    heading.textContent = message
    const note = document.createElement('p')
    note.textContent = failed ? 'Your host needs to keep the playtest open. Try again or share the response file.' :
      'You can change this rating here at any time.' + (host ? ' Edits stay here until you send again.' : ' Download it to share it with a playtest host.')
    main.append(heading,note)
    $('#privacy').hidden = true
    $('#status').textContent = ''
    const actions = $('.actions')
    actions.replaceChildren()
    function action(label, handler, cls = '') {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = cls
      b.textContent = label
      b.onclick = handler
      actions.append(b)
      return b
    }
    action('Download answer', () => download('gamebrain-' + game + '.json',[record]))
    if (failed) action('Retry', () => deliver(record))
    action('Done', () => dialog.close(), 'primary').focus()
  }
  async function deliver(record) {
    for (const b of dialog.querySelectorAll('.actions button')) b.disabled = true
    $('#status').textContent = 'Saved here. Connecting to host…'
    try {
      if (playtest() !== host) throw Error('Invitation expired.')
      await sendFeedback(host, record)
      finish(record, 'Received by your host.')
    } catch {
      finish(record, 'Saved here. Delivery unconfirmed.', true)
    }
  }
  form.onsubmit = e => {
    e.preventDefault()
    const data = new FormData(form)
    let record
    try {
      record = save(game, {
        stars:Number(data.get('stars')), replay:data.get('replay') || '', group:data.get('group') || '',
        keep:data.getAll('keep'), snag:data.getAll('snag'), wish:data.getAll('wish'), note:data.get('note')
      })
    } catch {
      $('#status').textContent = 'Could not save. Check browser storage or clear space in Results.'
      return
    }
    refresh()
    if (e.submitter?.value === 'send') {
      for (const input of dialog.querySelectorAll('input,textarea')) input.disabled = true
      deliver(record)
    } else finish(record, 'Rating saved on this device.')
  }
  dialog.showModal()
  dialog.querySelector('input:checked, input[name=stars]').focus({preventScroll:true})
}


// The same control is mounted in the different stage styles.
const styles = `
:host{all:initial}
*{box-sizing:border-box}
dialog{color-scheme:light;background:#fff;color:#191919;border:1px solid;border-radius:16px;padding:0;width:min(460px,94vw);max-width:none;max-height:none;font:15px/1.35 "DM",Arial,sans-serif;letter-spacing:-.015em;text-align:left}
dialog::backdrop{background:rgba(10,10,16,.48)}
form{max-height:min(840px,92dvh);display:flex;flex-direction:column;margin:0}
header,footer{padding:18px 23px;flex:none}
header,.actions,.ends{display:flex;align-items:center;justify-content:space-between;gap:8px}
header{border-bottom:1px solid #ddd;padding-top:15px}
h1,h2,p{margin:0}
small{font-weight:550;font-size:12px;color:#666}
h1{font-size:27px;line-height:1.1;letter-spacing:-.05em;font-weight:580;margin-top:3px}
h2{font-size:21px;letter-spacing:-.035em;font-weight:560}
button,label,summary{cursor:pointer}
button,textarea{font:inherit;color:inherit;letter-spacing:inherit}
button{background:#fff;border:1px solid #bcbcbc;border-radius:8px;min-height:42px;font-weight:550;padding:7px 13px}
#close{font-size:26px;border:0;background:#f3f3f3;min-width:40px;min-height:40px;padding:0}
#scroll{overflow:auto;overscroll-behavior:contain;padding:16px 23px 12px}
fieldset{margin:0 0 18px;min-width:0;padding:0;border:none}
legend,label[for],summary{display:block;padding:0;font-weight:580;font-size:16px;letter-spacing:-.025em}
fieldset div{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
label{position:relative;display:inline-flex;align-items:center}
input{position:absolute;opacity:0;inset:0;margin:0;width:100%;height:100%;cursor:pointer}
label:focus-within,button:focus-visible,summary:focus-visible,textarea:focus-visible{outline:2px solid #134bf4;outline-offset:2px}
fieldset:not(#score) label{border-radius:30px;border:1px solid #c6c6c6;padding:7px 13px;min-height:37px;font-size:14px}
fieldset:not(#score) label:has(:checked),button.primary{background:#171717;border-color:#171717;color:white}
.stars{justify-content:space-between;margin-top:3px}
.stars label{height:48px;flex:1;justify-content:center;border-radius:6px}
.stars svg{width:37px;stroke:#171717;stroke-width:1.4;stroke-linejoin:round;fill:#fff}
.stars label:has(:checked) svg,.stars label:has(~label input:checked) svg{fill:#ffce32}
.ends{font-size:12px;color:#555;margin:0 8px}
summary{list-style:none;display:flex;align-items:center;gap:9px;padding:14px 0 3px;border-top:1px solid #ddd}
summary::-webkit-details-marker{display:none}
summary span{color:#666;font-size:13px;font-weight:400}
summary::after{content:'+';margin-left:auto;font-size:22px}
details[open] summary{padding-bottom:17px}
details[open] summary::after{content:'−'}
textarea{display:block;margin:8px 0 15px;resize:vertical;width:100%;border:1px solid #aaa;border-radius:8px;font-size:16px;padding:10px}
footer{border-top:1px solid #ddd}
p{font-size:13px;color:#525252;margin-bottom:12px}
p:empty{display:none}
.actions{justify-content:flex-end;flex-wrap:wrap}
button.primary{flex-grow:1}
button:disabled{opacity:.55;cursor:wait}
#status{font-weight:600;color:#303030}
.done{padding-block:30px!important}
.done p{margin:10px 0 0;font-size:15px}
@media(hover:hover){
  button:hover,fieldset:not(#score) label:hover{border-color:#161616}
  .stars:has(label:hover) label svg{fill:white}
  .stars:has(label:hover) label:is(:hover,:has(~ label:hover)) svg{fill:#ffce32}
}
@media(max-width:480px),(max-height:620px){
  header,footer{padding:12px 15px}
  h1{font-size:22px}
  #scroll{padding:11px 15px}
  fieldset{margin-bottom:13px}
  .actions{gap:5px}
  button{font-size:14px;padding:7px 10px}
}
@media(max-height:460px){
  form{display:block;overflow-y:auto}
}
`
