import { html, render } from 'lit-html'
import { captions, transcribed, webvtt, burnCaptions, transcriptInput } from './captions.js'
import { readSubRip, subRip } from './subrip.js'
import { editHistory } from './edit-history.js'
import { download } from '../console/store.js'
import { mediaRequest, attachment } from './provider.js'

// Language codes from the @fal-ai/client wizperInput union.
const languages = 'af am ar as az ba be bg bn bo br bs ca cs cy da de el en es et eu fa fi fo fr gl gu ha haw he hi hr ht hu hy id is it ja jw ka kk km kn ko la lb ln lo lt lv mg mi mk ml mn mr ms mt my ne nl nn no oc pa pl ps pt ro ru sa sd si sk sl sn so sq sr su sv sw ta te tg th tk tl tr tt uk ur uz vi yi yo zh'.split(' ')
export function transcript(host, { runner, selection, status, action, draft, signal }) {
  const panel = document.createElement('details')
  panel.className = 'mf-captions'
  host.append(panel)
  panel.innerHTML = `<summary>Captions and transcript</summary>
   <p>Time each line from the start of your selection. You can also transcribe with a paid provider key.</p>
   <small data-limit></small>
   <label>Spoken language<select data-lang></select></label>
   <label><input type="checkbox" data-translate> Translate to English</label>
   <div class="mf-bars"><button data-transcribe>Transcribe · paid key</button><a href="#jobs">Queue</a></div>
   <div data-lines></div>
   <div class="mf-bars"><button data-add>Add caption</button><button data-undo-caption>Undo caption</button><button data-redo-caption>Redo caption</button></div>
   <div class="mf-bars"><button data-import-srt>Import SRT</button>
   <button data-text>Download text</button><button data-vtt>Download captions</button><button data-srt>Download SRT</button></div>
   <p>Burn captions into a new video up to a minute long. It uses the selected audio and a plain background or your silent video track. The last frame holds if needed.</p>
   <div class="mf-bars"><button data-clip>Choose video</button><button data-clear hidden>Remove video</button><small data-name></small></div>
   <button data-movie>Download captioned movie</button>`
  const $ = (q) => panel.querySelector(q)
  const lang = $('[data-lang]')
  const translate = $('[data-translate]')
  const names = new Intl.DisplayNames(['en'], { type: 'language' })
  for (const code of languages.sort((a, b) => names.of(a).localeCompare(names.of(b), 'en'))) {
    lang.add(new Option(names.of(code), code))
  }
  let file = draft?.file
  let lines = draft?.lines || []
  lang.value = draft?.language || 'en'
  translate.checked = !!draft?.translate
  panel.open = !!draft?.open
  const duration = () => {
    if (selection.rangeDuration) return selection.rangeDuration()
    const { start, end } = selection.snapshot().state
    return end - start
  }
  const durationMs = () => Math.round(duration() * 1000)
  function timing() {
    const length = (durationMs() / 1000).toFixed(3)
    $('[data-limit]').textContent = 'Selection · ' + length + ' seconds'
    for (const field of panel.querySelectorAll('[type=number]')) field.max = length
  }
  host.addEventListener('audio-range-change', timing, { signal })
  function draw() {
    render(html`${lines.map(({ timestamp, text }, i) => html`
      <div class="mf-bars mf-range">
        <label>From (s)<input type="number" required step="0.001" min="0" .value=${String(timestamp[0] ?? '')}
          @change=${(e) => update(i, { timestamp: [e.target.value ? e.target.valueAsNumber : null, timestamp[1]] })}></label>
        <label>To (s)<input type="number" required step="0.001" min="0" .value=${String(timestamp[1] ?? '')}
          @change=${(e) => update(i, { timestamp: [timestamp[0], e.target.value ? e.target.valueAsNumber : null] })}></label>
        <button @click=${() => change(lines.filter((_, j) => i !== j))}>Remove line</button>
      </div>
      <label>Caption ${i + 1}<textarea .value=${text} @change=${(e) => update(i, { text: e.target.value })}></textarea></label>
    `)}`, $('[data-lines]'))
    timing()
    for (const el of panel.querySelectorAll('[data-movie],[data-vtt],[data-srt],[data-text]')) el.disabled = !lines.length
    $('[data-name]').textContent = file?.name || ''
    $('[data-clear]').hidden = !file
  }
  const state = () => ({ lines, file, language: lang.value, translate: translate.checked })
  const history = editHistory({
    initial: state(), saved: draft?.history, toolbar: panel, scope: panel, signal,
    apply(saved) {
      lines = saved.lines
      file = saved.file
      lang.value = saved.language
      translate.checked = saved.translate
      draw()
    },
  })
  lang.onchange = translate.onchange = () => history.commit(state())
  function change(next) {
    lines = next
    history.commit(state())
    draw()
  }
  function update(i, patch) {
    change(lines.map((entry, n) => i === n ? { ...entry, ...patch } : entry))
  }
  function editedCaptions() {
    // Providers may omit an end time, but a user's timing must be explicit.
    // Never silently shorten a line when they trim the selected audio.
    const fields = [...panel.querySelectorAll('[type=number]')]
    const invalid = fields.findIndex((field) => !field.validity.valid)
    if (invalid !== -1) {
      const line = Math.floor(invalid / 2) + 1
      throw Error('Check caption ' + line + '. Use times from 0 to ' + fields[invalid].max + ' seconds with up to three decimal places.')
    }
    return captions(lines, duration())
  }
  $('[data-add]').onclick = () => {
    const start = lines.at(-1)?.timestamp[1] ?? 0
    const end = Math.min(Math.round(start * 1000) + 2000, durationMs()) / 1000
    if (start >= end) return status('Shorten the last line or increase the audio selection.')
    change([...lines, { timestamp: [start, end], text: '' }])
  }
  $('[data-transcribe]').onclick = () => action(async (signal) => {
    const data = await mediaRequest(runner, {
      endpoint: 'fal-ai/wizper', signal, status,
      input: transcriptInput(await attachment(selection(), signal), lang.value, translate.checked),
    })
    if (!data || signal.aborted) return
    const { lines: heard, unclear } = transcribed(data.chunks, duration())
    change(heard)
    status('Transcribed ' + heard.length + ' lines. ' + (unclear
      ? 'Set the times the provider could not give for ' + unclear + ' of them before export.'
      : 'Review the timing before export.'))
  })
  const picker = document.createElement('input')
  picker.type = 'file'
  picker.accept = '.srt'
  $('[data-import-srt]').onclick = () => picker.click()
  picker.onchange = () => {
    const selected = picker.files[0]
    picker.value = ''
    if (!selected || signal.aborted) return
    action(async (job) => {
      if (selected.size > 1024 * 1024) throw Error('Use an SRT file up to 1 MiB.')
      const previous = lines
      const bytes = await selected.arrayBuffer()
      if (signal.aborted || job.aborted || previous !== lines) return
      let text
      try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
      } catch {
        throw Error('Save the SRT file as UTF-8 and try again.')
      }
      const imported = readSubRip(text, duration())
      change(imported)
      status('Imported ' + imported.length + ' captions. Use Undo caption to restore the previous lines.')
    })
  }
  $('[data-srt]').onclick = () => action(() =>
    download(new Blob([subRip(editedCaptions())], { type: 'application/x-subrip;charset=utf-8' }), 'captions.srt'))
  $('[data-text]').onclick = () => action(() => {
    const text = lines.map((c) => c.text).join('\n')
    if (!text.trim()) throw Error('Write at least one line to download a transcript.')
    download(new Blob([text], { type: 'text/plain;charset=utf-8' }), 'transcript.txt')
  })
  $('[data-vtt]').onclick = () => action(() =>
    download(new Blob([webvtt(editedCaptions())], { type: 'text/vtt' }), 'captions.vtt'))
  $('[data-clip]').onclick = () => {
    const picker = document.createElement('input')
    picker.type = 'file'
    picker.accept = 'video/*'
    picker.onchange = () => {
      const next = picker.files[0]
      if (!next) return
      if (!next.size || next.size > 256 * 1024 * 1024) return status('Choose a video up to 256 MiB.')
      if (signal?.aborted) return
      file = next
      change(lines)
    }
    picker.click()
  }
  $('[data-clear]').onclick = () => { file = null; change(lines) }
  $('[data-movie]').onclick = () => action(async (signal) => {
    if (duration() > 60) throw Error('Select up to one minute of audio to make a captioned movie.')
    const cues = editedCaptions()
    const movie = await burnCaptions({
      file, cues, speech: selection(), signal, progress: (n) => status('Rendering captions · ' + n + '%'),
    })
    if (signal.aborted) return
    download(movie, 'captions.' + (movie.type === 'video/mp4' ? 'mp4' : 'webm'))
    status('Captioned movie ready.')
  })
  draw()
  return () => ({ ...state(), open: panel.open, history: history.snapshot() })
}
