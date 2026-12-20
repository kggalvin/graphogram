// One bidirectional WebRTC connection per pair. Acquire devices only on local
// button presses. Signalling never starts a camera or microphone.
const token = () => Array.from(crypto.getRandomValues(new Uint32Array(3)), n => n.toString(36)).join('-')
const noop = () => {}
const kinds = ['audio', 'video']

function present(stream, tracks, notify) {
  const current = stream.getTracks()
  const wanted = tracks.filter(t => t && t.readyState === 'live')
  if (wanted.length === current.length && wanted.every(t => current.includes(t))) return
  current.filter(t => !wanted.includes(t)).forEach(t => stream.removeTrack(t))
  wanted.filter(t => !current.includes(t)).forEach(t => stream.addTrack(t))
  notify(wanted.length ? stream : null)
}

export class Mesh {
  constructor({selfId, maskCamera, iceServers = [], send, onStream = noop, onStatus = noop, onLocal = noop}) {
    Object.assign(this, {selfId, maskCamera, iceServers, send, onStream, onStatus, onLocal})
    this.peers = new Map()
    this.local = window.MediaStream ? new MediaStream() : null
    this.tracks = {audio: null, video: null}
    this.waiting = new Set()
    this.closed = false
    this.error = ''
    queueMicrotask(() => { if (!this.closed) this._localStatus() })
  }

  _localStatus() {
    this.onLocal({mic: !!this.tracks.audio, cam: !!this.tracks.video,
      busy: this.waiting.size > 0, error: this.error})
  }

  setMask(maskCamera) {
    this.maskCamera=maskCamera
    if (this.tracks.video) {
      this._stop('video')
      this._changed()
    }
  }
  toggleMic() { return this._toggle('audio') }
  toggleCam() { return this._toggle('video') }

  _stop(kind) {
    const track=this.tracks[kind]
    this.tracks[kind]=null
    if(kind==='video'&&this.camera){
      this.camera.source.onended=null
      this.camera.source.stop()
      this.camera.feed.close()
      this.camera=null
    }
    if(track){track.onended=null;track.stop()}
  }

  async _toggle(kind) {
    if (this.closed || this.waiting.has(kind)) return
    this.error = ''
    if (this.tracks[kind]) {
      this._stop(kind)
      this._changed()
      return
    }
    const label = kind === 'audio' ? 'Microphone' : 'Camera'
    if (!this.local || !navigator.mediaDevices?.getUserMedia) {
      this.error = isSecureContext ? 'Media unavailable in this browser.' : 'Use HTTPS or localhost for camera and mic.'
      this._localStatus()
      return
    }
    const mask=this.maskCamera
    this.waiting.add(kind)
    this._localStatus()
    try {
      const constraints = kind === 'audio' ? {echoCancellation: true, noiseSuppression: true} :
        {facingMode: 'user', width: {ideal: 480}, height: {ideal: 270}, frameRate: {ideal: 15, max: 20}}
      const capture = await navigator.mediaDevices.getUserMedia({[kind]: constraints})
      if (this.closed || kind==='video'&&mask!==this.maskCamera) {
        capture.getTracks().forEach(t => t.stop())
        return
      }
      const source = capture.getTracks()[0]
      let track = source
      if(kind==='video'&&this.maskCamera){
        // A masked room never publishes the input from getUserMedia.
        try{
          const feed=this.maskCamera(source)
          this.camera={source,feed}
          track=feed.track
        }catch{
          source.stop()
          this.error='Camera masking unavailable. Camera remains off.'
          return
        }
      }
      this.tracks[kind] = track
      source.onended = track.onended = () => {
        if (this.closed || this.tracks[kind] !== track) return
        this._stop(kind)
        this.error = label + ' disconnected. Try again.'
        this._changed()
      }
    } catch (err) {
      this.error = label + (err.name === 'NotAllowedError' ? ' blocked. Allow it in your browser to join with media.' :
        err.name === 'NotFoundError' ? ' not found.' : ' unavailable. Check your device and try again.')
    } finally {
      this.waiting.delete(kind)
      if (!this.closed) this._changed()
    }
  }

  _changed() {
    present(this.local, Object.values(this.tracks), s => this.onStream(this.selfId, s))
    this._localStatus()
    for (const p of this.peers.values()) {
      if (p.pc) this._queue(p, () => this._publish(p))
    }
  }

  sync(ids) {
    if (this.closed) return
    const wanted = new Set(ids)
    wanted.delete(this.selfId)
    for (const p of this.peers.values()) {
      if (!wanted.has(p.id)) this._drop(p)
    }
    for (const id of wanted) {
      if (!this.peers.has(id)) {
        const p = this._join(id)
        if (p) this._send(p, 'hello')
      }
    }
  }

  _join(id, previous, remote = '') {
    // A fresh token on a join or retry rejects late SDP/ICE from an old socket.
    const p = {id, src: remote && previous ? previous.src : token(), dst: remote,
      failures: previous?.failures || 0, queue: Promise.resolve(), pending: [],
      incoming: this.local && new MediaStream(), enabled: {audio: false, video: false}, received: {},
      previousTokens: remote && previous ? [...previous.previousTokens, previous.dst].slice(-8)
        : previous?.previousTokens || [],
      sentRevision: 0, receivedRevision: 0, seenCandidates: new Set()}
    if (previous) this._drop(previous, false)
    this.peers.set(id, p)
    if (!window.RTCPeerConnection || !this.local) {
      this.onStatus(id, 'unsupported')
      return
    }
    this.onStatus(id, 'connecting')
    this._retry(p, 18000)
    return p
  }

  _drop(p, report = true) {
    this.peers.delete(p.id)
    clearTimeout(p.timer)
    if (p.pc) {
      p.pc.onicecandidate = p.pc.onconnectionstatechange = p.pc.ontrack = null
      p.pc.close()
    }
    if (p.incoming?.getTracks().length) this.onStream(p.id, null)
    if (report) this.onStatus(p.id, 'closed')
  }

  _active(p) { return !this.closed && this.peers.get(p.id) === p }

  _send(p, kind, data = {}) {
    if (this._active(p)) this.send(p.id, {kind, src:p.src, dst:p.dst, ...data})
  }

  _retry(p, delay) {
    clearTimeout(p.timer)
    p.timer = setTimeout(() => {
      if (!this._active(p) || p.pc?.connectionState === 'connected') return
      p.failures++
      const next = this._join(p.id, p)
      if (next) this._send(next, 'hello')
    }, delay)
  }

  _queue(p, task) {
    p.queue = p.queue.then(() => this._active(p) && task()).catch(() => {
      if (!this._active(p)) return
      this.onStatus(p.id, 'failed')
      this._retry(p, 2000)
    })
    return p.queue
  }

  _show(p) {
    if (!this._active(p)) return
    present(p.incoming, kinds.map(k => p.enabled[k] && p.received[k]), s => this.onStream(p.id, s))
  }

  async _publish(p) {
    // Pre-negotiate both directions once, even for spectators with no devices.
    // replaceTrack(null) releases a source without renegotiating every peer.
    for (const {sender, receiver} of p.pc.getTransceivers()) {
      const track = this.tracks[receiver.track.kind]
      if (sender.track !== track) await sender.replaceTrack(track)
    }
    this._send(p, 'media', {rev: ++p.sentRevision, mic: !!this.tracks.audio, cam: !!this.tracks.video})
  }

  _connect(p) {
    const pc = p.pc = new RTCPeerConnection({iceServers: this.iceServers, bundlePolicy:'max-bundle'})
    pc.ontrack = ({track}) => {
      p.received[track.kind] = track
      track.onended = () => this._show(p)
      this._show(p)
    }
    pc.onicecandidate = ({candidate}) => {
      if (candidate) this._send(p, 'ice', {candidate:candidate.toJSON()})
    }
    pc.onconnectionstatechange = () => {
      if (!this._active(p)) return
      const state = pc.connectionState
      this.onStatus(p.id, state)
      if (state === 'connected') {
        clearTimeout(p.timer)
        p.failures = 0
      } else if (state === 'disconnected' || state === 'failed') {
        this._retry(p, state === 'disconnected' ? 6500 : Math.min(30000, 1600 * 2 ** p.failures))
      }
    }
    if (String(this.selfId) < String(p.id)) {
      for (const kind of kinds) pc.addTransceiver(kind, {direction: 'sendrecv'})
      this._queue(p, async () => {
        await this._publish(p)
        await pc.setLocalDescription(await pc.createOffer())
        this._send(p, 'offer', {sdp:pc.localDescription.sdp})
      })
    }
  }

  signal(from, data) {
    let p = this.peers.get(from)
    if (!p || !data || !window.RTCPeerConnection || !this.local ||
      typeof data.src !== 'string' || !data.src || data.src.length > 64) return
    if (data.kind === 'hello') {
      if ((data.dst && data.dst !== p.src) || p.previousTokens.includes(data.src)) return
      if (p.dst !== data.src) {
        if (p.dst) p = this._join(from, p, data.src)
        p.dst = data.src
        if (!data.dst) this._send(p, 'hello')
        try { this._connect(p) } catch { this.onStatus(p.id, 'failed') }
      } else if (!data.dst) this._send(p, 'hello')
      return
    }
    // A description or candidate addressed to our fresh token can overtake
    // the hello acknowledgement if the signalling service uses HTTP.
    if (!p.dst && data.dst === p.src && ['offer','ice','media'].includes(data.kind)) {
      this.signal(from, {kind: 'hello', src: data.src, dst: data.dst})
    }
    if (!p.pc || data.src !== p.dst || data.dst !== p.src) return
    const pc = p.pc
    if (data.kind === 'media') {
      if (!Number.isSafeInteger(data.rev) || data.rev <= p.receivedRevision) return
      p.receivedRevision = data.rev
      p.enabled = {audio: data.mic === true, video: data.cam === true}
      this._show(p)
      return
    }
    if (data.kind === 'ice' && data.candidate) {
      const key = data.candidate.candidate
      if (!key || p.seenCandidates.has(key) || p.seenCandidates.size >= 128) return
      p.seenCandidates.add(key)
      return this._queue(p, async () => {
        if (pc.remoteDescription) await pc.addIceCandidate(data.candidate)
        else if (p.pending.length < 128) p.pending.push(data.candidate)
      })
    }
    const answerer = String(this.selfId) > String(from)
    if (data.kind !== (answerer ? 'offer' : 'answer') || typeof data.sdp !== 'string') return
    return this._queue(p, async () => {
      if (pc.remoteDescription) return
      await pc.setRemoteDescription({type:data.kind, sdp:data.sdp})
      if (answerer) {
        for (const t of pc.getTransceivers()) t.direction = 'sendrecv'
        await this._publish(p)
        await pc.setLocalDescription(await pc.createAnswer())
        this._send(p, 'answer', {sdp:pc.localDescription.sdp})
      }
      for (const candidate of p.pending.splice(0)) await pc.addIceCandidate(candidate)
    })
  }

  close() {
    this.closed = true
    for (const p of this.peers.values()) this._drop(p)
    for (const kind of kinds) this._stop(kind)
    this.onStream(this.selfId, null)
  }
}
