import { inputProject } from './models/input-project.js'
import { addControl } from './models/field-controls.js'
import { modes } from './sandbox/engine.js'
import { promptKeys } from './sandbox/controls.js'
import { isArtwork } from './models/art.js'
import { handOff, resultKind } from './media/bridge.js'
import { addOverview, addEstimate } from './models/playground.js'
import { render } from 'lit-html'
import { shortcuts, collections } from './models/collections.js'
import { attachField, resultActions, validateUpload } from './models/attachments.js'
import { mountQueue } from './history/queue.js'
import { createDirectory, favorite } from './models/directory.js'
import { usageKind, usageNote } from './models/listing.js'
import { createModelModules } from './models/index.js'
import { fieldSpec, parseField, compatibleFields, validateInput } from './models/schema.js'
import { copyText } from './models/reference-copy.js'
import { download } from './console/store.js'
const $ = (s) => document.querySelector(s)
const text = (tag, value, cls = '') => {
  const el = document.createElement(tag)
  el.className = cls
  el.textContent = value
  return el
}
const button = (label, fn) => {
  const b = text('button', label)
  b.type = 'button'
  b.onclick = fn
  return b
}
const link = (id) => '#detail/' + encodeURIComponent(id)
let runner,
  directory,
  slides,
  catalog,
  schemaSource,
  operations,
  reference,
  models,
  cursor,
  active,
  browseTicket,
  retained
let loaded
export async function browseCollections() {
  if (!catalog.index || loaded) return
  loaded = true
  try {
    collections($('#collections'), await directory.index())
  } catch {
    loaded = false
    $('#quick-models').open = true
    $('#catalogMsg').textContent = 'Could not load collections. Try searching the saved models below.'
  }
}
export function directoryView(query) {
  return directory.show($('#models'), query)
}
const drafts = new Map()
function rememberDraft(id, data) {
  drafts.delete(id)
  if (drafts.size >= 4) drafts.delete(drafts.keys().next().value)
  drafts.set(id, data)
}
const successes = new Map()
function showSuccess(endpoint, requestId, result, right) {
  const previous = successes.get(endpoint)
  successes.delete(endpoint)
  if (successes.size >= 4) successes.delete(successes.keys().next().value)
  successes.set(endpoint, { requestId, result })
  if (!right) return
  const preview = right.querySelector('#remoteOutput')
  if (preview.dataset.result !== requestId || previous?.result !== result) output(result, preview)
  preview.dataset.result = requestId
  right.querySelector('.last-success').hidden = true
}
function retainSuccess(endpoint, right) {
  const prior = successes.get(endpoint)
  if (!prior) return
  const preview = right.querySelector('#remoteOutput')
  if (preview.dataset.result !== prior.requestId) showSuccess(endpoint, prior.requestId, prior.result, right)
  const note = right.querySelector('.last-success')
  note.textContent = 'Showing the previous successful result · ' + prior.requestId
  note.hidden = false
}
let queue
export function priorRequests(visible = true) {
  queue?.view(visible)
}
const runLabel = (id) => operations.ready(id) ? 'Run with paid key' : 'Connect provider to run'
export function reconnectQueue() {
  queue?.connected()
  const submit = $('#detail .remoteForm .primary')
  if (active && submit) submit.textContent = runLabel(active)
}
function selectSlide(i) {
  const { id, category: type, title: name, image: img, tags = [] } = slides[i]
  $('#hero').style.backgroundImage =
    'linear-gradient(180deg,#201819a0,#251c2680,#190d18c9),url("' + img + '"),var(--fallback)'
  $('#hero h1').textContent = name
  $('#hero p').textContent = name + ' · Explore the model and try it in the playground.'
  $('#tags').replaceChildren(text('b', type), ...tags.slice(0, 3).map((t) => text('span', t)))
  $('#try').href = link(id)
  $('#see').href = link(id) + '/api'
  for (const el of $('#slides').children) {
    el.classList.toggle('current', Number(el.value) === i)
    el.setAttribute('aria-pressed', String(Number(el.value) === i))
  }
}
export function init(client, fallback, overrides) {
  $('#hero').style.setProperty('--fallback', 'url("' + fallback + '")')

  runner = client
  const modules = createModelModules(client, overrides)
  catalog = modules.catalog
  schemaSource = modules.schema
  operations = modules.operations
  reference = modules.reference
  models = new Map(catalog.initial.map((m) => [m.id, m]))
  $('#dismiss').onclick = () => ($('.news').hidden = true)
  $('#check').onclick = operations.connect
  directory = createDirectory(catalog, schemaSource)
  slides = catalog.slides || catalog.featured?.map((i) => catalog.initial[i]) || catalog.initial.slice(0, 8)
  for (const i of slides.keys()) {
    const b = button('', () => selectSlide(i))
    b.value = i
    b.setAttribute('aria-label', slides[i].title)
    $('#slides').append(b)
  }
  if (slides.length) selectSlide(0)
  else $('#hero').hidden = true
  render(shortcuts(), $('#shortcuts'))

  $('#source').onchange = () => $('#search').dispatchEvent(new Event('input'))
  $('#all').onclick = () => {
    const q = $('#search').value.trim()
    location.hash = 'models' + (q ? '/' + new URLSearchParams({ q }) : '')
  }
  $('#search').onkeydown = (e) => {
    if (e.key === 'Enter') $('#all').click()
  }
  $('#more').onclick = async () => {
    $('#more').disabled = true
    try {
      const query = $('#search').value.trim()
      const ticket = browseTicket
      const { items, nextCursor } = await catalog.page({ query, cursor })
      if (ticket !== browseTicket) return
      for (const item of items) models.set(item.id, item)
      cursor = nextCursor
      renderCatalog(query)
      $('#more').hidden = !cursor
    } catch {
      $('#catalogMsg').textContent = 'Catalog service unavailable. Showing saved results.'
    } finally {
      $('#more').disabled = false
    }
  }
  queue = mountQueue($('#jobs'), {
    operations,
    output,
    showModel(endpoint, requestId, label, result, details) {
      const right = active === endpoint && $('#detail .remoteResult')
      if (result !== undefined) showSuccess(endpoint, requestId, result, right)
      if (!right) return
      $('#remoteStatus').textContent = label + ' · ' + requestId
      if (result === undefined) retainSuccess(endpoint, right)
      $('#remoteJSON').textContent = details || label
    },
  })
  return modules
}
export function renderCatalog(query, reset = false, entries) {
  if (reset) {
    browseTicket = Symbol()
    cursor = query ? '' : catalog.initialCursor
    if (query) {
      const ticket = browseTicket
      directory
        .index()
        .then((items) => {
          if (ticket === browseTicket) renderCatalog(query, false, items)
        })
        .catch(() => {
          if (ticket === browseTicket)
            $('#catalogMsg').textContent = 'Only quick start models are available. Search again to retry.'
        })
    }
  }
  const only = $('#source').value
  $('#collections').hidden = !!query || !!only
  $('#quick-models').open = !!query || !!only
  $('#catalog').hidden = false
  $('#group').textContent = query ? 'Search results' : 'Quick start'
  $('#public').replaceChildren()
  if (only !== 'local')
    for (const { id, category: type, title, image: img, kind } of entries || models.values()) {
      if (entries && $('#public').childElementCount >= 48) break
      if (![id, type, title].join(' ').toLowerCase().includes(query.toLowerCase())) continue
      const tile = text('a', '', 'modelcard')
      tile.href = link(id)
      const cover = new Image()
      cover.loading = 'lazy'
      cover.alt = ''
      if (isArtwork(img)) cover.src = img
      cover.onerror = () => (cover.style.visibility = 'hidden')
      tile.append(cover, text('small', type + ' · ' + (kind ? usageKind({ kind }) : catalog.name)), text('strong', title), text('span', id))
      $('#public').append(tile)
    }
  $('#catalogMsg').textContent = $('#public').childElementCount + ' hosted endpoints shown'
  if (entries) {
    const all = text('a', 'View all results ↗', 'button')
    all.href = '#models/' + new URLSearchParams({ q: query })
    if (only !== 'local') $('#catalogMsg').append(' ', all)
  }
  $('#more').hidden = only === 'local'
  $('#more').textContent = (query ? 'Search more on ' : 'Load more from ') + catalog.name
}
function output(data, box) {
  // A file can be listed under several names. Show it once, but keep every
  // entry of a list: a model may return identical pictures as separate outputs.
  const seen = new Map()
  let shown = 0
  const visit = (v, key = '', mime = '', entry) => {
    if (box.childElementCount >= 30) return
    if (typeof v === 'object' && v) {
      for (const [k, val] of Object.entries(v))
        visit(val, k, k === 'url' && typeof v.content_type === 'string' ? v.content_type : '',
          entry ?? (Array.isArray(v) ? { list: v, index: k } : undefined))
      return
    }
    if (typeof v !== 'string' || shown >= 10) return
    const first = seen.get(v)
    if (seen.has(v) && !(entry && first?.list === entry.list && first.index !== entry.index)) return
    const localImage = /^data:image\/(?:png|jpeg|webp);base64,/.test(v)
    if (!localImage && !/^https:\/\//.test(v)) return
    seen.set(v, entry)
    shown++
    const a = text('a', 'Open result ↗', 'button')
    a.href = v
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
    const kind = localImage ? 'img' : resultKind(v, mime)
    if (['img', 'video', 'audio'].includes(kind)) {
      const media = document.createElement(kind)
      media.controls = true
      media.src = v
      box.append(media)
    }
    if (kind === 'mesh' || kind === 'audio')
      box.append(
        button(kind === 'mesh' ? 'Inspect 3D model' : 'Edit waveform', () => handOff(kind, { url: v })),
      )
    if (!localImage) box.append(a)
    box.append(resultActions(v, kind))
  }
  box.replaceChildren()
  visit(data)
  if (!box.childElementCount) box.append(text('pre', JSON.stringify(data, null, 2)))
}
export function openModel(id, data) {
  retained = { id, data }
  location.hash = link(id) + '/playground'
}
export async function detail(encoded, tab) {
  const root = $('#detail')
  root.textContent = 'Loading model…'
  const ticket = Symbol()
  root.ticket = ticket
  try {
    const id = decodeURIComponent(encoded || '')
    active = id
    const [model, index] = await Promise.all([schemaSource.load(id), directory.index().catch(() => null)])
    if (root.ticket !== ticket) return
    const allModels = index ?? Array.from(models.values())
    const { url, input: schema, examples = [] } = model
    const info = reference.describe(id)
    const indexed = allModels.find((r) => r.id === id)
    const kind = model.kind || indexed?.kind
    const usage = usageKind({ kind })
    const note = usageNote({ kind })
    const variants = catalog.variants(id, allModels.length ? allModels : Array.from(models.values()))
    const draft = retained?.id === id ? compatibleFields(schema, retained.data) : drafts.get(id) || {}
    if (retained?.id === id) rememberDraft(id, draft)
    retained = undefined
    let readDraft = () => draft
    root.innerHTML =
      '<div class="endpoint"><h1></h1><button id="endpointCopy">⧉</button><span></span><a class="button" id="schema" target="_blank">Schema ↗</a></div><p></p><small></small><div class="tabs"></div><div id="remoteBody"></div>'
    $('#detail h1').textContent = id
    $('#detail .endpoint span').textContent = model.category || ''
    if (variants.length) {
      const select = document.createElement('select')
      select.setAttribute('aria-label', 'Operation')
      select.style.maxWidth = '100%'
      select.add(new Option(model.category || id, id))
      for (const item of variants) select.add(new Option(item.category + ' · ' + item.id, item.id))
      select.onchange = () => {
        const data = readDraft()
        if (!data) {
          select.value = id
          return
        }
        retained = { id: select.value, data }
        location.hash = link(select.value) + '/' + (tab || 'playground')
      }
      $('#detail .endpoint span').replaceWith(select)
    }
    $('#endpointCopy').onclick = (event) => copyText(event.currentTarget, id)
    $('#schema').href = url
    const save = document.createElement('button')
    save.type = 'button'
    favorite(id, save)
    $('#schema').after(save)
    $('#detail p').textContent = model.description || ''
    $('#detail small').textContent =
      usage + ' · ' + (model.license || indexed?.license || 'License unspecified')
    const meta = $('#detail > small')
    meta.className = 'pg-license'
    meta.title = note
    $('#schema').before(meta)
    const tabs = $('#detail .tabs')
    for (const name of ['Playground', 'API', 'Examples', 'MCP']) {
      const a = text('a', name, name.toLowerCase() === (tab || 'playground') ? 'current' : '')
      a.href = link(id) + '/' + name.toLowerCase()
      tabs.append(a)
    }
    const queueLink = text('a', 'Open Queue', 'button black')
    queueLink.href = '#jobs'
    queueLink.className = 'button'
    const sandbox = text('a', 'Open in Sandbox', 'button black')
    sandbox.href = '#sandbox'
    sandbox.onclick = (event) => {
      const data = readDraft()
      if (!data) return event.preventDefault()
      const references = [data.image_url, data.start_image_url, data.first_frame_url, data.input_image_url,
        data.reference_image_url, data.source_image_url, data.source_image, data.input_image, data.image,
        data.end_image_url, data.last_frame_url, data.image_urls, data.reference_image_urls,
        data.input_image_urls, data.images]
        .flat()
        .filter((v) => typeof v === 'string' && v.trim())
      const images = references.filter((v) => /^data:image\/(png|webp|jpeg);base64,/.test(v))
      $('#sandbox').handoff = {
        id,
        category: model.category,
        prompt: promptKeys.map((key) => data[key]).find((value) => typeof value === 'string') ?? '',
        seed: data.seed,
        ratio: data.aspect_ratio,
        images,
        skippedImages: references.length - images.length,
      }
    }
    tabs.append(queueLink)
    if (kind === 'inference' && Object.hasOwn(modes, model.category)) tabs.append(sandbox)
    let localTool
    const addMedia = (control) => {
      localTool = control
      tabs.append(control)
    }
    const kokoro = /^fal-ai\/kokoro\/(american|british)-english$/.exec(id)
    if (kokoro) {
      const route = kokoro[1] === 'british' ? 'speech/british' : 'speech'
      addMedia(button('Run in browser', () => {
        const data = readDraft()
        if (data) handOff(route, data)
      }))
    } else if (/3d/.test(model.category) || /audio|speech/.test(model.category)) {
      const route = /3d/.test(model.category) ? 'mesh' : 'audio'
      addMedia(
        button(route === 'mesh' ? '3D viewer' : 'Audio editor', async () => {
          const data = readDraft()
          if (!data) return
          const file = route === 'mesh' ? data.model_url || data.image_url : data.audio_url
          if (typeof file === 'string' && /^https:\/\//i.test(file)) return handOff(route, { url: file })
          if (!file) return handOff(route, {})
          try {
            if (typeof file !== 'string' || !/^data:(?:image|audio|model|application)\//.test(file)) throw Error()
            const blob = await (await fetch(file)).blob()
            if (!blob.size) throw Error()
            if (root.ticket === ticket) handOff(route, { blob })
          } catch {
            const message = text('p', 'Could not open this file. Choose a readable file or an HTTPS address.')
            message.setAttribute('role', 'alert')
            localTool.after(message)
            localTool.addEventListener('click', () => message.remove(), { once: true })
          }
        }),
      )
    }
    const body = $('#remoteBody')
    if (!index) {
      const note = text('div', 'The full catalog could not load. Showing saved model choices. Reopen this page to retry.', 'field-status')
      note.setAttribute('role', 'status')
      body.before(note)
    }
    if (usage === 'Unclassified') {
      body.before(text('div', 'Unclassified model. Check the provider’s supported operations and fees before sending any files. Sandbox comparison is unavailable.', 'field-status'))
    }
    if (model.bundled) {
      const banner = text(
        'div',
        'The live catalog is unavailable. Using saved field definitions from Dec 29, 2026.',
        'field-status',
      )
      banner.setAttribute('role', 'status')
      body.before(banner)
    }
    if (id === 'fal-ai/wan/v2.2-5b/image-to-video') {
      const retiring = text('div', 'Hosted Wan 2.2 5B is scheduled to close on January 4, 2027.', 'retiring')
      const alternative = text('a', 'Compare ways to animate a still →')
      alternative.href = '#models/category=image-to-video'
      retiring.append(alternative)
      tabs.before(retiring)
    }
    if (tab === 'mcp') {
      const { modelSetup } = await import('./models/reference-tabs.js')
      if (root.ticket === ticket)
        modelSetup(body, { id, model, draft, title: allModels.find((m) => m.id === id)?.title, info })
      return
    }
    if (tab === 'api' || tab === 'examples') {
      const mount = tab === 'api'
        ? (await import('./models/api-guide.js')).mountApiGuide
        : (await import('./models/reference-tabs.js')).modelExamples
      if (root.ticket !== ticket) return
      mount(body, {
        id, model, draft, runner, title: indexed?.title, info, reference,
        apply(data) {
          // Never replace a user's file when trying a different prompt.
          const next = { ...draft, ...data }
          for (const [key, value] of Object.entries(draft))
            if (/(_|^)urls?$/i.test(key) && value && !String(value).startsWith('https://imagine-art.github.io/OpenFal/'))
              next[key] = value
          openModel(id, next)
        },
      })
      return
    }
    const fields = []
    const form = document.createElement('form')
    form.className = 'remoteForm'
    if (Object.keys(draft).length) form.dataset.reviewDraft = 'true'
    form.innerHTML =
      '<div class="line"><h2>Input</h2><select id="mode"><option>Form</option><option>JSON</option></select></div><div id="fields"><details><summary>Additional Settings <span>More ⌄</span></summary></details></div><textarea hidden rows="15" aria-label="Model input JSON"></textarea><div class="actions"><button type="reset">Reset</button><button class="primary">Run</button></div><small></small><p role="alert" hidden></p>'
    form.querySelector('.primary').textContent = runLabel(id)
    form.querySelector('small').textContent =
      [note, 'Runs on ' + operations.name + ' using your provider key. Provider fees apply.'].filter(Boolean).join(' ')
    for (const language of reference.languages)
      form.querySelector('#mode').add(new Option(language, language))
    const right = text('div', '', 'remoteResult')
    right.innerHTML =
      '<div class="line"><h2>Result <small id="remoteStatus">Idle</small></h2><div class="seg"><button aria-pressed="true">Preview</button><button>JSON</button></div></div><small class="last-success" hidden></small><div class="outputs" id="remoteOutput"></div><pre hidden id="remoteJSON">{}</pre>'
    const additional = form.querySelector('details')
    const entries = Object.entries(schema.properties || {})
    if (model.category === 'image-to-video')
      entries.sort(([a], [b]) => Number(b === 'image_url') - Number(a === 'image_url'))
    for (const [k, raw] of entries) {
      const v = fieldSpec(raw)
      const required = schema.required?.includes(k)
      const spec = v
      const el = document.createElement(
        spec.enum || v.type === 'boolean'
          ? 'select'
          : v.type === 'string' && k !== 'seed'
            ? 'textarea'
            : 'input',
      )
      const fieldName = k
        .replaceAll('_', ' ')
        .replace(/^./, (char) => char.toUpperCase())
        .replace(/\burl\b/gi, 'URL')
      const label = text('label', (v.title || fieldName) + (required ? ' *' : ''))
      label.dataset.field = k
      label.title = v.description || k
      const list = spec.enum || (v.type === 'boolean' ? [true, false] : null)
      if (list) {
        el.add(new Option('Default', ''))
        for (const opt of list) el.add(new Option(opt, opt))
      }
      if (el.tagName === 'INPUT' && ['integer', 'number'].includes(v.type)) {
        el.type = 'number'
        el.step = v.type === 'integer' ? 1 : 'any'
        if (v.minimum != null) el.min = v.minimum
        if (v.maximum != null) el.max = v.maximum
      }
      const complex = ['array', 'object', 'json'].includes(v.type)
      el.placeholder = complex ? 'Enter JSON' : k
      const sample = examples[0]?.[k]
      const init = k === 'prompt' ? sample ?? v.default : v.default
      const display = (val) => (val == null ? '' : complex ? JSON.stringify(val) : String(val))
      el.value = display(Object.hasOwn(draft, k) ? draft[k] : init)
      label.append(el)
      if (el.tagName === 'TEXTAREA') el.rows = 4
      if (required || k === 'prompt') additional.before(label)
      else form.querySelector('details').append(label)
      const field = { el, k, raw, spec, display, init: display(init) }
      field.redraw = attachField(field, label) || addControl(field, label)
      fields.push(field)
    }
    const unlisted = (data) => Object.fromEntries(
      Object.entries(data).filter(([key]) => !Object.hasOwn(schema.properties || {}, key)),
    )
    let extra = unlisted(draft)
    // The blank form option otherwise conflates absence, explicit null and
    // an empty string. Keep the JSON value until the user edits this field.
    const blanks = new Map()
    for (const { el, k } of fields) {
      if (draft[k] === null || draft[k] === '') blanks.set(k, draft[k])
      el.addEventListener('input', () => blanks.delete(k))
    }
    const values = () => {
      const data = Object.create(null)
      for (const { el, k, spec } of fields) {
        if (el.value === '') {
          if (blanks.has(k)) data[k] = blanks.get(k)
          continue
        }
        try {
          data[k] = parseField(spec, el.value)
        } catch {
          throw Error('Enter valid JSON for ' + k)
        }
      }
      return { ...extra, ...data }
    }
    body.className = 'workspace'
    body.append(form, right)
    if (model.category === 'text-to-image' && schema.properties?.prompt) {
      const preview = button('Try this prompt in Landscape Studio · free browser drawing', () => {
        const input = readDraft()
        if (!input) return
        if (typeof input.prompt !== 'string' || !input.prompt.trim()) {
          error.textContent = 'Write a scene first.'
          error.hidden = false
          return
        }
        location.hash = 'playground/browser'
        document.querySelector('#prompt').value = input.prompt
        if (Number.isSafeInteger(input.seed)) document.querySelector('#seed').value = input.seed
      })
      preview.className = 'pg-media'
      form.querySelector('.actions').before(preview)
    }
    if (localTool) {
      localTool.className = 'pg-media'
      form.querySelector('.actions').before(localTool)
    }
    const mode = $('#mode'),
      editor = form.querySelector(':scope > textarea'),
      error = form.querySelector(':scope > [role=alert]')
    const readInput = () => (!editor.hidden && !editor.readOnly ? JSON.parse(editor.value) : values())
    mode.setAttribute('aria-label', 'Input format')
    const actions = text('div', '', 'pg-export')
    actions.hidden = true
    mode.after(actions)
    const saveRequest = (event) => {
      try {
        validateUpload(form, validateInput(schema, readInput()))
        const formats = {
          JSON: ['json', 'application/json'],
          JavaScript: ['mjs', 'text/javascript'],
          Python: ['py', 'text/x-python'],
          cURL: ['sh', 'text/plain'],
        }
        error.hidden = true
        if (event.currentTarget === copyRequest) return copyText(copyRequest, editor.value)
        const [extension, type] = formats[mode.value] || ['txt', 'text/plain']
        download(new Blob([editor.value], { type }), id.replaceAll('/', '-') + '-request.' + extension)
      } catch (e) {
        error.textContent = e.message
        error.hidden = false
      }
    }
    const copyRequest = button('Copy request', saveRequest)
    actions.append(copyRequest, button('Download request', saveRequest),
      text('span', 'Includes your inputs and attached files. Keep this copy private.'))
    readDraft = () => {
      try {
        const data = readInput()
        if (!data || Array.isArray(data) || typeof data !== 'object') throw Error('Provide a JSON input object.')
        validateUpload(form, data)
        return data
      } catch (e) {
        error.textContent = 'Check your input before transferring it. ' + e.message
        error.hidden = false
        return null
      }
    }
    const setValues = (from) => {
      extra = unlisted(from)
      blanks.clear()
      for (const { el, k, display } of fields) {
        el.value = display(Object.hasOwn(from, k) ? from[k] : undefined)
        if (from[k] === null || from[k] === '') blanks.set(k, from[k])
      }
      for (const field of fields) field.redraw?.()
    }
    const capture = inputProject({
      id, form, read: readInput,
      remember: data => rememberDraft(id, data),
      restore(data) {
        setValues(data)
        editor.hidden = actions.hidden = true
        editor.value = ''
        mode.value = 'Form'
        form.querySelector('#fields').hidden = false
        error.hidden = true
        form.dispatchEvent(new Event('input'))
      },
    })
    form.oninput = () => {
      try {
        const data = readInput()
        if (!data || Array.isArray(data) || typeof data !== 'object')
          throw Error('Provide a JSON input object.')
        error.hidden = true
      } catch (e) {
        error.textContent = 'Finish editing the JSON to keep your changes. ' + e.message
        error.hidden = false
      }
    }
    mode.onchange = () => {
      try {
        const from = readInput()
        validateUpload(form, from)
        if ((!editor.hidden && !editor.readOnly) || !['JSON', 'Form'].includes(mode.value))
          validateInput(schema, from)
        setValues(from)
        editor.hidden = mode.value === 'Form'
        actions.hidden = editor.hidden
        editor.readOnly = mode.value !== 'JSON'
        editor.value = editor.hidden
          ? ''
          : editor.readOnly
            ? reference.snippet(id, from, mode.value)
            : JSON.stringify(from, null, 2)
        $('#fields').hidden = !editor.hidden
        error.hidden = true
      } catch (e) {
        mode.value = editor.hidden ? 'Form' : 'JSON'
        error.textContent = e.message
        error.hidden = false
      }
    }
    form.onreset = (e) => {
      e.preventDefault()
      extra = {}
      blanks.clear()
      drafts.delete(id)
      for (const f of fields) {
        f.el.value = f.init
        f.el.dispatchEvent(new Event('input'))
      }
      editor.hidden = true
      mode.value = 'Form'
      mode.onchange()
      capture()
    }
    for (const b of right.querySelectorAll('button'))
      b.onclick = () => {
        for (const n of right.querySelectorAll('button')) n.setAttribute('aria-pressed', n === b)
        $('#remoteOutput').hidden = b.textContent === 'JSON'
        $('#remoteJSON').hidden = !$('#remoteOutput').hidden
      }
    const expand = button('Focus result', () => {
      const state = body.classList.toggle('focus-result')
      expand.setAttribute('aria-pressed', String(state))
      expand.textContent = state ? 'Show input' : 'Focus result'
    })
    expand.className = 'pg-toggle'
    expand.setAttribute('aria-pressed', 'false')
    tabs.append(expand)
    let directRead
    const stop = button('Stop waiting', () => directRead?.abort())
    stop.hidden = true
    const delivery = text('select', '')
    if (operations.run) {
      delivery.setAttribute('aria-label', 'Delivery')
      delivery.add(new Option('Queue · resumable', 'queue'))
      delivery.add(new Option('Direct · wait here', 'direct'))
      const label = text('label', 'Delivery', 'delivery-options')
      label.append(delivery)
      form.querySelector('.actions').before(label, stop)
    }
    addEstimate({
      runner,
      endpoint: id,
      form,
      getInput: () => {
        const input = validateInput(schema, readInput())
        validateUpload(form, input)
        return input
      },
    })
    addOverview({ endpoint: id, model, all: allModels, right, draft: readDraft, open: openModel })
    if (successes.has(id)) {
      retainSuccess(id, right)
      right.querySelector('#remoteJSON').textContent = JSON.stringify(successes.get(id).result, null, 2)
    }
    queue.display(id)
    form.noValidate = true
    if (!entries.length) {
      mode.value = 'JSON'
      mode.onchange()
      form.dataset.reviewDraft = 'true'
    }
    form.onsubmit = async (e) => {
      e.preventDefault()
      error.hidden = true
      const submit = form.querySelector('.primary')
      if (submit.disabled) return
      try {
        const input = validateInput(schema, readInput())
        validateUpload(form, input)
        if (!operations.ready(id)) return operations.connect(id)
        submit.textContent = 'Run with paid key'
        const direct = delivery.value === 'direct'
        if (
          !confirm(
            (note ? note + '\n\n' : '') +
            (direct ? 'Direct requests cannot be resumed. ' : '') +
            'Upload any attached files and send this request to ' +
              id +
              ' using your paid ' +
              operations.name +
              ' key?',
          )
        )
          return
        submit.disabled = true
        delivery.disabled = true
        if (direct) {
          queue.detach(id)
          retainSuccess(id, right)
          const status = right.querySelector('#remoteStatus')
          status.textContent = 'Waiting for a direct result…'
          directRead = new AbortController()
          stop.hidden = false
          const result = await operations.run(id, input, directRead.signal)
          if (result?.data == null) throw Error('The provider returned no result. Check request history before paying again.')
          status.textContent = 'Completed · ' + (result.requestId || 'Direct') +
            (result.billableUnits != null ? ' · ' + result.billableUnits + ' billable units' : '')
          right.querySelector('#remoteJSON').textContent = JSON.stringify(result.data, null, 2)
          showSuccess(id, result.requestId || crypto.randomUUID(), result.data, right)
        } else queue.track(id, await operations.submit(id, input))
      } catch (e) {
        if (delivery.value === 'direct') right.querySelector('#remoteStatus').textContent = 'Check request'
        error.textContent = directRead?.signal.aborted
          ? 'Stopped waiting. Work may still be billed. Check provider history before running again.'
          : e.message
        error.hidden = false
      } finally {
        submit.disabled = false
        delivery.disabled = false
        stop.hidden = true
        directRead = undefined
      }
    }
  } catch (e) {
    if (root.ticket === ticket) {
      const retry = button('Retry', () => detail(encoded, tab))
      const back = text('a', 'All models', 'button')
      back.href = root.dataset.back || history.state?.catalogBack || '#models'
      const reason = e.status === 401 || e.status === 403
        ? 'This model needs account access. Check your provider permissions, then try again.'
        : [404, 410].includes(e.status) || /Unknown endpoint/.test(e.message)
          ? 'This model is unavailable. Check the model address or choose another listing.'
          : e.status === 429
            ? 'The provider is busy. Wait a moment before retrying.'
            : e.message + ' Check the model address or your connection.'
      root.replaceChildren(text('h2', 'Cannot load this public schema.'), text('p', reason), retry, back)
      if (e.status === 401 || e.status === 403) root.append(button('Open provider settings', () => operations.connect()))
    }
  }
}
