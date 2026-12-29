import WaveSurfer from 'wavesurfer.js'
import Regions from 'wavesurfer.js/plugins/regions'
import { download } from '../console/store.js'
import { wave } from './wave.js'
import { editHistory } from './projects.js'
export const audioEditor = { contract: 1, version: '1.2.0', mount: mountAudio }
async function mountAudio(el, blob, signal, { saved, describe } = {}) {
  // Decode consistently on laptops and phones. Preserve the rate of Kokoro and edited WAVs.
  const header = new DataView(await blob.slice(0, 44).arrayBuffer())
  const rate = header.byteLength === 44 && header.getUint32(0) === 0x52494646 && header.getUint32(12) === 0x666d7420
    ? header.getUint32(24, true)
    : 48000
  const context = new OfflineAudioContext(2, 1, saved?.rate || (rate >= 8000 && rate <= 96000 ? rate : 48000))
  signal.throwIfAborted()
  const source = new Audio()
  const playback = new Audio()
  const url = URL.createObjectURL(blob)
  let ws, previewURL
  function clearPreview() {
    playback.pause()
    if (!previewURL) return
    playback.removeAttribute('src')
    playback.load()
    URL.revokeObjectURL(previewURL)
    previewURL = undefined
  }
  signal.addEventListener(
    'abort',
    () => {
      clearPreview()
      ws?.destroy()
      source.pause()
      source.removeAttribute('src')
      URL.revokeObjectURL(url)
    },
    { once: true },
  )
  let audio
  try {
    audio = await context.decodeAudioData(await blob.arrayBuffer())
  } catch {
    throw Error('Could not read this recording. Try a WAV or MP3 file that plays on your device.')
  }
  if (signal.aborted) return
  if (audio.duration > 900 || audio.numberOfChannels > 2 || audio.duration < 0.05)
    throw Error('Choose a mono or stereo clip between 0.05 seconds and 15 minutes.')
  el.innerHTML = `<div class="mf-wave"></div>
 <div class="mf-bars"><button data-play>Play selection</button>
 <label><input type="checkbox" data-loop> Loop preview</label>
 <button data-all>All</button><output></output></div>
 <div class="mf-bars"><button data-in>Zoom in</button><button data-out>Zoom out</button>
 <button data-fit>Fit recording</button><small data-position></small></div>
 <div class="mf-bars mf-range"><label>Start (s)<input type="number" min="0" step="any"></label>
 <label>End (s)<input type="number" min="0" step="any"></label><label>Export dB<input type="number" min="-36" max="12" step="1" value="0"></label></div>
 <div class="mf-bars"><label><input data-fade type="checkbox"> Fade both ends</label>
 <button data-undo>Undo</button><button data-redo>Redo</button><button data-export>Download WAV</button></div>
 <small data-format></small><small data-notice role="status"></small>`
  const $ = (s) => el.querySelector(s)
  const [left, right, gain] = el.querySelectorAll('[type=number]')
  const fade = $('[data-fade]')
  const notice = $('[data-notice]')
  const play = $('[data-play]')
  const loop = $('[data-loop]')
  loop.checked = playback.loop = !!saved?.loop
  loop.onchange = () => { playback.loop = loop.checked }
  const regions = Regions.create()
  ws = WaveSurfer.create({
    container: $('.mf-wave'),
    media: source,
    waveColor: '#50416b',
    progressColor: '#8c53ff',
    cursorColor: '#7445ff',
    barWidth: 2,
    barGap: 1,
    height: 118,
    plugins: [regions],
  })
  const peaks = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i))
  await ws.load(url, peaks, audio.duration)
  if (signal.aborted) return
  const region = regions.addRegion({
    start: 0,
    end: audio.duration,
    color: 'rgba(116,69,255,.13)',
    drag: true,
    resize: true,
    minLength: 0.04,
  })
  // Store the visible start as a time so a wider or narrower window can
  // reopen the same part of the recording.
  let zoom = 1, visibleStart = 0
  function leftTime() {
    if (zoom === 1) return 0
    if (ws.getWidth() && ws.options.minPxPerSec) visibleStart = ws.getScroll() / ws.options.minPxPerSec
    return visibleStart
  }
  function setZoom(factor, start) {
    zoom = Math.max(1, Math.min(64, factor))
    const windowLength = audio.duration / zoom
    const scale = zoom === 1 ? 0 : ws.getWidth() / windowLength
    if (scale !== ws.options.minPxPerSec) ws.zoom(scale)
    visibleStart = Math.min(audio.duration - windowLength, Math.max(0, start ?? ws.getCurrentTime() - windowLength / 2))
    ws.setScrollTime(visibleStart)
    $('[data-in]').disabled = zoom === 64
    $('[data-out]').disabled = $('[data-fit]').disabled = zoom === 1
  }
  $('[data-in]').onclick = () => setZoom(zoom * 2)
  $('[data-out]').onclick = () => setZoom(zoom / 2)
  $('[data-fit]').onclick = () => setZoom(1)
  ws.on('scroll', leftTime)
  ws.on('resize', () => {
    if (zoom > 1 && ws.getWidth()) setZoom(zoom, visibleStart)
  })
  const positionLabel = (time) => {
    $('[data-position]').textContent = 'Cursor · ' + time.toFixed(3) + ' s'
  }
  ws.on('timeupdate', positionLabel)
  $('[data-format]').textContent = [audio.numberOfChannels === 1 ? 'Mono' : 'Stereo', audio.sampleRate + ' Hz', '16-bit WAV'].join(' · ')
  const state = () => ({
    start: region.start,
    end: region.end,
    db: gain.valueAsNumber,
    fade: fade.checked,
  })
  const labels = () => {
    left.value = +region.start.toFixed(6)
    right.value = +region.end.toFixed(6)
    $('output').textContent = (region.end - region.start).toFixed(2) + ' s'
    describe?.({ duration: audio.duration, sampleRate: audio.sampleRate, selection: state() })
    el.dispatchEvent(new Event('audio-range-change'))
  }
  function apply({ start, end, db, fade: faded }, cursor = start) {
    clearPreview()
    region.setOptions({ start, end })
    gain.value = db
    fade.checked = faded
    notice.textContent = ''
    ws.setTime(cursor)
    labels()
  }
  const history = editHistory({ initial: state(), saved: saved?.history, apply, toolbar: el, signal })
  if (saved?.state && !saved.history) {
    apply(saved.state)
    history.commit(state())
  }
  if (saved) ws.setTime(saved.position ?? saved.state?.cursor ?? 0)
  setZoom(saved?.zoom ?? 1, saved?.leftTime ?? 0)
  positionLabel(ws.getCurrentTime())
  labels()
  const commit = (value, cursor) => {
    apply(value, cursor)
    history.commit(state())
  }
  region.on('update', () => {
    playback.pause()
    labels()
  })
  region.on('update-end', () => commit(state()))
  function change() {
    const value = state()
    // Do not round the opposite edge when editing one of the time fields.
    if (this === left) value.start = left.valueAsNumber
    if (this === right) value.end = right.valueAsNumber
    if (!(value.start >= 0 && value.end <= audio.duration && value.end - value.start >= 0.04 - 1e-9)) {
      labels()
      notice.textContent = 'Choose a range inside the recording at least 0.04 seconds long.'
      return
    }
    if (!gain.checkValidity() || !(value.db >= -36 && value.db <= 12)) {
      gain.value = history.snapshot().value.db
      notice.textContent = 'Use a whole number between −36 and +12 dB.'
      return
    }
    commit(value, this === gain || this === fade ? ws.getCurrentTime() : value.start)
  }
  left.onchange = right.onchange = gain.onchange = fade.onchange = change
  $('[data-all]').onclick = () => commit({ ...state(), start: 0, end: audio.duration })
  const selection = () => wave(audio, region.start, region.end, gain.valueAsNumber, fade.checked)
  // Use the exact PCM export for playback so clipping, gain and both fades
  // sound the same in preview, the downloaded WAV and a Whisper handoff.
  play.onclick = async () => {
    if (!playback.paused) {
      playback.pause()
      ws.setTime(Math.min(region.end, region.start + playback.currentTime))
      return
    }
    try {
      if (!previewURL) {
        previewURL = URL.createObjectURL(selection())
        playback.src = previewURL
      }
      const time = ws.getCurrentTime()
      playback.currentTime = time >= region.start && time < region.end ? time - region.start : 0
      await playback.play()
    } catch (e) {
      if (e.name !== 'AbortError') notice.textContent = 'Playback failed. Download the WAV to hear it.'
    }
  }
  ws.on('interaction', (time) => {
    if (!previewURL) return
    if (time < region.start || time >= region.end) clearPreview()
    else playback.currentTime = time - region.start
  })
  playback.onplay = () => { play.textContent = 'Pause' }
  playback.onpause = () => { play.textContent = 'Play selection' }
  playback.ontimeupdate = () => {
    if (!signal.aborted && previewURL) ws.setTime(Math.min(region.end, region.start + playback.currentTime))
  }
  playback.onended = () => {
    if (!signal.aborted && previewURL) ws.setTime(region.start)
  }
  $('[data-export]').onclick = () => {
    try {
      download(selection(), 'openfal-selection.wav')
      notice.textContent = 'Downloaded ' + $('output').textContent + ' · ' + audio.sampleRate + ' Hz PCM'
    } catch (e) {
      notice.textContent = e.message
    }
  }
  selection.snapshot = () => {
    const cursor = playback.paused ? ws.getCurrentTime() : region.start + playback.currentTime
    return {
      blob,
      state: { ...state(), cursor },
      history: history.snapshot(),
      position: cursor,
      rate: audio.sampleRate,
      loop: loop.checked,
      zoom,
      leftTime: leftTime(),
    }
  }
  selection.rangeDuration = () =>
    (Math.round(audio.sampleRate * region.end) - Math.round(audio.sampleRate * region.start)) / audio.sampleRate
  selection.duration = audio.duration
  return selection
}
