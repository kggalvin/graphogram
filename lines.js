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

export class Lines {
  constructor({selfId, iceServers = [], send, onStream = noop, onStatus = noop, onLocal = noop, onData = noop}) {
    Object.assign(this, {selfId, iceServers, signalTo:send, onStream, onStatus, onLocal, onData})
    this.peers = new Map()
    this.routes = new Map()
    this.audioQueue = Promise.resolve()
    this.partner = this.line = null
    this.local = window.MediaStream ? new MediaStream() : null
    this.tracks = {audio: null, video: null}
    this.waiting = new Map()
    this.closed = false
    this.error = ''
    queueMicrotask(() => { if (!this.closed) this._localStatus() })
  }

  _localStatus() {
    this.onLocal({mic: !!this.tracks.audio, cam: !!this.tracks.video,
      busy: this.waiting.size > 0, error: this.error})
  }

  toggleMic() { return this._toggle('audio') }
  toggleCam() { return this._toggle('video') }

  // Browser prompts cannot be dismissed programmatically. Invalidate the
  // request now and stop any track it returns, even after a new tube opens.
  stopMic() {
    if (!this.waiting.delete('audio') && !this.tracks.audio) return
    this._release('audio')
    this._changed()
  }

  _release(kind) {
    const track = this.tracks[kind]
    this.tracks[kind] = null
    if (kind === 'video') {
      const camera = this.camera, feed = this.feed
      this.camera = this.feed = null
      camera?.stop()
      try { feed?.close() } catch {}
    }
    track?.stop()
  }

  async _toggle(kind) {
    if (this.closed || this.waiting.has(kind)) return
    this.error = ''
    if (this.tracks[kind]) {
      this._release(kind)
      this._changed()
      return
    }
    const label = kind === 'audio' ? 'Microphone' : 'Camera'
    if (!this.local || !navigator.mediaDevices?.getUserMedia) {
      this.error = isSecureContext ? 'Media unavailable in this browser.' : 'Use HTTPS or localhost for camera and mic.'
      this._localStatus()
      return
    }
    const request = {}
    this.waiting.set(kind, request)
    this._localStatus()
    try {
      if (kind === 'video' && !window.HTMLCanvasElement?.prototype.captureStream) {
        this.error = 'Camera cutouts require canvas capture. Use a different browser or keep your portrait.'
        return
      }
      const constraints = kind === 'audio' ? {echoCancellation: true, noiseSuppression: true} :
        {facingMode: 'user', width: {ideal: 352}, height: {ideal: 288}, frameRate: {ideal: 12, max: 17}}
      const capture = await navigator.mediaDevices.getUserMedia({[kind]: constraints})
      if (this.closed || this.waiting.get(kind) !== request) {
        capture.getTracks().forEach(t => t.stop())
        return
      }
      const raw = capture.getTracks()[0]
      let track = raw
      if (kind === 'video') {
        // No raw camera frame is ever sent, even while the effect loads.
        this.camera = raw
        const {portraitFeed} = await import('./portrait-feed.js?v=995bac9b348a')
        if (this.closed || raw.readyState !== 'live') { this._release(kind); return }
        this.feed = portraitFeed(raw)
        track = this.feed.track
        if (!track || track === raw || track.kind !== 'video' || track.readyState !== 'live') throw Error('Cutout unavailable')
      }
      this.tracks[kind] = track
      const ended = () => {
        if (this.closed || this.tracks[kind] !== track) return
        this._release(kind)
        this.error = label + ' disconnected. Try again.'
        this._changed()
      }
      track.addEventListener('ended', ended, {once:true})
      if (raw !== track) raw.addEventListener('ended', ended, {once:true})
    } catch (err) {
      if (this.closed || this.waiting.get(kind) !== request) return
      this._release(kind)
      this.error = label + (err.name === 'NotAllowedError' ? ' blocked. Allow it in your browser to join with media.' :
        err.name === 'NotFoundError' ? ' not found.' : ' unavailable. Check your device and try again.')
    } finally {
      if (this.waiting.get(kind) === request) {
        this.waiting.delete(kind)
        if (!this.closed) this._changed()
      }
    }
  }

  _changed() {
    present(this.local, Object.values(this.tracks), s => this.onStream(this.selfId, s))
    this._localStatus()
    for (const p of this.peers.values()) {
      if (p.pc) { this._listen(p); this._queue(p, () => this._publish(p)) }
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
    this._mute(p)
    this.peers.delete(p.id)
    if (report && this.routes.delete(p.id)) this._single()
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
    if (this._active(p)) this.signalTo(p.id, {kind, src:p.src, dst:p.dst, ...data})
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
    if (!this._active(p) || !p.incoming) return
    present(p.incoming, [p.enabled.video && p.received.video,
      this._paired(p) && p.heard === p.confirmed && p.received.audio], s => this.onStream(p.id, s))
  }

  // Camera transport is always independent. Never attach the capture mic to
  // these video senders, including on the initial offer and on reconnect.
  async _publish(p) {
    const tx = p.pc.getTransceivers().find(t => t.receiver.track.kind === 'video')
    if (tx && tx.sender.track !== this.tracks.video) await tx.sender.replaceTrack(this.tracks.video)
    this._send(p, 'media', {rev: ++p.sentRevision, cam: !!this.tracks.video})
  }

  // The authority chooses a fresh nonce for each human connection. Both
  // endpoints must confirm that same nonce on their own direct data channel.
  pair(id, line) {
    this.route(new Map(id && line ? [[id,{line,sendMic:true}]] : []))
  }

  _single() {
    this.partner = this.routes.size === 1 ? this.routes.keys().next().value : null
    this.line = this.routes.get(this.partner)?.line ?? null
  }

  route(routes) {
    if (this.closed) return
    const previous = this.routes, next = new Map()
    // Copy the caller's policy. Only a literal true grants a microphone
    // sender, and a route may receive or exchange text without that grant.
    if (routes instanceof Map) for (const [id, policy] of routes) {
      if (!id || id === this.selfId || typeof policy?.line !== 'string' || !policy.line) continue
      next.set(id, {line:policy.line, sendMic:policy.sendMic === true})
    }
    this.routes = next
    this._single()
    // Revoke all old senders synchronously before enabling any new ones.
    // A change on one route leaves every unrelated sender and stream alone.
    for (const p of this.peers.values()) {
      const route = next.get(p.id)
      if (!route?.sendMic || route.line !== previous.get(p.id)?.line) this._mute(p)
    }
    for (const p of this.peers.values()) {
      const route = next.get(p.id), old = previous.get(p.id)
      if (old?.line !== route?.line) {
        p.heard = null
        if (p.confirmed !== route?.line) p.confirmed = null
        this._introduce(p)
        this._show(p)
      } else if (old?.sendMic === route?.sendMic) continue
      this._listen(p)
    }
  }

  _paired(p) {
    return this._active(p) && !!p.confirmed && this.routes.get(p.id)?.line === p.confirmed &&
      p.dc?.readyState === 'open' && p.pc?.connectionState === 'connected'
  }

  _introduce(p) {
    if (this._active(p) && p.dc?.readyState === 'open') {
      try { p.dc.send(JSON.stringify({type:'line', line:this.routes.get(p.id)?.line ?? null})) } catch {}
    }
  }

  send(data, id = this.partner) {
    const p = this.peers.get(id)
    if (!p || !this._paired(p) || p.dc.bufferedAmount > 16384) return false
    try {
      p.dc.send(JSON.stringify({...data,line:p.confirmed}))
      return true
    } catch { return false }
  }

  _private(p, raw) {
    if (!this._active(p) || typeof raw !== 'string' || raw.length > 1800) return
    let packet
    try { packet = JSON.parse(raw) } catch { return }
    if (packet?.type === 'line') {
      const line = typeof packet.line === 'string' && packet.line ? packet.line : null
      if (line === p.confirmed) return
      p.heard = null
      p.confirmed = line
      // An offer can precede its roster update. Echo only a newly matched
      // line to acknowledge a peer resuming after a rejected switch.
      if (line && line === this.routes.get(p.id)?.line) this._introduce(p)
      this._show(p)
      this._listen(p)
    } else if (this._paired(p) && packet?.line === p.confirmed) {
      if (packet.type === 'mic') {
        p.heard = packet.on === true ? p.confirmed : null
        this._show(p)
      } else this.onData(p.id, packet)
    }
  }

  _mute(p) {
    if (!p.out) return
    // stop() is synchronous even if replaceTrack is still in flight. Queue
    // all audio sender changes together so handoffs never overlap.
    p.out.stop()
    p.out = p.original = null
    const tx = p.sender
    this.audioQueue = this.audioQueue.then(async () => {
      if (tx.track && p.pc.connectionState !== 'closed') await tx.replaceTrack(null)
    }).catch(() => {})
  }

  _listen(p) {
    const mic = this._paired(p) && this.routes.get(p.id).sendMic &&
      this.tracks.audio?.readyState === 'live' ? this.tracks.audio : null
    if (p.out && p.original === mic) return
    this._mute(p)
    if (!mic) {
      if (this._paired(p)) this.send({type:'mic',on:false}, p.id)
      return
    }
    const tx = p.pc.getTransceivers().find(t => t.receiver.track.kind === 'audio')?.sender
    if (!tx) return
    p.sender = tx
    p.original = mic
    const clone = p.out = mic.clone()
    this.audioQueue = this.audioQueue.then(async () => {
      if (clone !== p.out || !this._paired(p)) return
      await tx.replaceTrack(clone)
      if (clone === p.out && this._paired(p)) this.send({type:'mic',on:true}, p.id)
    }).catch(() => {
      if (clone !== p.out) return
      this._mute(p)
      this.onStatus(p.id,'failed')
    })
  }

  _connect(p) {
    const pc = p.pc = new RTCPeerConnection({iceServers: this.iceServers, bundlePolicy:'max-bundle'})
    const dc = p.dc = pc.createDataChannel('private', {negotiated:true,id:0,ordered:true})
    dc.onopen = () => { this._introduce(p); this._listen(p) }
    dc.onmessage = e => this._private(p, e.data)
    dc.onclose = dc.onerror = () => {
      p.confirmed = null
      this._mute(p)
      if (!this._active(p)) return
      this._show(p)
      this.onStatus(p.id, 'disconnected')
    }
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
      this._listen(p)
      this._show(p)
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
      p.enabled = {video: data.cam === true}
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
    this.routes.clear()
    this.partner = this.line = null
    this.waiting.clear()
    for (const p of this.peers.values()) this._drop(p)
    for (const kind of kinds) this._release(kind)
    this.onStream(this.selfId, null)
    this._localStatus()
  }
}
