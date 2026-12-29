import { handOff } from './bridge.js'
import { speechLimits, voices } from './speech.js'
import { editHistory } from './edit-history.js'
import { download } from '../console/store.js'
import { validateInput } from '../models/schema.js'

export const recordingText = 'The kettle is singing. Let us take a break and make some tea.'

export function speechInput({ $, controls, accent, error, action, status }) {
  const accents = $('[aria-label=Accent]')
  const available = voices[accent]
  const { minSpeed, maxSpeed, characters } = speechLimits
  const settings = {
    type: 'object',
    properties: {
      prompt: { type: 'string' },
      voice: { type: 'string', enum: available },
      speed: { type: 'number', minimum: minSpeed, maximum: maxSpeed },
    },
    required: ['prompt', 'voice', 'speed'],
    additionalProperties: false,
  }
  const example = {
    prompt: accent === 'american' ? recordingText : 'From the footbridge we can see the harbour lights turning on.',
    voice: available[0],
    speed: 1,
  }
  controls.innerHTML = `<div class="mf-mode">
    <label for="mf-script">Script</label>
    <select aria-label="Input format"><option value="form">Form</option><option value="json">Advanced · JSON</option></select>
    </div>
    <label><textarea id="mf-script" rows="5" aria-describedby="speech-count" spellcheck="true"></textarea></label>
    <small id="speech-count" data-count></small>
    <div class="mf-bars">
      <input type="file" accept=".txt,.json,text/plain,application/json" hidden>
      <button data-import-script>Open script</button><button data-save-script>Download script</button>
      <button data-example>Use example</button>
    </div>
    <details><summary>Voice and speed<span></span></summary>
    <label>Voice<select aria-label="Voice"></select></label>
    <label for="mf-speed">Speed <output></output><input id="mf-speed" type="range" aria-label="Speed" min="${minSpeed}" max="${maxSpeed}" step="any" value="1"></label>
    <div class="mf-bars">${[0.75, 1, 1.25, 1.5, 2].map((n) => `<button data-speed="${n}">${n}×</button>`).join('')}</div>
    <small>English · ${available.length} voices · ${minSpeed}–${maxSpeed}× · 24 kHz WAV</small>
    </details>
    <div class="mf-bars"><button data-undo>Undo script</button><button data-redo>Redo script</button></div>`
  const voice = $('[aria-label=Voice]')
  const slider = $('[type=range]')
  const speed = $('output')
  const script = $('#mf-script')
  const mode = $('[aria-label="Input format"]')
  const details = $('details')
  const count = $('[data-count]')
  for (const v of available) voice.add(new Option(v[3].toUpperCase() + v.slice(4), v))
  accents.value = accent
  const presets = controls.querySelectorAll('[data-speed]')
  slider.oninput = () => {
    speed.textContent = Number(slider.valueAsNumber.toFixed(2)) + '×'
    for (const b of presets) b.setAttribute('aria-pressed', b.dataset.speed === slider.value)
  }
  script.oninput = () => {
    const json = mode.value === 'json'
    count.textContent = json ? 'Use prompt, voice and speed.' : script.value.length + ' / ' + characters + ' characters on this device'
    script.setAttribute('aria-invalid', !json && script.value.length > characters)
  }
  const readForm = () => ({ prompt: script.value, voice: voice.value, speed: slider.valueAsNumber })
  function readJson(text = script.value) {
    let data
    try {
      data = JSON.parse(text)
    } catch {
      throw Error('Check the JSON punctuation or choose Use example to start again.')
    }
    const other = accent === 'american' ? 'british' : 'american'
    if (voices[other].includes(data?.voice))
      throw Error('Choose the ' + (other === 'american' ? 'American' : 'British') + ' accent to use this voice.')
    validateInput(settings, data)
    return data
  }
  const read = () => mode.value === 'json' ? readJson() : readForm()
  function show(data = {}, format = 'form') {
    const params = {
      prompt: typeof data.prompt === 'string' ? data.prompt : example.prompt,
      voice: available.includes(data.voice) ? data.voice : example.voice,
      speed: typeof data.speed === 'number' ? data.speed : 1,
    }
    const json = format === 'json'
    mode.value = format
    script.rows = json ? 10 : 5
    script.spellcheck = !json
    script.value = json ? JSON.stringify(params, null, 2) : params.prompt
    voice.value = params.voice
    slider.value = params.speed
    details.hidden = json
    $('[for=mf-script]').textContent = json ? 'Speech input JSON' : 'Script'
    script.oninput()
    slider.oninput()
    $('[role=alert]').textContent = ''
    if (!json && slider.valueAsNumber !== params.speed)
      error(Error('This device uses speeds from ' + minSpeed + '× to ' + maxSpeed + '×. Review the adjusted speed before running.'))
  }
  // Keep the source as typed, including whitespace and unfinished JSON.
  // A draft can be saved before it is ready to send to the speech engine.
  const state = () => ({ ...readForm(), format: mode.value })
  function apply(state) {
    show(state, state.format)
    script.value = state.prompt
    script.oninput()
  }
  let history, edits
  function startHistory(saved) {
    edits?.abort()
    edits = new AbortController()
    history = editHistory({ initial: state(), saved, apply, toolbar: controls, scope: controls, signal: edits.signal })
  }
  const capture = () => history.commit(state())
  script.onchange = voice.onchange = slider.onchange = capture
  const input = controls.querySelector('[type=file]')
  $('[data-import-script]').onclick = () => input.click()
  input.onchange = () => {
    const file = input.files[0]
    input.value = ''
    if (!file) return
    action(async (signal) => {
      if (file.size > 1024 * 1024) throw Error('Choose a text or JSON script up to 1 MB.')
      const json = /\.json$/i.test(file.name) || file.type === 'application/json'
      if (!json && !/\.txt$/i.test(file.name) && file.type !== 'text/plain')
        throw Error('Choose a plain text or JSON script.')
      const text = await file.text()
      if (signal.aborted) return
      if (json) {
        const params = readJson(text)
        show(params, 'json')
        script.value = text
        script.oninput()
      } else {
        // Plain text can replace an unfinished JSON draft. Undo still
        // restores the original source, including any syntax errors.
        let params
        try { params = read() } catch { params = readForm() }
        show({ ...params, prompt: text })
      }
      capture()
      status('Script opened. Run to hear it with the selected voice.')
    })
  }
  $('[data-save-script]').onclick = () => {
    try {
      const text = mode.value === 'json' ? script.value : JSON.stringify(readForm(), null, 2)
      readJson(text)
      download(new Blob([text], { type: 'application/json' }), 'openfal-speech.json')
      $('[role=alert]').textContent = ''
      status('Downloaded the script with its voice and speed.')
    } catch (e) {
      error(e)
    }
  }
  for (const b of presets) b.onclick = () => {
    slider.value = b.dataset.speed
    slider.oninput()
    capture()
  }
  mode.onchange = () => {
    try {
      show(mode.value === 'json' ? readForm() : readJson(), mode.value)
      capture()
    } catch (e) {
      mode.value = 'json'
      error(e)
    }
  }
  accents.onchange = () => {
    try {
      handOff(accents.value === 'british' ? 'speech/british' : 'speech', read())
    } catch (e) {
      accents.value = accent
      error(e)
    }
  }
  function reset() {
    show(example, mode.value)
    capture()
  }
  $('[data-example]').onclick = reset
  return {
    read,
    show: (input) => {
      show(input)
      startHistory()
    },
    reset,
    snapshot() {
      capture()
      return { history: history.snapshot(), expanded: details.open }
    },
    restore: ({ draft, format, expanded, history }) => {
      if (!history) show(draft, format)
      startHistory(history)
      details.open = expanded
    },
  }
}
