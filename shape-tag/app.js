import {call,disconnect} from './transport.js'
import {Mesh} from './mesh.js'
import {StageCameras,portraitFeed} from './stage-camera.js'
import {handFeed} from './hands.js'
import {ShapeRound} from './shape-player.js?v=faed8c22e8e0'

const $=id=>document.getElementById(id),screens=new Map()
const sheet=$('sheet'),grid=$('tiles')
// A local display filter. Scores, masks, and outgoing streams stay untouched.
const cameraColor=$('cameraColor'),colorKey='shape-tag.cameraColor.v1'
const setColor=()=>grid.classList.toggle('monochrome',cameraColor.value==='mono')
try{if(localStorage.getItem(colorKey)==='mono')cameraColor.value='mono'}catch{}
setColor()
cameraColor.onchange=()=>{
 setColor()
 try{localStorage.setItem(colorKey,cameraColor.value)}catch{}
}
const esc=str=>String(str).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const btn=(name,action,value='',cls='')=>'<button class="'+cls+'" data-do="'+action+'" data-val="'+value+'">'+name+'</button>'
let state,identity,cameras,mesh,round,audio,sound=true,timer,queue=Promise.resolve(),cursor=0,connecting=false,notice,seen=''
const localAudio=()=>sound?audio:null
function unlock(){
 try{
   audio??=new (window.AudioContext||window.webkitAudioContext)()
   if(sound)audio.resume().catch(()=>{})
 }catch{}
}
function toast(message){
 if(sheet.open){$('problem').textContent=message;return}
 clearTimeout(notice)
 $('toast').hidden=false;$('toast').textContent=message
 notice=setTimeout(()=>$('toast').hidden=true,4300)
}
function dialog(html){
 $('content').innerHTML=html;$('problem').textContent=''
 if(!sheet.open)sheet.showModal()
}
function signup(join,code=''){
 dialog('<h3>'+(join?'Join Shape Tag':'Host Shape Tag')+'</h3><form id="signin">'+
 (join?'<label>Room code<input required id="roomCode" placeholder="ABC" pattern="[a-zA-Z]{3}" maxlength="3" autocomplete="off"></label>':'')+
 '<label>Name<input required id="name" maxlength="20" placeholder="Your name" autocomplete="off"></label><button class="dark">'+(join?'Join':'Create room')+'</button></form><small>Camera and mic start off. Anyone with the code can join during warm-up. Keep the host tab open.</small>')
 if(join)$('roomCode').value=code
 $(join&&!code?'roomCode':'name').focus()
 $('signin').onsubmit=e=>{
   e.preventDefault()
   connect(join?'join':'create',$('name').value,$('roomCode')?.value.toUpperCase())
 }
}
function cleanup(){
 clearTimeout(timer);identity=null;state=null;cursor=0
 disconnect();round?.close();mesh?.close();cameras?.close()
 mesh=round=cameras=null;screens.clear();grid.replaceChildren()
 $('studio').hidden=true;$('leave').hidden=true;$('home').hidden=false
 $('director').innerHTML='';$('info').textContent='';seen='';sheet.close()
}
const mask=hands=>hands?source=>handFeed(source,toast):portraitFeed
function stream(id,source){
 const a=screens.get(id)
 if(!a)return
 a.stream=source;a.film.srcObject=source
 if(source)a.film.play().catch(()=>toast('Tap the video area to hear the room.'))
 cameras.sync(a)
}
function devices({busy,mic,cam,error}){
 for(const [name,on] of [['cam',cam],['mic',mic]]){
   const word=name==='mic'?'Mic':state?.show.hands?'Hands':'Camera'
   $(name).textContent=word+(on?' on':' off')
   $(name).disabled=busy;$(name).setAttribute('aria-pressed',String(on))
 }
 if(error)toast(error)
}
const mail=[]
function signal(to,data){
 const first=mail.length===0
 mail.push({to,data})
 if(first)queueMicrotask(()=>{
   while(mail.length)command('send',{messages:mail.splice(0,20)})
 })
}
async function connect(op,name='You',code){
 if(connecting)return
 connecting=true;unlock()
 const button=$('signin')?.querySelector('button')
 if(button){button.disabled=true;button.textContent='Connecting…'}
 try{
   const result=await call({op,name,code})
   const s=result.state
   identity={code:s.code,token:result.token}
   sheet.close();history.replaceState(null,'',location.pathname)
   cameras=new StageCameras()
   mesh=new Mesh({selfId:s.me,iceServers:result.ice,maskCamera:mask(s.show.hands),send:signal,
     onStream:stream,onLocal:devices,onStatus:(_,status)=>{if(status==='failed')toast('Reconnecting video…')}})
   round=new ShapeRound(grid,screens,command,localAudio,false)
   $('leave').hidden=false;$('studio').hidden=false;$('home').hidden=true
   render(result,0);poll(100)
 }catch(e){
   if(identity)cleanup()
   toast(e.message)
   if(button){button.disabled=false;button.textContent='Try again'}
 }finally{connecting=false}
}
function poll(delay){
 clearTimeout(timer)
 if(identity)timer=setTimeout(()=>command('sync'),delay)
}
function command(op,body={}){
 const seat=identity,turn=state?.turn
 const run=async()=>{
   if(!seat||seat!==identity)return
   const sent=performance.now()
   try{
     const result=await call({...seat,turn,op,after:cursor,...body})
     if(seat!==identity)return
     if(op==='leave'){cleanup();return}
     if(result.state)render(result,performance.now()-sent)
   }catch(e){
     if(seat!==identity)return
     if(op==='leave'||[401,404].includes(e.status))cleanup()
     if(op!=='send')toast(e.message)
   }finally{
     if(op==='sync'&&seat===identity)poll(state?.phase==='posing'?210:510)
   }
 }
 return queue=queue.then(run,run)
}
function panel(s){
 const t=s.show,host=s.host===s.me
 if(s.phase==='lineup'){
   const players=s.players.map(p=>'<div class="person">'+esc(p.name)+(p.bot&&host?btn('Remove','remove',p.id,'bare'):p.id===s.me?' · You':'')+'</div>').join('')
   const input='<div class="row input">'+btn('Body','input','body',t.hands?'':'dark')+btn('Hands only','input','hands',t.hands?'dark':'')+'</div>'
   const help='<small>'+(t.hands?'Turn on Hands. Only a drawn silhouette is shared.':'Turn on Camera. Fit your hands in the frame.')+'</small>'
   const modes=[['Shape Snap','random',t.solo?'Match eight shapes.':'Same shape, same beat.'],
     ['Tag','tag',t.solo?'Trade poses with a stand-in.':'Take turns setting the pose.'],
     ['Rush','rush','Fit through the moving cutout.']]
   const choices=modes.map(([name,value,hint])=>btn('<b>'+name+'</b><span>'+hint+'</span>','playShapes',value,'mode')).join('')
   const roster=s.demo?'':'<section class="roster">'+players+(host&&s.players.length<8?btn('+ AI','bot'):'')+'</section>'
   if(!host)return '<h3>Warm up</h3>'+help+'<p>Waiting for the host.</p>'+roster
   return input+help+(s.players.length===1?'<p>Share your code or add a stand-in.</p>':choices)+roster
 }
 const winners=s.players.filter(p=>!t.solo||!p.bot).sort((a,b)=>b.score-a.score)
 const scores=winners.map(p=>'<div class="person"><span>'+esc(p.name)+'</span><strong>'+p.score+'</strong></div>').join('')
 const title=t.solo?winners[0].score+' / 800':winners[0].score===winners[1]?.score?'Tie':winners[0].id===s.me?'You win':winners[0].name+' wins'
 return '<h3>'+esc(t.finished?title:s.paused?'Paused':{tag:'Tag',random:'Shape Snap',rush:'Rush'}[t.mode])+'</h3>'+
  (t.solo&&t.finished?'':scores)+(host?'<div class="row actions">'+(t.finished?btn('Play again','cut','','dark'):
   btn(s.paused?'Resume':'Pause','pause')+btn('Warm up','reset'))+'</div>':'')
}
function render({state:s,messages},rtt){
 const previous=state
 state=s
 if(previous&&!!s.show.hands!==!!previous.show.hands)mesh.setMask(mask(s.show.hands))
 const cam=$('cam')
 cam.textContent=(s.show.hands?'Hands':'Camera')+(cam.getAttribute('aria-pressed')==='true'?' on':' off')
 $('studio').dataset.scene=s.phase
 $('room').textContent=s.demo?'Solo':s.code
 $('code').hidden=$('chat').hidden=s.demo
 cameraColor.hidden=!!s.show.hands
 grid.dataset.count=s.players.length
 for(const [id,a] of screens)if(!s.players.some(p=>p.id===id)){
   cameras.remove(id);a.film.srcObject=null;a.el.remove();screens.delete(id)
 }
 for(const p of s.players){
   if(screens.has(p.id))continue
   const el=document.createElement('div')
   el.className='tile'+(p.id===s.me?' self':'')
   el.dataset.player=p.id
   el.innerHTML='<video playsinline autoplay></video><span class="caption"></span>'
   const film=el.firstChild
   film.muted=p.id===s.me
   el.lastChild.textContent=p.id===s.me?'You':p.name
   grid.append(el);screens.set(p.id,{id:p.id,el,film})
 }
 mesh.sync(s.players.filter(p=>!p.bot&&p.id!==s.me).map(p=>p.id))
 round.update(s,rtt)
 const html=panel(s)
 if(html!==seen){$('director').innerHTML=html;seen=html}
 for(const m of messages||[]){cursor=Math.max(cursor,m.id);mesh.signal(m.from,m.data)}
 if(sheet.open&&$('log'))log()
}
function log(){
 $('log').textContent=state.chat.map(m=>m.name+'  '+m.line).join('\n')
 $('log').scrollTop=$('log').scrollHeight
}
window.addEventListener('shape-network',e=>{
 $('info').textContent=['offline','pending'].includes(e.detail.state)?e.detail.message:''
})
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-do]')
 if(!b){
   if(e.target.closest('#view'))for(const a of screens.values())if(a.stream)a.film.play().catch(()=>{})
   return
 }
 const {do:k,val:v}=b.dataset
 if(k==='close')return sheet.close()
 if(k==='rules')return dialog('<h3>3, 2, 1, snap.</h3><p><b>Shape Snap</b> gives everyone the same eight shapes. Match as much of the outline as possible. Gaps and spill lower your score.</p><p><b>Tag</b> captures one player’s pose. Everyone else copies it, then the lead rotates. No pose skips the turn.</p><p><b>Rush</b> brings a cutout toward you. Aim for the dashed guide. Red marks what stuck out.</p><small>Body mode uses a masked camera. A fixed crop can show some background and cannot score. Hands only shares a drawn silhouette.</small>')
 if(k==='host'||k==='join')return signup(k==='join')
 if(k==='demo')return connect('demo')
 if(k==='sound'){
   sound=!sound
   if(sound)unlock();else audio?.suspend().catch(()=>{})
   b.textContent=sound?'Sound on':'Sound off';b.setAttribute('aria-pressed',String(sound));return
 }
 if(!state)return
 unlock()
 if(k==='copy'){
   try{await navigator.clipboard.writeText(new URL('#join='+state.code,location.href).href);toast('Link copied')}
   catch{toast('Share code '+state.code)}
   return
 }
 if(k==='chat'){
   dialog('<h3>Chat</h3><p id="log"></p><form id="say"><input required id="line" maxlength="160" placeholder="Message"><button>Send</button></form>')
   log()
   $('say').onsubmit=e=>{e.preventDefault();command('say',{line:$('line').value});$('line').value=''}
   return
 }
 if(k==='leave'){
   const seat=identity
   command('leave')
   setTimeout(()=>{if(seat===identity)cleanup()},900);return
 }
 if(k==='cam')return mesh.toggleCam()
 if(k==='mic')return mesh.toggleMic()
 if(k==='input')return command('cut',{input:v})
 if(k==='playShapes')return command('cut',{mode:v})
 if(k==='remove')return command('remove',{id:v})
 if(['pause','bot','reset','cut'].includes(k))return command(k)
})
const invitation=new URLSearchParams(location.hash.slice(1)).get('join')
if(invitation)signup(true,invitation)
window.addEventListener('pagehide',()=>{cleanup();audio?.close()})
