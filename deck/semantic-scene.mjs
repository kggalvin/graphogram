// Musical and lighting choices for a scene. Nothing here classifies a person.
export const tones = {
  neutral:{hex:'#5762f4',ink:'#101343',line:'#d9ff84',hz:110,notes:[0,7,14],mark:'◌'},
  calm:   {hex:'#069b93',ink:'#003942',line:'#a7fff0',hz:98,notes:[0,7,12],mark:'≈'},
  joy:    {hex:'#e78411',ink:'#683800',line:'#ffff80',hz:146.83,notes:[0,4,7,14],mark:'✳'},
  tension:{hex:'#f24722',ink:'#46122c',line:'#fed499',hz:92.5,notes:[0,1,7,13],mark:'≋'},
  wonder: {hex:'#af37ec',ink:'#371157',line:'#ffe8b5',hz:130.81,notes:[0,7,11,18],mark:'✧'},
  sorrow: {hex:'#1678ef',ink:'#031d4e',line:'#bdeaff',hz:82.41,notes:[0,3,7,14],mark:'☽'},
  anger:  {hex:'#ee1147',ink:'#510428',line:'#ffefee',hz:87.31,notes:[0,6,7],mark:'╳'},
  longing:{hex:'#c22f88',ink:'#47163f',line:'#ffd3ef',hz:103.83,notes:[0,3,10,17],mark:'∿'},
  doubt:  {hex:'#695dba',ink:'#241e48',line:'#f1e5ff',hz:116.54,notes:[0,5,6,14],mark:'∴'},
  relief: {hex:'#00a17e',ink:'#063837',line:'#d3ffbf',hz:123.47,notes:[0,4,9,16],mark:'∪'},
  dread:  {hex:'#75325e',ink:'#230f24',line:'#ffc09c',hz:65.41,notes:[0,1,6,11],mark:'◐'},
  playful:{hex:'#bd499e',ink:'#481241',line:'#ffec6a',hz:164.81,notes:[0,4,9,14],mark:'⁂'},
  tender: {hex:'#c45765',ink:'#531d30',line:'#ffe0b4',hz:138.59,notes:[0,5,9,12],mark:'◡'},
  defiant:{hex:'#ab4b14',ink:'#3c1a0e',line:'#ffeb96',hz:77.78,notes:[0,7,10,19],mark:'↯'},
  irony:  {hex:'#60820c',ink:'#213008',line:'#eeffae',hz:155.56,notes:[0,4,6,11],mark:'∓'},
  resolve:{hex:'#1371a4',ink:'#082638',line:'#b5faff',hz:73.42,notes:[0,5,7,12],mark:'↑'},
  remorse:{hex:'#657492',ink:'#1a2338',line:'#ffddc3',hz:69.30,notes:[0,3,8,10],mark:'↶'}
}
export const intents = ['tell','ask','invite','refuse','promise','warn','confess','bargain','plead','challenge','comfort','tease','accuse','apologize','deflect','command','recall','reassure']
export const stories = ['pause','arrival','conflict','discovery','loss','reunion','departure','reversal','choice','pursuit','memory','reveal','repair','deal','deadline','escape','waiting','victory']
export const resting = {tone:'neutral',intent:'tell',story:'pause'}

export function tags(input) {
  if (!input || typeof input.tone !== 'string' || !Object.hasOwn(tones,input.tone) ||
      !intents.includes(input.intent) || !stories.includes(input.story)) return null
  return {tone:input.tone,intent:input.intent,story:input.story}
}

function parse(raw) {
  if (typeof raw !== 'string' || raw.length > 1024) return null
  try { return JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/gi,'')) }
  catch { return null }
}
export const aiTags=raw=>tags(parse(raw))

// The room and the recorder only get tags(). Notes are optional plain text
// for the author. Check the supporting quotation against this turn twice,
// once at the gateway and again in the browser.
export function aiReading(raw,text) {
  const data=parse(raw)
  const cue=tags(data)
  if(!cue || typeof text!=='string')return cue
  const notes={}
  for(const key of ['evidence','subtext','stakes','direction']){
    const value=data[key]
    if(typeof value!=='string'||!value.trim()||value.length>(key==='evidence'?64:128)||
      /[<>\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]|https?:|www\./i.test(value))return cue
    notes[key]=value.trim()
  }
  return text.includes(notes.evidence)&&/\p{L}/u.test(notes.evidence)?{...cue,...notes}:cue
}

// Small English fallback. Use the last matching beat in a line, e.g. "lost, then found".
function beat(line, choices) {
  let hit
  for (const [key,phrases] of Object.entries(choices)) {
    for (const match of line.matchAll(phrases)) {
      // Prefer a whole phrase to an overlapping suffix, e.g. “oh great”.
      if (!hit || match.index+match[0].length>hit.index+hit.word.length) {
        hit={key,word:match[0],index:match.index}
      }
    }
  }
  return hit
}
const emotion={
  longing:/\b(wish|if only|yearn\w*|long for|miss you|want you back|nostalgi\w*)\b/g,
  doubt:/\b(maybe|perhaps|unsure|not sure|if only i knew|doubt\w*|uncertain\w*|not convinced|hard to believe|suppose|i guess)\b/g,
  relief:/\b(relief|relieved|at last|thank goodness|finally|phew|made it|over now|safe at last)\b/g,
  dread:/\b(dread\w*|horror|haunt\w*|ominous|creep\w*|nightmare\w*|doomed|footsteps|something is wrong|too late)\b/g,
  playful:/\b(jok\w*|kidding|teas\w*|silly|ridiculous|funny|trick\w*|play\w*|bet you|catch me)\b/g,
  tender:/\b(darling|sweetheart|dear|hold me|hold you|my love|kiss\w*|tender\w*|here for you|stay with me)\b/g,
  defiant:/\b(dare you|try me|make me|defy|refuse|dare|back down|can't stop me|not afraid of you|over my dead body)\b/g,
  irony:/\b(oh great|yeah right|as if|just what (?:we|i) needed|how convenient|just perfect|of course you did)\b/g,
  resolve:/\b(decided|no matter what|determined|insist|must|have to|time to|i choose|i swear|this ends now)\b/g,
  remorse:/\b(my fault|i'm sorry|i am sorry|apologi\w*|regret\w*|forgive me|shouldn't have|ashamed|guilt\w*)\b/g,
  tension:/\b(tense|uneasy|afraid|scared|fear|terrified|frighten\w*|nervous|anxious|panic\w*|trapped|worry|worried|danger\w*|risk\w*|help|hide|hurry|beware|watch out|run|trouble|faster|careful)\b/g,
  calm:/\b(calm\w*|steady|quiet\w*|rest|breathe|safe|relax\w*|soft\w*|peace\w*|stillness|serene|gently|sleep\w*|slow\w*|hush|soothe)\b/g,
  anger:/\b(anger|angry|furious|rage|hate|enough|shout\w*|unfair|betray\w*|lied|liar|revenge|how dare|fight\w*|mad)\b/g,
  joy:/\b(joy\w*|happy|delight\w*|hope\w*|glad|great|yes|celebrat\w*|smil\w*|laugh\w*|love\w*|dance|cheer\w*|beautiful|wonderful|thank\w*|we did it|welcome)\b/g,
  sorrow:/\b(sad\w*|sorrow\w*|sorry|alone|lonely|miss\w*|lost|loss|cry\w*|tears|hurt\w*|gone|grief|goodbye|farewell|died|never again)\b/g,
  wonder:/\b(curious|wow|awe\w*|wonder(?:s|ing|ed)?|imagine|strange|mystery|incredible|amazing|impossible|secret\w*|discover\w*|dream\w*|magic\w*|surprise\w*|moon|stars|sky|glow\w*|light)\b/g
}
const story={
  reversal:/\b(instead|after all|turns out|changed my mind|actually|all along|but now|except that|on second thought)\b/g,
  choice:/\b(choose|choice|decid\w*|either|or else|which one|last chance)\b/g,
  pursuit:/\b(after them|follow\w*|search\w*|looking for|catch\w*|hunt\w*|track\w*)\b/g,
  memory:/\b(remember\w*|recall\w*|yesterday|back then|when (?:we|i) (?:was|were)|used to|years ago|last night)\b/g,
  reveal:/\b(confess\w*|it was me|admit|i lied|all this time|have to tell you|i did it)\b/g,
  repair:/\b(apologi\w*|make it up|make amends|try again|my fault|fix\w*|mend\w*|start over)\b/g,
  deal:/\b(deal|trade|in exchange|offer|bargain|in return|if you|price)\b/g,
  deadline:/\b(deadline|midnight|time is up|running out of time|too late|seconds? left|before dawn|last train)\b/g,
  escape:/\b(escap\w*|way out|get out|got away|break free|flee\w*|free at last)\b/g,
  waiting:/\b(wait\w*|not yet|any minute|still here|until|no answer|soon)\b/g,
  victory:/\b(won|victory|success|we did it|i made it|pulled it off|beat them)\b/g,
  arrival:/\b(arriv\w*|enter\w*|came in|comes in|come in|knock\w*|begin\w*|once upon|start\w*|hello|first time|walked in)\b/g,
  conflict:/\b(stop|against|fight\w*|refuse\w*|argu\w*|challenge\w*|liar|betray\w*|danger\w*|threat\w*|attack\w*|war|trap\w*|chase\w*|shout\w*)\b/g,
  discovery:/\b(found|realiz\w*|reveal\w*|discover\w*|secret\w*|understand|uncover\w*|truth|open\w*|suddenly|find|notice\w*|spotted)\b/g,
  loss:/\b(lose|lost|vanish\w*|missing|disappear\w*|gone|died|forgot\w*|stolen|grief)\b/g,
  reunion:/\b(reun\w*|welcome back|home again|came back|meet again|together again|you.re back|see you again|return\w*|forgive\w*|made up)\b/g,
  departure:/\b(leav\w*|left|depart\w*|go away|flew away|goodbye|farewell|exit\w*|until next time|journey|set sail)\b/g
}
const speechActs=[
  ['apologize',/\b(i'm sorry|i am sorry|my fault|apologi\w*|forgive me|make amends)\b/],
  ['confess',/\b(i lied|it was me|confess\w*|i admit|i did it|have to tell you)\b/],
  ['plead',/\b(i beg|begging|please don't|please stay|one more chance|need you|stay with me)\b/],
  ['bargain',/\b(if you|in return|trade|in exchange|deal|what if i|offer you)\b/],
  ['deflect',/\b(never mind|forget it|anyway|long story|nothing to do with|rather not|change the subject)\b/],
  ['reassure',/\b(it's okay|it'll be fine|all right|trust me|don't worry|you're safe|i've got you)\b/],
  ['comfort',/\b(here for you|hold you|not alone|here with you|take your time|breathe)\b/],
  ['challenge',/\b(try me|prove it|make me|dare you|bet you|can you really)\b/],
  ['tease',/\b(kidding|teasing|joking|yeah right|how convenient|as if|catch me)\b/],
  ['accuse',/\b(you lied|you broke|your fault|how dare you|liar|you knew|you stole|you betrayed)\b/],
  ['recall',/\b(remember|recall|back then|used to|years ago)\b/],
  ['command',/^(listen|look|give me|stand|go|tell me|show me|move|open|close|get out|take|put|drop|bring me|wait)\b/],
  ['warn',/\b(beware|danger\w*|warn\w*|watch out|careful|look out|run|hide|stop|hurry|duck)\b/],
  ['refuse',/\b(no|never|won't|refuse\w*|can't|cannot|don't|disagree)\b/],
  ['promise',/\b(promise\w*|swear|vow|i will|i'll|we'll|guarantee)\b/],
  ['invite',/\b(let's|let us|join me|join us|welcome|come in|come here|shall we|please|would you like|invite\w*)\b/],
  ['ask',/^(who|what|when|why|where|which|how|can|could|is|are|do|did)\b|\?/]
]

// Select the cue and its visible evidence in one pass.
export function localReading(text) {
  const line=text.trim().toLowerCase().replaceAll('’',"'")
  const quote=word=>'“'+word+'”'
  const beatHit=beat(line,story)
  const action=beatHit?.key||'pause'
  const act=speechActs.find(([,pattern])=>pattern.test(line))
  const intent=act?.[0]||'tell'
  const base={loss:'sorrow',conflict:'tension',reunion:'joy',discovery:'wonder',
    reversal:'doubt',choice:'doubt',pursuit:'resolve',memory:'longing',reveal:'tension',
    repair:'remorse',deal:'doubt',deadline:'tension',escape:'relief',waiting:'doubt',victory:'joy'}[action]
  const mood=beat(line,emotion)
  const implied={warn:'tension',ask:'wonder',confess:'remorse',plead:'longing',tease:'playful',comfort:'tender',
    reassure:'calm',accuse:'anger',apologize:'remorse',deflect:'doubt',command:'resolve',challenge:'defiant',
    bargain:'doubt',refuse:'defiant',invite:'joy',promise:'resolve',recall:'longing'}
  let tone=mood?.key||base||implied[intent]||'neutral'
  let reason=mood?quote(mood.word):base?'From '+action:tone==='neutral'?'No match':'From '+intent
  if(mood&&/^(afraid|anxious|angry|scared|sad|happy|safe)$/.test(mood.word)){
    const negation=line.slice(0,mood.index).match(/\b(?:not|no longer|never) (?:so |very |really )?$/)
    if(negation){
      tone=mood.word==='happy'?'sorrow':mood.word==='safe'?'tension':'calm'
      reason=quote(negation[0]+mood.word)
    }
  }
  return {
    cue:{tone,intent,story:action},
    clues:{tone:reason,intent:act?quote(line.match(act[1])[0]):'Statement',story:beatHit?quote(beatHit.word):'No match'}
  }
}
export const localTags=text=>localReading(text).cue

export function startScore() {
  return {seq:0, mode:'live', cue:resting, next:resting, last:null}
}
export function validFrame(raw) {
  if (!Number.isSafeInteger(raw?.seq) || raw.seq<0 || !['live','hold','blackout'].includes(raw.mode)) return null
  const cue=tags(raw.cue)
  return cue && {seq:raw.seq,mode:raw.mode,cue}
}
export function conduct(score,mode) {
  if (!['live','hold','blackout'].includes(mode)) return false
  score.mode=mode
  if (mode==='live') score.cue=score.next
  score.seq++
  return true
}

// Only the author may refine their own latest line. Returned text is transient.
// A delayed AI response must never override the next speaker.
export function apply(score,who,action) {
  if (typeof action?.turn!=='string' || !/^[0-9a-f-]{1,40}$/.test(action.turn)) return false
  const {turn}=action
  if (action.kind==='refine') {
    if (score.last?.who!==who || score.last.turn!==turn || !score.last.canRefine) return false
    const correction=tags(action.cue)
    if (!correction) return false
    score.next=correction
    score.last.canRefine=false
  } else if (action.kind==='line') {
    if (typeof action.text!=='string' || action.text.length>360 || !action.text.trim()) return false
    score.next=localTags(action.text)
    score.last={who,turn,canRefine:true}
  } else return false
  if (score.mode==='live') score.cue=score.next
  score.seq++
  return true
}

export function stageCue(frame) {
  const {tone,intent,story}=frame.cue
  const off=frame.mode==='blackout'
  return {v:1,source:'semantic',seq:frame.seq,mode:frame.mode,tone,intent,story,
    hex:off?'#000000':tones[tone].hex,hz:off?0:tones[tone].hz}
}
