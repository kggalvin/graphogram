import {CuePlayer} from './cues.js?v=ef295b7c6dfe'
import {Room,audience,visualAudience,audioConnections} from './room.js?v=audio4'
import {Stage,symbol,symbols,symbolAt,canSeePanel,turnStep} from './stage.js?v=audio4'
import {ClubVoice} from './club-voice.js?v=memory1'
import {SpeechInput} from './speech-input.js?v=995bac9b348a'
import {Conversation} from './conversation.js?v=memory2'
import {AgentMemory} from './agent-memory.js'
import {actorLabels,soloPortrait,connectPortrait,stepTowardActor} from './solo-actor.js?v=2'
import {riddles} from './agents.js?v=memory1'

const $=id=>document.getElementById(id)
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])
const markup=(el,value)=>{if(el._markup!==value){el.innerHTML=value;el._markup=value}}
const shapes={
 bell:'<path d="M2 12h2m3-9v18m4-15v12m4-10v8m4-6v4m3-2h.2"/>',
 knock:'<path d="M2 12h2m3-9v18m4-12v6m4-3h2m2-7v14m3-10v6"/>',
 count:'<path d="M3 3v18m6-15v12m6-12v12m6-12v12"/>',
 human:'<circle cx="12" cy="7" r="4"/><path d="M4 21v-2c0-8 16-8 16 0v2z"/>',
 circle:'<circle cx="12" cy="12" r="5"/><circle cx="12" cy="2.5" r="1.6"/><circle cx="12" cy="21.5" r="1.6"/><circle cx="2.5" cy="12" r="1.6"/><circle cx="21.5" cy="12" r="1.6"/>',
 across:'<path d="M1 12Q12 -2 23 12Q12 26 1 12Z"/><circle cx="12" cy="12" r="4"/>',
 invite:'<circle cx="9" cy="7" r="4"/><path d="M2 21v-2q0-6 7-6t7 6v2M19 8v6m-3-3h6"/>',
 panel:'<rect x="2.5" y="4" width="19" height="16" rx="1"/><path d="M15 4v16"/>',
 mic:'<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3"/>',
 cam:'<rect x="2" y="5" width="13" height="14" rx="2"/><path d="m15 10 7-4v12l-7-4z"/>',
 sound:'<path d="M3 9h4l5-5v16l-5-5H3Z M16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
 leave:'<path d="M10 3H4a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h6M8 12h13m-5-5 5 5-5 5"/>',
 plus:'<path d="M5 12h14M12 5v14"/>',send:'<path d="m3 4 18 8-18 8 3-8Zm3 8h14"/>',
 space:'<path d="M3 5v14m18-14v14M6 12h12m-9-3-3 3 3 3m6-6 3 3-3 3"/>',
 drag:'<path d="M3 12h18m-4-4 4 4-4 4M7 8l-4 4 4 4M12 3v18M9 6l3-3 3 3m-6 12 3 3 3-3"/>'
}
const icon=k=>'<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">'+shapes[k]+'</svg>'
for(const el of document.querySelectorAll('[data-icon]'))el.innerHTML=icon(el.dataset.icon)
const btn=(label,action,cls='btn',v='')=>'<button class="'+cls+'" data-do="'+action+'" data-val="'+esc(v)+'">'+esc(label)+'</button>'
const streams=new Map(),tally=new Set()
let s,room,stage,local={},mode='across',speaking=null,audible=true,puzzle=null,playOnConnect=false
let panel='',status='',noticeTimer,warned=false,rejoinTimer
let preview=null,previewTimer,speechRequest=0
const get=id=>s?.seats.find(q=>q.id===id)
const host=()=>s?.me===s?.host
const projected=q=>preview&&q&&(q.id===s.me||(q.agent&&preview.linked))?{...q,near:preview.near,far:preview.far}:q
const mySeat=()=>projected(get(s?.me))
const partner=()=>get(s?.pair)
const number=q=>s.seats.findIndex(t=>t.id===q.id)+1
const label=q=>String(number(q))
const seat=q=>'Seat '+label(q)
const voice=new ClubVoice({
 onSpeaking:(id,on)=>{speaking=on?id:null;watchSpeech();paintTable()},
 onHum:id=>{
  const q=partner()
  if(!q?.agent||q.id!==id||!hears(id)||!local.mic||!room.sendsTo(id))return
  if(!question&&!puzzle&&$('improvise').checked&&$('transcribe').checked&&conversation.paired())improvise(q,'',true)
 }
})
const conversation=new Conversation(),encounters=new Map()
let memories=null,resumeTimer,voicing=false,question=null,voiceStatus=''
const agentStatus=text=>{if($('agentState').textContent!==text)$('agentState').textContent=text}
const ear=new SpeechInput(agentStatus,(id,text)=>{
 if(partner()?.agent&&s.pair===id&&local.mic&&room.sendsTo(id)&&!room.intent&&!room.ending)submitText(text)
})
function watchSpeech(){
 moveControls()
 clearTimeout(resumeTimer)
 const q=partner()
 const mic=q?.agent&&$('improvise').checked&&local.mic&&room.sendsTo(q.id)&&$('transcribe').checked&&!document.hidden&&
   !room.intent&&!room.ending&&streams.get(s.me)?.getAudioTracks().find(t=>t.readyState==='live')
 if(!mic||voicing||speaking||question){
   ear.stop()
   agentStatus(question?.status||(voicing&&!speaking?voiceStatus:''))
   return
 }
 const delay=voice.quietUntil-performance.now()
 if(delay>0){resumeTimer=setTimeout(watchSpeech,delay+10);return}
 ear.start(q.id,mic,voice.audio)
}
$('transcribe').onchange=watchHum
$('improvise').onchange=()=>{
 if(!$('improvise').checked){
   for(const thread of threads.values())thread.previous=null
   question=null
   conversation.close()
   silence()
 }
 watchHum()
}
document.addEventListener('visibilitychange',watchSpeech)
function watchHum(){
 watchSpeech()
 const q=partner()
 if(q?.agent&&local.mic&&room.sendsTo(q.id)&&hears(q.id)&&$('improvise').checked&&$('transcribe').checked&&conversation.paired())voice.listen(q.id,streams.get(s.me))
 else voice.listen(null)
}
function notice(message){
 if($('panel').open){$('dialogError').textContent=message;return}
 clearTimeout(noticeTimer)
 $('notice').textContent=message
 $('notice').hidden=false
 noticeTimer=setTimeout(()=>$('notice').hidden=true,3800)
}
function modal(key,title,body){
 panel=key
 $('dialogTitle').textContent=title
 $('inside').innerHTML=body
 $('dialogError').textContent=''
 if(!$('panel').open)$('panel').showModal()
}
function close(){panel='';$('panel').close()}
$('panel').onclose=()=>{if(!$('panel').open)panel=''}
const cues=new CuePlayer()
let flash
function receiveCue(kind,delay,from){
 if(!s||!get(from))return
 const ctx=audible&&voice.audio?.state==='running'?voice.audio:null
 cues.play(kind,delay,ctx,title=>{
   const el=$('cueFlash')
   el.hidden=false
   el.textContent=title+(audible&&!ctx?' · Tap to enable sound':'')
   clearTimeout(flash)
   flash=setTimeout(()=>el.hidden=true,typeof title==='string'&&title.length===1?370:1150)
 })
}
// Remote cue events never request permission or resume a suspended context.
for(const event of ['pointerdown','keydown'])document.addEventListener(event,()=>{
 if(audible&&voice.audio?.state!=='running')voice.unlock()
},{capture:true,passive:true})
function roomAudio(){
 const f=s.floor,one=f?.kind==='one',mine=f?.by===s.me
 const who=one?mine?'You':label(get(f.by)):''
 const name=one?who+' to all':'Everyone'
 const pending=room.broadcastPending()
 $('floorNote').hidden=$('floorStatus').hidden=$('floorLive').hidden=$('normal').hidden=!f
 $('joinFloor').hidden=!pending
 $('floorLive').textContent=name+'  ×'
 $('floorLive').title='Return to private audio'
 $('everyone').setAttribute('aria-pressed',String(f?.kind==='all'))
 $('broadcast').setAttribute('aria-pressed',String(one&&mine))
 $('floorNote').textContent=f?one&&!mine?'Only '+who+' can speak.':local.mic?'Everyone hears you.':'Turn on Mic to speak to everyone.':'Cues play for everyone with sound on.'
 if(f&&!s.seats.some(q=>q.id!==s.me&&!q.agent))$('floorNote').textContent='Invite people to share live audio.'
 if(pending)$('floorNote').textContent='Your mic is private. Use Share my mic to join.'
 $('mic').lastElementChild.textContent=local.mic?(f&&!room.canBroadcast()?'Mic held':'Mic on'):'Mic off'
 $('mic').title=f?$('floorNote').textContent:'Only connected seats can hear you.'
 $('mic').disabled=!!local.busy||!!(one&&!mine&&!local.mic)
}
function renderControls(){
 for(const [id,flag,word] of [['mic',local.mic,'Mic'],['cam',local.cam,'Camera'],['sound',audible,'Sound']]){
   $(id).setAttribute('aria-pressed',String(!!flag))
   $(id).lastElementChild.textContent=word+(flag?' on':' off')
   $(id).disabled=id!=='sound'&&!!local.busy
 }
 if(s)roomAudio()
}
// Local changes update the picture on every input. Room coalesces network
// traffic, so older snapshots may arrive while a slider is still moving.
function syncPov(){
 const q=mySeat()
 $('agentLink').hidden=!host()
 $('syncAgents').checked=host()&&(preview?.linked??!!s.syncAgents)
 for(const key of ['near','far']){
   if($(key).valueAsNumber!==q[key])$(key).value=q[key]
   $(key+'Value').textContent=q[key]+'%'
 }
}
function setPov(near,far){
 if(!s)return
 const linked=host()&&$('syncAgents').checked
 preview={near,far,linked}
 clearTimeout(previewTimer)
 previewTimer=setTimeout(()=>{
   preview=null
   if(s){syncPov();paintTable();refreshGame()}
 },1800)
 syncPov();paintTable();refreshGame()
 room.pov(near,far,linked)
}
for(const key of ['near','far'])$(key).oninput=()=>setPov($('near').valueAsNumber,$('far').valueAsNumber)
$('syncAgents').onchange=()=>setPov($('near').valueAsNumber,$('far').valueAsNumber)
$('resetPov').onclick=()=>setPov(0,75)
// A personal display preference. It never alters anyone's lens or room state.
const paletteKey='graphogram.appearance.v3'
function appearance(){
 return {cameraColor:$('cameraColor').value,skin:$('skin').value,blend:$('blend').value,light:$('light').valueAsNumber,
   avatarScale:$('avatarSize').valueAsNumber/100,grid:$('grid').checked}
}
function colorControls(){
 const settings=appearance()
 $('club').classList.toggle('monochrome',settings.cameraColor==='mono')
 const light=settings.light
 $('lightValue').textContent=(light>0?'+':'')+light+'%'
 $('sizeValue').textContent=$('avatarSize').value+'%'
 try{localStorage.setItem(paletteKey,JSON.stringify(settings))}catch{}
 paintTable()
}
try{
 const current=localStorage.getItem(paletteKey)
 const previous=localStorage.getItem('graphogram.appearance.v2')
 const saved=JSON.parse(current??previous??localStorage.getItem('graphogram.appearance.v1')??localStorage.getItem('hyperreality.circle.colors.v1'))
 if(saved){
   if(saved.cameraColor==='mono')$('cameraColor').value='mono'
   if(current&&saved.skin==='bright')$('skin').value=saved.skin
   if([...$('blend').options].some(o=>o.value===saved.blend))$('blend').value=saved.blend
   if(Number.isFinite(saved.light))$('light').value=saved.light
   // v1 saved 100% on every page load, even if the slider was never touched.
   if(Number.isFinite(saved.avatarScale)&&(current||previous||saved.avatarScale!==1))$('avatarSize').value=saved.avatarScale*100
   $('grid').checked=saved.grid===true
 }
}catch{}
$('cameraColor').onchange=$('skin').onchange=$('grid').onchange=$('blend').onchange=colorControls
$('avatarSize').oninput=$('light').oninput=colorControls
$('resetColors').onclick=()=>{
 $('cameraColor').value='color';$('skin').value='wireframe';$('blend').value='balanced';$('light').value=0
 $('grid').checked=false;$('avatarSize').value=$('avatarSize').defaultValue
 colorControls()
}
colorControls()
function dragHint(){
 const text=host()&&s?.seats.some(q=>q.agent)?'Drag YOU or an agent.':'Drag YOU to move.'
 markup($('dragHint'),icon('drag')+text)
}
const phone=matchMedia('(max-width:620px), (max-width:950px) and (max-height:520px) and (pointer:coarse)')
let desktopView='across',desktopPanel=false,actorView=false
function adaptLayout(){
 const small=phone.matches
 document.documentElement.classList.toggle('phone',small)
 // Reuse the same controls and camera tracks on rotation.
 if(small){
   $('phoneTitle').append($('deckLink'),$('title'))
   $('desk').before($('mast'))
 }else{
   $('views').before($('deckLink'))
   $('views').parentNode.after($('title'))
   $('phoneTitle').after($('mast'))
 }
 setView(small?'across':desktopView)
 showPanel(!small&&desktopPanel)
}
phone.addEventListener('change',adaptLayout)
function setView(view){
 if(phone.matches)view='across'
 else desktopView=view
 mode=view
 for(const id of ['circle','across'])$(id).setAttribute('aria-pressed',String(id===view))
 $('floor').dataset.view=view
 $('panorama').hidden=view!=='across'
 dragHint()
 paintTable()
 if(matchMedia('(max-width:900px)').matches)window.scrollTo(0,0)
}
function showPanel(visible,scroll=false){
 if(!phone.matches)desktopPanel=visible
 if(visible)$('messages').after($('agentState'))
 else $('floor').append($('agentState'))
 $('desk').hidden=!visible
 $('sidebar').setAttribute('aria-expanded',String(visible))
 const verb=visible?'Hide':'Show'
 $('panelVerb').textContent=verb
 $('sidebar').title=verb+(phone.matches?' settings and chat':' panel')
 if(phone.matches&&scroll){
   if(visible&&!actorView)$('mast').scrollIntoView({block:'start'})
   else window.scrollTo(0,0)
 }
 $('sidebar').setAttribute('aria-label',$('sidebar').title)
 if(visible){
   $('sidebar').classList.remove('unread')
   $('messages').scrollTop=$('messages').scrollHeight
 }
}
function showTable(){
 $('desk').scrollTop=0
 if(matchMedia('(max-width:900px)').matches)
   requestAnimationFrame(()=>$(mode==='across'?'panorama':'stage').scrollIntoView({block:'start',behavior:'instant'}))
}
function createStage(){
 return new Stage($('stage'),$('panorama'),{
  personIcon:icon('human'),
  onMove:(angle,commit)=>room?.move(angle,commit),
  onMoveAgent:(id,angle,commit)=>room?.placeAgent(id,angle,commit),
  onSelect:toggleTube,
  sendMeter:(level,to)=>room?.sendMeter(level,to),
  voice,
  onCutout:(id,state)=>{
   if(id===s?.me&&state==='fallback'&&!warned){
     warned=true
     notice('Using a fixed camera cutout. Parts of your background may show.')
   }
  }
 })
}
function paintTable(){
 if(!s||!stage)return
 const targets=s.floor&&room.canBroadcast()?visualAudience(s,s.me):[]
 stage.set({mode,floor:s.floor,confirm:s.confirm,reset:s.reset,...appearance(),
   host:host(),game:!!puzzle,me:s.me,pair:s.pair,selected:s.pair,players:s.seats.map(q=>({
   ...projected(q),connections:audioConnections(s,q.id),name:label(q)+(q.id===s.me?' YOU':''),
   avatar:q.portrait,bot:q.agent,stream:streams.get(q.id)||null,
   sendMic:!!local.mic&&(s.floor?targets.includes(q.id):room.sendsTo(q.id)),
   speaking:q.id===speaking,muted:true,number:number(q)
 }))})
}
function freeGuest(){
 const options=s.seats.filter(q=>q.avail&&q.id!==s.me)
 return options.find(q=>canSee(q))||options[0]
}
function directory(){
 const a=host()
 $('roomCode').hidden=s.solo||s.demo
 $('roomCode').textContent=s.ready?s.code:'Invite'
 $('add').hidden=$('space').hidden=!a
 $('add').disabled=s.seats.length>=8
 $('add').lastChild.textContent=$('add').disabled?'Full · 8/8':'Add agent'
 $('roomLabel').textContent='Seats · '+s.seats.length+' / 8'
 const connected=audioConnections(s,s.me)
 markup($('directory'),s.seats.map(q=>{
  const own=q.id===s.me,live=connected.includes(q.id),busy=!q.avail&&!live&&!s.floor
  const title=own?label(q)+' YOU':(s.floor?(live?'Linked · ':'Room audio · '):live?'Disconnect from ':busy?'Occupied · ':'Connect to ')+label(q)+(q.agent?' · AI voice':' · Person')
  return '<div class="guest'+(own?' own':'')+'"><button class="guestLink" data-do="tube" data-id="'+esc(q.id)+'" aria-label="'+title+'" title="'+title+'" aria-pressed="'+live+'" '+(own||s.floor?'disabled':busy?'disabled data-busy':'')+'><span class="num">'+label(q)+(own?' YOU':q.agent?'':icon('human'))+'</span></button>'+
    (q.agent&&a?'<button class="remove" data-do="remove" data-id="'+esc(q.id)+'" aria-label="Remove '+seat(q)+'" title="Remove '+seat(q)+'">×</button>':'')+'</div>'
 }).join(''))
}
// Video elements are always muted. A direct audio stream has exactly one
// playback element, independent of which conversation is in the chat panel.
const receivers=new Map(),muted=new Set(),threads=new Map()
const hears=id=>audible&&!muted.has(id)&&(!s?.floor||!get(id)?.agent)
function removeReceiver(id){
 const el=receivers.get(id)
 el.muted=true;el.pause();el.srcObject=null
 delete el.dataset.peer
 if(el!==$('receiver'))el.remove()
 receivers.delete(id)
}
function listenButton(){
 $('listen').hidden=!audible||![...receivers.values()].some(el=>!el.muted&&el.blocked)
}
function setReceiver(){
 watchHum()
 const wanted=new Map()
 for(const id of s?audience(s,s.me):[]){
   if(s.floor?.kind==='one'&&s.floor.by!==id)continue
   const stream=streams.get(id)
   if(!get(id)?.agent&&!room.closingLines.has(id)&&stream?.getAudioTracks().some(t=>t.readyState==='live')){
     wanted.set(id,stream)
   }
 }
 for(const id of receivers.keys())if(!wanted.has(id))removeReceiver(id)
 for(const [id,stream] of wanted){
   let el=receivers.get(id)
   if(!el){
     el=$('receiver')
     if(el.dataset.peer){
       el=document.createElement('audio');el.autoplay=true;el.setAttribute('playsinline','')
       document.body.append(el)
     }
     el.dataset.peer=id
     el.blocked=false
     receivers.set(id,el)
   }
   el.muted=!hears(id)
   if(el.srcObject!==stream){el.pause();el.srcObject=stream}
   if(!el.muted&&el.paused)el.play().then(()=>{
     if(el.srcObject===stream){el.blocked=false;listenButton()}
   }).catch(()=>{
     if(el.srcObject===stream){el.blocked=true;listenButton()}
   })
 }
 listenButton()
}
function syncSettings(){
 $('multiple').checked=!!s.multiple
 $('single').checked=!s.multiple
 $('single').disabled=$('multiple').disabled=!host()
 $('modeInfo').textContent=!host()?'The host sets the audio mode.':
   s.multiple?'Connect to several seats. Switching back keeps the newest pairs.':
   'Tap a seat to connect or switch partners.'
}
for(const id of ['single','multiple'])$(id).onchange=()=>{
 if(!s||!host())return
 room.setMultiple(id==='multiple')
 syncSettings()
}
function mixer(){
 const ids=s.connections
 $('mixer').hidden=!!s.floor||!ids.length||(!s.multiple&&room.sendsTo(s.pair))
 if($('mixer').hidden){markup($('routes'),'');return}
 $('mixCount').textContent='Connections · '+ids.length
 $('endAll').hidden=ids.length<2
 const columns='<small>Chat</small><small>Send</small><small>Hear</small><small></small>'
 const rows=s.seats.filter(q=>ids.includes(q.id)).map(q=>{
   const n=label(q),live=s.pair===q.id
   const attrs=' data-id="'+esc(q.id)+'" data-seat="'+n+'" '
   const gate=(op,shape,value,title)=>'<button class="gate" data-do="'+op+'"'+attrs+' aria-label="'+title+'" title="'+title+'" aria-pressed="'+value+'">'+icon(shape)+'</button>'
   const title='Chat with '+seat(q)+(q.agent?' · AI voice':'')+(threads.get(q.id)?.unread?' · New message':'')
   return '<button data-do="focus"'+attrs+' class="'+(threads.get(q.id)?.unread?'unread':'')+'" style="--paint:var(--seat'+n+')" aria-label="'+title+'" title="'+title+'" aria-pressed="'+live+'">'+n+(q.agent?'':icon('human'))+'</button>'+
    gate('shareMic','mic',room.sendsTo(q.id),'Send my mic to '+n)+
    gate('receive','sound',!muted.has(q.id),'Hear '+n)+
    '<button data-do="tube"'+attrs+' aria-label="Disconnect from '+n+'" title="Disconnect from '+n+'">×</button>'
 }).join('')
 markup($('routes'),columns+rows)
 const routes=ids.filter(id=>room.sendsTo(id)).map(id=>label(get(id)))
 const hint=local.mic?(routes.length?'Mic to '+routes.join(', ')+'. ':'No mic destinations. '):'Mic off. '
 $('mixHint').textContent=hint+
   (ids.some(id=>get(id)?.agent)?'Only the selected agent responds.':'Choose a number for private chat.')
}
function toggleTube(id){
 if(s.floor)return notice('End room audio to change private lines.')
 const q=get(id)
 if(!q||id===s.me)return
 if(s.connections.includes(id)){room.disconnect(id);setReceiver();return}
 if(!q.avail)return notice(label(q)+' is already connected.')
 if(audible)voice.unlock()
 room.connect(id)
 watchSpeech()
}
function messageRow(sender,line){
 const row=document.createElement('p'),label=document.createElement('b')
 if(sender!=='YOU'){
   label.dataset.partner=''
   if($('desk').hidden)$('sidebar').classList.add('unread')
 }
 label.textContent=sender+'　'
 row.append(label,document.createTextNode(line))
 return row
}
function say(sender,line){
 const log=$('messages')
 log.append(messageRow(sender,line))
 if(log.children.length>32)log.firstChild.remove()
 log.scrollTop=log.scrollHeight
}
function incoming(from,text){
 const q=get(from)
 if(!q||!s.connections.includes(from))return
 if(from===s.pair)return say(label(q),text)
 const saved=threads.get(from)||{rows:[]}
 saved.rows.push(messageRow(label(q),text))
 if(saved.rows.length>32)saved.rows.shift()
 saved.unread=true
 threads.set(from,saved)
 mixer()
}
// A draft, message history and AI memory belong to one connection. Closing
// the edge discards them. Switching chat tabs leaves the audio routes intact.
function switchThread(previous){
 if(previous?.pair&&s.connections.includes(previous.pair)){
   threads.set(previous.pair,{rows:[...$('messages').children],draft:$('message').value,
     previous:conversation.previous,puzzle})
 }
 question=null;conversation.reset();voiceStatus=''
 silence()
 const saved=threads.get(s.pair)
 threads.delete(s.pair)
 $('messages').replaceChildren(...(saved?.rows||[]))
 $('message').value=saved?.draft||''
 conversation.previous=saved?.previous||null
 puzzle=saved?.puzzle||null
 $('messages').scrollTop=$('messages').scrollHeight
 return !!saved
}
function silence(){
 speechRequest++
 voicing=false
 voice.stop()
 watchSpeech()
}
async function actor(q,text){
 say(label(q),text)
 if(!hears(q.id))return watchSpeech()
 const token=++speechRequest
 voiceStatus=voice.voiceReady?'Preparing voice…':'Loading local voice · 18 MB…'
 voicing=true
 watchSpeech()
 const played=await voice.speak(q.id,q.name,text)
 if(token!==speechRequest)return
 voicing=false
 watchSpeech()
 if(!played&&audible&&s?.pair===q.id)notice('Voice unavailable. Read this line in chat.')
}
function memoryControls(){
 const q=partner(),entry=memories?.get(q)
 $('memoryControls').hidden=!q?.agent
 $('remember').checked=!!entry?.enabled
 $('forget').hidden=!entry
 const n=entry?.memory.size||0
 const duration=entry?.memory.persist?'Saved here':'This visit'
 const sharing=conversation.paired()?'Sent to paired AI':'Used here and when paired'
 $('memoryNote').textContent=entry?.enabled?
   duration+' · '+n+(n===1?' turn':' turns')+' · '+sharing:
   entry?'Paused · '+n+(n===1?' turn kept':' turns kept'):memories?.solo?'Saves up to 4 turns here and shares them with paired AI.':'Shares up to 4 turns with paired AI this visit.'
 const total=memories?.solo?memories.entries.size:0
 $('forgetSolo').hidden=!total
 $('memorySummary').textContent=total?' · '+total+' saved':''
}
function resetAgent(all=false){
 question=null
 conversation.reset()
 if(all){
   for(const thread of threads.values())thread.previous=null
   encounters.clear()
 }else encounters.delete(s?.pair)
 silence()
}
$('remember').onchange=()=>{
 const q=partner()
 if(!q?.agent||!memories)return
 const enabled=$('remember').checked
 if(!enabled)resetAgent()
 memories.set(q,enabled)
 memoryControls()
}
$('forget').onclick=()=>{
 const q=partner()
 if(!q?.agent||!memories)return
 resetAgent()
 memories.forget(q)
 memoryControls()
}
$('forgetSolo').onclick=()=>{
 if(!memories?.solo)return
 resetAgent(true)
 memories.forgetAll()
 memoryControls()
}
window.addEventListener('storage',e=>{
 if(!memories?.consentChanged(e.key))return
 resetAgent(true)
 memories.close()
 memories=new AgentMemory(true)
 memoryControls()
})
function actorPanel(){
 showPanel(true)
 requestAnimationFrame(()=>{
   if(!actorView||$('desk').hidden)return
   $('desk').scrollTop=$('roomControls').scrollTop=0
   if(matchMedia('(max-width:900px)').matches)window.scrollTo(0,0)
 })
}
actorLabels.forEach((label,i)=>$('actor').add(new Option(label,String(i+1))))
$('actor').onchange=()=>{
 const id=$('actor').value
 if(!actorView||!connectPortrait(room,Number(id)-1)){link();return}
 history.replaceState(null,'',location.pathname+'?solo&actor='+id)
 actorPanel()
}
function link(){
 syncSettings()
 mixer()
 const q=partner()
 $('actorChooser').hidden=!actorView
 $('desk').classList.toggle('actorView',actorView)
 if(actorView){
   $('actor').value=q?.agent?String(q.portrait+1):''
   $('actor').disabled=!!s.floor
   $('message').placeholder=conversation.paired()?'Type a message…':'Start the conversation…'
 }
 $('idle').textContent=s.floor?'Private lines paused.':s.multiple?'Tap numbers to connect to several seats.':'Select a number to connect.'
 const agent=q||s.seats.find(t=>t.avail&&t.agent)
 $('idle').hidden=!!q
 $('talk').hidden=!q
 $('detach').hidden=!q||!!s.floor
 $('hear').hidden=!!s.floor||!!q||!agent?.agent
 $('hear').lastElementChild.textContent=agent?'Connect to '+label(agent):''
 $('connection').textContent=q?'Chat · '+label(q):'Chat'
 if(q){
   $('detach').textContent=label(q)+' ×'
   $('detach').title='Disconnect from '+label(q)
   $('detach').setAttribute('aria-label',$('detach').title)
 }
}
function update(state){
 const previous=s
 s=state
 // Only locally created solo rooms can load browser memory. A remote host
 // cannot opt into solo storage by setting a flag in its roster.
 const solo=room.soloMode===true&&s.solo===true&&host()
 const newScope=memories?.solo!==solo
 if(newScope){
   if(!solo)actorView=false
   if(memories){resetAgent(true);memories.close()}
   memories=new AgentMemory(solo)
   if(solo&&memories.entries.size)notice('Solo exchanges saved here. Open Agent settings to forget them.')
 }
 if(previous?.floor?.key!==s.floor?.key){
   silence()
   if(s.floor&&room.canBroadcast()&&!local.mic)notice('Room audio · Turn on Mic to speak to everyone.')
   else if(!s.floor)notice('Private audio restored.')
 }
 roomAudio()
 const changed=previous?.pair!==s.pair
 const keepMuted=previous?.multiple&&!s.multiple&&muted.has(s.pair)
 if(keepMuted){
   audible=false
   silence()
   renderControls()
 }
 for(const id of streams.keys())if(!get(id))streams.delete(id)
 for(const id of threads.keys())if(!s.connections.includes(id))threads.delete(id)
 for(const id of muted)if(!s.multiple||!s.connections.includes(id))muted.delete(id)
 const restored=changed&&switchThread(previous)
 if(changed||newScope)memoryControls()
 if(s.pair&&(changed||previous.seats.findIndex(q=>q.id===s.pair)!==number(partner())-1)){
   for(const el of $('messages').querySelectorAll('[data-partner]'))el.textContent=label(partner())+'　'
 }
 if(!s.connections.length)$('sidebar').classList.remove('unread')
 dragHint();syncPov();directory();link();setReceiver();paintTable()
 if(changed&&partner()){
   if(!s.multiple)showTable()
   if(playOnConnect)beginGame()
   else if(partner().agent&&!restored){
     if(memories.active(partner()))notice('Memory on for '+seat(partner())+'. Open chat to pause or forget.')
     if($('improvise').checked&&conversation.paired())improvise(partner(),'')
     else if(!actorView&&!memories.active(partner()))notice('Connected to '+label(partner())+'. Open chat to start.')
   }
   else if(!s.multiple)notice('Connected to '+label(partner())+(room.sendsTo(s.pair)?'. Tap the same number to disconnect.':'. Use Send to share your mic.'))
 }
 if(previous&&previous.multiple!==s.multiple){
   if(keepMuted)notice('One connection at a time. Sound is off to keep this seat muted.')
   else if(!host()||!s.multiple)notice(s.multiple?'Multiple connections enabled. Tap seats to add or remove lines.':'One connection at a time. The newest compatible pairs stayed connected.')
 }else if(s.multiple&&previous){
   const added=s.connections.find(id=>!previous.connections.includes(id)&&!room.sendsTo(id))
   if(added)notice('Connected to '+label(get(added))+'. Your mic is off for this seat. Use Send to share it.')
 }
 if(changed)playOnConnect=false
 refreshGame()
 if(panel==='invite')inviteState()
}
function createRoom(){
 const r=new Room({
  onCue:(...args)=>{if(room===r)receiveCue(...args)},
  onState:value=>{if(room===r)update(value)},
  onMeter:(id,level,to)=>{if(room===r)stage?.meter(id,level,to)},
  onLocal:info=>{if(room!==r)return;local=info;watchHum();renderControls();if(s){link();paintTable()}if(info.error)notice(info.error)},
  onStream:(id,stream)=>{if(room!==r)return;if(stream)streams.set(id,stream);else streams.delete(id);setReceiver();paintTable()},
  onMessage:({from,text})=>{if(room===r)incoming(from,text)},
  onGame:move=>{if(room===r)receiveGame(move)},
  onStatus:(type,message)=>{
   if(room!==r)return
   status=message||''
   if(type==='closed'&&s){
     if(s.demo)return rejoin()
     return endSession(message)
   }
   if(type==='error'){playOnConnect=false;watchSpeech();notice(message)}
   if(panel==='invite')inviteState()
  }
 })
 return r
}

// A round starts with the wall behind the partner, never your own.
// Moving far enough to expose a new panel starts a fresh exchange.
function canSee(q){
 const them=projected(q)
 return canSeePanel(mySeat(),them)&&canSeePanel(them,mySeat())
}
function positions(){
 const q=partner()
 return q?[q.id,symbolAt(mySeat().angle),symbolAt(q.angle),canSee(q)].join('/'):null
}
function beginGame(){
 const q=partner()
 if(!q)return
 showPanel(true)
 puzzle={key:positions(),step:canSee(q)?'offer':'move',note:''}
 setView('across')
 link()
 if(q.agent){question=null;conversation.cancel();silence()}
 else room.game({kind:'ask'})
 refreshGame()
 $('messages').scrollTop=$('messages').scrollHeight
 $('roomControls').scrollTop=0
 showTable()
}
function receiveGame({from,kind,pick}){
 if(get(from)?.agent)return
 if(kind==='ask'){
   incoming(from,'Want to play Blind Spot? Tell me what’s behind me.')
   if(!puzzle)notice('Open Help to join Blind Spot.')
 }else if(kind==='clue')incoming(from,'I see '+symbols[pick]+' behind you.')
 else if(kind==='guess')incoming(from,'I think I have '+symbols[pick]+' behind me.')
}
function choose(pick){
 const q=partner()
 if(!q||!puzzle||positions()!==puzzle.key||!canSee(q))return
 const mine=symbolAt(mySeat().angle),theirs=symbolAt(q.angle)
 if(puzzle.step==='offer'){
   if(pick!==theirs){
     puzzle.note='Look at the wall behind '+seat(q)+'. Try another symbol.'
   }else{
     if(!q.agent&&!room.game({kind:'clue',pick}))return
     say('YOU','I see '+symbols[pick]+' behind you.')
     puzzle.step='guess';puzzle.note=''
   }
 }else if(puzzle.step==='guess'){
   if(!q.agent&&!room.game({kind:'guess',pick}))return
   if(pick===mine){
     tally.add(mine);puzzle.step='solved';puzzle.note=''
   }else puzzle.note='That isn’t behind you. Try again.'
 }
 refreshGame()
}
function refreshGame(){
 moveControls()
 const q=partner()
 $('desk').classList.toggle('playing',!!puzzle)
 $('game').hidden=!puzzle
 if(!q||!puzzle)return
 if(positions()!==puzzle.key){
   puzzle={key:positions(),step:canSee(q)?'moved':'move',note:''}
   silence()
 }
 const caption='<div class="score"><h3>Blind Spot</h3><small>'+tally.size+' / 8 found</small></div>'
 const move='<div class="inline moves">'+btn('← Move','move','btn',-turnStep)+btn('Move →','move','btn',turnStep)+'</div>'
 let html=caption+btn('Exit game','exitGame','hint')
 const key=puzzle.step
 if(key==='move'||key==='moved')html+=key==='move'?'<p>Move opposite each other or widen your view.</p>':'<p>New view. Get a fresh clue before you guess.</p>'+btn('Trade clues','play','btn gold')
 else if(key==='solved')html+='<p class="won">Matched! '+seat(q)+' has '+symbols[symbolAt(q.angle)]+'. You have '+symbols[symbolAt(mySeat().angle)]+'.</p><p>'+(tally.size===8?'All eight found. The walls have no secrets left.':'Move to a new seat or connect to another seat.')+'</p>'
 else html+='<p>'+(key==='offer'?'What’s behind '+seat(q)+'?':q.agent?'Use the clue. What’s behind you?':'Ask your partner. What’s behind you?')+'</p>'+
   (mode!=='across'?btn('Look across','across','btn gold'):
   '<div class="glyphs">'+symbols.map((name,i)=>'<button data-do="pick" data-val="'+i+'">'+symbol(i)+'<span>'+name+'</span></button>').join('')+'</div>')+
   (q.agent?'<p>Clue for your symbol · '+esc(riddles[symbolAt(mySeat().angle)])+'</p>':'')+
   '<p class="feedback" role="status">'+esc(puzzle.note)+'</p>'
 html+=move
 markup($('game'),html)
}
function moveControls(){
 $('localOnly').hidden=!actorView||!s||!partner()?.agent||conversation.paired()
 const moves=$('actorMoves')
 moves.hidden=!actorView||!s||!partner()?.agent||!!puzzle||!!s.floor||
   !$('improvise').checked||!conversation.paired()
 if(moves.hidden)return
 const mine=mySeat().angle,theirs=partner().angle
 $('closer').disabled=!!question||stepTowardActor(mine,theirs,true)===null
 $('farther').disabled=!!question||stepTowardActor(mine,theirs,false)===null
}
function step(nearer){
 moveControls()
 if($('actorMoves').hidden||question)return
 const q=partner(),target=stepTowardActor(mySeat().angle,q.angle,nearer)
 if(target===null||!room.move(target,true))return
 say('YOU',nearer?'[Moved closer]':'[Stepped back]')
 improvise(q,'',false,nearer?'nearer':'farther')
}
$('closer').onclick=()=>step(true)
$('farther').onclick=()=>step(false)
async function improvise(q,text,hum=false,gesture=''){
 const turn=question={status:'Thinking…'}
 silence()
 if(hears(q.id))voice.prepare()
 const delta=Math.abs(mySeat().angle-q.angle)
 const angle=Math.min(delta,360-delta),count=s.seats.length
 const before=encounters.get(q.id)
 const change=!before?'':count>before.count?'joined':count<before.count?'left':
   angle<before.angle-10?'nearer':angle>before.angle+10?'farther':''
 const memory=memories.active(q)
 const scene={angle,count,multiple:s.multiple,step:puzzle?.step,change:gesture||change,gesture,returning:!!before||!!memory?.size,hum}
 if(actorView&&$('pace').value==='deliberate')scene.pace='deliberate'
 encounters.set(q.id,{angle,count})
 try{
   const answer=await conversation.ask(q.portrait,text,status=>{
     if(turn===question){turn.status=status;watchSpeech()}
   },scene,memory)
   if(question!==turn||partner()?.id!==q.id)return
   question=null
   if(answer){memoryControls();return actor(q,answer)}
   if(text||gesture)notice('No new reply. Try another move.')
 }catch{
   if(question!==turn||partner()?.id!==q.id)return
   question=null
   if(text||gesture)notice('Chat unavailable. Try again in a moment.')
 }
 watchSpeech()
}
function submitText(text){
 const q=partner()
 if(!q||!text)return
 if(!q.agent&&!room.send(text))return false
 say('YOU',text)
 if(!q.agent)return
 if(/^(?:hint|clue|(?:what[’']s )?behind me|blind spot|symbol)[.!?]*$/i.test(text))return beginGame()
 const i=symbols.findIndex(v=>v.toLowerCase()===text.toLowerCase())
 if(puzzle&&i>=0)return choose(i)
 if(!$('improvise').checked)return notice('Agent replies are off in Settings.')
 improvise(q,text)
}
$('messageForm').onsubmit=event=>{
 event.preventDefault()
 const input=$('message'),text=input.value.trim()
 if(text&&partner()&&submitText(text)!==false)input.value=''
}
function options(){
 return '<div class="inline">'+(s.demo?'':btn('Public test room','switch','btn','demo'))+
   (s.solo?'':btn('Open solo','switch','btn','solo'))+
   (s.demo?btn('Start invite-only room','switch','btn','private'):'')+
   btn('Join by code','join','subtle')+'</div>'
}
function invite(rooms=false){
 const title=s.demo?'Public test room':s.solo&&rooms?'Solo':'Invite-only room'
 const description=s.demo?'Open this same link on another device to join. Anyone here can see a camera you turn on.':
   s.solo&&rooms?'This table is on your device. Invite someone to open a room with its own code.':
   'Anyone with the three-letter code can enter an open seat. Codes are easy to guess. Keep the host tab open.'
 if(rooms&&s.solo)return modal('rooms',title,'<p>'+description+'</p>'+btn('Invite','invite','btn gold')+options())
 modal('invite',title,'<p>'+description+'</p><div id="share"></div>'+options())
 if(host()&&!s.ready&&!s.demo)room.publish()
 inviteState()
}
function inviteState(){
 const share=$('share')
 if(!s||!share)return
 const url=new URL('./',location.href)
 if(!s.demo)url.hash='join='+s.code
 const full=s.seats.length>=8&&(!s.demo||!s.seats.some(q=>q.agent&&!q.connections.length))
 const details=s.demo?'':'<label>Club code <strong>'+esc(s.code)+'</strong></label>'
 markup(share,(full?'<p class="warning">All eight seats are occupied.</p>':'')+
  (s.ready?details+'<input id="inviteLink" readonly aria-label="Club invitation" value="'+esc(url.href)+'">'+btn('Copy invitation','copy','btn gold'):
   '<p>'+esc(status||'Opening the club…')+'</p>'+(host()&&!s.demo?btn('Retry','publish','btn'):'')))
}
function signin(code=''){
 modal('join','Join Graphogram','<form id="admission"><label>Club code<input id="joinCode" required maxlength="'+(code.length===8?8:3)+'" placeholder="ABC" autocomplete="off" spellcheck="false" autocorrect="off"  value="'+esc(code)+'" autocapitalize="characters"></label>'+
  '<p>You’ll get a seat number. Camera and mic start off. Everyone sees camera video and the level of an open mic. Room audio can reach all seats. You control your mic.</p>'+
  '<button class="btn gold" type="submit">Join room</button></form>'+
  '<div class="inline" id="expired" hidden>'+btn('Join public test room','reset','btn')+btn('Open solo','solo','subtle')+'</div>')
 $('joinCode').oninput=e=>{e.target.value=e.target.value.toUpperCase().replace(/[^A-Z]/g,'')}
 if(code)$('admission').querySelector('button').focus()
 else $('joinCode').focus()
 $('admission').onsubmit=async event=>{
  event.preventDefault()
  const button=event.target.querySelector('button')
  if(button.disabled)return
  const attempt=createRoom(),club=$('joinCode').value
  $('expired').hidden=true;$('dialogError').textContent=''
  button.disabled=true;button.textContent='Connecting…'
  room=attempt
  try{
   voice.unlock()
   await attempt.join(club,'')
   if(room!==attempt||panel!=='join')return attempt.close()
   history.replaceState(null,'',location.pathname+'#join='+encodeURIComponent(s.code))
   close()
  }catch(e){
   if(room!==attempt||panel!=='join')return
   room=null;attempt.close()
   $('expired').hidden=false
   $('dialogError').textContent=/unavailable|closed|lost contact/i.test(e.message)?
     'Couldn’t reach this room. Ask the host for a fresh link or open the public test room on both devices.':e.message
   button.disabled=false;button.textContent='Join room'
  }
 }
}
function help(){
 modal('help','Graphogram',
  '<h3>Audio connections</h3><p>Tap a number or face to connect. Tap it again to disconnect. In One at a time, choosing a new seat switches partners. The host can select Multiple in Settings to let everyone keep several lines open.</p>'+
  '<p>In Multiple, use Send to choose who hears your mic and Hear to choose who you hear. The top controls affect every line. If someone connects while your mic is live, Send starts off for that person. Connections are direct. Two people linked to you need their own connection to hear each other.</p>'+
  '<p>Under Connections, choose a chat number to type privately or play Blind Spot. Only the selected agent listens for your speech. All human seats with Send enabled can still hear you when your mic is on.</p>'+
  '<h3>Room audio</h3><p>Everyone links every seat. Talk to all connects your mic to the room. Tap Mic to participate. End restores private lines. If someone else opens Everyone, choose Share my mic to join them. Mic held means your microphone is still on but nobody in the room can hear you. Bell, Knock and Count in play on every device with sound enabled.</p>'+
  '<h3>Voices</h3><p>Connect to an agent. Type, or turn on your mic and wait for Listening. English speech recognition runs on your device. With a paired model you can also hum a steady note to invite a response. Turn off speech input in Settings.</p>'+
  '<p>Paired agents can speak first. The server receives your current line or hum cue, the agent’s last generated line and the situation around the circle. Disconnecting clears the chat. Turn on Remember this exchange to share recent turns with the paired AI when you reconnect. Solo memories stay in this browser. Shared room memories end when you leave. Without pairing, you speak first and chat runs locally.</p>'+
  '<h3>Point of view</h3><p>In Across, drag the panorama to turn or move YOU on the circle below. The two views move together. You can select a number in either view. Each arrow moves 15° around the circle. Hold Shift for 5° steps. Both lower corners of each frame sit on the thin ring. The view starts on the arc between them. Near sets the width there and Far sets it at the opposite portrait. Both use the distance between those points as 100%. Hosts can drag agents in Circle. To see two overlap, drag one onto another and look Across. Re-space restores even spacing.</p>'+
  '<h3>Appearance</h3><p>Avatar size starts at 150% and ranges from 70% to 180%. Shoulder spacing follows the circle in both views. The wall in Across shows the colors behind the heads in Circle, including your own field of view and any overlaps. Turn on the grid to see the curve of the room.</p><p>Balanced blends the seat colors as you move. Additive mixes light, Subtractive mixes paints and Multiply stacks tinted layers. Overlap light has the strongest effect where everyone’s view intersects.</p><p>Wireframe uses detailed portraits in the seat palette. Bright uses simpler faces. On phones, tap the caret below the circle for settings and chat. Camera video switches every live cutout between Color and B&amp;W. Appearance settings only affect your view.</p>'+
  '<h3>Camera and mic</h3><p>Everyone sees your camera cutout and a live volume meter whenever your mic is on, even when you have no connections. Parts of your background may show. Only people you send to can hear you. Other players see the lines move with your volume. Closing your last connection switches your mic off. Headphones help keep other voices out of your mic.</p>'+
  '<h3>Blind Spot</h3><p>Trade clues about the symbols behind you. Move opposite your partner or widen both views. Match agent widths to yours to see each other more easily.</p>'+
  btn('Play Blind Spot','challenge','btn gold')+' '+btn('Room options','rooms','btn'))
}
function cleanup(){
 cues.stop();clearTimeout(flash);$('cueFlash').hidden=true
 clearTimeout(rejoinTimer);clearTimeout(noticeTimer);$('notice').hidden=true
 clearTimeout(previewTimer);preview=null
 speechRequest++;encounters.clear()
 const old=room
 room=null;s=null;local={};puzzle=null
 clearTimeout(resumeTimer);ear.close();voicing=false
 question=null;conversation.close();agentStatus('')
 memories?.close();memories=null
 voice.close()
 for(const id of receivers.keys())removeReceiver(id)
 muted.clear();threads.clear()
 old?.close()
 stage?.close();stage=null
 streams.clear();tally.clear()
}
function endSession(message){
 cleanup()
 modal('ended','The room has closed','<p>'+esc(message||'Your camera and mic are off.')+'</p>'+btn('Join public test room','reset','btn gold')+' '+btn('Open solo','solo','subtle'))
}
function fresh(mode='demo'){
 cleanup()
 const url=new URL('./',location.href)
 if(mode==='solo'||mode==='private')url.search='?'+mode
 if(mode==='enter')url.search='?enter'
 history.replaceState(null,'',url.href)
 location.reload()
}
function waiting(text,failed=false){
 $('waiting').hidden=!text
 $('club').inert=!!text
 $('waiting').querySelector('h2').textContent=text
 $('waiting').querySelector('[data-do=reset]').hidden=!failed
}
function rejoin(){
 if($('panel').open)close()
 cleanup()
 renderControls()
 waiting('The host left. Rejoining with camera and mic off…')
 // Let the broker release the previous host ID before a new election.
 rejoinTimer=setTimeout(()=>{
   stage=createStage()
   setView(mode)
   demo(true)
 },1400)
}
async function demo(rejoining=false){
 if(!rejoining)waiting('Joining the public test room…')
 const r=room=createRoom()
 try{
   await r.demo()
   if(room!==r)return
   waiting('')
   if(rejoining)notice('Rejoined the public room. Your number may have changed.')
 }catch(e){
   if(room!==r)return
   room=null;r.close()
   waiting(e.message||'Couldn’t join the public room.',true)
 }
}
function start(){
 adaptLayout()
 stage=createStage()
 const args=new URLSearchParams(location.search)
 const code=new URLSearchParams(location.hash.slice(1)).get('join')||args.get('join')
 if(code||args.has('enter'))signin(code||'')
 else if(args.has('solo')||args.has('private')){
   const portrait=soloPortrait(args)
   actorView=portrait!==null
   if(actorView){audible=false;history.scrollRestoration='manual'}
   room=createRoom()
   room.solo('',actorView?0:3)
   if(actorView){
     connectPortrait(room,portrait)
     actorPanel()
   }
   if(args.has('private'))invite()
 }else demo()
}
function leave(){
 modal('leave','Leave Graphogram?','<p>'+(host()&&!s.solo?(s.demo?'The other players will reconnect with new seat numbers. ':'Leaving closes the club for everyone. '):'')+'Your camera and mic will turn off.</p><div class="inline">'+btn('Stay','close')+btn('Leave','exit','btn hang')+'</div>')
}
document.addEventListener('click',async e=>{
 const el=e.target.closest('button[data-do]')
 if(!el||el.disabled)return
 const k=el.dataset.do,v=el.dataset.val
 if(e.detail>1&&['add','change','challenge','pick'].includes(k))return
 if(k==='close'){
   if(!s||panel==='join')return fresh()
   return close()
 }
 if(k==='exit'){
   close()
   cleanup()
   history.replaceState(null,'',new URL('./',location.href))
   waiting('You left Graphogram.',true)
   $('waiting').querySelector('p').textContent='Your camera and microphone are off.'
   $('waiting').querySelector('[data-do=reset]').textContent='Join public room'
   return
 }
 if(k==='reset')return fresh()
 if(k==='solo')return fresh('solo')
 if(k==='rooms')return invite(true)
 if(k==='switch')return modal('change','Leave this room?','<p>Your camera and mic will turn off. '+(host()&&!s.solo&&!s.demo?'Your invite-only room will close.':'')+'</p><div class="inline">'+btn('Stay','close')+btn('Switch rooms','go','btn gold',v)+'</div>')
 if(k==='go')return fresh(v)
 if(k==='join')return modal('change','Leave this club?', '<p>Your camera and microphone will turn off. '+(host()&&!s.demo&&!s.solo?'The current room will close for everyone.':'')+'</p><div class="inline">'+btn('Stay','close')+btn('Leave and join','change','btn hang')+'</div>')
 if(k==='change')return fresh('enter')
 if(k==='copy'){
   try{await navigator.clipboard.writeText($('inviteLink').value);el.textContent='Copied ✓'}
   catch{$('inviteLink').select();notice('Copy the selected link.')}
   return
 }
 if(k==='help')return help()
 if(k==='sidebar')return showPanel($('desk').hidden,true)
 if(!s)return
 if(k==='joinFloor')return room.joinBroadcast()
 if(k==='stopFloor')return room.floor('off')
 if(k==='floor'){
   if(audible)voice.unlock()
   return room.floor(el.getAttribute('aria-pressed')==='true'?'off':v)
 }
 if(k==='cue'){
   if(audible)voice.unlock()
   return room.cue(v)
 }
 if(k==='invite'){voice.unlock();return invite()}
 if(k==='publish')return room.publish()
 if(k==='leave')return leave()
 if(k==='remove')return room.removeBot(el.dataset.id)
 if(k==='add')return room.addBot()
 if(k==='space')return room.space()
 if(k==='tube')return toggleTube(el.dataset.id)
 if(k==='end')return toggleTube(s.pair)
 if(k==='endAll'){
   for(const id of s.connections)room.disconnect(id)
   setReceiver()
   return
 }
 if(k==='focus')return room.focus(el.dataset.id)
 if(k==='shareMic')return room.shareMic(el.dataset.id,!room.sendsTo(el.dataset.id))
 if(k==='receive'){
   const id=el.dataset.id
   if(muted.has(id)){muted.delete(id);voice.unlock()}
   else {
     muted.add(id)
     if(id===s.pair&&get(id)?.agent)silence()
   }
   setReceiver();link();return
 }
 if(k==='mic'){voice.unlock();return room.toggleMic()}
 if(k==='cam'){
   if(!local.cam)notice(s.demo?'Everyone in the public room can see your camera cutout. Some background may show.':$('cam').title)
   return room.toggleCam()
 }
 if(k==='hear'||k==='listen'||k==='sound'){
   audible=k==='sound'?!audible:true
   if(!audible){silence();cues.stop()}
   else voice.unlock()
   renderControls();link();setReceiver();paintTable()
   if(!audible||s.floor)return
   if(k==='hear'&&!s.pair)return toggleTube(s.seats.find(q=>q.agent&&q.avail)?.id)
   return
 }
 if(k==='circle'||k==='across'){setView(k);refreshGame();return}
 if(k==='move'){showTable();return stage.step(Number(v))}
 if(k==='exitGame'){
   puzzle=null;paintTable();refreshGame();return
 }
 if(k==='challenge'){
   close();showPanel(true)
   if(partner())return beginGame()
   const person=freeGuest()
   if(!person)return notice('Add an agent or wait for a free seat.')
   playOnConnect=true
   return toggleTube(person.id)
 }
 if(k==='play')return beginGame()
 if(k==='pick')return choose(+v)
})
document.addEventListener('keydown',e=>{
 if(!s||$('panel').open||e.defaultPrevented||e.target.closest('input,textarea,select,[data-seat]'))return
 if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();stage.step((e.key==='ArrowLeft'?-1:1)*(e.shiftKey?5:turnStep))}
})
$('panel').addEventListener('cancel',e=>{if(!s||panel==='join'){e.preventDefault();fresh()}})
window.addEventListener('pagehide',cleanup)
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
start()
