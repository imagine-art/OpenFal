import { compare, requests, requestFields, total } from './batch.js'
import { settings } from './controls.js'
import { editorHistory } from '../workflows/edits.js'
import { photoTask } from './photos.js'
import { fileData } from '../console/file-data.js'
import { connected } from '../imagineart/run.js'
import { handOff } from '../media/bridge.js'
import { download } from '../console/store.js'
import { readyName } from '../model-choice.js'
import { html, render, nothing } from 'lit-html'
import { comparisonEngine, choicesFor, isPaid, modes, ratios, mediaUrl } from './engine.js'
import { history, draftEdits, restoreEdits } from './history.js'
import { saveAsset, usd, exportJSON } from '../console/store.js'
import { ballots as votesStore, pairsFor } from './votes.js'
import './sandbox.css'
const modelName = (item) => (item.provider === 'fal' ? item.id : item.title)
const readImage = (file) =>
  new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result)
    r.onerror = () => reject(Error('Image could not be read.'))
    r.readAsDataURL(file)
  })
export function mountSandbox(
  root,
  {
    runner,
    modules,
    samples,
    remember,
    defaults,
    store = history,
    ballots = votesStore,
    engine = comparisonEngine({ runner, ...modules, cancelSubmitted: true }),
  },
) {
  root.innerHTML = `
  <div class="sb-top"><h1>Sandbox</h1><button type="button" id="sb-ranking">Model ranking</button><label>Show Metadata <input id="meta" type="checkbox" checked></label></div>
  <div class="sb-notice"><span>Compare up to four models with one prompt, or pick Color and crop to edit a photo on this device.</span> <a href="#compute">Check GPU</a> <a href="#colab">Google Colab</a> <a href="#spending">Spending controls</a><button aria-label="Dismiss breakdown" type="button">×</button></div>
  <div class="sb-find" hidden>
    <input aria-label="Search comparisons" type="search" placeholder="Search prompts, models or requests">
    <label>Color <input type="color" aria-label="Match color" value="#247ebf"></label>
    <button type="button" id="sb-color">Find closest colors</button>
    <input type="file" id="sb-match" hidden accept="image/png,image/jpeg,image/webp">
    <button type="button" id="sb-by-image">Find similar pictures</button>
    <button type="button" id="sb-clear">Clear search</button>
    <span aria-live="polite"></span>
  </div>
  <div id="comparison"></div>
  <div class="sb-panel">
  <div class="sb-collapse"><button type="button" aria-expanded="true" aria-label="Toggle composer">⌄</button>
    <div class="sb-project">
      <button type="button" data-undo title="Undo (Ctrl or ⌘ Z)">Undo</button>
      <button type="button" data-redo title="Redo (Ctrl or ⌘ Shift Z)">Redo</button>
      <button type="button" data-save title="Save this draft in this browser (Ctrl or ⌘ S)">Save draft</button>
      <button type="button" data-open hidden>Open draft</button>
      <button type="button" id="sb-options">Model settings</button>
    </div>
  </div>
  <form id="composer">
    <div class="sb-input">
    <textarea required aria-label="Shared prompt" placeholder="Write one prompt for the selected models" rows="2" maxlength="2000"></textarea>
    <div id="sb-images"></div>
    <div class="sb-line"><select aria-label="Task" id="sb-mode"></select>
    <label class="sb-attach" hidden>＋ Images<input hidden multiple type="file" accept="image/jpeg,image/png,image/webp" aria-label="Input images"></label>
    <select id="sb-ratio" aria-label="Aspect ratio"></select></div></div>
    <div class="sb-line sb-picks"><details><summary>Models</summary><div class="sb-menu">
    <p><a data-official href="#imagineart/image">ImagineArt · Official ↗</a> · <a href="#rates">Compare rates</a></p>
    <p data-app hidden><a href="https://github.com/imagine-art/OpenFal/releases/latest">Open the app to use your key</a></p>
    <input aria-label="Find model" type="search" placeholder="Search models and providers"><div id="compareModels"></div></div></details>
    <label>Seed<input type="number" aria-label="Seed" min="0" max="2147483647" value="42" required></label>
    </div>
    <div class="sb-official" hidden></div>
    <div class="sb-line sb-submit"><span id="charges"></span><select aria-label="Runs per model" id="sb-count"><option value="1">1×</option><option value="2">2×</option><option value="3">3×</option><option value="4">4×</option></select><button class="primary">Run　⌘ ↵</button></div>
  </form>
  <ul class="sb-quote" hidden></ul>
  <div class="sb-feedback"><button type="button" id="sb-price" hidden>Estimate cost</button><button type="button" id="sb-stop" hidden>Stop and request cancellation</button><span role="status"></span></div>
  </div>`
  const $ = (s) => root.querySelector(s)
  $('.sb-notice button').onclick = () => ($('.sb-notice').hidden = true)
  const mode = $('#sb-mode'),
    ratio = $('#sb-ratio'),
    count = $('#sb-count'),
    seed = $('[type=number]'),
    prompt = $('textarea'),
    find = $('#composer [type=search]'),
    panel = $('.sb-panel')
  const addOptions = (node, items) => {
    for (const [key, label] of Object.entries(items)) node.add(new Option(label, key))
  }
  addOptions(mode, modes)
  addOptions(ratio, Object.fromEntries(Object.keys(ratios).map((k) => [k, k])))
  const notice = (message) => {
    $('[role=status]').textContent = message
  }
  const sample = {
    prompt: defaults,
    mode: 'text-to-image',
    ratio: '16:9',
    demo: true,
    seed: 42,
    results: samples.map((url, i) => ({
      label: 'Landscape Studio · Sample ' + (i + 1),
      url,
      seed: 42 + i,
      price: 0,
      state: 'Seed ' + (42 + i),
    })),
  }
  let catalog = [],
    official = [],
    pricing,
    controller,
    endpoints = [],
    adjustments = {},
    selected = new Set(['browser']),
    images = [],
    rounds = [],
    busy = false,
    recovering = false,
    stopped = false,
    reading = false,
    quote
  $('[data-app]').hidden = !!runner.localApp
  $('[data-official]').onclick = event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    handOff(event.currentTarget.hash.slice(1), {
      prompt: prompt.value.trim(), aspect_ratio: ratio.value, image: images[0],
    })
  }
  async function loadOfficial(ticket) {
    if (!runner.localApp) return
    try {
      const module = await import('../models/imagineart.js')
      const rates = await module.loadRates()
      if (ticket !== opening || busy) return
      const items = Object.keys(modes).flatMap(category => module.officialModels(rates, category))
      official = items.map(model => module.optionFor(rates, model))
      pricing = module.officialPrice
      clearPrice()
      showChoices()
    } catch {
      notice('Could not load the ImagineArt models. Open ImagineArt to review the catalog.')
    }
  }
  function prices(chosen) {
    const quotes = new Map()
    for (const item of chosen) {
      if (item.provider !== 'imagineart') continue
      quotes.set(item.id, {
        ...pricing(item.catalog, item.definition, adjustments[item.id]),
        account: runner.status?.imageConnection || runner.status,
      })
    }
    return quotes
  }
  function summary(quotes) {
    const entries = [...quotes.values()]
    if (!entries.length) return ''
    const sum = entries.reduce((total, item) => total + item.usd, 0) * Number(count.value)
    return entries.map(item => item.label).join('\n') +
      '\nImagineArt total · ' + count.value + '× · ' + usd.format(sum)
  }
  function all() {
    const options = [
      ...official.filter(item => item.category === mode.value),
      ...choicesFor(mode.value, runner.status, catalog),
    ]
    // Reconnecting can resolve an automatic choice without changing the draft,
    // resetting its strength, or silently selecting a different installed model.
    if (selected.has('comfyui:') && mode.value.endsWith('-image')) {
      const model = readyName(runner.status)
      const automatic = options.find((item) => item.provider === 'comfyui' && item.model === model)
      if (automatic && !selected.has('comfyui:' + model)) automatic.id = 'comfyui:'
      else if (!automatic) options.push({
        id: 'comfyui:', provider: 'comfyui', title: 'Best for this computer', category: mode.value, model: '',
      })
    }
    if (runner.status && mode.value === 'text-to-image') options.push(...endpoints)
    return options
  }
  let lookup = 0
  async function localOptions() {
    const ticket = ++lookup
    if (!runner.status || !runner.control || mode.value !== 'text-to-image') return
    try {
      const { apps } = await runner.control({ action: 'summary' })
      if (ticket !== lookup || !runner.status) return
      endpoints = apps
        .filter((app) => !app.paused)
        .map((app) => ({
          id: 'deployment:' + app.name,
          title: app.name + ' · v' + app.rev,
          provider: 'deployment',
          model: app.name,
          category: 'text-to-image',
        }))
      showChoices()
    } catch {
      if (ticket === lookup) {
        endpoints = []
        showChoices()
        notice('Could not load your local models. Reconnect your computer and reopen the model list.')
      }
    }
  }
  const picks = () => all().filter((x) => selected.has(x.id))
  const needsSetup = (item) => {
    if (item.provider === 'imagineart') return !connected(runner)
    if (item.provider === 'comfyui') return !item.model
    return isPaid(item) && !runner.status?.providers?.includes(item.provider)
  }
  let revision = 0, saving = false, draft
  const snapshot = () => ({
    prompt: prompt.value, mode: mode.value, ratio: ratio.value, seed: seed.value,
    repeat: Number(count.value), images: [...images], ids: [...selected],
    settings: structuredClone(adjustments), metadata: $('#meta').checked,
  })
  const edits = editorHistory(root, {
    read: snapshot,
    apply: (state) => reuse(state, true),
    changed: () => revision++,
    // Compare references directly. Serializing several MB on each keystroke stalls typing.
    equal({ images: a, ...left }, { images: b, ...right }) {
      return a.length === b.length && a.every((url, i) => url === b[i]) &&
        JSON.stringify(left) === JSON.stringify(right)
    },
  })
  $('[data-save]').onclick = async () => {
    const state = snapshot()
    const journal = edits.journal()
    const ticket = revision
    saving = true
    update()
    try {
      await store.saveDraft(state, journal)
      draft = { ...state, journal: draftEdits(state.images, journal) }
      notice(ticket === revision
        ? 'Draft saved in this browser. It will reopen next time.'
        : 'Saved the earlier draft. Save again to keep your latest changes.')
    } catch {
      notice('Could not save the draft. Free up space or allow browser storage, then try again.')
    } finally {
      saving = false
      update()
    }
  }
  function openDraft() {
    if (!draft || busy || reading || saving) return
    reuse(draft, true)
    edits.reset(restoreEdits(draft))
    notice('Opened your saved draft.')
  }
  $('[data-open]').onclick = openDraft
  const clearPrice = () => {
    quote = undefined
    $('.sb-quote').hidden = true
    notice('')
  }
  function update() {
    const photos = mode.value === photoTask
    if (photos) count.value = '1'
    count.hidden = photos
    prompt.required = !photos
    prompt.placeholder = photos ? 'Optional caption for this comparison' : 'Write one prompt for the selected models'
    prompt.setAttribute('aria-label', photos ? 'Comparison caption' : 'Shared prompt')
    find.placeholder = photos ? 'Search color treatments' : 'Search models and providers'
    $('#sb-options').textContent = photos ? 'Crop settings' : 'Model settings'
    $('[data-open]').hidden = !draft
    $('[data-open]').disabled = $('[data-save]').disabled = busy || reading || saving
    edits.lock(busy || reading)
    $('[data-official]').href = '#imagineart/' + (mode.value.endsWith('video') ? 'video' :
      photos || mode.value === 'image-to-image' ? 'edit' : 'image')
    seed.max = String(2147483648 - Number(count.value))
    const chosen = picks(),
      q = selected.size,
      missing = q - chosen.length,
      n = q * Number(count.value)
    $('#composer summary').textContent = q + (photos ? ' look' : ' model') + (q === 1 ? '' : 's') + '　⌄'
    const paid = chosen.filter(isPaid).length * Number(count.value)
    const setup = chosen.find(needsSetup)
    $('#composer button').textContent = setup ? 'Set up' : photos ? 'Apply edits' : 'Run　⌘ ↵'
    $('#composer button').formNoValidate = !!setup
    $('#sb-price').textContent = setup ? 'Set up estimates' : 'Estimate cost'
    $('#composer summary').title = chosen.map(modelName).join(', ')
    $('#sb-price').hidden = !!missing || !chosen.some((x) => x.provider === 'fal') || busy
    $('#charges').textContent = missing
      ? 'Reconnect or remove ' + missing + ' unavailable choice' + (missing === 1 ? '' : 's')
      : photos
        ? !q ? 'Choose a look' : images.length === 1 ? 'Local processing' : 'Add one picture'
        : q
        ? count.value +
          '× on ' +
          q +
          ' model' +
          (q === 1 ? '' : 's') +
          ' · ' +
          (paid ? paid + ' paid request' + (paid === 1 ? '' : 's') : 'Local processing')
        : 'Choose models'
    if (setup && !missing) $('#charges').textContent += isPaid(setup) ? ' · Key required' : ' · Model required'
    const pricesBox = $('.sb-official')
    let blocked = false
    try {
      pricesBox.textContent = summary(prices(chosen))
    } catch (error) {
      pricesBox.textContent = error.message
      blocked = true
    }
    pricesBox.hidden = !pricesBox.textContent
    $('#composer button').disabled = busy || reading || !q || !!missing || n > 16 || blocked
    $('.sb-attach').hidden = !mode.value.startsWith('image-')
    upload.multiple = !photos
    $('#sb-options').hidden = !photos && !chosen.some((item) =>
      item.provider === 'fal' || item.provider === 'imagineart' || (item.provider === 'comfyui' && mode.value === 'image-to-image'))
    $('#sb-options').disabled = busy || reading || !q || !!missing
    const usesSeed = !photos && chosen.some((x) => !['imagineart', 'replicate'].includes(x.provider))
    $('.sb-picks > label').hidden = !usesSeed
    $('#sb-stop').hidden = !busy || recovering
    for (const input of $('#composer').querySelectorAll('textarea,input,select')) input.disabled = busy || reading
    seed.disabled = busy || reading || !usesSeed
    $('#meta').disabled = busy || reading
  }
  function showChoices() {
    const q = find.value.trim().toLowerCase()
    const options = all()
    for (const id of selected) {
      if (!options.some((x) => x.id === id)) {
        options.push({ id, title: id.replace(/^deployment:|^comfyui:/, ''), provider: 'unavailable' })
      }
    }
    const items = options.filter((x) => [x.title, x.id, x.provider].join(' ').toLowerCase().includes(q))
    items.sort((a, b) => Number(selected.has(b.id)) - Number(selected.has(a.id)) ||
      Number(b.provider === 'imagineart') - Number(a.provider === 'imagineart'))
    if (!$('#composer details').open) {
      update()
      return
    }
    render(
      html`${
        items.length
          ? items.map(
              (x) =>
                html`<label>
                  <input
                    type="checkbox"
                    value=${x.id}
                    .checked=${selected.has(x.id)}
                    @change=${(e) => {
                      if (e.target.checked && selected.size >= 4) {
                        e.target.checked = false
                        notice('Compare up to four models at a time.')
                        return
                      }
                      e.target.checked ? selected.add(x.id) : selected.delete(x.id)
                      edits.record()
                      clearPrice()
                      if (x.provider === 'unavailable') showChoices()
                      else update()
                    }}
                  />
                  <span
                    >${x.title}<small
                      >${x.provider === 'imagineart' ? 'Official · ' + x.model : x.provider === 'fal' ? x.id : x.provider === 'deployment' ? 'On this computer' : x.provider}</small
                    ></span
                  >
                  <small
                    >${x.provider === 'unavailable' ? 'Remove' : isPaid(x) ? 'Paid' : x.provider === 'browser' ? 'Browser' : x.provider === 'deployment' ? 'My endpoint' : 'GPU'}</small
                  ></label
                >`,
            )
          : 'No matching models.'
      }`,
      $('#compareModels'),
    )
    update()
  }
  function showImages() {
    render(
      html`${images.map(
        (url, i) =>
          html`<div>
            <img alt="Input ${i + 1}" src=${url} /><span
              tabindex="0"
              role="button"
              aria-label="Remove input ${i + 1}"
              @click=${() => remove(i)}
              @keydown=${(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  remove(i)
                }
              }}
              >×</span
            >
          </div>`,
      )}`,
      $('#sb-images'),
    )
    function remove(i) {
      if (busy || reading) return
      images.splice(i, 1)
      clearPrice()
      showImages()
      edits.record()
      update()
    }
  }
  function toggle(open) {
    panel.classList.toggle('folded', !open)
    $('.sb-collapse button').setAttribute('aria-expanded', String(open))
    $('.sb-collapse button').textContent = open ? '⌄' : 'Open composer　⌃'
  }
  $('.sb-collapse button').onclick = () => toggle(panel.classList.contains('folded'))
  mode.onchange = () => {
    find.value = ''
    if (!mode.value.startsWith('image-')) images = []
    if (mode.value === photoTask && prompt.value === defaults) prompt.value = ''
    showImages()
    adjustments = {}
    selected = new Set(
      all()
        .filter((x) => x.provider === 'browser' || x.provider === 'fal')
        .slice(0, mode.value === photoTask ? 2 : 1)
        .map((x) => x.id),
    )
    clearPrice()
    showChoices()
    edits.record()
  }
  find.oninput = showChoices
  $('#composer details').ontoggle = () => {
    if ($('#composer details').open) {
      void localOptions()
      showChoices()
      find.focus()
    }
  }
  root.addEventListener('click', (e) => {
    if (!e.target.closest('details')) $('#composer details').open = false
  })
  $('#composer').addEventListener('input', (e) => {
    if (e.target !== find) {
      clearPrice()
      if (e.target !== mode) update()
      if ([prompt, seed, ratio, count].includes(e.target))
        edits.record([prompt, seed].includes(e.target) ? e.target : undefined)
    }
  })
  $('#meta').onchange = () => {
    root.classList.toggle('sb-clean', !$('#meta').checked)
    edits.record()
  }
  $('#sb-options').onclick = () => {
    const items = picks()
    if (busy || !items.length) return
    settings(root, {
      items,
      schema: modules.schema,
      mode: mode.value,
      photo: mode.value === photoTask && images.length === 1 ? images[0] : undefined,
      size: ratios[ratio.value],
      values: adjustments,
      apply: (next) => {
        adjustments = next
        edits.record()
        clearPrice()
        update()
        notice(mode.value === photoTask ? 'Crop saved. Apply edits to make the pictures.' : 'Model settings updated.')
      },
    }).catch(() => notice('Could not open settings. Reopen Sandbox.'))
  }
  $('#sb-stop').onclick = () => {
    if (!confirm('Stop unsent runs and request cancellation for active queued jobs? Already started work may still finish and be billed.')) return
    stopped = true
    controller?.abort()
    notice('Stopping. Already submitted work may finish and incur charges. Check Queue.')
  }
  const upload = $('.sb-attach input')
  upload.onchange = async () => {
    const files = [...upload.files]
    upload.value = ''
    if (!files.length) return
    clearPrice()
    const startMode = mode.value
    try {
      reading = true
      update()
      const existing = startMode === photoTask ? [] : images
      if (files.some((f) => !/^image\/(png|jpeg|webp)$/.test(f.type)) || files.length + existing.length > 4)
        throw Error('Choose up to four JPG, PNG or WebP images.')
      if (
        files.reduce((n, f) => n + f.size, 0) + existing.reduce((n, v) => n + Math.floor(v.length * 0.75), 0) >
        10 * 1024 * 1024
      )
        throw Error('Use at most 10 MiB of input images.')
      if (startMode === photoTask && files.length !== 1) throw Error('Choose one picture to compare edits.')
      const data = await Promise.all(files.map((file) => fileData(file, 10)))
      if (startMode === photoTask && mode.value === startMode) images = []
      if (mode.value === startMode) images.push(...data)
      showImages()
    } catch (e) {
      notice(e.message)
    } finally {
      reading = false
      update()
      edits.record()
    }
  }
  function reuse(round, restoring = false) {
    if (busy || reading) return
    if (typeof round.metadata === 'boolean') {
      $('#meta').checked = round.metadata
      root.classList.toggle('sb-clean', !round.metadata)
    }
    prompt.value = round.prompt
    mode.value = round.mode
    ratio.value = round.ratio
    seed.value = round.seed ?? 42
    images = [...(round.images || [])]
    count.value = String(round.repeat || 1)
    adjustments = structuredClone(round.settings || {})
    selected = new Set(round.ids || ['browser'])
    if ([...selected].some((id) => id.startsWith('deployment:'))) void localOptions()
    find.value = ''
    clearPrice()
    showImages()
    showChoices()
    toggle(true)
    if (!restoring) {
      prompt.focus()
      edits.record()
    }
  }
  async function useInput(tile) {
    if (reading || busy) return
    reading = true
    update()
    try {
      const { readResult } = await import('./gallery.js')
      const blob = await readResult(tile.url, 8 * 1024 * 1024)
      if (!blob.type.startsWith('image/')) throw Error('Choose a picture for image editing.')
      const src = await readImage(blob)
      mode.value = 'image-to-image'
      images = [src]
      adjustments = {}
      find.value = ''
      const local = readyName(runner.status)
      selected = new Set(local ? ['comfyui:' + local] : [])
      clearPrice()
      showImages()
      showChoices()
      toggle(true)
      prompt.focus()
      notice(
        local
          ? 'Describe the change and run the image edit.'
          : 'Choose an editing model and describe your change.',
      )
    } catch (e) {
      notice(e.message)
    } finally {
      reading = false
      update()
      edits.record()
    }
  }
  async function share(round) {
    const dialog = document.createElement('dialog')
    dialog.className = 'sb-config'
    dialog.setAttribute('aria-label', 'Share comparison')
    dialog.onclose = () => dialog.remove()
    root.append(dialog)
    const close = () => dialog.close()
    render(html`<p>Collecting finished pictures and videos…</p><button @click=${close}>Cancel</button>`, dialog)
    dialog.showModal()
    try {
      const { packageGallery } = await import('./gallery.js')
      const file = new File([await packageGallery({ ...round, images: [] })], 'openfal-comparison.zip', { type: 'application/zip' })
      if (!dialog.open) return
      const data = { files: [file] }
      const send = async () => {
        try {
          await navigator.share(data)
          close()
        } catch (error) {
          if (error.name !== 'AbortError') dialog.querySelector('p').textContent = 'Sharing failed. Save the file and send it from your device.'
        }
      }
      render(html`<h2>Share comparison</h2>
        <p>The ZIP includes ${round.results.filter((tile) => tile.url).length} finished files, your prompt and model settings.
        The recipient can extract it and open index.html offline. Input files and credentials stay here.</p>
        <div class="sb-actions">
          ${navigator.canShare?.(data) && navigator.share ? html`<button @click=${send}>Choose where to share</button>` : nothing}
          <button @click=${() => { download(file, file.name); close() }}>Save ZIP to share</button>
          <button @click=${close}>Cancel</button>
        </div>`, dialog)
    } catch (error) {
      if (dialog.open) render(html`<p>${error.message}</p><button @click=${close}>Close</button>`, dialog)
    }
  }
  async function gallery(round) {
    if (
      !confirm(
        'Save input pictures, finished media, prompts and settings to a ZIP on this device? Review these files before sharing.',
      )
    )
      return
    try {
      const { packageGallery } = await import('./gallery.js')
      download(await packageGallery(round), 'openfal-comparison.zip')
      notice('Extract the ZIP and open index.html to view your comparison.')
    } catch (e) {
      notice(e.message)
    }
  }
  async function edit(tile) {
    try {
      let src = tile.url
      if (!src.startsWith('data:')) {
        const r = await fetch(src, { credentials: 'omit', referrerPolicy: 'no-referrer' })
        if (!r.ok) throw Error('Cannot fetch image.')
        const blob = await r.blob()
        if (blob.size > 32 * 1024 * 1024) throw Error('Image exceeds 32 MiB.')
        src = await readImage(blob)
      }
      const id = await saveAsset(src, tile.label, 'Sandbox')
      location.hash = 'editor/' + id
    } catch {
      notice('Cannot edit that result directly. Open the image link and import it in Assets.')
    }
  }
  const search = $('.sb-find input[type=search]')
  const searchNote = $('.sb-find span')
  let scores, searchVersion = 0
  const resetSearch = () => {
    searchVersion++
    search.value = ''
    scores = undefined
    searchNote.textContent = ''
  }
  $('#sb-clear').onclick = () => {
    resetSearch()
    draw()
  }
  search.oninput = () => draw()
  async function findPictures(query) {
    const version = ++searchVersion
    const current = () => version === searchVersion
    searchNote.textContent = 'Comparing colors on this device…'
    const tiles = rounds.filter((r) => !r.mode.endsWith('video')).flatMap((r) => r.results.filter((t) => t.url))
    try {
      const { rankPictures } = await import('./find.js')
      const result = await rankPictures(tiles, query, current)
      if (!current()) return
      scores = result
      searchNote.textContent = result.size + ' of ' + tiles.length + ' pictures ranked by color. Videos and unavailable files are hidden.'
      draw()
    } catch {
      if (current()) searchNote.textContent = 'Choose a readable JPG, PNG or WebP picture up to 10 MB.'
    }
  }
  $('#sb-color').onclick = () => findPictures($('.sb-find input[type=color]').value)
  $('#sb-by-image').onclick = () => $('#sb-match').click()
  $('#sb-match').onchange = (e) => {
    const file = e.target.files[0]
    e.target.value = ''
    if (file) findPictures(file)
  }
  function visibleRounds() {
    const terms = search.value.trim().toLowerCase().split(/\s+/)
    if (!rounds.length) return [{ round: sample, tiles: sample.results }]
    const ranked = []
    for (const round of rounds) {
      const tiles = round.results.filter((tile) => {
        if (scores && !scores.has(tile)) return false
        const words = [round.prompt, tile.label, tile.endpoint, tile.requestId, tile.localId, tile.state, tile.seed].join(' ').toLowerCase()
        return terms.every((term) => words.includes(term))
      })
      if (scores) tiles.sort((a, b) => scores.get(a) - scores.get(b))
      if (tiles.length) ranked.push({ round, tiles })
    }
    if (scores) ranked.sort((a, b) => scores.get(a.tiles[0]) - scores.get(b.tiles[0]))
    return ranked
  }
  async function recover(round, tile) {
    if (busy) return
    if (!modules.operations.ready(tile.endpoint)) return modules.operations.connect(tile.endpoint)
    busy = recovering = true
    update()
    try {
      const state = await modules.operations.status(tile.endpoint, tile.requestId)
      if (state.complete) {
        tile.url = mediaUrl(await modules.operations.result(tile.endpoint, tile.requestId))
        tile.failed = false
        tile.state = 'Completed'
      } else {
        tile.state = state.label
        tile.failed = !state.pending
      }
      await store.save(round)
      notice('Request ' + tile.requestId + ' · ' + tile.state)
    } catch (error) {
      notice(error.message + ' Check the original request in Queue.')
    } finally {
      busy = recovering = false
      update()
      draw()
    }
  }
  // Comparisons that already have votes.
  let voted = new Set()
  const countVotes = () => ballots.load()
    .then((votes) => {
      voted = new Set(votes.map((vote) => vote.round))
      draw()
    })
    .catch(() => notice('Your votes could not be read. Allow browser storage and try again.'))
  const openRanking = async () => {
    const { showRanking } = await import('./blind.js')
    await showRanking(root, { ballots, modes, changed: countVotes })
  }
  const unavailable = () => notice('Voting could not load. Check your connection and try again.')
  $('#sb-ranking').onclick = () => openRanking().catch(unavailable)
  async function vote(round) {
    try {
      const { voteBlind } = await import('./blind.js')
      voteBlind(root, {
        round, ballots, again: voted.has(round.id), saved: countVotes,
        showRanking: () => openRanking().catch(unavailable),
      })
    } catch {
      unavailable()
    }
  }
  function inspect(tile, round) {
    const dialog = document.createElement('dialog')
    dialog.className = 'sb-config'
    dialog.setAttribute('aria-label', 'Request details')
    dialog.onclose = () => dialog.remove()
    root.append(dialog)
    const { url, ...fields } = tile
    render(html`<h2>Request details</h2>
      <p>${round.prompt}</p>
      ${url ? (round.mode.endsWith('video') ? html`<video controls src=${url}></video>` : html`<img src=${url} alt=${tile.label} />`) : nothing}
      <p>${tile.label} · ${tile.state}${tile.seed == null ? '' : ' · Seed ' + tile.seed}</p>
      <p>${tile.requestId || tile.localId || tile.id}</p>
      <details><summary>Advanced</summary><pre>${JSON.stringify(fields, null, 2)}</pre></details>
      <div class="sb-actions">
        ${tile.provider === 'imagineart' && tile.requestId ? html`<a href=${'#imagineart/' + encodeURIComponent(tile.endpoint.slice('imagineart:'.length)) + '?id=' + encodeURIComponent(tile.requestId)} @click=${() => dialog.close()}>Check original request</a>` : nothing}
        ${tile.provider === 'fal' && tile.requestId && !url ? html`<button ?disabled=${busy} @click=${() => { dialog.close(); recover(round, tile) }}>
          ${modules.operations.ready(tile.endpoint) ? 'Check original request' : 'Connect to check request'}</button>` : nothing}
        ${tile.endpoint ? html`<button ?disabled=${busy} @click=${() => {
          dialog.close()
          reuse({ ...round, ids: [tile.endpoint], seed: tile.seed, repeat: 1 })
          notice('Review this single request. Running it again may incur another charge.')
        }}>Reuse this request</button>` : nothing}
        <button @click=${() => dialog.close()}>Close</button>
      </div>`, dialog)
    dialog.showModal()
  }
  function draw() {
    $('.sb-find').hidden = !rounds.length
    const visible = visibleRounds()
    const tileView = (tile, round) =>
      html`<article class="sb-tile">
        <div class="sb-frame" style=${'aspect-ratio:' + round.ratio.replace(':', '/')}>
          ${tile.url ? (round.mode.endsWith('video') ? html`<video controls preload="metadata" src=${tile.url}></video>` : html`<img alt=${tile.label} src=${tile.url} />`) : html`<p>${tile.state}</p>`}
          <b>${tile.label}</b>
          ${
            tile.url
              ? html`<div class="sb-quick">
                  ${!round.mode.endsWith('video') ? html`<button title="Use as input" aria-label="Use as input" ?disabled=${busy} @click=${() => useInput(tile)}>↙</button>` : nothing}
                  <button
                    aria-label="Download original"
                    title="Download original"
                    @click=${async () => {
                      try {
                        const { saveResult } = await import('./gallery.js')
                        await saveResult(tile)
                      } catch (e) {
                        notice(e.message)
                      }
                    }}
                  >
                    ↓
                  </button>
                </div>`
              : nothing
          }
        </div>
        <div class="sb-details">
          <span
            >${tile.requestId ? html`<a href=${tile.provider === 'imagineart' ? '#requests' : '#jobs'} title=${tile.requestId}># ${tile.requestId.slice(0, 8)}</a>` : tile.elapsed == null || tile.seed == null ? tile.state : 'Seed ' + tile.seed}</span
          >
          <span>${tile.elapsed == null ? '' : tile.elapsed.toFixed(1) + 's'}</span>
          <span
            >${tile.price == null ? 'Unpriced' : tile.price === 0 && (!tile.provider || !isPaid(tile)) ? 'Local' : 'Est. ' + usd.format(tile.price)}</span
          >
          ${
            tile.url
              ? html`<a
                    href=${tile.url}
                    target="_blank"
                    rel="noreferrer"
                    download=${tile.url.startsWith('data:') ? 'result.' + tile.url.slice(5, tile.url.indexOf(';')).split('/').pop().replace('jpeg', 'jpg') : nothing}
                    >${tile.url.startsWith('data:') ? 'Download' : 'Open ↗'}</a
                  >
                  ${!round.mode.endsWith('video') ? html`<button @click=${() => edit(tile)}>Edit</button>` : nothing}`
              : nothing
          }
          ${round.demo ? nothing : html`<button class="sb-inspect" @click=${() => inspect(tile, round)}>Inspect</button>`}
        </div>
        ${tile.warnings?.length ? html`<small>${tile.warnings.join(' · ')}</small>` : nothing}
      </article>`
    render(
      html`${visible.length ? nothing : html`<p>No matching comparisons. Try another search or clear the filters.</p>`}
        ${visible.map(
        ({ round, tiles }) =>
          html` <section class="sb-round">
            <aside>
              <strong>${modes[round.mode]}</strong>
              <p>
                ${round.demo ? 'Browser examples' : round.results.length + ' runs · ' + new Date(round.at).toLocaleString()}
              </p>
              <small>${round.mode === photoTask ? 'Caption' : 'Prompt'}</small>
              <p class="sb-prompt">${round.prompt}</p>
              ${
                round.images?.length
                  ? html`<small>Input Images</small>
                      <div>${round.images.map((image) => html`<img src=${image} alt="Reference" />`)}</div>`
                  : nothing
              }
              <p>Aspect ratio　<b>${round.ratio}</b></p>
              <p>
                Estimated cost　<mark
                  >${total(round.results) == null ? 'Unknown' : usd.format(total(round.results))}</mark
                >
              </p>
              <div class="sb-actions">
                ${tiles.length !== round.results.length ? html`<small>Showing ${tiles.length} of ${round.results.length}. Actions apply to the full comparison.</small>` : nothing}
                <button ?disabled=${busy} @click=${() => reuse(round)}>Reuse</button>
                <button ?disabled=${busy || !round.results.some((x) => x.url)} @click=${() => gallery(round)}>
                  Save gallery
                </button>
                ${round.demo ? nothing : html`<button ?disabled=${busy || !round.results.some((x) => x.url)} @click=${() => share(round)}>Share gallery</button>`}
                <button
                  @click=${() => exportJSON({ prompt: round.prompt, mode: round.mode, ratio: round.ratio, seed: round.seed, repeat: round.repeat || 1, settings: round.settings || {}, models: round.ids || ['browser'], results: round.results.map(({ url, ...entry }) => entry) }, 'comparison')}
                >
                  Export JSON
                </button>
                ${
                  round.demo
                    ? nothing
                    : html`<button
                        ?disabled=${busy}
                        @click=${async () => {
                          try {
                            await store.remove(round.id)
                            rounds = rounds.filter((r) => r !== round)
                            draw()
                          } catch (e) {
                            notice(e.message)
                          }
                        }}
                      >
                        Remove
                      </button>`
                }
              </div>
            </aside>
            <div>
              ${!round.demo && pairsFor(round).length ? html`<div class="sb-actions sb-vote">
                <button ?disabled=${busy} @click=${() => vote(round)}>${voted.has(round.id) ? 'Vote again' : 'Vote blind'}</button>
                <small>Pick the better result without seeing model names.</small>
              </div>` : nothing}
              <div class="sb-grid">${tiles.map((r) => tileView(r, round))}</div>
            </div>
          </section>`,
      )}`,
      $('#comparison'),
    )
  }
  const restored = store
    .load()
    .then((entries) => {
      rounds = entries
      for (const entry of entries) {
        if (!entry.pending) continue
        for (const tile of entry.results) {
          if (!tile.failed && !tile.url)
            tile.state = tile.requestId ? 'Tracking interrupted. Inspect to check the original request.' : 'Interrupted. Check Requests before another run.'
        }
      }
      draw()
    })
    .catch(() => notice('Browser history is unavailable.'))
  void countVotes()
  draw()
  async function run(estimate = false) {
    if (busy || reading) return
    const chosen = picks()
    const setup = chosen.find(needsSetup)
    if (setup) {
      if (setup.provider === 'imagineart') {
        notice('Connect ImagineArt in the local app before comparing these models.')
        return runner.open(true)
      }
      notice(isPaid(setup) ? 'Connect a provider key to continue.' : 'Set up your local image model to continue.')
      return isPaid(setup) ? modules.operations.connect(setup.id) : runner.open()
    }
    if (!chosen.length || (!prompt.value.trim() && mode.value !== photoTask))
      return notice('Enter a prompt and choose a model.')
    if (!$('#composer').reportValidity()) return
    if (chosen.length !== selected.size)
      return notice('A selected model is unavailable. Choose models again.')
    const repeat = Number(count.value),
      paid = chosen.filter(isPaid)
    const round = {
      id: crypto.randomUUID(),
      at: Date.now(),
      mode: mode.value,
      prompt: prompt.value.trim(),
      seed: seed.disabled ? undefined : seed.valueAsNumber,
      ratio: ratio.value,
      repeat,
      images: [...images],
      settings: Object.fromEntries(
        chosen
          .filter((item) => adjustments[item.id])
          .map((item) => [item.id, structuredClone(adjustments[item.id])]),
      ),
      ids: chosen.map((x) => x.id),
      results: [],
      pending: true,
    }
    if (round.mode.startsWith('image-') && !images.length) return notice('Attach an input picture first.')
    if (round.mode === photoTask && images.length !== 1)
      return notice('Remove extra pictures or choose one new picture to compare edits.')
    const fees = paid.length * repeat
    const approvals = prices(chosen)
    if (
      estimate &&
      !confirm(
        'Send the prompt and any references to fal for a price estimate? No generation will be submitted.',
      )
    )
      return
    if (
      !estimate &&
      fees &&
      !confirm(
        'Submit ' +
          fees +
          ' paid requests to ' +
          paid.map(modelName).join(', ') +
          '? Your prompt and attached images will be sent. ' +
          (approvals.size ? '\n' + summary(approvals) + '\nStopping checks cannot cancel a submitted ImagineArt job.\n' : '') +
          (approvals.size === paid.length ? '' : quote && quote.every((v) => v != null)
            ? 'Estimated total ' + usd.format(quote.reduce((sum, price) => sum + price, 0))
            : 'A complete price is unavailable.'),
      )
    )
      return
    if (estimate) clearPrice()
    busy = true
    stopped = false
    controller = new AbortController()
    update()
    $('#composer details').open = false
    try {
      await restored
      const work = requests(round, chosen, quote)
      for (const { item, tile } of work)
        if (round.seed == null || ['imagineart', 'replicate'].includes(item.provider)) delete tile.seed
      round.results = work.map((entry) => entry.tile)
      if (!estimate) {
        resetSearch()
        rounds = [round, ...rounds].slice(0, 12)
        draw()
        window.scrollTo(0, 0)
      }
      // Serialize snapshots, so a slow write for a queued request cannot
      // overwrite a later successful result or the final batch state.
      let saving = Promise.resolve()
      const checkpoint = () => {
        saving = saving.then(() => store.save(round)).catch(() => notice('Keep this tab open. History could not be saved.'))
      }
      if (!estimate) checkpoint()
      await compare(work, async ({ item, tile }) => {
        if (stopped) {
          tile.state = 'Skipped'
          return
        }
        const started = performance.now()
        const updateTile = (patch) => {
          Object.assign(tile, patch)
          if (!estimate) {
            if (patch.requestId || patch.localId || patch.url || patch.failed) checkpoint()
            draw()
          }
        }
        try {
          notice((estimate ? 'Checking price · ' : 'Preparing · ') + tile.label)
          const prepared = await engine.prepare(item, { ...round, seed: tile.seed ?? 0 })
          if (stopped) {
            tile.state = 'Skipped'
            return
          }
          tile.input = requestFields(prepared.input)
          if (prepared.input.seed == null) delete tile.seed
          tile.warnings = prepared.warnings
          if (item.provider === 'imagineart') tile.price = prepared.price.usd
          if (estimate) {
            tile.price = await engine.estimate(prepared)
            return
          }
          updateTile({ state: 'Running…' })
          const url = await engine.execute(prepared, updateTile, () => stopped, {
            signal: controller.signal, approval: approvals.get(item.id),
          })
          if (!url) throw Error('No media was returned. Check the original request before trying again.')
          if (
            (item.provider === 'browser' && round.mode !== photoTask) ||
            item.provider === 'comfyui' ||
            item.provider === 'replicate'
          )
            remember({
              image: url,
              body: prepared.input,
              info: 'Sandbox · ' + tile.label,
              ratio:
                round.ratio === '1:1'
                  ? 'square'
                  : round.ratio.split(':').map(Number)[0] > round.ratio.split(':').map(Number)[1]
                    ? 'wide'
                    : 'tall',
            })
          updateTile({ url, state: 'Completed', elapsed: (performance.now() - started) / 1000 })
        } catch (e) {
          updateTile({ state: stopped && e.name === 'AbortError' ? 'Stopped' : e.message, failed: true })
        }
      })
      if (estimate) {
        if (stopped) return notice('Estimate stopped. Request another estimate before running.')
        quote = round.results.map((tile) => tile.price)
        const cost = total(round.results)
        const lines = $('.sb-quote')
        render(html`${round.results.map((tile) => html`<li>
          <div>${tile.label}${tile.seed == null ? '' : ' · Seed ' + tile.seed}
            ${tile.failed ? html`<br>${tile.state}` : nothing}
            ${tile.warnings?.length ? html`<br>${tile.warnings.join(' · ')}` : nothing}
          </div>
          <span>${tile.price == null ? 'Unpriced' : usd.format(tile.price)}</span>
        </li>`)}`, lines)
        lines.hidden = false
        return notice('Estimate · ' + (cost == null ? 'Unknown' : usd.format(cost)) + ' · ' + work.length + ' requests')
      }
      await saving
      round.pending = false
      const completion =
          (stopped ? 'Stopped · ' : '') +
          round.results.filter((x) => x.url).length +
          ' of ' +
          work.length +
          ' completed'
      try {
        await store.save(round)
        notice(completion)
      } catch {
        notice('Results are visible in this tab. Storage is full or unavailable.')
      }
    } finally {
      controller = undefined
      busy = false
      update()
      draw()
    }
  }
  $('#composer').onsubmit = (e) => {
    e.preventDefault()
    run().catch((e) => notice(e.message))
  }
  $('#sb-price').onclick = () => run(true).catch((e) => notice(e.message))
  prompt.onkeydown = (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault()
      $('#composer').requestSubmit($('#composer button'))
    }
  }
  prompt.value = defaults
  edits.reset()
  let opening = 0
  return {
    contract: 1,
    version: '1.0.0',
    refresh: () => {
      if (!busy) clearPrice()
      if (!runner.status) {
        endpoints = []
        lookup++
      }
      showChoices()
      if (!root.hidden && ($('#composer details').open || [...selected].some((id) => id.startsWith('deployment:'))))
        void localOptions()
    },
    async open(handoff) {
      $('#composer details').open = false
      const ticket = ++opening
      if (ticket === 1 && store.draft) {
        try {
          const stored = await store.draft()
          if (!draft && stored && !saving) {
            draft = stored
            if (ticket === opening && !revision && !handoff) openDraft()
          }
        } catch {
          notice('Could not reopen your saved draft. Check browser storage.')
        }
      }
      void loadOfficial(ticket)
      if (!catalog.length)
        try {
          catalog = await modules.catalog.index()
        } catch {
          notice('Using built-in models.')
        }
      if (ticket !== opening || busy) return
      if ([...selected].some((id) => id.startsWith('deployment:'))) void localOptions()
      if (handoff) {
        adjustments = {}
        if (typeof handoff.prompt === 'string') prompt.value = handoff.prompt
        if (Object.hasOwn(modes, handoff.category)) {
          selected = new Set(handoff.ids || [handoff.id])
          mode.value = handoff.category
          images = handoff.images || []
          showImages()
          if (handoff.ratio && Object.hasOwn(ratios, handoff.ratio)) ratio.value = handoff.ratio
          if (Number.isInteger(handoff.seed) && handoff.seed >= 0 && handoff.seed <= 2147483644)
            seed.value = handoff.seed
          clearPrice()
          find.value = ''
          toggle(true)
          notice('Selected · ' + [...selected].join(' · ') +
            (handoff.skippedImages ? ' · Some pictures could not be copied. Attach them as JPG, PNG or WebP files.' : ''))
        } else notice('The Sandbox accepts image and video tasks. Only the prompt was copied.')
      }
      showChoices()
      if (handoff) edits.record()
    },
  }
}
