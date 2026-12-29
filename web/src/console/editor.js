import { html, nothing } from 'lit-html'
import { createElement, Download, Layers, Upload } from 'lucide'
import { db, download, list, saveAsset } from './store.js'
import { activeAssets, assetName } from './asset-model.js'
import { fileData } from './file-data.js'
import { landscape } from '../landscape.js'
import './editor.css'

const entry = './image-studio/index.html'
const asDataURL = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(reader.result)
  reader.onerror = () => reject(reader.error)
  reader.readAsDataURL(blob)
})

// The frame owns document state, drawing tools, history, PSD handling and file downloads.
// Assets holds a render for downstream tools and a separate editable document for this screen.
export async function editor({ paint, handle, id, note, signal, root }) {
  const all = activeAssets(await list('assets'))
  if (signal.aborted) return
  const editedAt = item => item.editProject?.at ?? (item.layers ? item.at : 0)
  const latest = all.reduce((a, b) => !a || editedAt(b) > editedAt(a) ? b : a, null)
  const source = id ? all.find((item) => item.id === id) : latest
  // Earlier versions stored the original and a timeline of rendered edits.
  // Leave that timeline intact when making a new layered copy.
  const legacy = source?.editProject
  const previous = index => legacy?.images[legacy.states[index]?.result]
  const opened = source?.layers || !legacy ? source?.data : previous(legacy.index) || source.data
  let frame, w, busy = false, parent = source?.id
  let finishLoading
  const loaded = new Promise(resolve => { finishLoading = resolve })
  const $ = (selector) => root.querySelector(selector)
  const lock = (value) => {
    busy = value
    $('.oe-actions').disabled = value
    frame.inert = value
    frame.setAttribute('aria-busy', String(value))
  }
  const perform = async (fn) => {
    if (busy || !w || signal.aborted) throw Error('Wait for the editor to finish loading.')
    lock(true)
    try {
      await fn()
    } catch (error) {
      if (error.name === 'QuotaExceededError')
        throw Error('Storage is full. Download the layered file and free some space in Assets.')
      throw error
    } finally {
      if (!signal.aborted) lock(false)
    }
  }
  const action = (fn) => handle((event) => perform(() => fn(event)))
  const title = () => $('[data-name]').value.trim() || 'Untitled'
  const exportFile = async (type) => {
    const file = await w.miniPaint.export({ type })
    signal.throwIfAborted()
    if (!file?.size) throw Error('The picture could not be exported. Check the visible layers and try again.')
    return file
  }
  const saveCopy = async () => {
    note('Saving the picture and its layers…')
    await w.FileOpen.Base_gui.finish_tool_changes()
    const files = w.DocumentFile
    const change = files.get_last_change()
    const layers = await exportFile('JSON')
    const data = await asDataURL(await exportFile('PNG'))
    const name = title()
    signal.throwIfAborted()
    const key = await db.transaction('rw', db.assets, async () => {
      const original = parent && (await db.assets.get(parent))
      if (parent && (!original || original.deletedAt))
        throw Error('The original was removed from Assets. Download the layered file to keep this edit.')
      return saveAsset(data, name, 'Edits', { parent, layers })
    })
    if (signal.aborted) return
    // Otherwise the editor still warns about unsaved changes when the tab closes.
    if (!files.file) files.set_file(files.create_file(name + '.json'))
    files.mark_saved(files.file, change)
    parent = key
    history.replaceState(null, '', '#editor/' + key)
    const select = $('[data-source]')
    select.add(new Option(name + ' · Edits', key), 1)
    select.value = key
    const link = $('[data-saved]')
    link.href = '#assets/' + key
    link.hidden = false
    note('Saved in Assets. Choose Edit there to reopen all layers.')
  }
  const exportPicture = action(async () => {
    const type = $('[data-type]').value
    const blob = await exportFile(type)
    const name = assetName({ data: 'data:image/' + type.toLowerCase(), name: title().replace(/\.(psd|json)$/i, '') })
    download(blob, name)
  })
  const addLayer = async (data, name) => {
    await w.FileOpen.Base_gui.finish_tool_changes()
    const image = new w.Image()
    image.src = data
    await image.decode()
    signal.throwIfAborted()
    await w.FileOpen.add_image_layer(image, name)
  }
  const addAsset = action(async () => {
    const asset = await db.assets.get($('[data-source]').value)
    if (!asset || asset.deletedAt) throw Error('Choose a picture from Assets first.')
    await addLayer(asset.data, asset.name)
  })
  const recover = action(async () => {
    const index = Number($('[data-edition]').value)
    const state = legacy.states[index]
    const saved = previous(index)
    let data = saved
    if (!data && index > 0) {
      if (state.cutout && !confirm('This version needs a portrait model download to remove the background. Continue?')) return
      const { processImage } = await import('./edit.js')
      data = await processImage(source.data, { ...state, signal })
    }
    signal.throwIfAborted()
    if (!confirm('Open this version as a new document? Download or save any current changes first.')) return
    await w.miniPaint.open(data || source.data, { name: source.name })
    parent = source.id
    history.replaceState(null, '', '#editor/' + parent)
    $('[data-saved]').hidden = true
    note('Opened a previous version. Save a copy to keep editing it with layers.')
  })
  const openDocument = async (file) => {
    const layered = /\.(psd|json)$/i.test(file.name)
    if (file.size > 64 * 1024 * 1024) throw Error('Choose a file up to 64 MB.')
    if ((parent || w.State.can_undo()) && !confirm('Replace the current document? Unsaved changes will be lost.')) return
    if (layered) {
      const type = /\.psd$/i.test(file.name) ? 'image/vnd.adobe.photoshop' : 'application/json'
      await w.miniPaint.open(new w.File([file], file.name, { type }), { name: file.name })
      signal.throwIfAborted()
      parent = undefined
      history.replaceState(null, '', '#editor')
      $('[data-saved]').hidden = true
      $('[data-name]').value = file.name.replace(/\.(psd|json)$/i, '')
    } else {
      const data = await fileData(file)
      signal.throwIfAborted()
      const key = await saveAsset(data, file.name, 'Uploads')
      if (!signal.aborted) location.hash = 'editor/' + key
    }
  }
  const openFile = action(async (event) => {
    const [file] = event.target.files
    event.target.value = ''
    if (!file) return
    if (event.target.hasAttribute('data-layer')) await addLayer(await fileData(file), file.name)
    else await openDocument(file)
  })
  // The page accepts a drop before the editor is ready. Keep that file and
  // open it once loading ends; the event drops its files when it returns.
  const dropFile = handle(async (event) => {
    const dropped = [...event.dataTransfer?.files ?? []]
    if (dropped.length > 1) throw Error('Drop one picture at a time.')
    const [file] = dropped
    if (!file) return
    note('Opening ' + file.name + '…')
    const failure = await loaded
    if (signal.aborted) return
    if (failure) throw failure
    note('')
    await perform(() => openDocument(file))
  })
  const mask = action(async () => {
    const gui = w.FileOpen.Base_gui
    await gui.finish_tool_changes()
    const layer = w.AppConfig.layer
    if (!layer || !w.Layers.can_have_mask(layer)) throw Error('Select a nonempty layer first.')
    if (!layer.mask) await gui.modules['layer/mask'].add()
    else w.Layers.set_mask_edit(layer.id, true)
    await gui.GUI_tools.activate_tool('brush')
    gui.GUI_colors.set_color({ hex: '#000000', a: 255 })
    note('Paint black to hide parts or white to reveal them. Select the picture thumbnail to finish.')
  })
  const example = action(async () => {
    const data = landscape({ prompt: 'Violet ridges at sunset', seed: 45, width: 960, height: 640 })
    await addLayer(data, 'Mountain lake')
  })
  const boot = handle(async () => {
    if (signal.aborted) return
    w = frame.contentWindow
    try {
      if (!w?.miniPaint) throw Error('The image editor could not load. Reload the page and try again.')
      await w.miniPaint.ready
    } catch (error) {
      finishLoading(error)
      throw error
    }
    signal.throwIfAborted()
    w.miniPaint.on_save = () => perform(saveCopy)
    try {
      if (source?.layers) {
        const document = JSON.parse(await source.layers.text())
        await w.miniPaint.open(document, { name: source.name })
      } else if (source) {
        await w.miniPaint.open(opened, { name: source.name })
      }
      note(legacy ? 'Your earlier edits are available under Saved versions.' : '')
    } catch {
      note('Could not open this document. Choose another picture or import a saved file.')
    } finally {
      if (!signal.aborted) lock(false)
      finishLoading()
    }
  })
  paint(html`<section class="oe-editor" aria-label="Image editor" @dragover=${(e) => e.preventDefault()}
    @drop=${(e) => { e.preventDefault(); dropFile(e) }}>
    <div class="oc-title">
      <h1>Image editor</h1>
      <a href="#assets">Browse Assets</a>
      <a href="#tools/background-remover">Remove a background</a>
    </div>
    ${id && !source ? html`<h2>This picture is unavailable</h2>` : nothing}
    <p>Combine photos, add text, crop and mask layers. Save a copy in Assets to keep editing later.</p>
    <fieldset class="oe-actions" disabled>
      ${legacy ? html`<div class="oc-actions"><label>Saved versions
        <select data-edition>
          ${legacy.states.map((state, i) => html`<option value=${i} ?selected=${i === legacy.index}>
            ${i ? i + ' · ' + state.width + ' px · ' + (state.crop || 'full') + ' · contrast ' + state.contrast + '%' +
              (state.cutout ? ' · cutout' : '') + (!previous(i) ? ' · apply settings' : '') : 'Original'}
          </option>`)}
        </select></label><button @click=${recover}>Open version</button></div>` : nothing}
      <div class="oc-actions">
        <button @click=${() => $('[type=file]').click()}>${createElement(Upload)} Open file</button>
        <input type="file" hidden accept="image/png,image/jpeg,image/webp,.psd,.json" aria-label="Upload a picture" @change=${openFile}>
        <button @click=${() => $('[data-layer]').click()}>Add photo</button>
        <input data-layer type="file" hidden accept="image/png,image/jpeg,image/webp" aria-label="Photo layer" @change=${openFile}>
        <select data-source aria-label="Source">
          <option value="">Choose from Assets</option>
          ${all.map((asset) => html`<option value=${asset.id} ?selected=${asset.id === source?.id}>${asset.name} · ${asset.folder}</option>`)}
        </select>
        <button @click=${addAsset}>${createElement(Layers)} Add layer</button>
        <button @click=${example}>Add example</button>
        <button @click=${mask}>Edit layer mask</button>
      </div>
      <div class="oc-actions">
        <input aria-label="Picture name" data-name maxlength="140" .value=${source ? ('Edit · ' + source.name.replace(/^Edit · /, '')).slice(0, 140) : 'Untitled'}>
        <button class="oc-main" @click=${action(saveCopy)}>Save a copy</button>
        <a data-saved hidden>View saved copy →</a>
        <select data-type aria-label="Download format">
          <option value="PNG">PNG image</option><option value="PSD">Layered PSD</option>
          <option value="JSON">Editable project</option>
        </select>
        <button @click=${exportPicture}>${createElement(Download)} Download</button>
      </div>
    </fieldset>
    <div class="oe-workspace"><iframe title="Layered image editor" src=${entry} inert
      allow="fullscreen; camera; clipboard-read; clipboard-write"
      sandbox="allow-scripts allow-same-origin allow-downloads allow-modals"
      referrerpolicy="no-referrer" @load=${boot}></iframe></div>
  </section>`)
  frame = $('iframe')
  note('Opening the editor…')
  signal.addEventListener('abort', () => {
    frame.remove()
    w = null
  }, { once: true })
}
