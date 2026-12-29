import { showRunPreview } from './run-preview.js'
import { workflowProgress } from './checkpoints.js'
import { boardControls } from './board.js'
import { createRunView } from './run-view.js'
import { workflowEdits } from './edits.js'
import { readRun, saveWorkflow } from './sessions.js'
import { copies as savedWorkflows } from './template-directory.js'
import { displayName, readyName } from '../model-choice.js'
import { mountSteps } from './steps.js'
import Drawflow from 'drawflow'
import { createNodes } from './nodes.js'
import { connected } from '../imagineart/run.js'
import { schedule, execute } from './execute.js'
import { fileData } from '../console/file-data.js'
import { db, list, saveAsset, download } from '../console/store.js'
import {
  inputType,
  kinds,
  starter,
  template,
  mediaTemplates,
  presets,
  sizes,
  readGraph,
  plan,
} from './graph.js'
import './workflows.css'

function upstreamAssets(graph, output) {
  const parents = new Set([Number(output)])
  for (const { node, source, frames } of plan(graph).reverse()) {
    if (!parents.has(node.id)) continue
    if (source) parents.add(source)
    for (const parent of frames) parents.add(parent)
  }
  return [...new Set(graph.nodes.filter((n) => n.type === 'asset' && parents.has(n.id)).map((n) => n.model))]
}

export function mountWorkflows(root, { runner, modules, overrides }) {
  // An explicit browser save owns its input pictures. Removing the separate
  // Assets entry must not break a saved graph, its exports or a later rerun.
  let references = new Map()
  const findAsset = (id) => references.get(id) ?? db.assets.get(id)
  const registry = createNodes({ runner, modules, overrides, findAsset })
  const cache = new Map()
  const requests = new Map()
  const memory = workflowProgress(registry, cache, requests)
  let completed, revision = 0, pendingView, lastWidth, lastHeight
  // The saved workflow on this board. Saving a new board must not replace another one.
  let opened = {}
  const identity = (graph) => JSON.stringify([graph.nodes.map(({ x, y, ...n }) => n), graph.edges])
  const previews = new Map()
  function release(id) {
    if (previews.has(id)) URL.revokeObjectURL(previews.get(id))
    previews.delete(id)
  }
  root.innerHTML = `
  <p class="wf-intro">Connect text, pictures, video and speech to make a finished image or film.
    <a href="#imagineart/image">ImagineArt · Official</a> · <a href="#rates">Compare rates</a></p>
  <div class="wf-toolbar"><h2><a href="#templates" title="Browse workflow templates">Workflows ↗</a></h2>
    <input aria-label="Workflow name" maxlength="80">
    <select aria-label="Open workflow"></select>
    <button data-undo title="Undo (Ctrl or ⌘ Z)">Undo</button><button data-redo title="Redo (Ctrl or ⌘ Shift Z)">Redo</button>
    <button data-save title="Save your workflow and completed steps in this browser">Save</button><button data-clear-progress hidden>Clear saved results</button><button data-versions>Versions</button><button data-hosted>Hosted · key</button><button data-import>Import</button><input type="file" accept=".json,.zip" hidden>
    <button data-export title="Workflow settings only">Export JSON</button><button data-pack title="Include the workflow, reference images and current outputs">Save ZIP</button><button data-preview type="button">Preview run</button><button data-replay title="Keep completed nodes whose inputs have not changed">Run changes</button><button data-stop hidden>Stop</button><button class="primary" data-run>▶ Run workflow</button>
  </div>
  <div class="wf-feedback">
  <div class="wf-meter" hidden><progress aria-label="Workflow progress"></progress><b></b></div>
  <div class="wf-note" role="status"></div></div>
  <div class="wf-board"><div class="wf-canvas" aria-label="Workflow canvas"></div>
    <div class="wf-tools"><b>Add node</b><select aria-label="More node types"><option value="">More nodes ＋</option></select></div>
    <div class="wf-scale"><button aria-label="Zoom out">−</button><button>Fit</button><button aria-label="Zoom in">+</button><button data-arrange title="Lay out the graph by dependency">Arrange</button><button data-undo-layout hidden>Undo layout</button></div>
  </div>
  <div class="wf-trace" aria-label="Run steps"></div>`
  const $ = (s) => root.querySelector(s)
  const canvas = $('.wf-canvas'),
    editor = new Drawflow(canvas),
    title = $('input'),
    saved = $('select')
  const note = (message) => ($('.wf-note').textContent = message)
  const help =
    'Connect steps to make pictures, sound or video. Drag between dots to connect, or select a line and press Delete.'
  editor.start()
  editor.on('nodeRemoved', (id) => {
    release(Number(id))
    // Keep this step until the next run so undo can recover it, including
    // paid results. Only steps still in the graph can be saved or reused.
    runView.clear()
  })
  editor.zoom_min = 0.3
  const getNodes = () => Object.values(editor.export().drawflow.Home.data)
  const element = (id) => $('#node-' + id)
  function refresh() {
    saved.replaceChildren(
      new Option('Open workflow', ''),
      new Option('Browser template', 'browser'),
      new Option('ComfyUI template', 'comfyui'),
      new Option('Campaign sizes', 'variants'),
      new Option('Photo treatment', 'photo'),
      new Option('ImagineArt · Official', 'imagineart'),
      ...Object.entries(mediaTemplates).map(([id, [label]]) => new Option(label, id)),
      new Option('fal model', 'fal'),
      new Option('Replicate', 'replicate'),
      new Option('Local endpoint', 'deployment'),
    )
    try {
      savedWorkflows().forEach(({ name }, i) => saved.add(new Option(name, String(i))))
    } catch {
      note('Browser storage unavailable. Use Export.')
    }
  }
  function add({
    type,
    x,
    y,
    prompt = '',
    seed = 42,
    model = '',
    size = 'auto',
    ratio = '16:9',
    seconds = 3,
    format = 'mp4',
    preserveModel = false,
  }) {
    const kind = kinds[type]
    const label = kind.title
    const seedControl = '<label>Seed<input type="number" min="0" max="2147483647"></label>'
    const selector = (name) => '<select aria-label="' + name + '"></select>'
    let fields
    if (type === 'prompt' || type === 'suffix')
      fields = '<textarea aria-label="' + label + '" maxlength="2000" rows="4"></textarea>'
    else if (type === 'output')
      fields =
        '<a download="workflow.png" hidden><img alt="Workflow result">Download image ↓</a><span>Run to preview</span><div class="wf-result"><button data-keep hidden>Keep in Assets</button><button data-edit hidden>Edit result</button></div>'
    else if (type === 'audioOutput')
      fields =
        '<audio controls hidden></audio><a hidden download>Download speech ↓</a><span>Run to preview</span>'
    else if (type === 'sprite') fields = '<small>16 × 16 · Browser · 35.6 MB</small>' + seedControl
    else if (type === 'videoOutput')
      fields =
        '<video controls playsinline hidden></video><a hidden download>Download video ↓</a><span>Run to preview</span>'
    else if (['clip', 'narrate', 'ltx', 'wan'].includes(type))
      fields = ['clip', 'narrate'].includes(type)
        ? '<small>Browser · One caption per line</small>'
        : '<a href="#tools/ai-video-generator">Local GPU · ' +
          (type === 'ltx' ? 'LTX manual setup and model terms' : 'Set up Wan') + ' ↗</a>' + seedControl
    else if (type === 'dub') fields = '<small>Video + speech · Replaces original sound</small>'
    else if (presets[type])
      fields = (type === 'speech' ? '<small>Browser · About 97 MB</small>' : '') + selector(label + ' preset')
    else if (type === 'subject') fields = '<small>People and objects · 4.6 MB</small>'
    else if (type === 'cutout') fields = '<small>MediaPipe · On-device portrait mask</small>'
    else if (type === 'pair')
      fields = '<small>Each photo fills half of the frame. Center crop · 1024 × 576</small>'
    else if (type === 'asset')
      fields =
        selector('Saved asset') +
        '<button data-upload>Choose a picture</button><a href="#assets">Open Assets ↗</a>'
    else if (kind.provider === 'imagineart') {
      const category = kind.out === 'video' ? 'video' : kind.frames ? 'edit' : 'image'
      fields =
        '<small>Official · Paid · Model defaults</small>' +
        '<select data-imagine-model aria-label="ImagineArt model"></select><small data-price>Loading prices…</small>' +
        '<a data-model-page href="#imagineart/' + category + '">All model settings ↗</a>' +
        (runner.localApp ? '<button data-key>Provider setup</button>' :
          '<a href="https://github.com/imagine-art/OpenFal/releases/latest">Open the app to use your key</a>')
    } else if (type === 'fal' || kind.provider === 'fal')
      fields =
        '<small>Paid key · ' +
        (kind.category || 'text-to-image') +
        '</small><button data-key>Connect provider key</button>' +
        selector('fal endpoint') +
        seedControl
    else if (type === 'deployment')
      fields = selector('Local endpoint') + '<a href="#deployments">Deployments ↗</a>' + seedControl
    else if (type === 'comfyui' || type === 'localEdit')
      fields =
        '<small>Needs a local model</small> <button data-setup>Set up</button>' +
        selector('Local image model') +
        '<select data-size aria-label="Image size"></select>' +
        seedControl
    else if (type === 'replicate')
      fields = '<small>Paid key · FLUX.1 Schnell</small> <button data-setup>Set up</button>'
    else fields = '<small>Browser · Procedural</small>' + seedControl
    if (type === 'browser' || type === 'comfyui')
      fields += type === 'browser'
        ? '<button data-swap type="button">Use a local image model</button>'
        : '<button data-swap type="button">Use Landscape Studio</button>'
    if (kind.out === 'video') {
      if (type !== 'dub')
        fields +=
          '<label>Shape<select data-shape><option>16:9</option><option>9:16</option><option>1:1</option></select></label>'
      if (['clip', 'narrate', 'ltx', 'wan'].includes(type))
        fields +=
          '<label>Seconds<select data-seconds>' +
          (['clip', 'narrate'].includes(type) ? '<option>2</option>' : '') +
          '<option>3</option><option>4</option><option>5</option></select></label>'
      if (['clip', 'narrate', 'dub'].includes(type))
        fields +=
          '<label>Export format<select data-format><option value="auto">Best available</option><option value="mp4">MP4</option><option value="webm">WebM</option></select></label>'
    }
    if (['wan', 'ltx', 'falVideo', 'falAnimate', 'imagineVideo', 'imagineAnimate'].includes(type))
      fields += '<a data-original hidden download>Download original clip ↓</a>'
    if (type === 'pair') fields = '<div class="wf-input-labels">Left picture · Right picture</div>' + fields
    else if (kind.frames)
      fields =
        '<div class="wf-input-labels">Text · ' +
        (kind.narration ? 'Audio · ' : '') +
        (kind.required
          ? 'Reference image'
          : type === 'ltx'
            ? 'First and last frames optional'
            : 'Optional image') +
        '</div>' +
        fields
    const id = editor.addNode(
      type,
      +!!kind.in + (kind.frames || 0) + Number(!!kind.narration),
      +!!kind.out,
      x,
      y,
      type,
      {},
      '<div class="wf-head">' +
        kind.title +
        '<button aria-label="Remove ' +
        kind.title +
        '">×</button></div>' +
        fields,
    )
    const node = element(id)
    const setup = node.querySelector('[data-setup]')
    if (setup) setup.onclick = () => kind.paid ? modules.operations.connect() : runner.open()
    if (kind.frames || kind.narration) {
      const labels = [
        'Prompt',
        kind.required ? 'Reference image' : 'First frame (optional)',
        'Last frame (optional)',
      ]
      node.querySelectorAll('.inputs .input').forEach((port, i) => {
        port.title =
          type === 'pair'
            ? ['Left picture', 'Right picture'][i]
            : kind.narration
              ? [kind.in === 'text' ? 'Captions' : 'Video', 'Speech', 'Picture (optional)'][i]
              : labels[i]
        port.dataset.medium = inputType(kind, i + 1)
      })
    }
    if (kind.out === 'video' && type !== 'dub') node.querySelector('[data-shape]').value = ratio
    if (['clip', 'narrate', 'ltx', 'wan'].includes(type))
      node.querySelector('[data-seconds]').value = String(seconds)
    if (['clip', 'narrate', 'dub'].includes(type)) node.querySelector('[data-format]').value = format
    if (kind.out) node.querySelector('.outputs .output').dataset.medium = kind.out
    node.querySelector('button').onclick = () => editor.removeNodeId('node-' + id)
    if (type === 'prompt' || type === 'suffix') node.querySelector('textarea').value = prompt
    const swap = node.querySelector('[data-swap]')
    if (swap) swap.onclick = guard(() => {
      const graph = snapshot()
      const image = graph.nodes.find((item) => item.id === Number(id))
      if (type === 'browser') {
        image.type = 'comfyui'
        image.size = 'wide'
        image.model = readyName(runner.status)
      } else {
        image.type = 'browser'
        image.model = ''
        delete image.size
      }
      load(graph, true)
      edits.record()
      if (image.type === 'comfyui' && !image.model) {
        note('Set up a local image model, then return to run this project.')
        runner.open()
      }
    })
    if (type === 'output') {
      const keep = node.querySelector('[data-keep]')
      const edit = node.querySelector('[data-edit]')
      let pending = false
      async function store(open) {
        if (pending) return
        pending = true
        const image = node.querySelector('img').src
        try {
          let key = keep.dataset.asset
          if (!key || !(await db.assets.get(key))) {
            const graph = completed?.graph
            const parents = graph ? upstreamAssets(graph, id) : []
            key = await saveAsset(image, graph?.name || title.value, 'Workflows', {
              parents,
              workflow: graph?.name,
              step: id,
            })
          }
          if (node.querySelector('img').src !== image) return
          keep.dataset.asset = key
          keep.textContent = 'View in Assets'
          if (open) location.hash = open + '/' + key
          else note('Saved to Assets on this device.')
        } catch (e) {
          note(e.message)
        } finally {
          pending = false
        }
      }
      keep.onclick = () => store(keep.dataset.asset ? 'assets' : '')
      edit.onclick = () => store('editor')
    }
    if (presets[type]) {
      const select = node.querySelector('select')
      for (const option of presets[type])
        select.add(new Option(option + (type === 'upscale' && !option.includes('×') ? '×' : ''), option))
      if (model) select.value = model
    }
    const key = node.querySelector('[data-key]')
    if (key) key.onclick = () => kind.provider === 'imagineart' ? runner.open(true) : modules.operations.connect()
    if (kind.provider === 'imagineart') {
      node.querySelector('[data-imagine-model]').add(new Option(model || 'Loading models…', model))
      import('./imagineart.js')
        .then(({ picker }) => picker(node, kind, () => editor.updateConnectionNodes('node-' + id)))
        .catch(() => { node.querySelector('[data-price]').textContent = 'Cannot load models. Reopen this workflow.' })
    }
    if (['asset', 'deployment', 'fal'].includes(type) || kind.provider === 'fal') {
      const select = node.querySelector('select')
      const fallback = type === 'fal' ? 'fal-ai/flux/schnell' : kind.initial || ''
      const update = (rows) => {
        const current = select.length ? select.value : preserveModel ? model : model || fallback
        const byID = new Map(rows)
        if (type === 'asset') {
          for (const [id, entry] of references)
            if (!byID.has(id)) byID.set(id, entry.name + ' · Saved with workflow')
        }
        if (current && !byID.has(current)) byID.set(current, type === 'asset' ? 'Missing picture · Choose another' : current)
        select.replaceChildren(new Option('Choose ' + kind.title.toLowerCase(), ''))
        for (const [value, name] of byID) select.add(new Option(name, value))
        select.value = current
      }
      update([])
      let loading = false
      const options = async () => {
        if (loading) return
        loading = true
        try {
          if (type === 'asset') update((await list('assets')).map((x) => [x.id, x.name]))
          if (type === 'deployment' && runner.status)
            update(
              (await runner.control({ action: 'summary' })).apps.map((x) => [
                x.name,
                x.name + ' · v' + x.rev + (x.paused ? ' (paused)' : ''),
              ]),
            )
          if (type === 'fal' || kind.provider === 'fal')
            update(
              (await modules.catalog.index())
                .filter((x) => x.category === (kind.category || 'text-to-image') && x.kind === 'inference')
                .map((x) => [x.id, x.id]),
            )
        } catch (e) {
          note(e.message)
        } finally {
          loading = false
        }
      }
      options()
      select.onfocus = options
      if (type === 'asset')
        node.querySelector('[data-upload]').onclick = () => {
          const input = document.createElement('input')
          input.type = 'file'
          input.accept = 'image/png,image/jpeg,image/webp'
          input.onchange = async () => {
            const file = input.files[0]
            if (!file) return
            try {
              const data = await fileData(file)
              if (!node.isConnected || run.disabled) return
              const key = await saveAsset(data, file.name, 'Uploads')
              if (!node.isConnected || run.disabled) return
              select.add(new Option(file.name, key, true, true))
              select.value = key
              edits.record()
              note('Added to Assets on this device.')
            } catch (e) {
              note(e.message)
            }
          }
          input.click()
        }
    }
    if (node.querySelector('input')) node.querySelector('input').value = seed
    if (type === 'comfyui' || type === 'localEdit') {
      const select = node.querySelector('select')
      const format = node.querySelector('[data-size]')
      for (const [value, [label]] of Object.entries(sizes)) format.add(new Option(label, value))
      format.value = size
      const options = (current) => {
        const choices = runner.status?.models || []
        select.replaceChildren(new Option('Best for this computer', ''))
        for (const m of new Set([...choices, ...(current ? [current] : [])])) {
          const restricted = /^(sd_xl_base_1\.0|v1-5-pruned-emaonly)\.safetensors$/.test(m)
          const label = displayName(m) + (restricted ? ' · Restricted' : '')
          select.add(new Option(label, m))
        }
        select.value = current
      }
      options(preserveModel ? model : model || readyName(runner.status))
      select.onfocus = () => options(select.value)
    }
    return id
  }
  function snapshot() {
    const nodes = getNodes()
    return readGraph({
      version: 1,
      name: title.value,
      nodes: nodes.map((n) => {
        const node = element(n.id)
        return {
          id: Number(n.id),
          type: n.name,
          x: n.pos_x,
          y: n.pos_y,
          prompt: node.querySelector('textarea')?.value,
          seed: node.querySelector('input')?.valueAsNumber,
          model: node.querySelector(
            'select:not([data-wire],[data-shape],[data-seconds],[data-format],[data-size])',
          )?.value,
          size: node.querySelector('[data-size]')?.value,
          ratio: node.querySelector('[data-shape]')?.value,
          seconds: node.querySelector('[data-seconds]')
            ? Number(node.querySelector('[data-seconds]').value)
            : undefined,
          format: node.querySelector('[data-format]')?.value,
        }
      }),
      edges: nodes.flatMap((n) =>
        (n.outputs.output_1?.connections || []).map((c) => [
          Number(n.id),
          Number(c.node),
          Number(c.output.split('_')[1]),
        ]),
      ),
    })
  }
  const board = boardControls({
    editor,
    canvas,
    element,
    getNodes,
    tools: $('.wf-tools'),
    scale: $('.wf-scale'),
  })
  const { fit } = board
  const stepHelp = 'Join steps to make pictures, sound or video. Choose a source for each step, then run the workflow.'
  const inSteps = mountSteps({
    root,
    editor,
    getNodes,
    element,
    fit,
    onMode: (active) => {
      if ([stepHelp, help].includes($('.wf-note').textContent)) note(active ? stepHelp : help)
    },
  })
  const runView = createRunView({ root, element, inSteps, focus: board.focus })
  const edits = workflowEdits(root, editor, {
    read: snapshot,
    apply: (graph) => load(graph, true),
    changed(graph) {
      revision++
      if (!completed) return
      if (graph && identity(graph) === identity(completed.graph)) {
        if (completed.results.some(({ node }) => element(node.id)?.querySelector('a')?.hidden))
          showResults(completed.results)
        return
      }
      clearResults()
      runView.clear()
      note('Run changes to preview the updated workflow.')
    },
  })
  const view = () => ({
    steps: inSteps(), x: editor.canvas_x, y: editor.canvas_y, zoom: editor.zoom,
    width: canvas.clientWidth, height: canvas.clientHeight,
    selected: editor.node_selected?.id,
    times: Object.fromEntries([...canvas.querySelectorAll('audio[src], video[src]')].map((player) =>
      [player.closest('.drawflow-node').id, player.currentTime])),
  })
  function restoreView(savedView) {
    if (!canvas.clientWidth || !canvas.clientHeight) {
      pendingView = savedView
      lastWidth = lastHeight = undefined
      return
    }
    pendingView = undefined
    lastWidth = canvas.clientWidth
    lastHeight = canvas.clientHeight
    if (!savedView || inSteps()) return fit()
    const { x, y, zoom, width, height } = savedView
    if (width !== canvas.clientWidth || height !== canvas.clientHeight ||
        ![x, y, zoom].every(Number.isFinite) || zoom <= 0 || zoom > editor.zoom_max) return fit()
    editor.canvas_x = x
    editor.canvas_y = y
    editor.zoom = editor.zoom_last_value = zoom
    editor.zoom_min = Math.min(0.3, zoom)
    editor.precanvas.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + zoom + ')'
    for (const { id } of getNodes()) editor.updateConnectionNodes('node-' + id)
  }
  function load(raw, undo = false, storedReferences = new Map()) {
    const graph = readGraph(raw)
    revision++
    const savedView = undo ? view() : raw.view
    for (const id of previews.keys()) release(id)
    if (!undo) {
      opened = {}
      references = storedReferences
      memory.reset()
      $('[data-clear-progress]').hidden = true
      cache.clear()
      completed = undefined
    }
    $('[data-replay]').textContent = 'Run changes'
    board.clear()
    runView.clear()
    editor.clear()
    editor.connection_selected = editor.node_selected = editor.ele_selected = null
    title.value = graph.name
    // Keep IDs stable across restore so unchanged, paid steps can be reused.
    const ids = new Map(graph.nodes.map((n) => {
      editor.nodeId = n.id
      return [n.id, add({ ...n, preserveModel: Boolean(savedView) })]
    }))
    editor.nodeId = Math.max(0, ...ids.keys(), ...cache.keys(), ...requests.keys()) + 1
    for (const [a, b, port = 1] of graph.edges)
      editor.addConnection(ids.get(a), ids.get(b), 'output_1', 'input_' + port)
    if (savedView && Boolean(savedView.steps) !== inSteps()) inSteps.setMode(Boolean(savedView.steps))
    const selected = savedView?.selected && graph.nodes.find((node) => 'node-' + node.id === savedView.selected)
    if (selected) {
      editor.node_selected = element(selected.id)
      editor.node_selected.classList.add('selected')
    }
    if (completed && identity(completed.graph) === identity(graph)) showResults(completed.results, savedView)
    restoreView(savedView)
    if (!undo) edits.reset()
    note(inSteps() ? stepHelp : help)
  }
  const extra = $('.wf-tools select')
  const addToCanvas = (type) => {
    const count = getNodes().length
    if (count >= 32) return note('This workflow already has 32 nodes.')
    if (!Number.isSafeInteger(editor.nodeId)) editor.nodeId = 1
    while (element(editor.nodeId) || cache.has(editor.nodeId) || requests.has(editor.nodeId)) editor.nodeId++
    const id = add({
      type,
      x: (canvas.clientWidth / 2 - editor.canvas_x) / editor.zoom - 120 + (count % 4) * 20,
      y: (canvas.clientHeight * 0.58 - editor.canvas_y) / editor.zoom,
    })
    runView.clear()
    if (inSteps()) element(id).scrollIntoView({ block: 'center' })
  }
  for (const [type, kind] of Object.entries(kinds)) {
    if (!['prompt', 'browser', 'comfyui', 'output'].includes(type)) {
      extra.add(new Option(kind.title, type))
      continue
    }
    const button = document.createElement('button')
    button.textContent = '+ ' + kind.title
    button.onclick = () => addToCanvas(type)
    $('.wf-tools').insertBefore(button, extra)
  }
  extra.onchange = () => {
    if (extra.value) addToCanvas(extra.value)
    extra.value = ''
  }
  const [minus, reset, plus] = root.querySelectorAll('.wf-scale button')
  minus.onclick = () => editor.zoom_out()
  plus.onclick = () => editor.zoom_in()
  reset.onclick = fit
  const guard = (fn) => async () => {
    try {
      await fn()
    } catch (e) {
      note(e.message)
    }
  }
  $('[data-arrange]').onclick = guard(() => {
    board.arrange()
    note('Arranged by connection. Undo layout restores the previous positions.')
  })
  async function savedInputs(graph) {
    const inputs = new Map()
    for (const { type, model } of graph.nodes) {
      if (type !== 'asset' || !model || inputs.has(model)) continue
      const asset = await findAsset(model)
      if (asset) inputs.set(model, { name: asset.name, data: asset.data })
    }
    return inputs
  }
  async function verifiedAssets(graph, find = findAsset) {
    const valid = new Set()
    for (const { id, type, model } of graph.nodes) {
      if (type !== 'asset' || !cache.has(id)) continue
      const asset = await find(model)
      if (asset && asset.data === cache.get(id).value) valid.add(id)
    }
    return valid
  }
  const reusable = (steps) => steps.filter((s) => s.reuse).map((s) => s.node.id)
  async function openSaved(raw) {
    const opening = ++revision
    const session = raw.session && await readRun(raw.session)
    if (opening !== revision || run.disabled) return
    load(raw, false, session?.references)
    opened.name = raw.name
    edits.reset(session?.journal)
    const graph = snapshot()
    const ticket = revision
    note('Opened your copy · ' + graph.name)
    const restore = await memory.open(graph)
    if (ticket !== revision || run.disabled || identity(snapshot()) !== identity(graph)) return
    restore()
    // Earlier saves bundled their results and undo history in the same record.
    if (!cache.size && !requests.size && session?.cache) {
      for (const [id, entry] of session.cache) cache.set(id, entry)
    }
    if (!cache.size && !requests.size) return
    $('[data-clear-progress]').hidden = false
    const assets = await verifiedAssets(graph)
    if (ticket !== revision || run.disabled || identity(snapshot()) !== identity(graph)) return
    const steps = schedule(graph, cache, true, assets)
    const results = []
    for (const { node, reuse } of steps) {
      if (!reuse) {
        cache.delete(node.id)
        continue
      }
      const field = { output: 'image', videoOutput: 'video', audioOutput: 'audio' }[node.type]
      if (field) results.push({ node, [field]: cache.get(node.id).value })
    }
    completed = { graph, results }
    showResults(results, raw.view)
    const unfinished = steps.some((s) => !s.reuse)
    if (unfinished) replay.textContent = 'Resume'
    note('Restored ' + cache.size + ' steps · ' + graph.name +
      (requests.size ? ' · Resume to check existing jobs.' : unfinished ? ' · Resume to finish.' : ''))
  }
  saved.onchange = guard(async () => {
    const value = saved.value
    saved.value = ''
    if (value) {
      if (/^\d+$/.test(value)) {
        const raw = savedWorkflows()[Number(value)]
        history.replaceState(null, '', '#workflows/saved-' + encodeURIComponent(raw.name))
        await openSaved(raw)
      } else {
        load(template(value))
        history.replaceState(null, '', '#workflows' + (Object.hasOwn(mediaTemplates, value) ? '/' + value : ''))
      }
    }
  })
  $('[data-save]').onclick = guard(async () => {
    let graph = snapshot()
    const target = opened
    const ticket = revision
    const journal = edits.journal()
    const savedView = view()
    $('[data-save]').disabled = true
    try {
      const inputs = await savedInputs(graph)
      const missing = graph.nodes.some((n) => n.type === 'asset' && n.model && !inputs.has(n.model))
      if (missing) return note('A picture is missing. Choose another one before saving this copy.')
      let steps
      try {
        steps = schedule(graph, cache, true, await verifiedAssets(graph, (id) => inputs.get(id)))
      } catch {
        // Incomplete boards may be saved as drafts without any results.
        steps = []
      }
      if (ticket !== revision || run.disabled) return
      const saved = await saveWorkflow(
        graph, savedView, journal || inputs.size ? { journal, references: inputs } : null, target.name)
      target.name = saved.name
      refresh()
      if (ticket !== revision || run.disabled || root.hidden) return
      const taken = saved.name !== graph.name && graph.name
      if (taken) {
        graph = { ...graph, name: saved.name }
        title.value = saved.name
        edits.reset(saved.journal)
      }
      references = inputs
      history.replaceState(null, '', '#workflows/saved-' + encodeURIComponent(graph.name))
      const ids = new Set(steps.map((s) => s.node.id))
      for (const id of requests.keys()) if (!ids.has(id)) requests.delete(id)
      try {
        await memory.replace(graph, reusable(steps), true)
        if (ticket !== revision || run.disabled) return
        $('[data-clear-progress]').hidden = false
        note((taken
          ? 'Saved as ' + graph.name + '. Your other workflow named ' + taken + ' is unchanged.'
          : 'Saved in this browser · ' + graph.name) +
          (inputs.size ? ' · Includes a copy of your input pictures.' : '') + ' · Completed steps will be kept here.')
      } catch {
        note('Saved the workflow only. Free browser storage or save a ZIP to keep your results.')
      }
    } catch {
      note('Could not save this workflow. Free up browser storage or use Save ZIP.')
    } finally {
      $('[data-save]').disabled = run.disabled
    }
  })
  $('[data-clear-progress]').onclick = guard(async () => {
    const graph = snapshot()
    if (!memory.matches(graph)) throw Error('Open the saved copy before clearing results.')
    if (!confirm('Remove saved results and job links from this browser? Jobs already sent may keep running.')) return
    const ticket = revision
    const journal = edits.journal()
    const savedView = view()
    const copy = savedWorkflows().find((item) => item.name === graph.name)
    if (copy?.session) {
      const session = await readRun(copy.session)
      if (session?.cache) await saveWorkflow(copy, copy.view, {
        journal: session.journal, references: session.references,
      }, copy.name)
    }
    if (ticket !== revision || run.disabled) return
    await memory.clear()
    if (ticket !== revision || run.disabled) return
    load({ ...graph, view: savedView }, false, references)
    opened.name = graph.name
    edits.reset(journal)
    note('Cleared results. Save again to keep future steps.')
  })
  const file = $('[type=file]')
  $('[data-import]').onclick = () => file.click()
  file.onchange = guard(async () => {
    const source = file.files[0]
    file.value = ''
    if (!source) return
    if (source.size > 64 * 1024 * 1024) throw Error('Choose a project up to 64 MB.')
    const sig = new Uint8Array(await source.slice(0, 2).arrayBuffer())
    if (sig[0] === 80 && sig[1] === 75) {
      const { readProject } = await import('./archive.js')
      const { graph, images } = await readProject(new Uint8Array(await source.arrayBuffer()))
      if (run.disabled) throw Error('Wait for the current run to finish before importing.')
      if (images.length) {
        if (
          !confirm(
            'Add ' +
              images.length +
              ' reference image' +
              (images.length === 1 ? '' : 's') +
              ' to Assets on this device and open this workflow?',
          )
        )
          return
        await db.transaction('rw', db.assets, () => db.assets.bulkAdd(images))
      }
      load(graph)
    } else {
      if (source.size > 512000) throw Error('Workflow exceeds 500 KB.')
      const graph = readGraph(JSON.parse(await source.text()))
      plan(graph)
      load(graph)
    }
    history.replaceState(null, '', '#workflows')
  })
  $('[data-export]').onclick = guard(() => {
    const graph = snapshot()
    plan(graph)
    const a = document.createElement('a')
    a.download = graph.name + '.json'
    a.href = URL.createObjectURL(new Blob([JSON.stringify(graph, null, 2)], { type: 'application/json' }))
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  })
  $('[data-pack]').onclick = guard(async () => {
    const graph = snapshot()
    const same = completed && identity(completed.graph) === identity(graph)
    const results = same ? completed.results : []
    const refs = new Set(graph.nodes.filter((n) => n.type === 'asset').map((n) => n.model))
    if (
      refs.size &&
      !confirm(
        'Include ' +
          refs.size +
          ' reference image' +
          (refs.size === 1 ? '' : 's') +
          ' from Assets in the ZIP? Anyone with the file can see them.',
      )
    )
      return
    const { projectZip } = await import('./archive.js')
    const zip = await projectZip(graph, findAsset, results)
    download(zip, graph.name.replace(/[^a-z0-9_ .-]/gi, '_') + '.zip')
    note(
      'Saved workflow ZIP · ' +
        refs.size +
        ' references · ' +
        results.length +
        ' outputs' +
        (completed && !same ? ' · Run your changes to include new outputs.' : ''),
    )
  })
  const run = $('[data-run]')
  const replay = $('[data-replay]'),
    stop = $('[data-stop]')
  let stopped = false,
    controller
  stop.onclick = () => {
    stopped = true
    controller?.abort()
    note('Stopping after the current operation. Check Queue for submitted work.')
  }
  function clearResults() {
    for (const { id, name: type } of getNodes()) {
      const original = element(id).querySelector('[data-original]')
      if (original) {
        original.hidden = true
        original.removeAttribute('href')
        release(id)
      }
      if (type === 'videoOutput' || type === 'audioOutput') {
        const row = element(id)
        const video = row.querySelector('video, audio')
        video.pause()
        video.removeAttribute('src')
        video.load()
        video.hidden = row.querySelector('a').hidden = true
        row.querySelector('a').removeAttribute('href')
        row.querySelector('span').hidden = false
        release(id)
      }
      if (type === 'output') {
        const row = element(id)
        const keep = row.querySelector('[data-keep]')
        delete keep.dataset.asset
        keep.textContent = 'Keep in Assets'
        keep.hidden = row.querySelector('a').hidden = row.querySelector('[data-edit]').hidden = true
        row.querySelector('span').hidden = false
        row.querySelector('img').removeAttribute('src')
        row.querySelector('a').removeAttribute('href')
      }
    }
  }
  function showResults(results, savedView) {
    for (const { id, name } of getNodes()) {
      const link = element(id).querySelector('[data-original]')
      const clip = cache.get(id)?.value
      if (!link || !(clip instanceof Blob)) continue
      release(id)
      const url = URL.createObjectURL(clip)
      previews.set(id, url)
      link.href = url
      link.download = name + '-original.' + clip.type.slice(6)
      link.hidden = false
      editor.updateConnectionNodes('node-' + id)
    }
    for (const { node, image, video, audio } of results) {
      const row = element(node.id)
      if (video || audio) {
        const url = URL.createObjectURL(video || audio)
        previews.set(node.id, url)
        const link = row.querySelector('a'),
          player = row.querySelector('video, audio')
        link.href = player.src = url
        const time = savedView?.times?.[row.id]
        if (Number.isFinite(time) && time > 0) player.currentTime = time
        link.download = audio ? 'workflow.wav' : 'workflow.' + video.type.slice(6)
        player.hidden = link.hidden = false
        row.querySelector('span').hidden = true
        editor.updateConnectionNodes('node-' + node.id)
        continue
      }
      row.querySelector('a').href = row.querySelector('img').src = image
      row.querySelector('a').download =
        'workflow.' +
        (image.startsWith('data:image/jpeg') ? 'jpg' : image.startsWith('data:image/webp') ? 'webp' : 'png')
      row.querySelector('[data-keep]').hidden =
        row.querySelector('a').hidden =
        row.querySelector('[data-edit]').hidden =
          false
      row.querySelector('span').hidden = true
      editor.updateConnectionNodes('node-' + node.id)
    }
  }
  async function start(changes) {
    const graph = snapshot()
    for (const node of graph.nodes)
      if (['comfyui', 'localEdit'].includes(node.type) && !node.model && readyName(runner.status)) {
        node.model = readyName(runner.status)
        const select = element(node.id).querySelector('[aria-label="Local image model"]')
        if (!Array.from(select.options).some((o) => o.value === node.model))
          select.add(new Option(node.model, node.model))
        select.value = node.model
      }
    const assets = await verifiedAssets(graph)
    if (run.disabled || identity(snapshot()) !== identity(graph)) return
    const steps = schedule(graph, cache, changes, assets)
    if (requests.size && !changes &&
      !confirm('Some jobs may still be running. Start over and pay again for any paid steps? Choose Cancel, then Resume to check them first.'))
      return
    const work = steps.filter((s) => !s.reuse)
    const paid = work.filter(({ node }) => kinds[node.type].paid)
    for (const { node } of work) {
      const kind = kinds[node.type]
      const provider = kind.provider || node.type
      if (provider === 'imagineart') {
        if (!runner.localApp) return note('Open the app to use your key. Save or export your workflow first.')
        if (!connected(runner)) {
          runner.open(true)
          return note('Connect ImagineArt before running this workflow.')
        }
        if (!node.model) throw Error('Choose an ImagineArt model for ' + kind.title + '.')
      }
      if (
        ((provider === 'comfyui' || (node.type === 'upscale' && node.model === 'GPU 2×')) &&
          !runner.status?.comfy) ||
        (node.type === 'deployment' && !runner.status) ||
        (kinds[node.type].paid && !runner.status?.providers.includes(provider))
      ) {
        if (kind.paid) modules.operations.connect()
        else runner.open()
        return note('Finish setup to run ' + kinds[node.type].title + ', then try again.')
      }
      if (['comfyui', 'localEdit'].includes(node.type) && !runner.status.models.includes(node.model)) {
        if (!node.model) runner.open()
        return note(
          node.model
            ? 'This model is missing. Pick an installed model or choose Best for this computer.'
            : 'Choose Best for this computer to finish image setup, then run the workflow again.',
        )
      }
      if ((['deployment', 'asset', 'fal'].includes(node.type) || provider === 'fal') && !node.model)
        throw Error('Choose ' + kinds[node.type].title + '.')
    }
    const official = paid.map(({ node }) => node).filter(node => kinds[node.type].provider === 'imagineart')
    const review = official.length
      ? await (await import('./imagineart.js')).review(runner, official, changes ? requests : undefined)
      : undefined
    if (run.disabled || root.hidden || identity(snapshot()) !== identity(graph)) return
    if (
      work.some(({ node }) => ['localEdit', 'ltx', 'wan'].includes(node.type)) &&
      !confirm(
        'Use these prompts and pictures on your connected computer? It may keep copies of the pictures.',
      )
    )
      return note('Cancelled before sending to ComfyUI.')
    if (
      paid.length &&
      !confirm(
        'Continue with ' +
          paid.length +
          ' paid steps? Existing jobs are checked first when resuming. New requests send prompts and any attached images to ' +
          paid
            .map(({ node }) =>
              node.type === 'fal' || kinds[node.type].provider === 'fal' ? node.model :
                kinds[node.type].provider === 'imagineart' ? 'ImagineArt' : node.type,
            )
            .join(', ') +
          '.' + (review?.summary || ''),
      )
    )
      return
    edits.record()
    edits.lock(true)
    revision++
    stopped = false
    controller = new AbortController()
    stop.hidden = false
    run.disabled =
      replay.disabled =
      saved.disabled =
      title.disabled =
      $('[data-preview]').disabled =
      $('[data-hosted]').disabled =
      $('[data-versions]').disabled =
      $('[data-save]').disabled =
      $('[data-import]').disabled =
      $('[data-pack]').disabled =
      $('[data-export]').disabled =
        true
    $('[data-clear-progress]').disabled = true
    $('[data-undo]').inert = $('[data-redo]').inert = true
    $('.wf-board').inert = true
    runView.start(steps)
    let stopDetail, reused = 0
    try {
      // Keep the previous results and resumable job IDs until storage accepts the new run.
      let keeping = await memory.replace(graph, reusable(steps), false, !changes)
      if (!changes) requests.clear()
      completed = undefined
      clearResults()
      if (keeping) $('[data-clear-progress]').hidden = false
      let warning = ''
      const { results, errors } = await execute(steps, cache, registry, {
        requests,
        approvals: review?.approvals,
        checkpoint: async (id) => {
          if (!keeping) return
          try {
            await memory.checkpoint(id)
          } catch {
            keeping = false
            warning = ' · Progress could not be saved. Keep this tab open and save a ZIP.'
          }
        },
        stopped: () => stopped,
        signal: controller.signal,
        report: (node, state, phase) => {
          if (!phase && state === 'Reused') reused++
          if (phase === 'Stopped') stopDetail = state
          runView.report(node, state, phase)
          note(kinds[node.type].title + ' · ' + state)
        },
      })
      completed = { graph, results }
      replay.textContent = errors.length ? 'Retry failed steps' : stopped ? 'Resume' : 'Run changes'
      showResults(results)
      if (inSteps() && results.length && !stopped)
        element(results[0].node.id).scrollIntoView({ block: 'center' })
      const count = results.length
      note(
        (stopped ? 'Stopped' : errors.length ? 'Finished with errors' : 'Completed') +
          ' · ' +
          count +
          ' output' +
          (count === 1 ? '' : 's') +
          ' · ' +
          reused +
          ' reused' +
          (errors.length ? ' · ' + errors.map((e) => e.error).join(' · ') : '') +
          (stopDetail ? ' · ' + stopDetail : '') + warning,
      )
    } finally {
      runView.finish(steps, stopped)
      stop.hidden = true
      run.disabled =
        replay.disabled =
        saved.disabled =
        title.disabled =
        $('[data-preview]').disabled =
        $('[data-hosted]').disabled =
        $('[data-versions]').disabled =
        $('[data-save]').disabled =
        $('[data-import]').disabled =
        $('[data-pack]').disabled =
        $('[data-export]').disabled =
          false
      edits.lock(false)
      $('[data-clear-progress]').disabled = false
      $('[data-undo]').inert = $('[data-redo]').inert = false
      $('.wf-board').inert = false
    }
  }
  $('[data-hosted]').onclick = guard(async () => {
    const { hosted } = await import('./hosted.js')
    if (!root.hidden && !run.disabled && !root.querySelector('.wf-versions'))
      hosted(root, { runner, modules, snapshot, findAsset })
  })
  $('[data-versions]').onclick = guard(async () => {
    const { versions } = await import('./versions.js')
    if (!root.hidden && !run.disabled && !root.querySelector('.wf-versions'))
      versions(root, { snapshot, runner, registry, load, start: guard(() => start(false)) })
  })
  $('[data-preview]').onclick = guard(async () => {
    const graph = snapshot()
    // Snapshot local assets as well as the graph; do not show an out-of-date plan.
    const ticket = revision
    const assets = await savedInputs(graph)
    if (run.disabled || root.hidden || ticket !== revision || identity(snapshot()) !== identity(graph)) return
    if (root.querySelector('.wf-run-preview')) return
    // Match the default model that execution would select, without changing the board.
    for (const node of graph.nodes) {
      if (['comfyui', 'localEdit'].includes(node.type) && !node.model && readyName(runner.status))
        node.model = readyName(runner.status)
    }
    showRunPreview(root, { graph, cache, requests, assets,
      focus: id => inSteps() ? element(id)?.scrollIntoView({ block: 'center' }) : board.focus(id) })
  })
  run.onclick = guard(() => start(false))
  replay.onclick = guard(() => start(true))
  load(starter())
  refresh()
  new ResizeObserver(() => {
    if (!canvas.clientWidth || (canvas.clientWidth === lastWidth && canvas.clientHeight === lastHeight)) return
    restoreView(pendingView)
  }).observe(canvas)
  return async (id) => {
    root.querySelector('.wf-versions')?.close()
    root.querySelector('.wf-run-preview')?.close()
    if (run.disabled) {
      stop.onclick()
      return
    }
    if (id?.startsWith('saved-')) {
      try {
        const name = decodeURIComponent(id.slice(6))
        const copy = savedWorkflows().find((item) => item.name === name)
        if (!copy) return note('This workflow is missing in this browser. Open a template to get started.')
        refresh()
        await openSaved(copy)
      } catch {
        note('Cannot open this copy. Choose another workflow.')
      }
      return
    }
    if (Object.hasOwn(mediaTemplates, id) || ['browser', 'comfyui', 'variants', 'photo', 'imagineart'].includes(id))
      load(template(id))
  }
}
