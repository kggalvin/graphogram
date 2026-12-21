import { synthesize, warmup, release } from './speech/voice/speech.js'

// Browser autoplay policies can leave resume() pending indefinitely.
async function within(promise, ms) {
  let timer
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Error('Audio timed out')), ms)
  })
  try { return await Promise.race([promise, limit]) }
  finally { clearTimeout(timer) }
}

async function installedEnglish(synth) {
  const find = () => synth.getVoices().find(v => v.localService && /^en([-_]|$)/i.test(v.lang))
  const ready = find()
  if (ready || !synth.addEventListener) return ready
  // Chromium sometimes populates this list only after the first query.
  return new Promise(resolve => {
    const finish = () => {
      clearTimeout(timer)
      synth.removeEventListener('voiceschanged', finish)
      resolve(find())
    }
    const timer = setTimeout(finish, 950)
    synth.addEventListener('voiceschanged', finish)
  })
}

export class ClubVoice {
  constructor({ onSpeaking = () => {}, onHum = () => {} } = {}) {
    this.onSpeaking = onSpeaking
    this.onHum = onHum
    this.generation = 0
  }

  // Call from a gesture, even if the other end takes a second to connect.
  unlock() {
    try {
      const Audio = window.AudioContext || window.webkitAudioContext
      if (!Audio) return false
      if (!this.audio || this.audio.state === 'closed') this.audio = new Audio()
      const ctx = this.audio
      // Start this synchronously while the tap is still active.
      this.ready = ctx.state === 'running' ? true :
        Promise.resolve(ctx.resume()).then(() => ctx.state === 'running', () => false)
      return true
    } catch {
      return false
    }
  }

  // Overlap the first voice load with generation. This starts no playback
  // and requests neither a microphone nor a camera.
  prepare() {
    if (this.preparing || this.voiceReady) return
    const pending = this.preparing = warmup().then(() => {
      if (this.preparing === pending) this.voiceReady = true
    }).catch(() => {
      if (this.preparing === pending) this.preparing = null
    })
  }

  async speak(id, name, text) {
    if (!text) return false
    this.stop()
    const generation = this.generation
    let entry
    try {
      if (!this.unlock()) throw Error('Web Audio unavailable')
      const audio = this.audio
      const awake = await within(this.ready, 2200)
      if (this.generation !== generation) return false
      if (!awake && audio.state !== 'running') throw Error('Playback blocked')
      const clip = await synthesize(text, audio)
      this.voiceReady = true
      if (this.generation !== generation) return false
      if (audio.state !== 'running') throw Error('Playback interrupted')
      const source = audio.createBufferSource()
      const meter = audio.createAnalyser()
      meter.fftSize = 1024
      source.buffer = clip
      const rates = {Midge:1, Hector:.90, Pixel:1.06, Lulu:.96, Dizzy:1.04, Moss:.93, Moth:1.08, Coil:.98}
      source.playbackRate.value = rates[name] || 1
      source.connect(meter)
      meter.connect(audio.destination)
      entry = { id, meter, samples: new Float32Array(meter.fftSize), started: true,
        release(cancel) {
          source.onended = null
          if (cancel) source.stop()
          source.disconnect()
          meter.disconnect()
        }
      }
      source.onended = () => this.finish(entry)
      source.start()
    } catch {
      entry?.release(false)
      if (this.generation !== generation) return false
      return this.systemVoice(id, text, generation)
    }
    this.playing = entry
    this.onSpeaking(id, true)
    return true
  }

  // Fallback is restricted to installed English voices on this device.
  // No fallback is queued after playback starts.
  async systemVoice(id, text, generation) {
    try {
      const synth = window.speechSynthesis
      if (!synth || !window.SpeechSynthesisUtterance) return false
      const voice = await installedEnglish(synth)
      if (!voice || generation !== this.generation) return false
      const line = new SpeechSynthesisUtterance(text)
      line.voice = voice
      line.lang = voice.lang
      return new Promise(resolve => {
        let timer
        const entry = { id, started: false, release(cancel) {
          clearTimeout(timer)
          line.onstart = line.onend = line.onerror = null
          resolve(false)
          if (cancel) synth.cancel()
        }}
        const expire = () => this.finish(entry, true)
        line.onstart = () => {
          if (this.playing !== entry || entry.started) return
          clearTimeout(timer)
          timer = setTimeout(expire, 20000)
          entry.started = true
          resolve(true)
          this.onSpeaking(id, true)
        }
        line.onend = line.onerror = () => this.finish(entry)
        this.playing = entry
        timer = setTimeout(expire, 3000)
        try { synth.speak(line) }
        catch { this.finish(entry) }
      })
    } catch {
      return false
    }
  }

  // Browser speech synthesis exposes no PCM samples.
  sample(buffer) {
    const entry = this.playing
    if (!entry?.meter || this.audio?.state !== 'running') {
      buffer?.fill(0)
      return 0
    }
    const { meter, samples } = entry
    meter.getFloatTimeDomainData(samples)
    if (buffer) {
      const n = Math.min(samples.length, buffer.length)
      buffer.set(samples.subarray(samples.length - n))
      if (buffer.length > n) buffer.fill(0, n)
    }
    let energy = 0
    for (let i = 0; i < samples.length; i++) energy += samples[i] * samples[i]
    return Math.min(1, Math.sqrt(energy / samples.length))
  }

  finish(entry, cancel = false) {
    if (this.playing !== entry) return
    this.playing = null
    entry.release(cancel)
    this.quietUntil = performance.now() + 300
    if (entry.started) this.onSpeaking(entry.id, false)
  }

  stop() {
    this.generation++
    if (this.playing) this.finish(this.playing, true)
  }

  // A hum is a local button you can sing. Look for one steady pitched note
  // while an agent line is open, independently of the speech recognizer.
  listen(id, stream) {
    const mic = id && stream?.getAudioTracks().find(t => t.readyState === 'live')
    if (mic && this.listener?.mic === mic && this.listener.id === id) return
    if (this.listener) {
      const {timer, source} = this.listener
      clearInterval(timer)
      source.disconnect()
      this.listener = null
    }
    if (!mic || !this.unlock()) return
    const ctx = this.audio
    const spectrum = ctx.createAnalyser()
    spectrum.fftSize = 4096
    spectrum.smoothingTimeConstant = 0.12
    const bins = new Float32Array(spectrum.frequencyBinCount)
    const width = ctx.sampleRate / spectrum.fftSize
    const source = ctx.createMediaStreamSource(new MediaStream([mic]))
    source.connect(spectrum) // Deliberately no monitor, speakers or remote output.
    let root = 0, since = 0, held = false, silence = 0
    const timer = setInterval(() => {
      if (mic.readyState !== 'live') return this.listen(null)
      const now = performance.now()
      if (this.playing || now < this.quietUntil || document.hidden || ctx.state !== 'running') {
        root = 0
        return
      }
      spectrum.getFloatFrequencyData(bins)
      const pitch = humPitch(bins, width)
      if (!pitch) {
        root = 0
        if (++silence >= 3) held = false
        return
      }
      silence = 0
      if (held) return
      if (!root || Math.abs(pitch - root) > Math.max(width * 1.3, root * .09)) {
        root = pitch
        since = now
      } else if (now - since >= 680) {
        held = true
        this.onHum(id)
      }
    }, 75)
    this.listener = { id, mic, timer, source }
  }

  close() {
    this.listen(null)
    this.stop()
    this.preparing = null
    release()
    this.voiceReady = false
    this.audio?.close().catch(() => {})
    this.audio = null
  }
}

// Reject breathing, isolated clicks and broadband noise. A sung vowel can
// carry considerable energy in the harmonics above its fundamental.
function humPitch(bins, width) {
  const from = Math.ceil(75 / width)
  let peak = from
  for (let k = from + 1; k * width <= 520; k++) {
    if (bins[k] > bins[peak]) peak = k
  }
  if (bins[peak] < -52) return 0
  let harmonic = 0, total = 0
  for (let k = from; k * width <= 2200; k++) {
    const power = 10 ** ((bins[k] - bins[peak]) / 10)
    total += power
    const partial = Math.round(k / peak)
    if (partial >= 1 && partial <= 4 && Math.abs(k - partial * peak) <= 2) harmonic += power
  }
  return harmonic > total * .62 ? peak * width : 0
}
