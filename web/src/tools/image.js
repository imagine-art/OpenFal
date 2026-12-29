import { editSession } from './edit-session.js'
import { framing, encoded, fileInfo } from './framing.js'
import { layout, fillOutside } from './fill.js'
import { processImage } from '../console/edit.js'
import { saveAsset } from '../console/store.js'
import { fileData } from '../console/file-data.js'
import { readyName } from '../model-choice.js'
import { projectPicker } from '../media/projects.js'
import { imageHistory, imageShortcuts } from './image-history.js'

export const imageTool = { contract: 1, version: '1.0.0', mount }
const pictureData = /^data:image\/(?:png|jpeg|webp);base64,./
const sizeHint = 'Choose 16 to 8192 whole pixels per side and up to 20 megapixels in total.'
const validSize = (w, h) => Number.isInteger(w) && Number.isInteger(h) &&
  w >= 16 && w <= 8192 && h >= 16 && h <= 8192 && w * h <= 20000000

export async function transform(src, op, options) {
  const image = new Image()
  image.src = src
  await image.decode().catch(() => {
    throw Error('This picture could not be opened. Try another PNG, JPEG or WebP.')
  })
  options.signal?.throwIfAborted()
  if (options.cancelled?.()) throw Error('Processing stopped.')
  const iw = image.naturalWidth,
    ih = image.naturalHeight
  if (!iw || !ih || iw * ih > 24000000) throw Error('Choose an image under 24 megapixels.')
  if (op === 'background-remover' && options.subject === 'auto') {
    return (await import('./subject.js')).subject(image, options)
  }
  if (op === 'image-upscaler' && options.factor === 'AI 3×') {
    return (await import('./super-resolution.js')).enhance(image, options)
  }
  if (op === 'image-upscaler' && options.factor === 'GPU 2×') {
    if (!options.runner?.status?.comfy) {
      options.runner?.open?.()
      throw Error('Connect your computer and start ComfyUI, or choose a browser resize.')
    }
    if (iw * ih > 2500000 || Math.max(iw, ih) > 4096)
      throw Error('Use an image up to 2.5 MP and 4096 pixels per side.')
    let data = src
    if (!src.startsWith('data:')) {
      const canvas = document.createElement('canvas')
      canvas.width = iw
      canvas.height = ih
      canvas.getContext('2d').drawImage(image, 0, 0)
      data = canvas.toDataURL('image/png')
    }
    if (!pictureData.test(data) || fileInfo(data).bytes > 8 * 1024 * 1024)
      throw Error('Choose a PNG, JPEG or WebP up to 8 MB for local enlargement, or use Browser resize.')
    const { signal, runner } = options
    options.status?.('Checking for Real-ESRGAN on your computer…')
    const info = await runner.setupUpscaler('inspect', signal)
    signal?.throwIfAborted()
    if (!info.ready) {
      if (info.bytes !== 67061725) throw Error('Update the local app, then try again.')
      if (!confirm('Download and verify Real-ESRGAN (67 MB) on this computer before upscaling?'))
        throw Error('Download skipped. Choose a browser option or press Apply to try again.')
      options.status?.('Downloading and checking Real-ESRGAN…')
      await runner.setupUpscaler('install', signal)
    }
    signal?.throwIfAborted()
    options.status?.('Enhancing on this computer…')
    const result = (await runner.upscale(data, signal))?.image
    signal?.throwIfAborted()
    if (!pictureData.test(result)) throw Error('Your computer did not return a picture. Check the local queue and try again.')
    // Most upscalers return RGB. Restore the source opacity at the new size.
    const output = new Image()
    output.src = result
    await output.decode().catch(() => {
      throw Error('The enlarged picture could not be opened. Try again or choose Browser resize.')
    })
    signal?.throwIfAborted()
    if (output.naturalWidth !== iw * 2 || output.naturalHeight !== ih * 2)
      throw Error('Your computer returned an unexpected size. Check Real-ESRGAN or choose Browser resize.')
    if (data.startsWith('data:image/jpeg;')) return result
    const canvas = document.createElement('canvas')
    canvas.width = output.naturalWidth
    canvas.height = output.naturalHeight
    const ctx = canvas.getContext('2d')
    ctx.drawImage(output, 0, 0)
    ctx.globalCompositeOperation = 'destination-in'
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/png')
  }
  if (op === 'background-remover' || op === 'image-upscaler') {
    const scale = op === 'image-upscaler' ? Number(options.factor) : 1
    const width = Math.round(iw * scale)
    if (!Number.isInteger(scale) || scale < 1 || Math.max(width, ih * scale) > 8192 || width * ih * scale > 20000000)
      throw Error('Use a smaller photo or scale. The result can be up to 20 megapixels and 8192 pixels per side.')
    return processImage(src, { width, contrast: 100, cutout: op === 'background-remover', signal: options.signal })
  }
  const w = Number(options.width),
    h = Number(options.height)
  if (!validSize(w, h)) throw Error(sizeHint)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  const cover = Math.max(w / iw, h / ih)
  const extend = op === 'image-extender'
  if (extend && ['Blur', 'Generate'].includes(options.fill)) {
    ctx.filter = 'blur(30px)'
    const scale = cover * 1.3 + 60 / Math.min(iw, ih)
    ctx.drawImage(image, (w - scale * iw) / 2, (h - scale * ih) / 2, scale * iw, scale * ih)
    ctx.filter = 'none'
  } else if (extend && options.fill === 'Color') {
    ctx.fillStyle = options.color
    ctx.fillRect(0, 0, w, h)
  }
  const rect = layout(w, h, iw, ih, options.x, options.y, extend, options.zoom)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, ...rect)
  if (extend && options.fill === 'Generate') await fillOutside(canvas, rect, options)
  return encoded(canvas, options)
}
function mount(host, tool, runner, signal) {
  const op = tool.slug
  const trial = op === 'image-upscaler' ? 'Resize sample 2×' : 'Try the sample'
  const size = op === 'image-extender' || op === 'resize-image'
  const intro = op === 'background-remover'
    ? 'Try the sample with a 4.6 MB download. Your photo stays in this browser.'
    : 'Use the sample or choose an image. Processing stays in your browser.'
  host.innerHTML = `<div class="ft-work">
    <div class="ft-photo"><img src="./studio-art/headshot.jpg" alt="Original"><img hidden alt="Processed"><span>Original</span><span hidden class="ft-right">Upscaled</span><i hidden aria-hidden="true">◂　▸</i>
    <input hidden type="range" min="0" max="100" value="50" aria-label="Compare with original"><button hidden type="button" class="ft-pause">Pause demo</button></div>
    <form>
      <input hidden type="file" accept="image/png,image/webp,image/jpeg" aria-label="Upload image">
      <button type="button" class="ft-pick"><b>↑</b><strong>${op === 'image-upscaler' ? 'Drop an image to upscale it' : 'Drop an image or click to browse'}</strong><small>Or click to browse · JPEG · PNG · WebP</small><small style="overflow-wrap:anywhere;max-width:100%">Up to 30 MB and 24 megapixels</small></button>
      <div class="ft-settings" hidden>
      ${
        size
          ? `<label>Preset<select name="preset"><option>1080×1080</option><option>1080×1350</option><option>1920×1080</option><option>1080×1920</option><option value="1280×720">Video thumbnail · 1280×720</option><option value="1500×500">Wide header · 1500×500</option><option value="1000×1500">Pin · 1000×1500</option><option value="1200×630">Link preview · 1200×630</option><option>Custom</option></select></label>
      <label>Width<input type="number" min="16" max="8192" name="width" required value="1080"></label>
      <label>Height<input type="number" min="16" max="8192" name="height" required value="1080"></label>
      <label>Horizontal position<input name="x" type="range" value="50"></label><label>Vertical position<input name="y" type="range" value="50"></label>`
          : ''
      }
      ${op === 'resize-image' ? '<label>Zoom<input type="range" min="100" max="400" name="zoom" value="100"></label>' : ''}
      ${size ? '<label>File type<select name="format"><option value="png">PNG</option><option value="jpeg">JPEG</option><option value="webp">WebP</option></select></label><label hidden>Quality<input type="range" name="quality" min="1" max="100" value="92"></label><span class="ft-readout"></span>' : ''}
      ${op === 'background-remover' ? '<label>Subject<select name="subject"><option value="auto">People &amp; objects · 4.6 MB</option><option value="portrait">Portrait · MediaPipe</option></select></label><label>Edge trim<input type="range" name="trim" min="-40" max="40" value="0"></label>' : ''}
      ${op === 'image-extender' ? '<label>Fill<select name="fill"><option>Blur</option><option>Color</option><option>Transparent</option><option value="Generate">Generate on my computer</option></select></label><label hidden>Background<input name="color" type="color" value="#155aed"></label><label hidden class="ft-expansion">Describe the new surroundings<input type="text" name="prompt" maxlength="2000" placeholder="Distant hills in hazy afternoon light"></label>' : ''}
      ${op === 'image-upscaler' ? '<label>Scale and engine<select name="factor"><option value="2">2× · Browser resize</option><option value="AI 3×">3× · Browser AI</option><option value="GPU 2×">2× · Real-ESRGAN on local GPU</option><option value="3">3× · Browser resize</option><option value="4">4× · Browser resize</option></select></label>' : ''}
      </div>
      <div class="ft-options"><button class="ft-go">${trial}</button><button type="button" class="ft-adjust">Adjust</button><button type="reset" hidden>Reset</button>
      <button type="button" data-undo hidden>Undo</button><button type="button" data-redo hidden>Redo</button>
      <button type="button" data-projects aria-expanded="false">Projects</button>
      <button type="button" class="ft-stop" data-stop hidden>Cancel</button>
      <a download="openfal.png" class="button" hidden>Download PNG</a><button class="ft-save" hidden type="button">Save to Assets</button><button class="ft-layers" hidden type="button">Edit with layers</button><button type="button" class="ft-again" hidden>Back to editing</button></div>
      <small class="ft-requirements" hidden></small>
      <p role="status">${intro}</p>
    </form>
    <section class="ft-projects" aria-label="Picture projects" hidden>
      <p>Save your source photos, recent changes and preview in this browser.</p>
    </section></div>`
  const $ = (s) => host.querySelector(s)
  const form = $('form'),
    file = $('input[type=file]'),
    pick = $('.ft-pick'),
    note = $('[role=status]'),
    [before, after] = host.querySelectorAll('.ft-photo img'),
    photo = $('.ft-photo'),
    handle = $('.ft-photo i'),
    right = $('.ft-right'),
    wipe = $('.ft-photo input'),
    save = $('.ft-save'),
    layers = $('.ft-layers'),
    download = $('a[download]'),
    settings = $('.ft-settings'),
    adjust = $('.ft-adjust'),
    reset = $('button[type=reset]'),
    play = $('.ft-pause'),
    label = $('.ft-photo span')
  const again = $('.ft-again'),
    go = $('.ft-go'),
    stop = $('[data-stop]'),
    projects = $('.ft-projects'),
    toggle = $('[data-projects]'),
    undo = $('[data-undo]'),
    redo = $('[data-redo]'),
    requirements = $('.ft-requirements')
  const sample = before.src
  const previousSample = new URL('./portrait.jpg', document.baseURI).href
  const bundled = (src) => src === sample || src === previousSample
  const sourceInfo = pick.lastElementChild
  const limits = sourceInfo.textContent
  const fields = () => Object.fromEntries([...settings.querySelectorAll('[name]')].map((el) => [el.name, el.value]))
  const defaults = { source: sample, fields: fields(), editing: false }
  let edits = imageHistory(defaults), source = sample, version = 0, processing, projectBusy = false
  const frame = op === 'resize-image' ? framing(photo, form.elements, signal, (finished) => {
    if (finished) return edits.commit()
    change(frame)
  }) : null

  function historyControls() {
    session.refresh()
    const { name, example } = edits.state
    label.textContent = bundled(source) || example ? 'Example' : 'Original'
    sourceInfo.textContent = name ? label.textContent + ' · ' + name : limits
    undo.hidden = redo.hidden = settings.hidden && !edits.canUndo && !edits.canRedo
    undo.disabled = !edits.canUndo
    redo.disabled = !edits.canRedo
  }
  function change(field, patch = {}) {
    session.changed()
    edits.change({
      ...edits.state, source, fields: fields(), editing: !settings.hidden, result: undefined, ...patch,
    }, field)
    historyControls()
  }
  function step(direction) {
    if (projectBusy || (direction === 'undo' ? !edits.canUndo : !edits.canRedo)) return
    session.changed()
    edits[direction]()
    restore()
  }
  undo.onclick = () => step('undo')
  redo.onclick = () => step('redo')

  function reveal(visible) {
    projects.hidden = !visible
    toggle.setAttribute('aria-expanded', String(visible))
  }
  toggle.onclick = () => {
    reveal(projects.hidden)
    if (!projects.hidden) projects.querySelector('input').focus()
  }
  const status = (message) => { note.textContent = message }
  async function action(task) {
    if (projectBusy || signal.aborted) return
    if (processing) {
      note.textContent = 'Finish or cancel the current action first.'
      return
    }
    projectBusy = form.inert = projects.inert = photo.inert = true
    try {
      await task(signal)
    } catch (error) {
      if (!signal.aborted) note.textContent = error.message
    } finally {
      projectBusy = form.inert = projects.inert = photo.inert = false
    }
  }
  const snapshot = () => {
    if (settings.hidden && !edits.canUndo && !edits.canRedo)
      throw Error('Choose a photo or adjust the example before saving a project.')
    return edits.snapshot()
  }
  function validateFrame({ source, result, fields }) {
    if ((!bundled(source) && !pictureData.test(source)) || !fields || typeof fields !== 'object' ||
        (result != null && !pictureData.test(result)))
      throw Error('This saved picture is incomplete. Open another saved copy or choose the original photo.')
  }
  function openSnapshot(data) {
    // Check the whole undo and redo chain before replacing the current edit.
    if (data.states) {
      edits = imageHistory(defaults, data, validateFrame)
    } else {
      // Earlier quick saves held a single flat frame without command history.
      const { source, output: result, editing, position, ...fields } = data
      const state = { source, result, editing, position, fields }
      validateFrame(state)
      edits = imageHistory(state)
    }
    restore()
  }
  const resetName = projectPicker({
    root: projects, tool: op, status, action, snapshot,
    restore(data) {
      openSnapshot(data)
      session.changed()
    },
  })
  const session = editSession({
    key: op, host: form, action, read: snapshot, notice: status,
    editing: () => !settings.hidden,
    restore(data) {
      openSnapshot(data)
      resetName()
    },
  })
  imageShortcuts(signal, undo.onclick, redo.onclick, () => {
    if (projectBusy) return
    reveal(true)
    const name = projects.querySelector('input')
    if (name.value.trim()) projects.querySelector('[data-save]').click()
    else name.focus()
  }, host)

  function positionControls() {
    if (!size || !before.naturalWidth || before.src !== source) return
    const { width, height, x, y, zoom } = form.elements
    if (!validSize(width.valueAsNumber, height.valueAsNumber)) {
      x.disabled = y.disabled = true
      x.title = y.title = 'Choose a valid frame size first.'
      return
    }
    const [, , w, h] = layout(width.valueAsNumber, height.valueAsNumber, before.naturalWidth,
      before.naturalHeight, x.value, y.value, op === 'image-extender', zoom?.value)
    x.disabled = w === width.valueAsNumber
    y.disabled = h === height.valueAsNumber
    x.title = x.disabled ? 'The photo already fits across the frame.' : ''
    y.title = y.disabled ? 'The photo already fits the frame height.' : ''
  }
  before.onload = positionControls
  function displayFrame() {
    if (!size || settings.hidden) return
    const { width, height, quality, format, zoom } = form.elements
    const readout = $('span.ft-readout')
    positionControls()
    quality.parentElement.hidden = format.value === 'png'
    if (!validSize(width.valueAsNumber, height.valueAsNumber)) {
      readout.textContent = sizeHint
      frame?.hide()
      return
    }
    readout.textContent =
      width.value +
      ' × ' +
      height.value +
      ' px' +
      (zoom ? ' · ' + zoom.value + '% zoom' : '') +
      (format.value === 'png' ? '' : ' · Quality ' + quality.value)
    const ticket = version
    frame?.show(source).catch(() => {
      if (ticket === version) note.textContent = 'Choose an image the browser can open.'
    })
  }
  function describe() {
    const { subject, trim, fill, color, prompt, factor, quality, format } = form.elements
    if (trim) trim.disabled = subject.value !== 'auto'
    if (fill) {
      color.parentElement.hidden = fill.value !== 'Color'
      prompt.parentElement.hidden = fill.value !== 'Generate'
    }
    if (quality) quality.parentElement.hidden = format.value === 'png'
    const generate = fill?.value === 'Generate'
    const gpu = factor?.value === 'GPU 2×'
    const setup = (generate && !readyName(runner?.status)) || (gpu && !runner?.status?.comfy)
    go.textContent = settings.hidden ? trial : setup ? 'Set up my computer' : 'Apply'
    go.formNoValidate = setup
    if (!settings.hidden && !note.textContent)
      status(setup ? 'Set up your computer to use this option.' : 'Press Apply to preview.')
    const transparency = fill?.value === 'Transparent' || (!fill && format?.value === 'jpeg')
    requirements.hidden = settings.hidden || !(subject || generate || factor || transparency)
    requirements.textContent = subject
      ? subject.value === 'auto'
        ? 'Downloads the 4.6 MB subject finder on first use. Your photo stays in this browser.'
        : 'Downloads the portrait model from Google. Your photo stays in this browser. Choose People & objects to adjust the edge.'
      : generate
        ? 'Needs Z-Image Turbo on your computer. Use a frame between 1:2 and 2:1. Applying sends a reduced photo and description to that computer, which may keep them.'
        : gpu
          ? 'Needs Real-ESRGAN (67 MB) on your connected computer. It receives your photo and may keep it. Use up to 8 MB, 2.5 megapixels and 4096 pixels per side.'
          : factor?.value === 'AI 3×'
            ? 'Loads the browser model from this site. Use up to 2.2 megapixels and 2730 pixels per side.'
            : factor
              ? 'Browser resize works without a model. Keep the result within 20 megapixels and 8192 pixels per side.'
              : format?.value === 'jpeg'
                ? 'JPEG turns transparent areas white. Choose PNG or WebP to keep transparency.'
                : 'The checkerboard marks clear margins. It stays out of the saved picture.'
    return setup
  }
  function controls(enabled) {
    settings.hidden = reset.hidden = !enabled
    adjust.hidden = enabled
    describe()
    historyControls()
  }
  document.querySelector('body > dialog')?.addEventListener('close', describe, { signal })
  function animate(running) {
    photo.classList.toggle('ft-animating', running)
    play.textContent = running ? 'Pause demo' : 'Play demo'
  }
  play.onclick = () => animate(!photo.classList.contains('ft-animating'))
  function clear() {
    processing?.abort()
    processing = null
    frame?.hide()
    again.hidden = play.hidden = stop.hidden = true
    animate(false)
    version++
    go.disabled = false
    after.hidden = save.hidden = layers.hidden = download.hidden = wipe.hidden = right.hidden = handle.hidden = true
    photo.classList.remove('ft-sample')
    if (before.src !== source) before.src = source
    download.removeAttribute('href')
    after.removeAttribute('src')
    note.textContent = ''
  }
  function restore() {
    const state = edits.state
    source = state.source
    clear()
    for (const [name, fallback] of Object.entries(defaults.fields))
      form.elements.namedItem(name).value = state.fields[name] ?? fallback
    const editing = state.editing || source !== sample || !!state.result
    controls(editing)
    if (state.result) showResult(state.result, state.position)
    else if (editing) displayFrame()
    else {
      note.textContent = intro
      preview()
    }
  }
  signal.addEventListener('abort', () => {
    version++
    processing?.abort()
  }, { once: true })
  again.onclick = adjust.onclick = () => {
    clear()
    controls(true)
    displayFrame()
    change()
    settings.querySelector('input,select')?.focus()
  }
  function begin(local = false) {
    clear()
    processing = new AbortController()
    go.disabled = true
    stop.hidden = false
    stop.onclick = () => {
      restore()
      note.textContent = local
        ? 'Stop requested. Check the local queue before starting again.'
        : 'Stopped. Your previous picture and settings are unchanged.'
    }
    return version
  }
  // Start the same cancellable operation before a gallery fetch or a file
  // read. An older example must never replace a later upload or reset.
  async function upload(input) {
    if (!input || projectBusy || signal.aborted) return
    const example = typeof input === 'string'
    const ticket = begin()
    note.textContent = example ? 'Opening the example…' : 'Checking your picture…'
    try {
      let f = input
      if (example) {
        const response = await fetch(input, { signal: processing.signal })
        if (!response.ok) throw Error('Picture unavailable.')
        const blob = await response.blob()
        if (ticket !== version) return
        f = new File([blob], input.split('/').pop(), { type: blob.type })
      }
      if (f.size > 30000000) throw Error('Choose a PNG, JPEG or WebP up to 30 MB.')
      const data = await fileData(f, 30)
      if (ticket !== version) return
      const image = new Image()
      image.src = data
      await image.decode().catch(() => {
        throw Error('This picture could not be opened. Try another PNG, JPEG or WebP.')
      })
      if (ticket !== version) return
      source = data
      clear()
      controls(true)
      resetName()
      change(undefined, { name: f.name, example })
      displayFrame()
      note.textContent = f.name + ' · ' + image.width + ' × ' + image.height
    } catch (e) {
      if (ticket !== version) return
      restore()
      note.textContent = example ? 'This example is unavailable. Choose a picture from your device.' : e.message
    }
  }
  file.onchange = () => {
    upload(file.files[0])
    file.value = ''
  }
  pick.onclick = () => file.click()
  pick.ondragover = (e) => {
    e.preventDefault()
    pick.classList.add('over')
  }
  pick.ondragleave = () => pick.classList.remove('over')
  pick.ondrop = (e) => {
    e.preventDefault()
    pick.ondragleave()
    if (e.dataTransfer.files.length !== 1) return status('Drop one PNG, JPEG or WebP at a time.')
    upload(e.dataTransfer.files[0])
  }
  form.onreset = (event) => {
    event.preventDefault()
    session.changed()
    edits.change({ ...defaults })
    restore()
  }
  form.oninput = (e) => {
    if (!settings.contains(e.target)) return
    clear()
    // A guide preset can open the editor and apply its settings in one step.
    if (settings.hidden) controls(true)
    else describe()
    if (size) {
      const { preset, width, height } = form.elements
      if (['width', 'height'].includes(e.target.name)) preset.value = 'Custom'
      if (e.target === preset && preset.value !== 'Custom')
        [width.value, height.value] = preset.value.split('×')
      displayFrame()
    }
    change(e.target)
  }
  form.onchange = () => edits.commit()
  wipe.oninput = () => {
    animate(false)
    after.style.clipPath = 'inset(0 0 0 ' + wipe.value + '%)'
    handle.style.left = wipe.value + '%'
    wipe.setAttribute('aria-valuetext', wipe.value + '% original')
    if (!download.hidden) {
      if (String(edits.state.position) !== wipe.value) session.changed()
      edits.state.position = wipe.value
    }
  }
  function compare(result, text, position = 50) {
    after.src = result
    right.textContent = text
    right.hidden = handle.hidden = wipe.hidden = after.hidden = false
    wipe.value = position
    wipe.oninput()
  }
  function showResult(out, position) {
    const { ext, bytes } = fileInfo(out)
    positionControls()
    download.download = 'openfal.' + ext
    download.textContent = 'Download ' + ext.toUpperCase()
    if (size)
      $('.ft-readout').textContent =
        form.elements.width.value +
        ' × ' +
        form.elements.height.value +
        ' px · ' +
        bytes.toLocaleString('en-US') +
        ' bytes'
    again.hidden = false
    download.href = out
    save.hidden = layers.hidden = download.hidden = false
    compare(out, op === 'image-upscaler' ? 'Upscaled' : 'Edited', position)
    note.textContent = 'Ready. Move the slider to compare.'
  }
  // A single local ONNX tile shows a real comparison without submitting a job.
  // Keep the full bundled portrait as the source for Apply.
  async function preview() {
    label.textContent = 'Example'
    if (navigator.connection?.saveData) return
    const ticket = version
    const cancelled = () => version !== ticket || !host.isConnected
    try {
      await before.decode()
      if (cancelled()) return
      if (op === 'background-remover') {
        compare('./example-cuts/headshot.png', 'Cutout')
        photo.classList.add('ft-sample')
        play.hidden = false
        animate(!matchMedia('(prefers-reduced-motion: reduce)').matches)
        return
      }
      if (size) {
        const result = await transform(source, op, { width: 720, height: 720, x: 50, y: 50, fill: 'Blur' })
        if (cancelled()) return
        compare(result, op === 'resize-image' ? 'Square crop' : 'Expanded', op === 'resize-image' ? 0 : 50)
        return
      }
      const canvas = document.createElement('canvas')
      canvas.width = 160
      canvas.height = 200
      const ctx = canvas.getContext('2d')
      ctx.imageSmoothingQuality = 'high'
      const width = before.naturalHeight * canvas.width / canvas.height
      ctx.drawImage(before, (before.naturalWidth - width) / 2, 0, width, before.naturalHeight, 0, 0, 160, 200)
      const small = canvas.toDataURL()
      const result = await transform(small, op, { factor: 'AI 3×', cancelled })
      if (cancelled()) return
      photo.classList.add('ft-sample')
      before.src = small
      compare(result, 'Upscaled · 3×')
      if (note.textContent === intro) note.textContent = 'Preview · 3× Browser AI. Adjust to choose another scale.'
    } catch {
      if (!cancelled() && note.textContent === intro)
        note.textContent = 'The example preview could not load. Choose a picture or try the sample.'
    }
  }
  preview()
  form.onsubmit = async (e) => {
    e.preventDefault()
    if (processing || projectBusy || signal.aborted) return
    const setupClick = go.formNoValidate
    if (describe()) {
      if (!runner?.open) return status('Open the local app to connect your computer, or choose a browser option.')
      runner.open()
      note.textContent = 'Finish setup, then return here to apply your edit.'
      return
    }
    // Pairing can finish while the setup button is still on screen.
    if (setupClick) return status('Your computer is connected. Choose Apply to send your edit.')
    if (settings.hidden) {
      controls(true)
      change()
    }
    const local = form.elements.fill?.value === 'Generate' || form.elements.factor?.value === 'GPU 2×'
    const ticket = begin(local)
    note.textContent = local ? 'Working on your computer…'
      : op === 'background-remover' ? 'Separating your subject…' : 'Processing…'
    try {
      const out = await transform(source, op, {
        ...fields(),
        runner,
        signal: processing.signal,
        status: (message) => { if (ticket === version) status(message) },
        cancelled: () => ticket !== version || !host.isConnected,
        progress: (n, total, stage) => {
          if (ticket === version)
            note.textContent = stage
              ? stage + (/^(Downloading|Reading)/.test(stage) && Number.isFinite(n) ? ' · ' + n + '%' : '')
              : 'Enhancing · ' + n + ' / ' + total
        },
      })
      if (!host.isConnected || ticket !== version) return
      if (!pictureData.test(out)) throw Error('No image was returned. Try a smaller picture.')
      const position = size ? 0 : 50
      change(undefined, { result: out, position })
      showResult(out, position)
    } catch (e) {
      if (ticket !== version) return
      if (edits.state.result) showResult(edits.state.result, edits.state.position)
      else displayFrame()
      const { subject, factor } = form.elements
      if (e.message?.startsWith('Use a smaller photo')) status(e.message)
      else if (subject?.value === 'portrait')
        status('Portrait cutout failed. Check your connection or try People & objects.')
      else if (factor?.value === 'AI 3×' && !e.message?.startsWith('For AI 3×'))
        status('Browser AI could not enlarge this picture. Check your connection or choose Browser resize.')
      else status(e.message || 'The edit failed. Try a smaller picture.')
    } finally {
      if (ticket === version) {
        go.disabled = false
        stop.hidden = true
        processing = null
      }
    }
  }
  save.onclick = layers.onclick = (event) => action(async () => {
    const destination = event.currentTarget === layers ? 'editor/' : 'assets/'
    const ticket = version
    const { result, name, example } = edits.state
    if (!result) return status('Apply the edit before saving to Assets.')
    status('Saving to Assets…')
    try {
      const title = [tool.name, (bundled(source) || example) && 'Example', name].filter(Boolean).join(' · ')
      const id = await saveAsset(result, title, 'Edits')
      if (!signal.aborted && ticket === version && host.isConnected) location.hash = destination + id
    } catch {
      throw Error('Could not save to Assets. Download your picture or make space in this browser.')
    }
  })
  return { load: upload }
}
