import {currentInvite,sharing,leaveTest} from './responses.js?v=3'
import {streamEvents} from './inbox.js?v=2'
import {eventRow,playerTitle,recordingDetail} from './timeline.js'
import {startCapture} from './capture.js'
import {mountRecorder} from './recorder.js'

export function participant(invite,game,lobby){
  const box=document.createElement('div')
  box.id='deck-guest'
  const root=box.attachShadow({mode:'open'})
  root.innerHTML='<style>'+
    ':host{all:initial;display:block;font:14px/1.4 Arial,sans-serif;color:#171717;letter-spacing:normal}'+
    (lobby?'':':host{position:fixed;bottom:max(8px,env(safe-area-inset-bottom));left:8px;z-index:2147483644;max-width:calc(100vw - 16px)}')+
    'details{background:white;border:1px solid #777;border-radius:10px;max-width:460px;overflow:auto;max-height:80dvh;box-shadow:0 2px 8px #0002}'+
    'summary,button,label{cursor:pointer;font:inherit}summary{padding:6px 10px;font-weight:bold}summary[data-live]{background:#fbe2de;color:#711}'+
    'details[data-record] section>p:first-child,details[data-record] #textLabel{display:none}section{padding:0 12px 12px}p{margin:6px 0}button{border:1px solid #999;background:white;border-radius:7px;padding:8px;color:inherit;margin:4px 4px 4px 0}'+
    '#share{color:white;background:#171717;border-color:#171717}label{display:block}input{vertical-align:middle}'+
    '</style><details><summary></summary><section><p>Share clicks and AI activity on Game Deck in this tab. The host saves a timestamped timeline in their browser and can download it. Stop any time. Sent events stay with the host.</p>'+
    '<label id="textLabel"><input id="text" type="checkbox"> Include supported gameplay text and AI replies</label>'+
    '<button id="share">Share events</button><button id="exit">Leave playtest</button>'+
    '<p role="status"></p><div id="record"></div></section></details>'
  const $=s=>root.querySelector(s)
  const details=$('details'),summary=$('summary'),text=$('#text'),button=$('#share'),notice=$('p[role]')
  details.open=lobby&&!invite.share
  text.checked=invite.share==='text'
  let disconnect,cleanup,send,tracking=false
  function title(){
    summary.textContent=(tracking?'Sharing events':disconnect?'Connecting…':'Playtest')+' · '+playerTitle(invite.player)
    summary.toggleAttribute('data-live',tracking)
  }
  function emit({type,detail}){
    if(!send||currentInvite()?.player!==invite.player)return
    const row=eventRow({type,detail,game:game()},invite.player,text.checked)
    if(row)send({game:row.game,type:row.type,detail:row.detail})
  }
  const recorder=mountRecorder($('#record'),event=>{
    details.toggleAttribute('data-record',event.action==='started')
    if(event.action==='started')details.open=true
    emit({type:'recording',detail:recordingDetail(event)})
  })
  details.ontoggle=()=>{if(recorder.active)details.open=true}
  function stop(ending=false){
    cleanup?.()
    cleanup=null
    emit({type:'stop',detail:ending?'Left page':'Stopped sharing'})
    send=null
    disconnect?.()
    disconnect=null
    tracking=false
    text.disabled=false
    button.textContent='Share events'
    title()
  }
  function remember(mode){
    try{sharing(mode);return true}catch{notice.textContent='Could not save this preference. Leave the playtest to clear this invitation.';return false}
  }
  function connect(){
    const mode=text.checked?'text':'actions'
    if(!remember(mode))return
    text.disabled=true
    button.textContent='Stop sharing'
    notice.textContent=''
    disconnect=streamEvents(invite.code,{player:invite.player,text:text.checked,game:game()},deliver=>{
      tracking=true
      send=deliver
      title()
      cleanup=startCapture({emit,text:text.checked,game:lobby?'':game()})
    },()=>{
      stop()
      remember('')
      notice.textContent='Sharing stopped. The host may have ended the playtest.'
    })
    title()
  }
  function exit(){
    destroy()
    leaveTest()
    const banner=document.getElementById('testBanner')
    if(banner)banner.hidden=true
  }
  function destroy(){
    clearTimeout(expiry)
    recorder.close()
    stop(true)
    box.remove()
  }
  const expiry=setTimeout(exit,Math.max(0,invite.until-Date.now()))
  $('#exit').onclick=exit
  button.onclick=()=>{
    if(!disconnect)return connect()
    stop()
    remember('')
  }
  const banner=document.getElementById('testBanner')
  if(banner)banner.after(box)
  else document.body.append(box)
  title()
  if(invite.share==='actions'||invite.share==='text')connect()
  return destroy
}
