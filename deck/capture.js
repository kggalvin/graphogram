import {games} from './signals.js?v=2'
import {listenForTurns} from './interaction.js'

// Controls across all game runtimes use ids or data-do. Neither their visible
// captions nor their values are safe (names, AI dialogue, secret choices).
const safe=new Set(`host join demo solo start leave invite inviteAI invitePerson copy copyInvite cancel close
  help rules previewAI addAI restartAI playClip teaser sound unlock mic cam camera listen voices grade aiCue dismissCue
  color cameraColor voice speak desk sidebar across circle tv settings agent chat reset retry pause
  cut again restart begin quick slow home game next pass nextOffer shuffle browse human ai preview
  pick done post submit reveal repeat credits bot remove add end endAll bye note hum clap cue tube
  shareMic floor joinFloor stopFloor everyone broadcast focus audioMode space hear resetPov resetColors checkVoices
  avatarSize near far light syncAgents blend skin grid single multiple transcribe improvise
  jamPower jamMonitor jamPreset jamTest mode mask palette oneHand extra extra-left extra-right swap echo
  playShapes input scene film filmMove roomSets pickSet resetProps bulletin fetchNews
  surprise expand size treatment another return edit discard send hold blackout once live output mono
  enable full line swap spot clear filmHair newsWindow section`.split(/\s+/))

function action(control,game) {
  const {dataset,id}=control
  if(dataset.rate && Object.hasOwn(games,dataset.rate))return 'Rate '+games[dataset.rate].title
  if(control.matches('a')){
    if(!game||game==='lobby') {
      const key=control.closest('tr.game,li')?.querySelector('[data-rate]')?.dataset.rate
      if(key&&Object.hasOwn(games,key))return 'Open '+games[key].title
    }
    return control.closest('#plates')?'Open experiment':'Link'
  }
  if(safe.has(id))return id
  if(safe.has(dataset.do))return dataset.do
  if(safe.has(dataset.act))return dataset.act
  if(dataset.wear)return 'Wear item'
  if(dataset.place)return 'Choose set'
  if(['pairs','split','reverse','custom'].includes(dataset.rule))return 'rule '+dataset.rule
  if(['gallery','table'].includes(dataset.view))return 'view '+dataset.view
  if(control.closest('#options'))return 'Answer'
  if(control.closest('#guesses'))return 'Award'
  if(control.closest('#tabs'))return 'Collection'
  if(control.closest('.collection'))return 'Exercise'
  if(control.matches('.gear'))return 'Game info'
  if(control.matches('canvas'))return 'Stage'
  if(control.matches('select,input'))return 'Setting'
  if(control.matches('summary'))return 'Details'
  return 'Button'
}

let active
export function startCapture({emit,text,game}) {
  active?.()
  const stop=listenForTurns({emit,text})
  const handler=event=>{
    const target=event.target
    if(!event.isTrusted||!target?.closest||target.closest('#deck-guest,#gateway,dialog.settings form,#messageForm,#message,#reply,#say'))return
    const control=target.closest(event.type==='click'?'button,a,summary,canvas,[role="button"]':
      'select,input[type="range"],input[type="checkbox"],input[type="radio"]')
    if(!control||control.disabled)return
    emit({type:'click',detail:action(control,game)})
  }
  document.addEventListener('click',handler,true)
  document.addEventListener('change',handler,true)
  function cleanup(){
    if(active!==cleanup)return
    active=null
    stop()
    document.removeEventListener('click',handler,true)
    document.removeEventListener('change',handler,true)
  }
  active=cleanup
  return cleanup
}
