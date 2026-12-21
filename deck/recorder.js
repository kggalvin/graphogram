// Capture stays on this device. The timeline receives timing and audio status only.
export function mountRecorder(container, emit = () => {}) {
  const panel = document.createElement('div')
  container.append(panel)
  if (!navigator.mediaDevices?.getDisplayMedia || !window.MediaRecorder) {
    panel.textContent = 'Screen recording unavailable here. Try a desktop browser.'
    return {active:false, close:() => panel.remove()}
  }

  const ui = panel.attachShadow({mode:'open'})
  ui.innerHTML = `
    <style>
      :host { display:block; margin-block:8px; font:14px/1.4 Arial,sans-serif; text-align:left }
      div,label { display:flex; align-items:center; gap:8px; flex-wrap:wrap }
      label { cursor:pointer; gap:5px }
      input { margin:0; width:16px; height:16px }
      button { cursor:pointer; border:1px solid #888; border-radius:7px; min-height:40px;
        color:#161616; background:white; padding:8px 12px; font:inherit; font-weight:600 }
      button:disabled { cursor:wait }
      .live { color:white; background:#b31520; border-color:#b31520 }
      time { font-variant-numeric:tabular-nums; font-weight:bold }
      small,a { color:inherit; font-size:13px }
      small { display:block; margin-top:4px }
      [hidden] { display:none }
    </style>
    <div>
      <button type="button">Record tab</button>
      <label><input type="checkbox">Include tab audio</label>
      <time hidden role="timer"></time>
      <a hidden>Download again</a>
    </div>
    <small role="status">Ask everyone first. The file stays on your device.</small>
  `
  const button = ui.querySelector('button'), audio = ui.querySelector('input')
  const status = ui.querySelector('small'), time = ui.querySelector('time'), link = ui.querySelector('a')
  let stream, recorder, started, timer, closed = false, active = false, withAudio = false
  const elapsed = () => Math.floor((Date.now() - started) / 1000)
  function tick() {
    const s = elapsed()
    time.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2,'0')
  }
  function notify(action) {
    // A disconnected timeline must never prevent stopping or saving the clip.
    try { emit({type:'recording', action, at:Date.now(), seconds:elapsed(), audio:withAudio}) }
    catch { /* The clip is still local. */ }
  }
  function warn(event) {
    event.preventDefault()
    event.returnValue = true
  }
  function release() {
    stream?.getVideoTracks()[0]?.removeEventListener('ended', stop)
    stream?.getTracks().forEach(track => track.stop())
    stream = null
  }
  function ready(message) {
    recorder = null
    window.removeEventListener('beforeunload', warn)
    window.removeEventListener('pagehide', stop)
    button.disabled = audio.disabled = audio.checked = false
    button.textContent = 'Record tab'
    status.textContent = message
  }
  function stop() {
    if (!active) return
    active = false
    clearInterval(timer)
    tick()
    button.disabled = true
    button.classList.remove('live')
    button.textContent = 'Saving…'
    if (recorder.state !== 'inactive') recorder.stop()
    release()
    notify('stopped')
  }
  function save(chunks, failed) {
    stop() // MediaRecorder may end independently of the capture track.
    if (!chunks.length) return ready('No video received. Try again and keep the game tab open.')
    const type = chunks[0].type || recorder.mimeType
    const ext = type.includes('mp4') ? 'mp4' : 'webm'
    link.download = 'playtest-' + new Date(started).toISOString().replaceAll(':','-') + '.' + ext
    if (link.href) URL.revokeObjectURL(link.href)
    link.href = URL.createObjectURL(new Blob(chunks,{type}))
    link.hidden = false
    if (closed) {
      // Stopping the playtest removes the panel before the final chunk arrives.
      document.body.append(link)
      const url = link.href
      setTimeout(() => URL.revokeObjectURL(url), 60000)
    }
    link.click()
    if (closed) link.remove()
    ready(failed ? 'Capture interrupted. Check the partial download.' : 'Recording stopped. Check your downloads.')
  }
  async function start() {
    button.disabled = audio.disabled = true
    button.textContent = 'Choose a tab…'
    status.textContent = 'Choose the game tab in the browser prompt.'
    time.hidden = true
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video:{displaySurface:'browser'}, audio:audio.checked,
        selfBrowserSurface:'include', monitorTypeSurfaces:'exclude',
        systemAudio:'exclude', windowAudio:'exclude'
      })
      if (closed) return release()
      const video = stream.getVideoTracks()[0]
      if (!video || video.readyState === 'ended') throw Error('No video')
      // Browser picker hints are optional. Never include desktop or window audio.
      for (const track of stream.getAudioTracks()) {
        if (!audio.checked || video.getSettings().displaySurface !== 'browser') {
          track.stop()
          stream.removeTrack(track)
        }
      }
      withAudio = stream.getAudioTracks().length > 0
      const chunks = []
      let failed = false
      recorder = new MediaRecorder(stream, {videoBitsPerSecond:2400000})
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data) }
      recorder.onerror = () => { failed = true; stop() }
      recorder.onstop = () => save(chunks,failed)
      video.addEventListener('ended',stop,{once:true})
      recorder.start(1000)
      started = Date.now()
      active = true
      button.disabled = time.hidden = false
      button.textContent = 'Stop recording'
      button.classList.add('live')
      status.textContent = withAudio ? 'Recording with tab audio.' :
        audio.checked ? 'Recording video only. Tab audio unavailable.' : 'Recording video only.'
      tick()
      timer = setInterval(tick,500)
      window.addEventListener('beforeunload', warn)
      window.addEventListener('pagehide', stop)
      notify('started')
    } catch (error) {
      release()
      ready(error.name === 'NotAllowedError' || error.name === 'AbortError' ?
        'No recording started.' : 'Could not record. Try a different tab or desktop browser.')
    }
  }
  button.onclick = event => {
    if (active) stop()
    else if (event.isTrusted && !closed) start()
  }
  return {
    get active() { return active },
    close() {
      if (closed) return
      closed = true
      stop()
      if (link.href) URL.revokeObjectURL(link.href)
      panel.remove()
    }
  }
}
