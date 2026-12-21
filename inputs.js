// Keep only the user's chosen, origin-scoped device IDs in this browser.
// Read at acquisition time so changing an input never replaces a live track.
const key = kind => 'gamebrain.input.v1.' + kind
const valid = kind => kind === 'audio' || kind === 'video'

export function getInput(kind) {
  if (!valid(kind)) return ''
  try { return localStorage.getItem(key(kind)) || '' }
  catch { return '' }
}

export function setInput(kind,id) {
  if (!valid(kind) || typeof id !== 'string') return false
  try {
    if (id) localStorage.setItem(key(kind),id)
    else localStorage.removeItem(key(kind))
    return true
  } catch { return false }
}

class MissingInput extends Error {}

export async function captureInput(kind,defaults,device=getInput(kind)) {
  const media = navigator.mediaDevices
  if (!device) return media.getUserMedia({[kind]:defaults})
  // An unsupported constraint could be ignored, opening another device.
  if (media.getSupportedConstraints && !media.getSupportedConstraints().deviceId) throw new MissingInput()
  let stream
  try {
    stream = await media.getUserMedia({[kind]:{...defaults,deviceId:{exact:device}}})
  } catch (error) {
    if (error.name === 'NotFoundError' || error.name === 'OverconstrainedError') throw new MissingInput()
    throw error
  }
  const tracks = stream.getTracks()
  const actual = tracks[0]?.getSettings?.()?.deviceId
  if (!tracks.length || (actual && actual !== device)) {
    for (const track of tracks) track.stop()
    throw new MissingInput()
  }
  return stream
}

export function inputError(label,error) {
  if (error instanceof MissingInput) return label + ' unavailable. Select a different input in Game Deck → Devices.'
  if (error.name === 'NotAllowedError') return label + ' blocked. Allow it in your browser to join with media.'
  if (error.name === 'NotFoundError') return label + ' not found.'
  return label + ' unavailable. Check your device and try again.'
}
