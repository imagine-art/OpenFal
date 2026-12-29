import { copyText } from './models/reference-copy.js'
import { postcardEditor, renderPostcard } from './playground/postcard.js'
import { inputProject } from './models/input-project.js'
import { checkDraft, sameDraft } from './playground/draft.js'
import { hostedControls } from './playground/hosted.js'
import { mountPlayground } from './playground/index.js'
import { mountHistory } from './history/index.js'
import { displayName, readyName } from './model-choice'
import { mountSandbox } from './sandbox/index.js'
import { handOff, take } from './media/bridge.js'
import { publicRouter } from './public-router.js'
import { createConsole } from './console/index.js'
import { createRecorder } from './console/store.js'
import { mountWorkflows } from './workflows/index.js'
import {
  init,
  detail,
  renderCatalog,
  directoryView,
  priorRequests,
  reconnectQueue,
  browseCollections,
} from './gallery'
import './style.css'
import './product.css'
import { mountLanding } from './landing.js'
import './market.js'
import {
  createIcons,
  Compass,
  PanelsTopLeft,
  History,
  Video,
  Volume2,
  Blocks,
  ChevronsUpDown,
  SlidersHorizontal,
  RotateCcw,
  Shuffle,
  Dices,
  Play,
  Image,
  Copy,
  Download,
  ArrowUpRight,
  X,
} from 'lucide'
import { landscape } from './landscape'
import { setupRunner, generateUrl } from './runner'

createIcons({
  icons: {
    Compass,
    PanelsTopLeft,
    History,
    Video,
    Volume2,
    Blocks,
    ChevronsUpDown,
    SlidersHorizontal,
    RotateCcw,
    Shuffle,
    Dices,
    Play,
    Image,
    Copy,
    Download,
    ArrowUpRight,
    X,
  },
})
const $ = (selector) => document.querySelector(selector)
const examples = [
  'Golden sunset over a mountain lake, distant pines and a flock of birds, textured travel poster',
  'A forest of evergreens reflected in a still alpine lake, soft teal mist',
  'A starry night in the mountains, moonlight over an indigo lake',
  'Ocean blue ridges in the distance, crisp morning air and a pale sun',
]
const spritePrompts = [
  'A red apple with a green leaf',
  'A small white rabbit',
  'A tall blue shield',
  'A purple mushroom',
]
const models = {
  browser: [
    'Landscape Studio',
    'Browser',
    'Pick a scene or blend in a photo to draw a mountain postcard in this browser without AI.',
  ],
  sprite: [
    'Mini Pixel Art',
    'Browser',
    'Describe a small object in English to draw a 16 × 16 pixel picture on this device.',
  ],
  comfyui: [
    'ComfyUI',
    'This computer',
    'Turn a description or reference photo into a new picture on your computer.',
  ],
  imagineart: ['ImagineArt', 'Official · Cloud', 'Make and edit images, animate a portrait, or upscale a video. Review the price before you run.'],
  fal: ['fal.ai', 'Your provider key', 'Describe a picture to make with FLUX.1 Schnell on fal.ai.'],
  replicate: ['Replicate', 'Your provider key', 'Describe a picture to make with FLUX.1 Schnell on Replicate.'],
}
const artwork = Object.fromEntries(
  Object.keys(models).map((id, i) => [
    id,
    landscape({ width: 480, height: 290, prompt: examples[i % 4], seed: 8 + i }),
  ]),
)
const detailed = { square: [768, 768], wide: [1008, 672], tall: [672, 1008] }
const preview = { square: [512, 512], wide: [512, 336], tall: [336, 512] }
const sizes = { square: [512, 512], wide: [768, 512], tall: [512, 768] }
let provider = 'browser',
  reference,
  readingFile = false,
  example = 0,
  history = [],
  busy = false
let workspace, sandbox, imaginePanel
const rawRunner = setupRunner((status) => {
  const select = $('#checkpoint')
  const previous = select.value
  const recommended = readyName(status)
  const available = status?.models ?? []
  select.replaceChildren(...available.map((m) => new Option(displayName(m), m)))
  if (available.includes(previous)) select.value = previous
  else if (recommended) select.value = recommended
  else if (available.length)
    select.insertBefore(new Option('Choose a model', '', true, true), select.firstChild)
  if (!available.length) select.add(new Option('Choose a model', ''))
  update()
  catalog()
  sandbox?.refresh()
  imaginePanel?.refresh()
  reconnectQueue()
  if (workspace && document.body.classList.contains('operator')) {
    if (['#agent', '#training', '#assets', '#editor'].includes(location.hash.split('/')[0])) {
      const button = document.querySelector('#console .oc-top button')
      if (button) button.textContent = status ? 'Connected' : 'Connect runner'
    } else navigate()
  }
})
const warning = $('#save-warning')
warning.querySelector('button').onclick = () => { warning.hidden = true }
const runner = createRecorder(rawRunner, renderPostcard, (message) => {
  warning.querySelector('span').textContent = message
  warning.hidden = false
})
// Keep the active tool and its draft mounted while setup is open. Direct
// bookmarks and links opened in another tab still use the setup routes.
document.querySelector('main').addEventListener('click', (event) => {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  const setup = event.target.closest('a[href="#setup"], a[href="#setup/manual"]')
  if (!setup || setup.target) return
  event.preventDefault()
  runner.open(setup.hash === '#setup/manual')
})
const sprite = () => provider === 'sprite'
const browser = () => provider === 'browser' || sprite()
let drawing
const comfy = () => provider === 'comfyui'
const cloud = () => !browser() && !comfy()
const managed = () => cloud() && runner.status?.hostedImages === 1
const hosted = hostedControls($('#playground'), runner, run, update)
const ratio = () => $('#input').elements.ratio.value
const isTurbo = () => comfy() && $('#checkpoint').value === 'Z-Image Turbo'
function params() {
  const body = { provider, prompt: $('#prompt').value.trim() }
  if (!cloud()) {
    const [width, height] = sprite() ? [16, 16] : sizes[ratio()]
    const factor = browser() && !sprite() ? 2 : 1
    Object.assign(body, {
      width: width * factor,
      height: height * factor,
      seed: Number($('#seed').value),
    })
  }
  if (provider === 'browser') Object.assign(body, postcard.layer)
  if (managed() && hosted.image) body.image = hosted.image
  if (sprite()) body.model = 'mini-pixel-art/l-p1'
  if (comfy()) {
    body.model = $('#checkpoint').value
    if (isTurbo()) {
      body.quality = $('#imageQuality').value
      const [w, h] = (body.quality === 'full' ? detailed : preview)[ratio()]
      body.width = w
      body.height = h
    }
    if (reference) Object.assign(body, { image: reference, strength: Number($('#strength').value) })
  }
  return body
}
let draftScope, draftEvents, captureInputs, restoring = false
const filePending = () => (comfy() && readingFile) || (managed() && hosted.blocked)
function snapshot() {
  return {
    provider, prompt: $('#prompt').value, seed: cloud() ? '42' : $('#seed').value, ratio: ratio(),
    model: comfy() ? $('#checkpoint').value : '', quality: $('#imageQuality').value,
    strength: $('#strength').value,
    image: (managed() ? hosted.image : comfy() ? reference : '') || '',
    ...(provider === 'browser' ? { photo: '', opacity: 40, ...postcard.layer } : {}),
  }
}
function restoreInputs(data) {
  checkDraft(data, provider, managed(), runner.status?.models || [])
  restoring = true
  try {
    $('#prompt').value = data.prompt
    $('#seed').value = data.seed
    $('#input').elements.ratio.value = data.ratio
    $('#imageQuality').value = data.quality
    $('#strength').value = $('output[for=strength]').value = data.strength
    if (provider === 'browser') postcard.restoreLayer(data)
    else if (comfy()) {
      $('#checkpoint').value = data.model
      $('#file').value = ''
      setReference(data.image || null)
    } else if (managed()) hosted.reset(data.image || undefined)
    else update()
  } finally {
    restoring = false
  }
}
function recordInputs() {
  if (restoring) return
  const scope = JSON.stringify([provider, managed(), comfy() && runner.status?.models])
  if (draftScope !== scope) {
    draftScope = scope
    draftEvents?.abort()
    draftEvents = new AbortController()
    captureInputs = inputProject({
      id: 'playground:' + provider, form: $('#input'), panel: $('#pg-fields'),
      read: snapshot, restore: restoreInputs, signal: draftEvents.signal, equal: sameDraft,
      withHistory: provider !== 'browser',
      ready() {
        if (filePending()) throw Error('Finish opening the reference or remove it first.')
        checkDraft(snapshot(), provider, managed(), runner.status?.models || [])
      },
    })
  } else if (!filePending() && (cloud() || ($('#seed').validity.valid && /^\d+$/.test($('#seed').value)))) captureInputs()
}
function ready() {
  const s = runner.status
  if (browser()) return true
  if (!s || s.installing) return false
  return comfy() ? s.comfy && !!$('#checkpoint').value : s.providers.includes(provider)
}
function runNotice(available) {
  if (sprite()) return 'The first drawing loads a 35.6 MB model. Your words stay on this device.'
  if (browser()) return ''
  if (runner.status?.installing) return 'A model is downloading. Open Choose model to check its progress.'
  if (comfy()) return available ? '' : 'Select Choose model to set up ComfyUI on your computer.'
  const service = models[provider][0]
  if (!available) return 'Select Choose model to connect your ' + service + ' key under Use my provider. Provider fees apply.'
  return (hosted.image ? 'Your description and image go to ' : 'Your description goes to ') +
    service + '. Provider fees apply.'
}
function update() {
  $('#pg-choose').hidden = !comfy() || !!$('#checkpoint').value
  $('#checkpoint').hidden = !runner.status?.models?.length
  $('#checkpoints label').hidden = $('#checkpoint').hidden
  $('#detailSize').hidden = !isTurbo()
  if (isTurbo()) {
    const format = (dimensions) => dimensions[ratio()].join(' × ')
    $('#imageQuality').options[0].textContent = 'Full detail · ' + format(detailed)
    $('#imageQuality').options[1].textContent = 'Quick preview · ' + format(preview)
  }
  hosted.select(managed() ? provider : null)
  const available = ready()
  const action = cloud() ? 'Run with provider key' : sprite() ? 'Draw pixel art' : comfy() ? 'Make image' : 'Make postcard'
  $('#run span').textContent = busy ? 'Running…' : available ? action : 'Choose model'
  $('#run').formNoValidate = !available
  $('#run').disabled = busy || postcard.pending || filePending()
  $('#pg-send').hidden = sprite() || postcard.guided
  $('#pg-send').disabled = busy || filePending()
  $('#pg-examples').inert = busy
  $('#description').hidden = postcard.guided
  if (cloud()) {
    $('#operation').textContent = hosted.image ? 'Image edit' : 'Text to image'
    $('#description').textContent = hosted.image
      ? 'Describe how ' + models[provider][0] + ' should change your picture.'
      : models[provider][2]
  }
  const notice = runNotice(available)
  $('#cost').hidden = !notice
  $('#cost').textContent = notice
  const body = params()
  $('#pg-send').textContent = body.photo || (cloud() && body.image)
    ? 'Compare just the description in Sandbox →'
    : 'Compare in Sandbox →'
  if (body.image) body.image = '<image data URL>'
  if (body.photo) body.photo = '<local photo data URL>'
  if (managed()) Object.assign(body, { action: 'submit', edit: !!body.image, confirmed: false })
  $('#requestLabel').textContent = browser() ? 'Browser parameters' : managed() ? 'POST /hosted-image' : 'POST /generate'
  $('#requestHelp').textContent = sprite()
    ? 'Mini Pixel Art L-P1 runs in this browser. The first use fetches the model and checks its integrity.'
    : browser()
      ? 'Drawn in this browser. Your photo and settings stay on this device.' +
        (body.photo ? ' The example leaves out your photo. Supply its data URL to reproduce the blend.' : '')
      : 'Send JSON to ' +
        (managed() ? generateUrl.replace('/generate', '/hosted-image') : generateUrl) +
        ' with Authorization: Bearer <pairing token>.' +
        (managed() ? ' Set confirmed to true only after reviewing charges.' : '') +
        (body.image ? ' Replace the image placeholder with a data URL.' : '')
  $('#request pre').textContent = JSON.stringify(body, null, 2)
  recordInputs()
}
function select(providerId) {
  if (provider !== providerId) drawing?.abort()
  if (providerId === 'sprite' && examples.includes($('#prompt').value)) $('#prompt').value = spritePrompts[0]
  if (providerId !== 'sprite' && spritePrompts.includes($('#prompt').value)) $('#prompt').value = examples[0]
  provider = providerId
  playground?.select(providerId)
  postcard.select(location.hash === '#playground/browser/first')
  const [name, source, description] = models[provider]
  $('#title').textContent = name
  $('#description').textContent = description
  $('#sectionLabel').textContent = source
  $('#operation').textContent =
    browser() && !sprite() ? 'Mountain postcard' : comfy() && reference ? 'Image to image' : 'Text to image'
  $('#promptHint').hidden = !browser() || sprite()
  $('#prompt').placeholder = sprite() ? spritePrompts[0] : examples[0]
  $('#output').classList.toggle('pixel-output', sprite())
  $('#seedRow').hidden = $('#seed').disabled = cloud()
  $('#ratios').hidden = cloud() || sprite()
  $('#checkpoints').hidden = $('#upload').hidden = !comfy()
  $('#error').hidden = true
  showResult(null)
  toggleRequest(false)
  update()
}
function showResult(item) {
  $('#playground').toggleAttribute('data-postcard-made', item?.body?.provider === 'browser')
  $('#pg-edit').hidden = $('#output').hidden = $('#download').hidden = !item
  $('#empty').hidden = !!item
  $('#empty').textContent = sprite() ? 'Try the apple example or describe another object.' :
    'Use the example or write your own description to make a picture.'
  $('#status').textContent = item ? item.info : 'Ready for input'
  if (item) {
    $('#output').alt = item.info?.startsWith('Example') ? 'Example landscape' : 'Current picture'
    $('#output').src = $('#download').href = item.image
    $('#download').download = 'openfal.' + item.image.split(';')[0].split('/')[1]
  } else {
    $('#output').removeAttribute('src')
    $('#download').removeAttribute('href')
  }
}
function toggleRequest(on) {
  $('#pg-preview').setAttribute('aria-pressed', String(!on))
  $('#pg-request').setAttribute('aria-pressed', String(on))
  $('#request').hidden = !on
  $('#stage').hidden = on
  $('#api').setAttribute('aria-pressed', on)
  $('#preview').setAttribute('aria-pressed', !on)
}
function setReference(image) {
  reference = image
  readingFile = false
  $('#reference').hidden = !image
  if (image) $('#thumb').src = image
  else {
    $('#file').value = ''
    $('#thumb').removeAttribute('src')
  }
  if (comfy()) $('#operation').textContent = image ? 'Image to image' : 'Text to image'
  update()
}
function restore(item) {
  const p = item.body
  if (p.provider === 'imagineart') return openImagine(p)
  location.hash = 'playground/' + p.provider
  select(p.provider)
  $('#prompt').value = p.prompt
  $('#seed').value = p.seed ?? 42
  $('#input').elements.ratio.value = item.ratio
  if (p.provider === 'comfyui' && p.model) $('#checkpoint').value = p.model
  $('#imageQuality').value = p.quality || 'draft'
  $('#strength').value = p.strength ?? 0.65
  $('output[for=strength]').value = $('#strength').value
  if (p.provider === 'browser') postcard.reopen(p)

  if (managed()) hosted.reset(p.image)
  else setReference(comfy() ? p.image : null)
  showResult(item)
}
function tile(label, title, content, action, cover) {
  const btn = document.createElement('button')
  const badge = document.createElement('small')
  const name = document.createElement('strong')
  const details = document.createElement('span')
  badge.textContent = label
  name.textContent = title
  details.textContent = content
  btn.append(cover, badge, name, details)
  btn.onclick = action
  return btn
}
function catalog() {
  const list = $('#catalog')
  list.replaceChildren()
  const query = $('#search').value.toLowerCase().trim()
  for (const [id, [name, source, description]] of Object.entries(models)) {
    if (
      ($('#source').value === 'local' && !['browser', 'sprite', 'comfyui'].includes(id)) ||
      ($('#source').value === 'cloud' && ['browser', 'sprite', 'comfyui'].includes(id))
    )
      continue
    const checkpoints = id === 'comfyui' ? runner.status?.models || [] : []
    if (![name, source, description, ...checkpoints].join(' ').toLowerCase().includes(query)) continue
    const cover = document.createElement('div')
    cover.className = 'art ' + id
    cover.style.backgroundImage = 'url("' + artwork[id] + '")'
    cover.style.backgroundSize = 'cover'
    cover.style.backgroundPosition = 'center'
    list.append(
      tile(
        source,
        name,
        description,
        () => {
          location.hash = id === 'imagineart' ? 'imagineart' : 'playground/' + id
        },
        cover,
      ),
    )
  }
  renderCatalog(query, true)
}
function historyList() {
  const list = $('#runs')
  list.replaceChildren()
  $('#clear').disabled = !history.length
  $('#count').textContent = history.length
  for (const item of history) {
    const img = document.createElement('img')
    img.src = item.image
    img.alt = ''
    list.append(tile(item.info, models[item.body.provider][0], item.body.prompt, () => restore(item), img))
  }
  if (!history.length) list.textContent = 'Make a picture in the playground to see it here.'
}
const savedRuns = mountHistory($('#history'), { models, restore })
const showPublic = publicRouter({}, runner)
let lastRoute, colabView
function openImagine(body) {
  const model = body.model?.replace(/^imagineart\//, '') || (body.image ? 'edit' : 'image')
  handOff('imagineart/' + encodeURIComponent(model), body)
}
async function showImagine(fragment) {
  const host = $('#imagineart')
  const [choice, query] = fragment.split('?')
  const draft = take(fragment) || {}
  const id = new URLSearchParams(query).get('id')
  if (id) draft.id = id
  try {
    if (!imaginePanel) {
      host.textContent = 'Opening ImagineArt…'
      const { mountImagineArt } = await import('./imagineart/index.js')
      if (location.hash.slice(1) !== fragment) return
      host.replaceChildren()
      imaginePanel ??= mountImagineArt(host, { runner, downloadUrl: $('#providerApp').href })
    }
    await imaginePanel.select(decodeURIComponent(choice.split('/')[1] || 'image'), draft)
  } catch (err) {
    if (location.hash.slice(1) !== fragment) return
    if (!imaginePanel) host.replaceChildren()
    const warning = document.createElement('p')
    warning.setAttribute('role', 'alert')
    warning.textContent = 'Could not open this model. ' + err.message + ' Check your connection and reload.'
    host.prepend(warning)
  }
}
function navigate() {
  if (location.hash === '#playground/imagineart') window.history.replaceState(null, '', '#imagineart')
  const [route, id, tab] = location.hash.slice(1).split('/')
  // Send old bookmarks straight to the corresponding interactive tool.
  const shortcuts = new Map([
    ['pricing', 'estimate'], ['infrastructure', 'serverless'],
    ['enterprise-hub', 'dashboard'], ['catalog-guide', 'release-notes'],
  ])
  if (shortcuts.has(route)) {
    window.history.replaceState(null, '', '#' + shortcuts.get(route))
    return navigate()
  }
  if (route === 'setup') runner.open(id === 'manual')
  else if (lastRoute === 'setup') $('body > dialog').close()
  const source = lastRoute
  if (source === 'playground' && route !== source) postcard.leave()
  if (source === 'workflows' && route !== source) openWorkflow()
  lastRoute = route
  const view = [
    'explore',
    'imagineart',
    'models',
    'colab',
    'history',
    'jobs',
    'detail',
    'sandbox',
    'playground',
    'workflows',
  ].includes(route)
    ? route
    : 'home'
  $('#models dialog[open]')?.close()
  savedRuns.show(view === 'history')
  priorRequests(view === 'jobs')
  const inConsole = workspace.show(route, id)
  const isPublic = showPublic(route, id)
  document.body.classList.toggle('home', !inConsole && !isPublic && view === 'home')
  if (isPublic) {
    document.querySelectorAll('nav details').forEach((m) => (m.open = false))
    window.scrollTo(0, 0)
    return
  }
  if (inConsole) {
    for (const s of document.querySelectorAll('main > section')) s.hidden = s.id !== 'console'
    document.querySelectorAll('nav details').forEach((m) => (m.open = false))
    window.scrollTo(0, 0)
    return
  }
  document.title = view.charAt(0).toUpperCase() + view.slice(1) + ' · OpenFal'
  if (view === 'workflows' && id) openWorkflow(id)
  if (view === 'imagineart') {
    document.title = 'ImagineArt · OpenFal'
    showImagine(location.hash.slice(1))
  }
  if (view === 'explore') browseCollections()
  if (view === 'models') directoryView(id)
  if (view === 'detail') detail(id, tab)
  if (view === 'colab') {
    const el = $('#colab')
    const job =
      source === 'sandbox'
        ? {
            prompt: $('#composer textarea').value,
            kind: $('#sb-mode').value.endsWith('video') ? 'video' : 'image',
            start: $('#sb-mode').value === 'image-to-video',
          }
        : source === 'playground'
          ? { prompt: $('#prompt').value, kind: 'image' }
          : undefined
    const handoff = el.job || job
    delete el.job
    colabView ??= import('./colab.js').then((m) => m.mountColab(el))
    colabView
      .then((receive) => {
        if (receive) {
          if (handoff) receive(handoff)
        } else colabView = undefined
      })
      .catch((e) => {
        el.textContent = e.message
        colabView = undefined
      })
  }
  if (view === 'sandbox') {
    sandbox.open($('#sandbox').handoff)
    delete $('#sandbox').handoff
  }
  for (const d of document.querySelectorAll('nav details')) d.open = false
  for (const section of document.querySelectorAll('main > section')) section.hidden = section.id !== view
  for (const a of document.querySelectorAll('nav a')) a.classList.toggle('selected', a.hash === '#' + view)
  if (view === 'playground') {
    if (Object.hasOwn(models, id) && provider !== id) select(id)
    postcard.select(id === 'browser' && tab === 'first')
    playground.guide(postcard.guided)
    update()
  }
  window.scrollTo(0, 0)
}
function error(message) {
  $('#error').hidden = false
  $('#error').textContent = message
}
async function run(e, recovery) {
  e.preventDefault()
  if (busy || postcard.pending || (comfy() && readingFile) || (managed() && !recovery && hosted.blocked)) return
  if (recovery && !managed()) return error('Reconnect the desktop app to check this request.')
  if (!ready()) return runner.open(cloud() && !runner.status?.installing)
  const body = recovery ? { provider, prompt: recovery.prompt || 'Recovered image' } : params()
  if (!body.prompt) return error('Describe the picture you want or choose Try an example.')
  const chosenRatio = ratio()
  const start = performance.now()
  busy = true
  postcard.cancelPreview()
  $('#pg-fields').inert = $('#reset').disabled = true
  const previous = !$('#download').hidden
  $('#download').hidden = $('#pg-edit').hidden = true
  $('#error').hidden = true
  playground.revealProgress()
  $('#status').textContent = 'Making your picture…'
  toggleRequest(false)
  update()
  try {
    let options
    if (sprite() || comfy()) {
      drawing = new AbortController()
      $('#stopDrawing').hidden = false
      options = {
        signal: drawing.signal,
        onProgress(percent, label) {
          $('#status').textContent = Number.isFinite(percent) ? label + ' · ' + percent + '%' : label
        },
      }
    }
    const cloudResult = managed()
      ? await hosted.run(body, recovery, message => { $('#status').textContent = message }) : null
    const image = cloudResult ? cloudResult.image : browser()
      ? await runner.render(body, options) : (await runner.generate(body, options?.signal)).image
    if (!/^data:image\/(png|webp|jpeg);base64,/.test(image))
      throw new Error('The returned file could not open as a picture. Check History before trying again.')
    const result = new window.Image()
    result.src = image
    await result.decode().catch(() => {
      throw new Error('The picture could not open. Check History before trying again.')
    })
    const item = {
      body,
      image,
      ratio: chosenRatio,
      info:
        'Completed · ' +
        result.width +
        ' × ' +
        result.height +
        ' · ' +
        ((performance.now() - start) / 1000).toFixed(2) +
        's' + (cloudResult?.units != null ? ' · ' + cloudResult.units + ' billable units' : '') +
        (cloudResult?.credits != null ? ' · ' + cloudResult.credits + ' credits' : ''),
    }
    history = [item, ...history].slice(0, 12)
    historyList()
    if (provider === body.provider) {
      showResult(item)
      if (postcard.guided) {
        postcard.step(true)
        if (!$('#playground').hidden) $('#download').focus({ preventScroll: true })
      }
      if (cloudResult?.storageWarning) error('Could not save to Assets. Download the picture before leaving.')
      if (body.quality === 'full' && (result.width < body.width || result.height < body.height)) {
        error('Your picture is a smaller preview. Update the local app and reopen it for full detail.')
      }
    }
  } catch (e) {
    if (provider !== body.provider) return
    if (previous && !$('#output').hidden) $('#download').hidden = $('#pg-edit').hidden = false
    if (e.name === 'AbortError') {
      $('#status').textContent = body.provider === 'comfyui' ? 'Stop requested on this computer. Check the local queue.' : 'Stopped'
      return
    }
    error(models[body.provider][0] + ' · ' + e.message)
    $('#status').textContent = (e.state || 'Run failed') + ($('#output').hidden ? '' : ' · previous result')
  } finally {
    $('#stopDrawing').hidden = true
    drawing = null
    busy = false
    $('#pg-fields').inert = false
    $('#reset').disabled = false
    update()
  }
}
$('#stopDrawing').onclick = () => drawing?.abort()
$('#input').onsubmit = run
$('#input').oninput = update
$('#strength').oninput = (e) => ($('output[for=strength]').value = e.target.value)
$('#random').onclick = () => {
  $('#seed').value = Math.floor(Math.random() * 2147483648)
  postcard.changed()
  update()
}
$('#surprise').onclick = () => {
  example = (example + 1) % examples.length
  $('#prompt').value = (sprite() ? spritePrompts : examples)[example]
  postcard.changed()
  update()
}
$('#file').onchange = (e) => {
  const file = e.target.files[0]
  if (!file) return
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024) {
    setReference(null)
    return error('Choose a PNG, JPG or WebP no larger than 8 MB.')
  }
  readingFile = true
  update()
  const reader = new FileReader()
  reader.onload = () => {
    if ($('#file').files[0] === file) setReference(reader.result)
  }
  reader.onerror = () => {
    setReference(null)
    error('The picture could not open. Choose another PNG, JPG or WebP.')
  }
  reader.readAsDataURL(file)
}
$('#remove').onclick = () => setReference(null)
$('#reset').onclick = () => {
  example = 0
  $('#seed').value = 42
  $('#imageQuality').value = 'full'
  $('#input').elements.ratio.value = 'wide'
  $('#prompt').value = sprite() ? spritePrompts[0] : examples[0]
  $('#strength').value = $('output[for=strength]').value = 0.65
  $('#error').hidden = true
  if (provider === 'browser') postcard.reset()
  hosted.reset()
  setReference(null)
}
$('#change').onclick = () => {
  $('#search').value = ''
  catalog()
  $('#quick-models').open = true
  location.hash = 'explore'
  requestAnimationFrame(() => $('#group').scrollIntoView({ block: 'start' }))
}
$('#search').oninput = catalog
$('#clear').onclick = () => {
  postcard.cancelPreview()
  history = []
  historyList()
  showResult(null)
}
$('#preview').onclick = () => toggleRequest(false)
$('#api').onclick = () => {
  toggleRequest(true)
  update()
}
$('#copy').onclick = (e) => copyText(e.currentTarget, $('#request pre').textContent)
window.addEventListener('load', () => window.scrollTo(0, 0))
window.onhashchange = navigate
document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !$('#playground').hidden && !$('body > dialog').open) {
    e.preventDefault()
    if (!$('#run').disabled) $('#input').requestSubmit($('#run'))
  }
})
$('kbd').textContent = navigator.platform.startsWith('Mac') ? '⌘ ↵' : 'Ctrl ↵'
$('#prompt').value = examples[0]
const postcard = postcardEditor({ examples, params, update, showResult, error, isBusy: () => busy })
const playground = mountPlayground($('#playground'), {
  choose: () => runner.open(),
  example: (value) => {
    $('#prompt').value = value
    postcard.changed()
    update()
  },
  samples: examples,
  spritePrompts,
  landscape,
  send() {
    if (sprite()) return
    $('#sandbox').handoff = {
      prompt: $('#prompt').value,
      category: comfy() && reference ? 'image-to-image' : 'text-to-image',
      images: comfy() && reference ? [reference] : [],
      id: comfy()
        ? 'comfyui:' + $('#checkpoint').value
        : provider === 'fal'
          ? 'fal-ai/flux/schnell'
          : provider,
      seed: Number($('#seed').value),
      ratio: { wide: '3:2', square: '1:1', tall: '2:3' }[ratio()],
    }
    location.hash = 'sandbox'
  },
})
const modules = init(runner, artwork.browser)
select('browser')
const firstScene = params()
const firstPicture = landscape(firstScene)
$('#first-preview').src = firstPicture
showResult({ image: firstPicture, info: 'Example · ' + firstScene.width + ' × ' + firstScene.height })
catalog()
historyList()
const openWorkflow = mountWorkflows($('#workflows'), { runner, modules })
const samples = examples
  .slice(1, 4)
  .map((prompt) => landscape({ ...params(), width: 540, height: 360, prompt }))
mountLanding({ samples, connect: () => runner.open() })
workspace = createConsole({
  runner,
  samples,
  prefill(body) {
    if (body.provider === 'imagineart') return openImagine(body)
    select(body.provider)
    $('#prompt').value = body.prompt || ''
    $('#seed').value = body.seed ?? 42
    if (body.provider === 'comfyui' && body.model) $('#checkpoint').value = body.model
    if (body.width && body.height)
      $('#input').elements.ratio.value =
        body.width === body.height ? 'square' : body.width > body.height ? 'wide' : 'tall'
    $('#imageQuality').value = body.quality || 'draft'
    $('#strength').value = body.strength ?? 0.65
    $('output[for=strength]').value = $('#strength').value
    if (body.provider === 'browser') {
      postcard.reopen(body)
      postcard.changed()
    }

    if (managed()) hosted.reset(body.image)
    else setReference(comfy() ? body.image : null)
    location.hash = 'playground/' + body.provider
  },
  recover(endpoint, id) {
    const form = $('#recover')
    form.elements[0].value = endpoint
    form.elements[1].value = id
    location.hash = 'jobs'
    form.requestSubmit()
  },
})
const comparisonSamples = Array.from({ length: 4 }, (_, i) =>
  landscape({ prompt: examples[0], width: 640, height: 360, seed: 42 + i }),
)
sandbox = mountSandbox($('#sandbox'), {
  runner,
  modules,
  defaults: examples[0],
  samples: comparisonSamples,
  remember(item) {
    history = [item, ...history].slice(0, 12)
    historyList()
  },
})
navigate()

if (!location.hash) {
  let firstVisit = true
  try {
    firstVisit = !sessionStorage.getItem('openfal:chosen')
  } catch {
    /* Private tabs */
  }
  if (firstVisit) {
    runner.open()
    try {
      sessionStorage.setItem('openfal:chosen', '1')
    } catch {
      /* Private tabs */
    }
  }
}
