import { Cutouts } from './cutout.js?v=995bac9b348a'

// WebRTC video codecs drop alpha. Send two synchronized squares on one track.
// Left is the isolated portrait against black, right is the grayscale matte.
// Each person runs just their own segmenter, regardless of the room size.
const side = 320
function surface(w = side) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = side
  return canvas
}

export function portraitFeed(camera) {
  const video = document.createElement('video')
  video.playsInline = video.muted = true
  video.srcObject = new MediaStream([camera])
  const frame = surface(2 * side)
  const g = frame.getContext('2d')
  const [track] = frame.captureStream(15).getVideoTracks()
  const engine = new Cutouts(null, (portrait, state) => {
    if (state === 'loading' || track.readyState !== 'live') return
    g.clearRect(0, 0, side * 2, side)
    g.drawImage(portrait, 0, 0)
    g.drawImage(portrait, side, 0)
    g.globalCompositeOperation = 'source-atop'
    g.fillStyle = 'white'
    g.fillRect(side, 0, side, side)
    g.globalCompositeOperation = 'destination-over'
    g.fillStyle = 'black'
    g.fillRect(0, 0, side * 2, side)
    g.globalCompositeOperation = 'source-over'
    // Signal a fixed fallback crop or a foreground mask through a tiny
    // reserved corner of the matte, robust to codec scaling and quantization.
    g.fillStyle = state === 'active' ? '#fff' : '#777'
    g.fillRect(side * 2 - 12, 0, 12, 12)
  })
  engine.bind('camera', video, surface())
  video.play().catch(() => {
    if (track.readyState === 'live') track.dispatchEvent(new Event('ended'))
  })
  return {
    track,
    close() {
      engine.close()
      video.srcObject = null
      track.stop()
    }
  }
}

// Decode only on a new video frame. One scratch surface handles every seat.
export class Portraits {
  constructor(onChange) {
    this.onChange = onChange
    this.jobs = new Map()
  }

  bind(id, video, target, mirror) {
    this.remove(id)
    this.reader ??= surface(side * 2).getContext('2d', {willReadFrequently: true})
    target.width = target.height = side
    const ctx = target.getContext('2d')
    if (mirror) mirror.width = mirror.height = side
    const job = {video, ctx, mirror, output: ctx.createImageData(side, side), state: 'loading'}
    this.jobs.set(id, job)
    this.onChange?.(id, 'loading')
    const render = () => {
      if (this.jobs.get(id) !== job) return
      if (video.readyState >= 2 && video.videoWidth > 0 && !document.hidden) {
        const state = this.draw(job)
        if (job.state !== state) {
          job.state = state
          this.onChange?.(id, state)
        }
      }
      if (video.requestVideoFrameCallback) job.frame = video.requestVideoFrameCallback(render)
      else job.timer = setTimeout(render, 80)
    }
    render()
  }

  draw({video, ctx, mirror, output}) {
    const g = this.reader
    g.drawImage(video, 0, 0, side * 2, side)
    const src = g.getImageData(0, 0, side * 2, side).data
    const status = src[4 * (side * 2 * 6 + 2 * side - 6)]
    if (status < 55) return 'loading'
    const dest = output.data
    // Remove the small compression halo. Unpremultiply the remaining edge
    // pixels before putImageData so they don't acquire a second dark fringe.
    for (let y = 0, d = 0; y < side; y++) {
      for (let x = 0, i = y * side * 8; x < side; x++, d += 4, i += 4) {
        const alpha = src[i + side * 4]
        if (alpha < 22 || (y < 13 && x >= side - 13)) {
          dest[d + 3] = 0
          continue
        }
        const gain = alpha >= 245 ? 1 : 255 / alpha
        dest[d] = src[i] * gain
        dest[d + 1] = src[i + 1] * gain
        dest[d + 2] = src[i + 2] * gain
        dest[d + 3] = alpha >= 245 ? 255 : alpha
      }
    }
    ctx.putImageData(output, 0, 0)
    if (mirror?.isConnected) mirror.getContext('2d').putImageData(output, 0, 0)
    return status > 184 ? 'active' : 'fallback'
  }

  remove(id) {
    const job = this.jobs.get(id)
    if (!job) return
    this.jobs.delete(id)
    if (job.frame != null) job.video.cancelVideoFrameCallback(job.frame)
    clearTimeout(job.timer)
    this.onChange?.(id, 'off')
  }

  close() {
    for (const id of this.jobs.keys()) this.remove(id)
    this.reader = null
  }
}
