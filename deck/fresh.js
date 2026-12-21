// Check the text the player will actually hear. Retain only digests of
// normalized dialogue and its opening, never the words or a transcript.
const memory=new Map()
const limit=256

async function signatures(text){
  const clean=text.normalize('NFKC').toLowerCase().replace(/[’']/g,'')
  const words=clean.match(/[\p{L}\p{N}]+/gu)||[]
  if(!words.length)return []
  const first=clean.split(/[.!?…\n]/,1)[0].match(/[\p{L}\p{N}]+/gu)||[]
  const parts=new Set([words.join(' '),words.slice(0,6).join(' ')])
  if(first.length>=3)parts.add(first.join(' '))
  return Promise.all([...parts].map(async part=>{
    if(!globalThis.crypto?.subtle)return part // memory only on insecure origins
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(part))
    return Array.from(new Uint8Array(hash,0,16),v=>v.toString(16).padStart(2,'0')).join('')
  }))
}

async function claim(scope,line,signal){
  const hashes=await signatures(line)
  const key='gamebrain.recent.v1.'+scope
  function commit(){
    if(!hashes.length||signal?.aborted)return false
    let recent=memory.get(key)||[]
    if(globalThis.crypto?.subtle){
      try{
        const saved=JSON.parse(localStorage.getItem(key))
        if(Array.isArray(saved))recent=saved.slice(-limit)
      }catch{}
    }
    const used=new Set(recent.flat())
    if(hashes.some(id=>used.has(id)))return false
    recent=[...recent.slice(1-limit),hashes]
    memory.set(key,recent)
    if(globalThis.crypto?.subtle){
      try{localStorage.setItem(key,JSON.stringify(recent))}catch{}
    }
    return true
  }
  // Only serialize the final read/claim across tabs. Model calls run freely.
  return globalThis.navigator?.locks?.request ? navigator.locks.request(key,commit) : commit()
}

export async function freshLine(scope,generate,signal){
  for(let attempt=0;attempt<2;attempt++){
    if(signal?.aborted)return ''
    const value=await generate(attempt)
    const line=typeof value==='string'?value.trim():''
    if(!line||signal?.aborted)return ''
    if(await claim(scope,line,signal))return signal?.aborted?'':line
  }
  return ''
}
