// One input, zero outputs. Never monitor the mic through the speakers.
class MicFrames extends AudioWorkletProcessor {
  constructor() {
    super()
    this.samples = new Float32Array(4096)
    this.offset = 0
  }
  process(inputs) {
    const mono = inputs[0]?.[0]
    if (!mono) return false
    for (let i = 0; i < mono.length;) {
      const n = Math.min(this.samples.length - this.offset, mono.length - i)
      this.samples.set(mono.subarray(i, i + n), this.offset)
      i += n
      this.offset += n
      if (this.offset === this.samples.length) {
        this.port.postMessage(this.samples, [this.samples.buffer])
        this.samples = new Float32Array(4096)
        this.offset = 0
      }
    }
    return true
  }
}
registerProcessor('club-mic', MicFrames)
