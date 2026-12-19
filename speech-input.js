// The model can stay warm between turns. Each listening turn gets its own
// recognizer so no pending audio or partial text survives a change of seats.
const worklets = new WeakMap()
function prepare(ctx) {
  if (!worklets.has(ctx)) {
    const ready = ctx.audioWorklet.addModule(new URL('./microphone.js?v=995bac9b348a', import.meta.url))
    worklets.set(ctx, ready.catch(error => { worklets.delete(ctx); throw error }))
  }
  return worklets.get(ctx)
}

export class SpeechInput {
  constructor(status, heard) {
    this.status = status
    this.heard = heard
  }

  async load() {
    await import('./speech/vosk-0.0.8.js')
    const url = new URL('./speech/en-us-0.15.tar.gz', import.meta.url)
    const model = new globalThis.Vosk.Model(url.href, -1)
    this.model = model
    try {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(reject, 90000)
        model.on('load', ({result}) => {
          clearTimeout(timer)
          if (result) resolve()
          else reject()
        })
      })
      return model
    } catch (error) {
      model.terminate()
      throw error
    }
  }

  start(id, mic, ctx) {
    if (this.turn?.id === id && this.turn.mic === mic) return
    this.stop()
    const turn = this.turn = {id, mic}
    const live = () => this.turn === turn && mic.readyState === 'live' && !document.hidden
    const fail = () => {
      if (this.turn !== turn) return
      this.stop()
      this.turn = {id, mic} // Wait for a deliberate off/on before retrying.
      this.status('Speech unavailable. Type, or turn the mic off and on to retry.')
    }
    if (!ctx?.audioWorklet || !window.AudioWorkletNode) return fail()
    this.status(this.model?.ready ? 'Starting mic…' : 'Loading English speech · 47 MB…')
    this.ready ??= this.load().catch(error => {
      if (this.ready === ready) this.ready = null
      throw error
    })
    const ready = this.ready
    Promise.all([ready, prepare(ctx)]).then(([model]) => {
      if (!live()) return
      const decoder = turn.decoder = new model.KaldiRecognizer(ctx.sampleRate)
      const node = turn.node = new AudioWorkletNode(ctx, 'club-mic', {
        numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit'
      })
      const source = turn.source = ctx.createMediaStreamSource(new MediaStream([mic]))
      decoder.on('partialresult', ({result}) => {
        if (live()) this.status(result.partial || 'Listening…')
      })
      decoder.on('result', ({result}) => {
        if (!live()) return
        const text = result.text.trim().slice(0, 240)
        this.status('Listening…')
        if (text) this.heard(id, text)
      })
      decoder.on('error', fail)
      node.onprocessorerror = fail
      node.port.onmessage = ({data}) => {
        if (live()) decoder.acceptWaveformFloat(data, ctx.sampleRate)
      }
      source.connect(node)
      this.status('Listening…')
    }).catch(fail)
  }

  stop() {
    const turn = this.turn
    if (!turn) return
    this.turn = null
    turn.source?.disconnect()
    turn.node?.port.close()
    turn.node?.disconnect()
    turn.decoder?.remove()
    this.status('')
  }

  close() {
    this.stop()
    this.ready?.then(model => model.terminate(), () => {})
    this.ready = null
    this.model = null
  }
}
