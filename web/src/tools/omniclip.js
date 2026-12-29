import { css, register_to_dom, watch } from '@benev/slate'
import { render } from 'lit'
import { getComponents } from '../../../vendor/omniclip/s/get-components.ts'
import { OmniContext, omnislate } from '../../../vendor/omniclip/s/context/context.ts'
import { historical_state } from '../../../vendor/omniclip/s/context/state.ts'
import { Media } from '../../../vendor/omniclip/s/context/controllers/media/controller.ts'
import { MediaPlayer } from '../../../vendor/omniclip/s/components/omni-timeline/views/media-player/view.ts'
import { mix, shapes, source, timeline } from '../console/agent-timeline.js'
import { encodeFrames, fps } from './media-export.js'
import { readMovie, waitFor } from './movie-reader.js'

const $ = selector => document.querySelector(selector)
const ms = seconds => Math.round(1000 * seconds)
const duration = effects => Math.max(0, ...effects.map(e => e.start_at_position + e.end - e.start))
const id = () => crypto.randomUUID()
function record(item) {
  const duration = ms(item.duration)
  return { file: item.file, hash: item.id, kind: item.type, duration, frames: Math.ceil(item.duration * fps) }
}
async function pictureSize(item, signal) {
  if (item.type === 'video') {
    const reader = await readMovie(item.file, signal)
    try { return [reader.video.videoWidth, reader.video.videoHeight] }
    finally { reader.close() }
  }
  const image = await createImageBitmap(item.file)
  try { return [image.width, image.height] }
  finally { image.close() }
}

// Import the original Agent layout as separate editable shots, titles and
// audio layers. The dated source version remains available in the same shelf.
async function migrate(items, shape, signal) {
  const [width, height] = shapes[shape]
  const { shots, layers, total } = timeline(items)
  const effects = []
  for (const item of [...shots, ...layers]) {
    const audio = item.type === 'audio'
    const offset = audio ? item.offset : item.at
    const effect = {
      id: id(), kind: item.type, name: item.file.name, file_hash: item.id,
      duration: ms(item.duration), raw_duration: ms(item.duration),
      start_at_position: ms(offset), start: ms(item.start), end: ms(item.end),
      track: 1, volume: item.gain,
    }
    if (audio) {
      effect.track = 2 + layers.indexOf(item)
      if (total > offset) effect.end = Math.min(effect.end, effect.start + ms(total - offset))
    } else {
      const [w, h] = await pictureSize(item, signal)
      const scale = Math.min(width / w, height / h)
      effect.rect = {
        width: w, height: h, scaleX: scale, scaleY: scale, rotation: 0,
        position_on_canvas: { x: (width - w * scale) / 2, y: (height - h * scale) / 2 },
      }
      if (item.type === 'video') {
        effect.volume = item.volume ?? 0
        effect.frames = Math.ceil(item.duration * fps)
      }
      if (item.caption) {
        const size = Math.min(34, (width - 60) / item.caption.length * 1.6)
        effects.push({
          kind: 'text', id: id(), start: 0, end: effect.end - effect.start,
          duration: effect.end - effect.start, start_at_position: effect.start_at_position,
          track: 0, font: 'Inter Variable', style: 'bold', align: 'center',
          color: '#ffffff', content: item.caption, size,
          rect: { width: width - 60, height: 86, rotation: 0, scaleX: 1, scaleY: 1,
            position_on_canvas: { x: 30, y: height - 75 } },
        })
      }
    }
    effects.push(effect)
  }
  return { cut: { ...historical_state, effects, shape,
    tracks: Array.from({ length: Math.max(4, 2 + layers.length) }, () => ({ id: id() })) },
    files: items.map(record) }
}

async function loadProject(data, signal) {
  if (data.cut) return data
  if (data.items) return migrate(data.items, data.shape, signal)
  if (data.clip) {
    const file = new File([data.clip], 'Caption video', { type: data.clip.type })
    const item = await source(file, signal)
    const [w, h] = await pictureSize(item, signal)
    item.volume = data.withSound ? 1 : 0
    return migrate([item], w === h ? 'Square' : w < h ? 'Tall' : 'Wide', signal)
  }
  return { cut: { ...historical_state, shape: 'Wide' }, files: [] }
}

export async function connect({ data, media: chat, status, signal, changed, save, close }) {
  if (!window.VideoEncoder || !window.VideoFrame)
    throw Error('Video editing needs browser video encoding. Try a recent Chrome or Edge over HTTPS or localhost.')
  const saved = await loadProject(data, signal)
  const files = [...saved.files]
  const library = new Media(files, input => {
    const batch = [...input.files]
    input.value = ''
    add(batch)
  }, item => {
    if (ctx.state.effects.some(e => e.file_hash === item.hash))
      return status('Remove this file’s clips from the timeline first.')
    const index = files.findIndex(f => f.hash === item.hash)
    if (index < 0) return
    files.splice(index, 1)
    library.on_media_change.publish({ action: 'removed', files: [item] })
    changed()
  })
  for (const f of saved.archived || []) library.set(f.hash, f.file)
  const ctx = new OmniContext(saved.cut, library, saved.history)
  const { compositor, timeline: track } = ctx.controllers
  const { videoManager, audioManager } = compositor.managers
  const { actions } = ctx
  omnislate.context = ctx
  ctx.theme = css`
    * { box-sizing:border-box; margin:0; padding:0 }
    button, select, textarea, input { font: inherit; color:inherit; background:#26282d; border:1px solid #45484e; border-radius:6px; padding:4px }
    button { cursor:pointer }
    button:hover { background:#383b42 }
    svg { fill:currentColor }
  `
  await ctx.ready
  // Recreate sources referenced only by undo and redo before replaying the
  // snapshots. Slate records serializable commands, never Fabric instances.
  if (saved.history) {
    const { snapshots, future } = saved.history
    const all = new Map(saved.cut.effects.map(e => [e.id, e]))
    for (const state of snapshots) for (const effect of state.effects) all.set(effect.id, effect)
    for (const action of future) {
      const item = action.params[0]
      if (item?.kind) all.set(item.id, item)
      for (const e of item?.effects || []) all.set(e.id, e)
    }
    const extra = [...all.values()].filter(e => !saved.cut.effects.some(current => current.id === e.id))
    if (extra.length) await compositor.recreate(extra, library)
  }
  actions.set_timebase(fps)
  compositor.timebase = fps
  if (saved.zoom != null) actions.set_zoom(saved.zoom)
  actions.set_timecode(saved.timecode || 0)
  register_to_dom(getComponents())
  render(MediaPlayer([]), $('#preview'))
  const ruler = $('omni-timeline')
  const seek = $('#seek')
  const volume = $('#sound input')
  const shape = $('#shape')
  let exporting = false, importing = false, active = false, revision = 0
  const selected = () => ctx.state.effects.find(item => item.id === ctx.state.selected_effect?.id)
  function pause() { compositor.set_video_playing(false) }
  const audioFor = e => e.kind === 'video' ? videoManager.get(e.id)?.getElement() : audioManager.get(e.id)
  function draw() {
    const state = ctx.state
    compositor.compose_effects(state.effects, state.timecode)
    compositor.update_canvas_objects(state)
    compositor.canvas.renderAll()
  }
  function seekTo(time) {
    pause()
    actions.set_timecode(time)
    draw()
    compositor.seek(time, true).then(() => compositor.canvas.requestRenderAll()).catch(report)
  }
  function report(error) {
    status(error?.message || 'Could not open this file. Try a JPEG, PNG, MP4, WebM, MP3 or WAV.')
  }
  watch.track(() => ctx.state.shape, value => {
    shape.value = value
    const [width, height] = shapes[value]
    document.documentElement.style.setProperty('--film-aspect', String(width / height))
    document.documentElement.style.setProperty('--film-ratio', width + '/' + height)
    compositor.set_canvas_resolution(width, height)
    // Slate dispatches from inside state updates. Avoid writing to that tree
    // during the same dispatch.
    queueMicrotask(() => actions.set_project_resolution(width, height))
  })
  watch.track(() => ctx.state.effects, effects => {
    if (active) changed()
    for (const effect of effects) {
      const sound = audioFor(effect)
      if (sound) sound.volume = effect.volume ?? (effect.kind === 'audio' ? 1 : 0)
    }
    const ticket = ++revision
    queueMicrotask(() => {
      if (ticket !== revision || exporting) return
      if (!selected() && ctx.state.selected_effect) track.set_selected_effect(null, compositor, ctx.state)
      draw()
      if (!ctx.state.is_playing) compositor.seek(ctx.state.timecode, true).then(() => compositor.canvas.requestRenderAll()).catch(report)
    })
  })
  watch.track(() => [ctx.state.timecode, duration(ctx.state.effects), selected()], ([time, total, effect]) => {
    seek.max = Math.max(total, 1)
    seek.value = time
    $('#time').textContent = (time / 1000).toFixed(2) + ' / ' + (total / 1000).toFixed(2) + ' s'
    $('#sound').hidden = !['audio', 'video'].includes(effect?.kind)
    volume.value = Math.round(100 * (effect?.volume ?? (effect?.kind === 'audio' ? 1 : 0)))
    if (ctx.state.is_playing && time >= total) queueMicrotask(() => seekTo(0))
  })
  $('#start').onclick = () => seekTo(0)
  seek.oninput = () => seekTo(seek.valueAsNumber)
  volume.onchange = () => {
    const effect = selected()
    if (effect) actions.set_volume(effect.id, volume.valueAsNumber / 100)
  }
  shape.onchange = () => {
    const before = cut()
    const [w, h] = shapes[before.shape]
    const [width, height] = shapes[shape.value]
    const scale = Math.min(width / w, height / h)
    for (const { rect } of before.effects) if (rect) {
      const pos = rect.position_on_canvas
      pos.x = (pos.x - w / 2) * scale + width / 2
      pos.y = (pos.y - h / 2) * scale + height / 2
      rect.scaleX *= scale
      rect.scaleY *= scale
    }
    actions.restore_cut({ ...before, shape: shape.value })
    changed()
  }
  function cut() {
    const { effects, tracks, projectId, projectName, shape } = ctx.state
    return structuredClone({ effects, tracks, projectId, projectName, shape })
  }
  async function add(batch, place = false) {
    if (importing || exporting) return status('Wait for the current files to finish first.')
    importing = true
    try {
      const items = []
      for (const file of batch) {
        status('Opening ' + file.name + '…')
        items.push(await source(file, signal))
      }
      for (const item of items) {
        const file = record(item)
        library.set(item.id, file.file)
        files.push(file)
        library.on_media_change.publish({ action: 'added', files: [file] })
      }
      if (place) {
        const sample = await migrate(items, ctx.state.shape, signal)
        const before = cut()
        const at = duration(before.effects)
        for (const e of sample.cut.effects) e.start_at_position += at
        await compositor.recreate(sample.cut.effects, library)
        actions.restore_cut({ ...before, effects: before.effects.concat(sample.cut.effects) })
        seekTo(at)
      }
      changed()
      status(place ? 'Drag a photo or trim its edges. Choose Export video to keep your film.' : 'Choose + on a file to add it to the timeline.')
    } catch (error) { report(error) }
    finally { importing = false }
  }
  async function collect(entries, place) {
    try {
      const batch = []
      for (const entry of entries) {
        const url = new URL(entry.url, location.href)
        if (url.origin !== location.origin && url.protocol !== 'data:') throw Error('Download the original and use Add files.')
        const response = await fetch(url, { signal, credentials: 'omit', redirect: 'error' })
        if (!response.ok) throw Error('Open the original picture and add it as a file.')
        const blob = await response.blob()
        batch.push(new File([blob], entry.label, { type: blob.type }))
      }
      await add(batch, place)
    } catch (error) { report(error) }
  }
  $('#example').onclick = () => collect(['amber-dunes', 'after-hours'].map(label => ({
    url: './studio-art/' + label + '.jpg', label,
  })), true)
  if (chat.length) {
    const choose = document.createElement('select')
    choose.setAttribute('aria-label', 'Chat media')
    chat.forEach(({ label }, i) => choose.add(new Option(label, i)))
    const button = document.createElement('button')
    button.textContent = 'Add from chat'
    button.onclick = () => collect([chat[choose.selectedIndex]], false)
    $('#sources').append(choose, button)
  }
  document.addEventListener('keydown', event => {
    if (exporting) return
    const key = event.key.toLowerCase()
    const ctrl = event.metaKey || event.ctrlKey
    const editing = event.composedPath().some(el => el.matches?.('input,textarea,select,[contenteditable=true]'))
    if (ctrl && key === 's') save()
    else if (editing) return
    else if (ctrl && key === 'z' && !event.shiftKey) ctx.undo(ctx.state)
    else if (ctrl && (key === 'y' || key === 'z' && event.shiftKey)) ctx.redo(ctx.state)
    else if (key === 'delete' || key === 'backspace') track.remove_selected_effect(ctx.state)
    else if (key === ' ' && !event.composedPath().some(el => el.matches?.('button'))) compositor.toggle_video_playing()
    else if (key === 'escape' && !document.fullscreenElement) close()
    else return
    event.preventDefault()
  })
  window.addEventListener('unhandledrejection', event => report(event.reason))
  window.addEventListener('error', event => report(event.error))
  await document.fonts.ready
  await new Promise(resolve => requestAnimationFrame(resolve))
  ruler.scrollTo(saved.scrollX || 0, saved.scrollY || 0)
  draw()
  if (saved.selection) track.set_selected_effect(ctx.state.effects.find(e => e.id === saved.selection), compositor, ctx.state)
  active = true
  return {
    pause,
    snapshot() {
      if (importing) throw Error('Finish adding files before saving.')
      pause()
      const archived = [...library].filter(([hash]) => !files.some(f => f.hash === hash)).map(([hash, file]) => ({ hash, file }))
      return { cut: cut(), files, archived, history: ctx.history, timecode: ctx.state.timecode,
        selection: selected()?.id, zoom: ctx.state.zoom, scrollX: ruler.scrollLeft, scrollY: ruler.scrollTop }
    },
    async exportVideo(format, signal, progress) {
      if (importing) throw Error('Finish adding files before exporting.')
      const effects = ctx.state.effects
      const total = duration(effects) / 1000
      if (!effects.some(e => e.kind !== 'audio')) throw Error('Add a photo, title or video first.')
      if (!total || total > 60) throw Error('Trim the timeline to between one frame and one minute.')
      exporting = true
      pause()
      compositor.canvas.discardActiveObject()
      try {
        const layers = effects.filter(e => e.kind === 'audio' || e.kind === 'video' && e.volume > 0).map(e => ({
          file: library.get(e.file_hash), offset: e.start_at_position / 1000, gain: e.volume ?? 1,
          start: e.start / 1000, end: e.end / 1000,
        })).filter(layer => layer.gain > 0)
        const audio = await mix({ layers, total }, signal)
        await document.fonts.ready
        return await encodeFrames({
          canvas: compositor.canvas_element, format, signal, progress, audio, total,
          async draw(seconds) {
            const time = seconds * 1000
            compositor.compose_effects(effects, time, true)
            for (const e of compositor.currently_played_effects.values()) {
              if (e.kind !== 'video') continue
              const video = videoManager.get(e.id).getElement()
              const target = compositor.get_effect_current_time_relative_to_timecode(e, time)
              if (video.seeking || video.readyState < 2 || Math.abs(video.currentTime - target) > 0.0001)
                await waitFor(video, 'seeked', signal, () => { video.currentTime = target })
            }
            compositor.update_canvas_objects(ctx.state)
            compositor.canvas.renderAll()
          },
        })
      } finally {
        exporting = false
        seekTo(ctx.state.timecode)
        if (selected()) track.set_selected_effect(selected(), compositor, ctx.state)
      }
    },
  }
}
