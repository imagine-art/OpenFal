import { html, nothing } from 'lit-html'
import { keyed } from 'lit-html/directives/keyed.js'
import { localTraining } from './training-local.js'
import { archive } from './image-archive.js'
import { list, saveAsset, usd, when } from './store.js'
import { validPrice } from '../sandbox/engine.js'
import { fileData } from './file-data.js'
import { selectedImages, validateDataset, hostedDataset, trainer, flux, fluxInput, trainingRequest } from './training-data.js'

const storage = 'openfal.training.v1'
const defaults = { base: 'fal', mode: 'style', epochs: 5, seed: 42, selected: [], trigger: 'MYSTYLE', steps: 500, toolkitSteps: 500, prompt: 'A lighthouse at dawn', scale: 1 }
export async function training({ paint, note, runner, handle, signal, samples, id, root }) {
  let draft = { ...defaults }
  try {
    draft = { ...defaults, ...JSON.parse(localStorage.getItem(storage) || '{}') }
  } catch {
    note('Saved settings could not be read. Select pictures to start again.')
  }
  // Some existing drafts stored the training provider in the mode field.
  if (draft.mode === 'local') draft.base = 'local'
  if (draft.mode !== 'subject') draft.mode = 'style'
  if (id || !['local', 'ai-toolkit'].includes(draft.base)) draft.base = 'fal'
  let images = (await list('assets')).filter((a) => !a.deletedAt)
  if (signal.aborted) return
  const previousCount = draft.selected.length
  draft.selected = draft.selected.filter(([key]) => images.some((a) => a.id === key))
  if (draft.selected.length !== previousCount) note('Pictures removed from Assets were left out. Review your selection before training.')
  const history = [draft]
  let cursor = 0
  function save() {
    try {
      localStorage.setItem(storage, JSON.stringify(draft))
      return true
    } catch {
      note('Your settings only apply to this tab. Free some browser storage to save them.')
    }
  }
  function restore(index) {
    if (draft.steps !== history[index].steps || draft.mode !== history[index].mode || draft.base !== history[index].base) price = undefined
    const rights = root.querySelector('[name=rights]')
    if (rights && draft.selected !== history[index].selected) rights.checked = false
    cursor = index
    draft = history[index]
    save()
    show()
  }
  function edit(values) {
    history.splice(cursor + 1, Infinity, { ...draft, ...values })
    if (history.length > 80) history.shift()
    restore(history.length - 1)
  }
  const selected = () => selectedImages(images, draft.selected, draft.trigger.trim())
  const toggle = (key, caption) => {
    const entries = new Map(draft.selected)
    if (caption === undefined) entries.delete(key)
    else entries.set(key, caption)
    edit({ selected: [...entries] })
  }
  async function addImages(files) {
    const entries = new Map(draft.selected)
    if (files.length + entries.size > 30) throw Error('Use up to 30 images per dataset.')
    for (const file of files) {
      const data = file.data || (await fileData(file, 10))
      const key = await saveAsset(data, file.name, 'Training')
      entries.set(key, file.name.slice(0, 950))
    }
    images = (await list('assets')).filter((a) => !a.deletedAt)
    edit({ selected: [...entries] })
  }
  async function records() {
    return (await list('runs')).filter((r) => r.endpoint === trainer && r.external)
  }
  let jobs = await records()
  let requestId = id || jobs[0]?.external || ''
  let job = {}, busy = false, timer, price, uncertain = false
  const stopPolling = () => clearTimeout(timer)
  signal.addEventListener('abort', stopPolling)
  function changeJob(key) {
    stopPolling()
    requestId = key.trim()
    job = {}
    show()
  }
  function connected() {
    if (runner.status?.providers?.includes('fal')) return true
    runner.open(true)
    return false
  }
  async function check(action) {
    if (busy || signal.aborted || !connected()) return
    trainingRequest(requestId)
    if (action === 'cancel' && !confirm('Request cancellation? Work already started may still be billed.')) return
    stopPolling()
    busy = true
    show()
    try {
      job = await runner.train({ action, requestId })
      if (job.warning) note(job.warning)
      if (['IN_QUEUE', 'IN_PROGRESS', 'Cancellation requested'].includes(job.status)) poll()
    } catch (e) {
      note(e.message + ' Check this ID again after reconnecting. This will not start another job.')
    } finally {
      busy = false
      show()
    }
  }
  function poll() {
    stopPolling()
    if (!signal.aborted) timer = setTimeout(() => {
      if (runner.status?.providers?.includes('fal')) check('status').catch(error => note(error.message))
      else note('Reconnect the runner and choose Check status to continue.')
    }, 10000)
  }
  const perform = handle(async (e) => {
    if (busy || !connected()) return
    const form = e.target
    const action = e.submitter?.value
    if (action !== 'submit') return check('status')
    const items = selected(), trigger = draft.trigger.trim(), steps = draft.steps
    validateDataset(items, trigger, form.rights.checked)
    if (requestId || uncertain) throw Error('Resolve your previous request or choose New job first.')
    const charge = price == null ? 'The final price is unknown.' : 'Last estimate ' + usd.format(price) + '. Actual fees may differ.'
    if (!confirm('Upload ' + items.length + ' images and captions to fal for paid FLUX ' + draft.mode + ' training at ' + steps + ' steps? ' + charge)) return
    busy = true
    show()
    try {
      const body = await hostedDataset(items, trigger, steps)
      if (signal.aborted) return
      uncertain = true
      const reply = await runner.train({ ...body, mode: draft.mode })
      requestId = trainingRequest(reply.request_id)
      uncertain = false
      job = { status: 'Accepted' }
      jobs = await records()
      poll()
    } catch (e) {
      note(e.message + (uncertain ? ' Check your provider history before starting another paid run.' : ''))
    } finally {
      busy = false
      show()
    }
  })
  const estimate = handle(async () => {
    if (!connected() || busy) return
    busy = true
    show()
    try {
      // Only send the training options for this quote. Never upload pictures to price a run.
      price = validPrice(await runner.estimate({ endpoint: trainer, input: { steps: draft.steps, is_style: draft.mode === 'style' } }))
      if (price == null) note('No complete quote for these settings. Check your provider before paying.')
    } catch (e) {
      price = undefined
      throw e
    } finally {
      busy = false
      show()
    }
  })
  const useWeights = handle(async () => {
    const trigger = jobs.find((r) => r.external === requestId)?.training?.trigger ?? draft.trigger
    const input = fluxInput(job.url, trigger, draft.prompt, draft.scale)
    const { openModel } = await import('../gallery.js')
    if (!signal.aborted) openModel(flux, input)
  })
  const trainers = new Map()
  let previousBase, local
  function show() {
    if (signal.aborted) return
    const changed = previousBase !== draft.base
    if (changed) {
      previousBase = draft.base
      local?.clear()
      local = undefined
      if (draft.base !== 'fal') {
        stopPolling()
        if (!trainers.has(draft.base)) trainers.set(draft.base,
          localTraining({ runner, signal, note, handle, root, show, selected, edit, engine: draft.base }))
        local = trainers.get(draft.base)
      } else if (['IN_QUEUE', 'IN_PROGRESS', 'Accepted', 'Cancellation requested'].includes(job.status)) poll()
    }
    const chosen = new Map(draft.selected)
    paint(html`<div class="oc-title"><h1>Train a style or subject</h1><a href="#assets">Manage pictures →</a></div>
      <p>Teach an image model your look with pictures and short descriptions, then use it for new scenes.</p>
      <div class="oc-actions">
        <label>Import pictures<input type="file" multiple ?disabled=${busy} accept="image/jpeg,image/png,image/webp"
          @change=${handle(async (e) => {
            const files = [...e.target.files]
            e.target.value = ''
            await addImages(files)
          })}></label>
        ${!images.length && samples?.length ? html`<button @click=${handle(() => addImages(samples.map((data, i) => ({ data, name: 'Illustrated landscape ' + (i + 1) }))))}>Try sample landscapes</button>` : nothing}
        <button ?disabled=${busy} @click=${() => {
          if (save()) note('Selection and settings saved in this browser. Keep the source pictures in Assets.')
        }}>Save selection and settings</button>
        <button ?disabled=${busy || cursor === 0} @click=${() => restore(cursor - 1)}>Undo</button>
        <button ?disabled=${busy || cursor === history.length - 1} @click=${() => restore(cursor + 1)}>Redo</button>
        <button ?disabled=${!chosen.size} @click=${handle(() => archive(selected(), true))}>Export dataset · ${chosen.size}</button>
        <button ?disabled=${!chosen.size} @click=${handle(() => {
          if (!confirm('Delete the saved selection and captions? Original pictures stay in Assets.')) return
          history.splice(0, history.length, { ...draft, selected: [] })
          restore(0)
        })}>Delete dataset</button>
      </div>
      <p>Changes save in this browser. The trigger word is included in each exported caption.</p>
      <div class="oc-grid">${images.map((a) => html`<div class="oc-panel">
        <img src=${a.data} alt=${a.name} loading="lazy">
        <label><input type="checkbox" ?disabled=${busy} .checked=${chosen.has(a.id)}
          @change=${(e) => toggle(a.id, e.target.checked ? a.name.slice(0, 950) : undefined)}>Include image</label>
        ${chosen.has(a.id) ? html`<textarea aria-label="Caption" ?disabled=${busy} maxlength="950" .value=${chosen.get(a.id)}
          @input=${(e) => toggle(a.id, e.target.value)}></textarea>` : nothing}
      </div>`)}
      </div>
      <div class="oc-actions">
        <label>Base model<select ?disabled=${busy} @change=${(e) => edit({base:e.target.value})}>
          <option value="ai-toolkit" ?selected=${draft.base === 'ai-toolkit'}>Z-Image · AI Toolkit on Linux</option>
          <option value="fal" ?selected=${draft.base === 'fal'}>FLUX · fal key and payment</option>
          <option value="local" ?selected=${draft.base === 'local'}>Z-Image · This Mac</option>
        </select></label>
        <label>Trigger word<input name="trigger" ?disabled=${busy} .value=${draft.trigger} maxlength="32" @input=${(e) => edit({trigger:e.target.value})}></label>
      </div>
      ${local ? keyed(draft.base, local.controls(draft)) : html`<form class="oc-panel oc-form" @submit=${perform}>
        <h3>FLUX · Paid training on fal</h3>
        <p>Use <a href="https://github.com/imagine-art/OpenFal#provider-keys" target="_blank" rel="noreferrer">your own fal key ↗</a> to upload 3–30 pictures and captions, up to 10 MB total. The cost depends on the training steps.</p>
        <small>${draft.mode === 'style' ? 'Style training uses the trigger word. Choose Subject to use the individual captions during training.' :
          'Subject training uses the captions and a trigger word for each image.'}</small>
        <div class="oc-actions">
          <label>Train a<select name="mode" ?disabled=${busy} @change=${e => edit({mode:e.target.value})}>
            <option value="style" ?selected=${draft.mode === 'style'}>Style</option>
            <option value="subject" ?selected=${draft.mode === 'subject'}>Subject</option>
          </select></label>
          <label>Training steps<select name="steps" ?disabled=${busy} @change=${(e) => {
            price = undefined
            edit({ steps:Number(e.target.value) })
          }}>${[500,1000,1500].map((n) => html`<option ?selected=${draft.steps===n}>${n}</option>`)}</select></label>
          <button type="button" ?disabled=${busy} @click=${estimate}>Estimate cost</button>
          ${price == null ? nothing : html`<span>Estimated ${usd.format(price)}</span>`}
          <label><input type="checkbox" name="rights" ?disabled=${busy}>I have permission to upload and train on these images.</label>
          <button type="submit" value="submit" ?disabled=${busy || !!requestId || uncertain} class="oc-main">Review training</button>
          ${requestId || uncertain ? html`<button type="button" ?disabled=${busy} @click=${() => {
            if (uncertain && !confirm('Did you check your fal history? A previous submission may still be running.')) return
            uncertain = false
            changeJob('')
          }}>New job</button>` : nothing}
        </div>
        ${jobs.length ? html`<label>Saved jobs<select ?disabled=${busy} @change=${(e) => changeJob(e.target.value)}>
          <option value="" ?selected=${!jobs.some((r) => r.external === requestId)}>Choose a job</option>
          ${jobs.map((r) => html`<option value=${r.external} ?selected=${r.external === requestId}>${r.training?.trigger || 'FLUX'} · ${when(r.at)}</option>`)}
        </select></label>` : nothing}
        <label>Training request ID<input name="request" .value=${requestId} ?disabled=${busy} @input=${(e) => changeJob(e.target.value)}></label>
        <div class="oc-actions">
          <button type="submit" value="status" ?disabled=${busy || !requestId}>Check status</button>
          <button type="button" ?disabled=${busy || !requestId || !!job.url} @click=${handle(() => check('cancel'))}>Request cancellation</button>
          <span role="status">${busy ? 'Working…' : job.status?.replaceAll('_',' ')}${job.position != null ? ' · Queue position ' + job.position : ''}</span>
        </div>
        ${job.logs?.length ? html`<details><summary>Advanced · training log</summary><pre>${job.logs.join('\n')}</pre></details>` : nothing}
        ${job.url ? html`<div class="oc-actions">
          <a href=${job.url} rel="noreferrer" target="_blank" download>Download weights ↗</a>
          ${job.config ? html`<a href=${job.config} rel="noreferrer" target="_blank">Training settings ↗</a>` : nothing}
          <label>Sample description<input .value=${draft.prompt} @input=${(e) => edit({prompt:e.target.value})}></label>
          <label>Strength<input type="number" min="0" max="2" step="0.1" .value=${String(draft.scale)} @change=${(e) => edit({scale:Number(e.target.value)})}></label>
          <button type="button" @click=${useWeights}>Use style in FLUX Playground</button>
        </div>` : nothing}
      </form>`}`)
    if (changed && runner.status) local?.inspect()
    local?.plot().catch(() => note('Could not draw the loss chart. Refresh this job.'))
  }
  document.querySelector('body > dialog')?.addEventListener('close', () => {
    show()
    if (runner.status) local?.inspect()
  }, {signal})
  show()
}
