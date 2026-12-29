import {
  Scene,
  PerspectiveCamera,
  WebGLRenderer,
  SphereGeometry,
  Mesh,
  MeshBasicMaterial,
  Texture,
  SRGBColorSpace,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { db, download, saveAsset } from './console/store.js'
import { editHistory } from './media/projects.js'
import { landscape } from './landscape.js'
import { handOff, readResult } from './media/bridge.js'
import { mediaRequest } from './media/provider.js'
import './worlds.css'

const presets = ['Ocean', 'Forest', 'Sunset', 'Night']
const initial = () => ({ yaw: 0, pitch: 0, fov: 72 })
const clamp = (n, min, max) => Math.max(min, Math.min(max, n))
const radians = Math.PI / 180
const wrap = (n) => ((((n + 540) % 360) + 360) % 360) - 180

// A lightweight animated title. The four spheres also open different panoramas.
function globe(canvas, kind) {
  const ctx = canvas.getContext('2d')
  canvas.width = canvas.height = 484
  ctx.translate(242, 242)
  ctx.scale(2, 2)
  const points = []
  for (let i = 0; i < 1200; i++) {
    const y = (i + 0.5) / 600 - 1
    const r = Math.sqrt(1 - y * y)
    points.push({ r, y, t: i * 2.399963 })
  }
  return (time) => {
    ctx.clearRect(-121, -121, 242, 242)
    if (kind === 2) {
      ctx.save()
      ctx.rotate(time * 0.26)
      for (let i = 0; i < 5; i++) {
        ctx.beginPath()
        ctx.ellipse(0, 0, 95, 28 + Math.sin(time + i) * 14, i * 0.52, 0, Math.PI * 2)
        ctx.strokeStyle = i % 2 ? '#54eaff61' : '#88cbff55'
        ctx.lineWidth = 18
        ctx.stroke()
      }
      ctx.restore()
      return
    }
    const size = kind === 0 ? 101 : 82
    const dot = (x, y, z, i) => {
      const a = 0.24 * Math.sin(time * 0.5 + kind)
      const px = x * size,
        py = (y * Math.cos(a) - z * Math.sin(a)) * size
      if (kind === 0) {
        const w = 7 + ((i * 17) % 10)
        ctx.fillStyle = ['#dedbd1', '#111', '#000', '#666', '#080808', '#f4f3ed'][i % 6]
        ctx.fillRect(px - w / 2, py - w / 2, w, w)
      } else {
        ctx.fillStyle = kind === 1 ? '#aa76eb' : '#b0ed00'
        ctx.fillRect(px, py, z > 0 ? 2 : 1.3, z > 0 ? 2 : 1.3)
      }
    }
    if (kind === 1) {
      for (let j = 0; j < 14; j++)
        for (let i = 0; i < 82; i++) {
          const lat = (i * Math.PI) / 82,
            lon = (j * Math.PI) / 7 + time * 0.23
          const r = Math.sin(lat)
          if (Math.abs(Math.cos(lat)) > 0.1) dot(Math.cos(lon) * r, Math.cos(lat), Math.sin(lon) * r, i)
        }
    } else
      for (let i = 0; i < points.length; i += kind === 0 ? 3 : 1) {
        const p = points[i],
          t = p.t + time * 0.22
        dot(p.r * Math.cos(t), p.y, p.r * Math.sin(t), i / 3)
      }
  }
}

function viewer(canvas, screen, { start, change, end }) {
  let renderer
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, preserveDrawingBuffer: true })
  if (gl) renderer = new WebGLRenderer({ canvas, context: gl, antialias: true, preserveDrawingBuffer: true })
  const flat = renderer ? null : canvas.getContext('2d')
  const camera = new PerspectiveCamera(72, 1, 0.1, 10)
  camera.position.z = camera.fov
  const controls = new OrbitControls(camera, canvas)
  controls.enablePan = false
  controls.minDistance = 30
  controls.maxDistance = 100
  controls.addEventListener('start', start)
  controls.addEventListener('change', () => change({
    yaw: -controls.getAzimuthalAngle() / radians,
    pitch: controls.getPolarAngle() / radians - 90,
    fov: controls.getDistance(),
  }))
  controls.addEventListener('end', end)
  const scene = new Scene()
  const shape = new SphereGeometry(4, 96, 64)
  shape.scale(-1, 1, 1)
  const texture = new Texture()
  texture.colorSpace = SRGBColorSpace
  const material = new MeshBasicMaterial({ map: texture })
  const sphere = new Mesh(shape, material)
  scene.add(sphere)
  let aspect
  return {
    set(image, savedAspect) {
      aspect = savedAspect
      texture.image = image
      texture.needsUpdate = true
    },
    orbit(elapsed) {
      controls.autoRotate = true
      controls.update(elapsed)
      controls.autoRotate = false
    },
    draw({ yaw, pitch, fov }) {
      if (!texture.image || !screen.clientWidth || !screen.clientHeight) return
      // Keep the saved composition when opening a desktop view on a phone or vice versa.
      const ratio = aspect || screen.clientWidth / screen.clientHeight
      const displayWidth = Math.min(screen.clientWidth, screen.clientHeight * ratio)
      const displayHeight = displayWidth / ratio
      canvas.style.width = displayWidth + 'px'
      canvas.style.height = displayHeight + 'px'
      const dpr = Math.min(devicePixelRatio, 2)
      const width = Math.max(1, Math.round(displayWidth * dpr)),
        height = Math.max(1, Math.round(displayHeight * dpr))
      // OrbitControls handles dragging, wheel and pinch. Use its distance as
      // the field of view and keep the camera at the centre of the panorama.
      controls.rotateSpeed = -fov / 360
      controls.minPolarAngle = fov / 2 * radians
      controls.maxPolarAngle = Math.PI - controls.minPolarAngle
      camera.position.setFromSphericalCoords(fov, (pitch + 90) * radians, -yaw * radians)
      camera.lookAt(controls.target)
      if (renderer) {
        if (canvas.width !== width || canvas.height !== height) renderer.setSize(width, height, false)
        camera.aspect = width / height
        camera.fov = fov
        camera.updateProjectionMatrix()
        sphere.position.copy(camera.position)
        renderer.render(scene, camera)
      } else {
        // Software fallback for browsers without a WebGL2 device.
        if (canvas.width !== width) canvas.width = width
        if (canvas.height !== height) canvas.height = height
        flat.clearRect(0, 0, width, height)
        const h = (height * 180) / fov,
          w = 2 * h,
          y = (height - h) / 2 + (pitch * h) / 180
        let x = (width - w) / 2 - (yaw * w) / 360
        while (x > 0) x -= w
        for (; x < width; x += w) flat.drawImage(texture.image, x, y, w, h)
      }
    },
    dispose() {
      controls.dispose()
      shape.dispose()
      material.dispose()
      texture.dispose()
      renderer?.dispose()
      renderer?.forceContextLoss()
    },
  }
}

const markup = `
<div class="wo-hero">
 <nav class="wo-nav" aria-label="Worlds navigation">
  <a href="#home" class="wo-logo"><img src="./logo-on-light.svg" alt="OpenFal home"></a>
  <button class="wo-menu" aria-expanded="false" aria-controls="wo-links">Menu</button>
  <div id="wo-links">
   <details name="wo-dropdown"><summary>Products</summary><div>
    <a href="#explore">Explore models</a><a href="#serverless">Serverless</a>
    <a href="#compute">Compute</a><a href="#workflows">Workflows</a>
   </div></details>
   <a href="https://github.com/imagine-art/OpenFal#quick-start">Docs</a>
   <a href="#tools">Tools</a><a href="#mesh">3D editor</a>
   <details name="wo-dropdown"><summary>Resources</summary><div>
    <a href="#connectors">MCP</a><a href="#templates">Workflow templates</a>
    <a href="#release-notes">Changelog</a><a href="https://github.com/imagine-art/OpenFal/issues">Support</a>
   </div></details>
  </div>
  <div class="wo-actions"><a href="#assets">Saved files</a><a href="#models/q=world">World models</a></div>
 </nav>
 <div class="wo-orbs">${presets.map((name, i) => `<button aria-label="Explore ${name}" title="Explore ${name}" data-scene="${i}"><canvas aria-hidden="true"></canvas></button>`).join('')}</div>
 <h1>Worlds</h1>
 <div class="wo-bottom"><p>Look around a panorama and save a view.</p><button data-enter>Open viewer ↘</button></div>
</div>
<div class="wo-studio" role="region" aria-label="Panorama editor">
 <div class="wo-bar"><h2 tabindex="-1">Panorama viewer</h2><button data-back>Back to Worlds ↑</button>
 <label class="wo-upload">Upload panorama<input aria-label="Upload panorama" type="file" accept="image/jpeg,image/png,image/webp"></label>
 <select aria-label="Panorama source">${presets.map((s, i) => `<option value="sample:${i}">Example · ${s}</option>`).join('')}<optgroup label="My images"></optgroup></select>
 <select aria-label="Saved views"><option value="">Saved views</option></select>
 </div>
 <details class="wo-create">
  <summary>Generate a panorama · paid provider key</summary>
  <p>Iris360 Fast uses your paid fal key. Only your description and any reference you select are sent. <a href="#setup/manual" data-setup>Set up a key</a></p>
  <label>Describe the scene<textarea rows="2" maxlength="2000">An empty hillside observatory overlooking a mountain valley at sunrise</textarea></label>
  <label><input type="checkbox" data-reference> Include my current panorama as a reference</label>
  <div><button data-create>Generate with Iris360 Fast</button><button data-stop hidden>Stop</button> <a href="#jobs" target="_blank" rel="noopener">Queue ↗</a></div>
  <p aria-live="polite"></p>
 </details>
 <div class="wo-screen">
  <canvas tabindex="0" aria-label="Panorama. Drag or use arrow keys to look around. Scroll or pinch to zoom."></canvas>
  <output aria-live="off"></output>
  <button data-full aria-label="Toggle fullscreen">⛶</button>
 </div>
 <div class="wo-controls">
  <button data-spin aria-pressed="false">Auto orbit</button>
  <button data-undo disabled>Undo</button>
  <button data-redo disabled>Redo</button>
  <button data-reset>Reset</button>
  <label>Zoom <input aria-label="Zoom" type="range" min="30" max="100" value="58"></label>
  <button data-save>Save view</button><button data-download>Download PNG ↓</button><button data-mesh>Use this view in 3D →</button>
 </div>
 <p role="status" data-message>Choose an image or drop a panorama here.</p>
 <footer><p>Drop a JPEG, PNG or WebP up to 32 MB here. A 360° picture twice as wide as it is tall works best. Keep the original in Assets to reopen a saved view.</p>
 <a href="#assets">See saved views in Assets ↗</a>
 <a href="#models/capability=Worlds">Explore world models ↗</a>
 <a href="#mesh">Make a relief from a photo ↗</a>
 <a href="#detail/fal-ai%2Fhyper3d%2Frodin%2Fv2.5">Open Rodin · provider key required ↗</a></footer>
</div>`

export function mountWorlds(host, route, savedView, runner) {
  host.innerHTML = markup
  const controller = new AbortController()
  const on = (el, name, fn, options = {}) =>
    el.addEventListener(name, fn, { ...options, signal: controller.signal })
  const find = (selector) => host.querySelector(selector)
  const nav = find('.wo-nav')
  const menu = find('.wo-menu')
  function closeMenu() {
    menu.setAttribute('aria-expanded', 'false')
    nav.querySelectorAll('details[open]').forEach((details) => { details.open = false })
  }
  on(menu, 'click', () => {
    if (menu.getAttribute('aria-expanded') === 'true') closeMenu()
    else menu.setAttribute('aria-expanded', 'true')
  })
  on(nav, 'keydown', (event) => {
    if (event.key !== 'Escape') return
    const dropdown = nav.querySelector('details[open]')
    if (dropdown) {
      dropdown.open = false
      dropdown.querySelector('summary').focus()
    } else if (menu.getAttribute('aria-expanded') === 'true') {
      closeMenu()
      menu.focus()
    }
  })
  on(document, 'click', (event) => {
    if (!nav.contains(event.target) || event.target.closest('a')) closeMenu()
  })
  on(document, 'focusin', (event) => {
    if (!nav.contains(event.target)) closeMenu()
    else {
      const dropdown = nav.querySelector('details[open]')
      if (dropdown && !dropdown.contains(event.target)) dropdown.open = false
    }
  })
  on(matchMedia('(max-width: 900px)'), 'change', closeMenu)
  const stage = find('.wo-studio'),
    screen = find('.wo-screen'),
    canvas = find('.wo-screen canvas')
  const sources = find('[aria-label="Panorama source"]'),
    views = find('[aria-label="Saved views"]')
  const status = find('[data-message]'),
    spin = find('[data-spin]'),
    zoom = find('[type=range]')
  const creator = find('.wo-create')
  const promptField = find('.wo-create textarea')
  const referenceField = find('[data-reference]')
  const generate = find('[data-create]')
  const stop = find('[data-stop]')
  const note = find('.wo-create [aria-live]')
  const art = [...host.querySelectorAll('.wo-orbs canvas')].map(globe)
  const toolbar = find('.wo-controls')
  const fullscreen = find('[data-full]')
  fullscreen.hidden = !screen.requestFullscreen || !document.fullscreenEnabled
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const view = viewer(canvas, screen, {
    start: () => rotate(false),
    change(next) {
      if (!source || changing) return
      pose = next
      draw()
    },
    end: changed,
  })
  let frame,
    previous = 0,
    heroTime = -100,
    turn = 0,
    orbit = false,
    pose = initial(),
    source = '',
    changing = false,
    editing,
    edits,
    dataURL,
    job,
    alive = true
  const say = (text) => {
    if (alive) status.textContent = text
  }
  function draw() {
    pose.yaw = wrap(pose.yaw)
    pose.fov = clamp(pose.fov, 30, 100)
    pose.pitch = clamp(pose.pitch, -90 + pose.fov / 2, 90 - pose.fov / 2)
    zoom.value = 130 - pose.fov
    find('output').textContent =
      `${Math.round(pose.yaw)}° yaw　${Math.round(pose.pitch)}° pitch　${Math.round(pose.fov)}° FOV`
    view.draw(pose)
  }
  function block(loading) {
    changing = loading
    toolbar.inert = screen.inert = loading || !source
    generate.disabled = loading || !!job
    referenceField.disabled = loading || !source || !!job
    screen.setAttribute('aria-busy', String(loading))
  }
  function changed() {
    if (!source || changing) return
    const last = edits.snapshot().value
    if (last.yaw === pose.yaw && last.pitch === pose.pitch && last.fov === pose.fov) return
    edits.commit({ ...pose })
    views.value = ''
  }
  function camera(saved) {
    editing?.abort()
    editing = new AbortController()
    edits = editHistory({
      toolbar, signal: editing.signal, initial: { ...pose }, saved,
      apply(next) {
        rotate(false, false)
        views.value = ''
        pose = { ...next }
        draw()
      },
    })
  }
  function rotate(value, commit = true) {
    if (orbit && !value && commit) changed()
    orbit = value
    spin.setAttribute('aria-pressed', String(value))
  }
  function loop(now) {
    if (!alive) return
    if (!host.hidden) {
      if ((!reduced || heroTime < 0) && now - heroTime > 45 && stage.getBoundingClientRect().top > 0) {
        art.forEach((fn) => fn(now / 1000))
        heroTime = now
      }
      if (orbit) view.orbit(Math.min(now - previous, 80) / 1000)
    }
    previous = now
    frame = requestAnimationFrame(loop)
  }
  const observer = new ResizeObserver(draw)
  observer.observe(screen)
  const refresh = async () => {
    // Retain only names and IDs. Original photos and rendered views can be large.
    const rows = []
    await db.assets.orderBy('at').reverse().each(({ id, name, data, world, deletedAt }) => {
      if (!deletedAt && /^data:image\/(jpeg|png|webp);base64,/.test(data)) rows.push({ id, name, version: world?.version })
    })
    if (!alive) return
    const group = sources.querySelector('optgroup')
    group.replaceChildren()
    const selected = views.value
    views.length = 1
    for (const row of rows) {
      if (row.version === 1) views.add(new Option(row.name, row.id))
      else group.append(new Option(row.name, row.id))
    }
    if (source) sources.value = source
    views.value = selected
  }
  async function load(id, viewId = '') {
    const ticket = ++turn
    rotate(false)
    block(true)
    say('Opening panorama…')
    try {
      const viewAsset = viewId ? await db.assets.get(viewId) : null
      const saved = viewAsset && !viewAsset.deletedAt ? viewAsset.world : undefined
      if (viewId && saved?.version !== 1) throw Error('That view is unavailable.')
      if (saved) id = saved.source
      if (typeof id !== 'string') throw Error('The original panorama is missing.')
      let data
      if (id.startsWith('sample:')) {
        const n = Number(id.slice(7))
        if (!presets[n]) throw Error('That example is unavailable.')
        data = landscape({ prompt: presets[n], seed: 34 + n, width: 1600, height: 800 })
      } else {
        const asset = await db.assets.get(id)
        data = asset && !asset.deletedAt ? asset.data : undefined
      }
      if (!/^data:image\/(jpeg|png|webp);base64,/.test(data))
        throw Error('The original panorama is missing.')
      const image = new Image()
      image.src = data
      await image.decode()
      if (!alive || ticket !== turn) return
      dataURL = data
      view.set(image, saved?.aspect)
      pose = { ...(saved?.pose || initial()) }
      source = id
      sources.value = id
      if (saved?.prompt != null) promptField.value = saved.prompt
      if (saved?.creatorOpen != null) creator.open = saved.creatorOpen
      referenceField.checked = !!saved?.reference
      camera(saved?.history)
      views.value = viewId
      draw()
      say((saved ? 'Opened saved view. ' : id.startsWith('sample:') ? 'Example panorama. ' : '') +
        'Drag to orbit or use the arrow keys. Scroll or pinch to zoom.')
    } catch (e) {
      if (alive && ticket === turn) {
        sources.value = source
        views.value = ''
        say(e.message + ' Choose a different picture to continue.')
      }
    } finally {
      if (alive && ticket === turn) block(false)
    }
  }
  async function readImage(file) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 32 * 1024 * 1024)
      throw Error('Choose a JPEG, PNG or WebP up to 32 MB.')
    const image = await createImageBitmap(file).catch(() => {
      throw Error('This picture could not be opened.')
    })
    const tooBig = image.width * image.height > 48000000
    image.close()
    if (tooBig) throw Error('Choose a panorama up to 48 megapixels.')
    return new Promise((ok, fail) => {
      const r = new FileReader()
      r.onload = () => ok(r.result)
      r.onerror = () => fail(r.error)
      r.readAsDataURL(file)
    })
  }
  async function upload(file) {
    if (!file) return
    const ticket = ++turn
    rotate(false)
    block(true)
    say('Opening photo…')
    try {
      const data = await readImage(file)
      if (!alive || ticket !== turn) return
      const id = await saveAsset(data, file.name, 'Panoramas')
      if (!alive || ticket !== turn) return
      await refresh()
      if (!alive || ticket !== turn) return
      views.value = ''
      await load(id)
    } catch (e) {
      if (alive && ticket === turn) say(e.message + ' Check the file and available browser storage.')
    } finally {
      if (alive && ticket === turn) block(false)
    }
  }
  const enter = () => {
    stage.scrollIntoView({ block: 'start', behavior: reduced ? 'instant' : 'smooth' })
    const target = screen.inert ? find('h2') : canvas
    target.focus({ preventScroll: true })
  }
  on(find('[data-enter]'), 'click', enter)
  on(find('[data-back]'), 'click', () => {
    rotate(false)
    host.scrollIntoView({ block: 'start', behavior: reduced ? 'instant' : 'smooth' })
    find('[data-enter]').focus({ preventScroll: true })
  })
  host.querySelectorAll('[data-scene]').forEach((b) =>
    on(b, 'click', () => {
      views.value = ''
      load('sample:' + b.dataset.scene)
      enter()
    }),
  )
  on(sources, 'change', () => {
    views.value = ''
    load(sources.value)
  })
  on(views, 'change', () => {
    if (views.value) load(null, views.value)
  })
  on(creator, 'input', () => { views.value = '' })
  on(find('[type=file]'), 'change', (e) => {
    upload(e.target.files[0])
    e.target.value = ''
  })
  on(host, 'dragover', (e) => e.preventDefault())
  on(host, 'drop', (e) => {
    e.preventDefault()
    enter()
    upload(e.dataTransfer.files[0])
  })
  on(canvas, 'keydown', (e) => {
    const movement = { ArrowRight: [5, 0], ArrowLeft: [-5, 0], ArrowUp: [0, 5], ArrowDown: [0, -5] }[e.key]
    if (!movement) return
    e.preventDefault()
    rotate(false)
    pose.yaw += movement[0]
    pose.pitch += movement[1]
    draw()
    changed()
  })
  on(spin, 'click', () => rotate(!orbit))
  on(zoom, 'change', changed)
  on(zoom, 'input', () => {
    rotate(false)
    pose.fov = 130 - Number(zoom.value)
    draw()
  })
  on(find('[data-reset]'), 'click', () => {
    rotate(false)
    pose = initial()
    draw()
    changed()
  })
  on(find('[data-full]'), 'click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await screen.requestFullscreen()
    } catch {
      say('Fullscreen unavailable in this browser.')
    }
  })
  on(find('[data-save]'), 'click', async () => {
    if (!source || changing) return
    const version = turn
    const button = find('[data-save]')
    button.disabled = true
    try {
      rotate(false)
      draw()
      changed()
      const snapshot = edits.snapshot()
      const name = [
        sources.selectedOptions[0]?.textContent || 'Panorama',
        Math.round(pose.yaw) + '°',
        Math.round(pose.pitch) + '°',
        Math.round(pose.fov) + '° field of view',
      ].join(' · ')
      const id = await saveAsset(canvas.toDataURL('image/png'), name, 'World views', {
        world: {
          version: 1, source, pose: { ...pose }, history: snapshot,
          aspect: canvas.width / canvas.height, creatorOpen: creator.open,
          prompt: promptField.value, reference: referenceField.checked,
        },
      })
      if (!alive || version !== turn) return
      await refresh()
      if (!alive || version !== turn) return
      if (!orbit && snapshot.value === edits.snapshot().value) views.value = id
      say('View saved in Assets → World views')
    } catch {
      say('Could not save this view. Download the picture and check browser storage.')
    } finally {
      button.disabled = false
    }
  })
  on(find('[data-download]'), 'click', () => {
    if (!source || changing) return
    rotate(false)
    draw()
    canvas.toBlob((blob) => {
      if (!alive) return
      if (blob) download(blob, 'world-view.png')
      else say('The picture could not be exported. Try a smaller window.')
    }, 'image/png')
  })
  function setup(event) {
    if (!runner?.open) return
    event.preventDefault()
    runner.open(true)
    const providers = document.getElementById('chooseProvider')
    if (providers) providers.open = true
  }
  on(find('[data-setup]'), 'click', setup)
  on(stop, 'click', () => {
    if (job) {
      note.textContent = 'Stopped waiting. Check Queue before trying again.'
      stop.disabled = true
      job.abort()
    }
  })
  on(generate, 'click', async (event) => {
    if (job || changing) return
    if (!runner?.status?.providers?.includes('fal')) {
      note.textContent = 'Connect your fal key, then choose Generate again.'
      setup(event)
      return
    }
    const prompt = promptField.value.trim()
    const reference = referenceField.checked
    if (!prompt) {
      note.textContent = 'Describe your panorama first.'
      return
    }
    if (reference && (!dataURL || dataURL.length > 13981016)) {
      note.textContent = 'Choose a panorama up to 10 MiB or omit the reference.'
      return
    }
    const version = turn
    const startPose = edits?.snapshot().value
    job = new AbortController()
    const { signal } = job
    generate.disabled = promptField.disabled = referenceField.disabled = true
    stop.hidden = stop.disabled = false
    const message = (label) => {
      if (alive && job?.signal === signal) note.textContent = label
    }
    message('')
    try {
      const data = await mediaRequest(runner, {
        endpoint: 'speridlabs/iris360-dev/fast', signal, status: message,
        input: { prompt, output_format: 'jpeg', ...(reference ? { image_urls: [dataURL] } : {}) },
      })
      if (signal.aborted) return
      if (!data) return message('No request sent.')
      const image = data.images?.[0]
      if (!image?.url) throw Error('No image was returned. Check Queue for details.')
      const blob = await readResult(image.url, signal)
      signal.throwIfAborted()
      message('Saving the panorama on this device…')
      const type = blob.type.startsWith('image/') ? blob.type.split(';')[0] : 'image/jpeg'
      const panorama = await readImage(new File([blob], 'panorama', { type }))
      signal.throwIfAborted()
      stop.hidden = true
      const name = 'Iris360 · ' + prompt.slice(0, 54)
      const id = await saveAsset(panorama, name, 'Panoramas')
      await refresh()
      if (signal.aborted) return
      // A paid result must be kept even if another image was opened while waiting.
      if (version === turn && !orbit && startPose === edits?.snapshot().value) await load(id)
      message('Saved in Assets → Panoramas. Choose “' + name + '” under My images to reopen it.')
    } catch (error) {
      if (!signal.aborted) message(error.message + (stop.hidden ? ' Retrieve the picture from Queue.' : ''))
    } finally {
      job = null
      promptField.disabled = false
      generate.disabled = changing
      referenceField.disabled = changing || !source
      stop.hidden = true
    }
  })
  on(find('[data-mesh]'), 'click', () => {
    if (!source) return say('Open a picture first.')
    rotate(false)
    draw()
    canvas.toBlob((blob) => {
      if (!alive) return
      if (!blob || blob.size > 10 * 1024 * 1024) return say('Try a smaller window for the 3D view.')
      handOff('mesh', { blob })
    }, 'image/jpeg', 0.95)
  })
  frame = requestAnimationFrame(loop)
  block(true)
  if (!savedView) load('sample:0')
  const first = turn
  refresh().then(() => {
    if (savedView && alive && first === turn) {
      load(null, savedView)
      enter()
    }
  }).catch(() => {
    if (alive && first === turn) {
      if (savedView) load('sample:0')
      say('Could not read saved views. Allow browser storage to reopen a panorama.')
    }
  })
  return () => {
    alive = false
    editing?.abort()
    job?.abort()
    controller.abort()
    cancelAnimationFrame(frame)
    observer.disconnect()
    view.dispose()
    host.replaceChildren()
  }
}
