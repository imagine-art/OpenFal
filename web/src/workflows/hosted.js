import { html, nothing, render } from 'lit-html'
import Dexie from 'dexie'
import { editorHistory } from './edits.js'
import { fileData } from '../console/file-data.js'
import { db, exportJSON } from '../console/store.js'
import { address, hostedBody, inputFields, runInput, toHosted, withFallback } from './hosted-document.js'
import { describe, runningSteps } from './events.js'
import { template } from './graph.js'
import { draftName } from './saved.js'
import './versions.css'

const drafts = new Dexie('openfal-hosted-drafts')
drafts.version(1).stores({ projects: 'name' })
const pretty = (data) => JSON.stringify(data, null, 2)
function parse(text) {
  try {
    const data = JSON.parse(text)
    if (data && typeof data === 'object' && !Array.isArray(data)) return data
  } catch {
    throw Error('The JSON could not be read. Check the quotes, commas and brackets.')
  }
  throw Error('Review the JSON. Use an object with named fields.')
}
function files(output) {
  const urls = new Set()
  JSON.stringify(output, (_, value) => {
    if (typeof value === 'string' && /^https:\/\//i.test(value) && URL.canParse(value)) urls.add(value)
    return value
  })
  return [...urls].map((url, i) => html`<a href=${url} rel="noopener noreferrer" target="_blank">Open file ${i + 1} ↗</a> `)
}

export function hosted(root, { runner, modules, snapshot, findAsset = async (id) => {
  const row = await db.assets.get(id)
  return row && !row.deletedAt ? row : undefined
} }) {
  const dialog = document.createElement('dialog')
  dialog.className = 'wf-versions wf-hosted'
  dialog.setAttribute('aria-label', 'Hosted workflows')
  root.append(dialog)
  let project, opened, history, busy, streaming, job, message = '', saved = [], results = [], query, cursor, events = []
  const cancellations = new Map()
  const ready = () => runner.status?.providers?.includes('fal')
  async function cancel(step) {
    if (cancellations.has(step.request_id) || !runningSteps(events).includes(step)) return
    if (!confirm('Ask the provider to stop this step? Other steps may continue and charges may still apply.')) return
    cancellations.set(step.request_id, 'Sending request…')
    draw()
    try {
      const receipt = await modules.operations.cancel(step.app_id, step.request_id)
      cancellations.set(step.request_id, receipt.status || 'Cancellation requested')
    } catch (error) {
      cancellations.delete(step.request_id)
      if (runningSteps(events).includes(step)) note(error.message)
    } finally {
      if (dialog.isConnected) draw()
    }
  }
  const $ = (s) => dialog.querySelector(s)
  dialog.onclose = () => { job?.abort(); dialog.remove() }
  const note = (text) => { message = text; $('[aria-live]').textContent = text }
  const action = (fn) => async (e) => {
    if (busy) return
    busy = true
    const target = e.currentTarget
    job = new AbortController()
    note('Working…')
    draw()
    try {
      await fn(target, job.signal)
      if (message === 'Working…') note('')
    } catch (error) {
      note(job.signal.aborted
        ? 'Stopped watching. Work may still be running. Check provider history before trying again.'
        : error.message)
    } finally {
      busy = streaming = false
      job = undefined
      if (dialog.isConnected) draw()
    }
  }
  async function platform(operation, params, body) {
    if (!ready()) throw Error('Connect a fal key first.')
    const response = await runner.platform({ operation, params, ...(body && { body, confirm: true }) }, job.signal)
    const data = await response.json()
    if (!response.ok) throw Error(data.error || 'Check workflow access and try again.')
    return data
  }
  async function find(more = false) {
    const search = $('[data-query]').value.trim()
    const append = more && search === query
    const data = await platform('listWorkflows', { limit: 20, ...(search && { search }), ...(append && { cursor }) })
    query = search
    results = [...(append ? results : []), ...data.workflows]
    cursor = data.has_more && data.next_cursor
    if (!results.length) note('No workflows matched this search.')
  }
  function select(body, inputs, remote) {
    const values = inputs || Object.fromEntries(Object.entries(inputFields(body.contents))
      .map(([key, spec]) => [key, spec?.default ?? (spec?.type === 'boolean' ? false : '')]))
    project = {
      name: body.name, title: body.title, text: pretty(body.contents), inputs: pretty(values), shared: false,
      remote: remote && { ...remote, original: pretty(body.contents) },
    }
    events = []
    opened = undefined
    history.reset()
    draw()
  }
  async function open(path) {
    const { workflow } = await platform('getWorkflow', address(path))
    select(workflow, null, { path: workflow.user_nickname + '/' + workflow.name, shared: workflow.is_public })
  }
  async function convert(graph) {
    const { body, inputs } = await toHosted(graph, modules.schema, findAsset)
    select(body, inputs)
    note('Review the inputs below. Pictures from the canvas stay local until you confirm a run.')
  }
  function documentBody() {
    return hostedBody({
      name: project.name, title: project.title,
      contents: { ...parse(project.text), name: project.name }, is_public: project.shared,
    })
  }
  async function publish() {
    const body = documentBody()
    const visibility = body.is_public ? 'publicly visible to anyone' : 'private to your account'
    if (!confirm('Create a workflow ' + visibility + '? Its definition includes all fixed settings, links and any embedded media.')) return
    const inputs = parse(project.inputs)
    const { workflow } = await platform('createWorkflow', {}, body)
    const draft = opened
    select(workflow, inputs, { path: workflow.user_nickname + '/' + workflow.name, shared: workflow.is_public })
    opened = draft
    note('Created ' + project.remote.path + '. Check its visibility before sharing the link.')
  }
  async function run(_, signal) {
    const { remote } = project
    if (!remote || remote.original !== project.text) throw Error('Create a hosted copy to run these changes.')
    const endpoint = 'workflows/' + remote.path
    const input = runInput(parse(project.text), parse(project.inputs))
    if (new Blob([JSON.stringify(input)]).size > 16 * 1024 ** 2 - 1024)
      throw Error('Reduce the size of your pictures to fit the 16 MB request limit.')
    if (!confirm('Pay for ' + endpoint + '? The provider receives your inputs and pictures. Each model and backup may incur charges.')) return
    events = []
    streaming = true
    note('Waiting for the first step…')
    draw()
    await runner.streamWorkflow({ endpoint, input, confirm: true }, signal, (event) => {
      events.push(event)
      note(describe(event))
      draw()
    })
    const output = events.findLast((e) => e.type === 'output')?.output
    if (output == null) throw Error('No final result arrived. Check your provider history before trying again.')
    project.lastOutput = output
    note('Workflow completed. Open or save the final result below.')
  }
  function update(key, value) {
    project[key] = value
    history.record()
    draw()
  }
  function edit(key) {
    return (e) => update(key, e.target.value)
  }
  function backup(id, node) {
    const current = node.config?.fallbacks?.[0]
    const apply = action((button) => {
      const section = button.closest('details')
      const endpoint = section.querySelector('input').value.trim()
      const on = section.querySelector('select').value.split(',')
      const change = button.hasAttribute('data-remove') ? null : {
        endpoint, input: parse(section.querySelector('textarea').value), on,
      }
      update('text', pretty(withFallback(parse(project.text), id, change)))
      note(change ? 'Backup saved in this draft. Create a hosted copy to use it.' : 'Removed the backup from the draft.')
    })
    return html`<details><summary>${node.app} · ${current ? 'Edit backup' : 'Add a backup model'}</summary>
      <small>Use an endpoint with the same output fields. It may incur an extra charge.</small>
      <label>Backup endpoint<input .value=${current?.endpoint || ''} placeholder="owner/model"></label>
      <label>When to use it<select .value=${Array.isArray(current?.on) && current.on.length === 1
        ? current.on[0] : current ? 'server_error,policy' : 'server_error'}>
        <option value="server_error">Server error</option><option value="policy">Policy response</option>
        <option value="server_error,policy">Either</option>
      </select></label>
      <label>Advanced · Backup inputs<textarea rows="4" .value=${pretty(current?.input || node.input)}></textarea></label>
      <button @click=${apply}>Apply backup</button>
      ${current ? html`<button data-remove @click=${apply}>Remove backup</button>` : nothing}
    </details>`
  }
  function editor() {
    if (!project) return nothing
    const { remote, text, name, title, shared } = project
    let contents, inputs, problem
    try {
      contents = parse(text)
      inputs = parse(project.inputs)
    } catch (error) {
      problem = (contents ? 'Run inputs' : 'Definition') + ' · ' + error.message
    }
    const published = remote && remote.original === text
    return html`<section class="wfv-version">
      ${remote ? html`<h3>${remote.shared ? 'Public' : 'Private'} · ${remote.path}</h3>
        <code>https://fal.run/workflows/${remote.path}</code>
        <button @click=${action(async () => {
          await navigator.clipboard.writeText('https://fal.run/workflows/' + remote.path)
          note('Copied the endpoint. Calls require an authorised key.')
        })}>Copy endpoint</button>
        ${published ? nothing : html`<p>The saved endpoint uses the previous steps. Publish a new copy to run edits.</p>`}` : nothing}
      <label>Title<input maxlength="256" .value=${title} @change=${edit('title')}></label>
      <label>Short name for new copy<input maxlength="128" .value=${name} @change=${edit('name')}></label>
      ${Object.entries(contents?.nodes || {}).map(([id, node]) => node?.type === 'run' ? backup(id, node) : nothing)}
      ${inputs && Object.entries(inputs).map(([key, value]) => {
        const set = (v) => update('inputs', pretty({ ...inputs, [key]: v }))
        const spec = inputFields(contents)[key]
        const label = typeof spec?.title === 'string' ? spec.title : key.replaceAll('_', ' ')
        if (spec?.type === 'boolean' || typeof value === 'boolean')
          return html`<label><input type="checkbox" .checked=${value === true} @change=${(e) => set(e.target.checked)}> ${label}</label>`
        if (['number', 'integer'].includes(spec?.type) || typeof value === 'number')
          return html`<label>${label}<input type="number" step=${spec?.type === 'integer' ? '1' : 'any'}
            .value=${value} @change=${(e) => set(e.target.value === '' ? '' : e.target.valueAsNumber)}></label>`
        if (typeof value !== 'string') return nothing
        const picture = /^data:image\/(?:png|jpeg|webp);base64,/i.test(value)
        return html`${picture ? html`<img alt=${label} width="100" src=${value}>
          <button @click=${() => set('')}>Remove picture</button>` :
          html`<label>${label}<input .value=${value} @change=${(e) => set(e.target.value)}></label>`}
          ${/image|photo|picture/i.test(key) ? html`<label>Choose a picture for ${key}
            <input type="file" accept="image/png,image/jpeg,image/webp" @change=${action(async (el) => {
              if (el.files[0]) set(await fileData(el.files[0]))
              el.value = ''
            })}></label>` : nothing}`
      })}
      ${problem ? html`<p role="alert">${problem} Open Advanced to correct it.</p>` : nothing}
      <details><summary>Advanced · Workflow and input JSON</summary>
        <label>Definition<textarea rows="12" .value=${text} @change=${edit('text')}></textarea></label>
        <label>Run inputs<textarea rows="6" .value=${project.inputs} @change=${edit('inputs')}></textarea></label>
      </details>
      <button data-save @click=${action(async () => {
        if (!name.trim()) throw Error('Enter a short name first.')
        await drafts.transaction('rw', drafts.projects, async () => {
          const free = draftName(name, await drafts.projects.toCollection().primaryKeys(), opened)
          if (free !== name) update('name', free)
          await drafts.projects.put({ ...project, events, journal: history.journal() })
        })
        opened = project.name
        saved = await drafts.projects.toCollection().primaryKeys()
        note(opened === name
          ? 'Saved the draft and inputs in this browser.'
          : 'Saved the draft as ' + opened + '. Your other draft named ' + name + ' is unchanged.')
      })}>Save draft</button>
      <button @click=${action(() => exportJSON({
        workflow: documentBody(), inputs: parse(project.inputs),
      }, name + '-with-inputs'))}>Export with inputs and pictures</button>
      <button @click=${action(() => exportJSON(documentBody(), name))}>Export definition</button>
      <button @click=${action(() => exportJSON(parse(project.inputs), name + '-inputs'))}>Export inputs</button>
      <label>Visibility for new copy<select .value=${shared ? 'public' : 'private'}
        @change=${(e) => update('shared', e.target.value === 'public')}>
        <option value="private">Private</option><option value="public">Public</option>
      </select></label>
      ${ready() ? html`
        <button ?disabled=${!!problem} @click=${action(publish)}>Create hosted copy</button>
        ${published ? html`<button class="primary" ?disabled=${!!problem} @click=${action(run)}>Run hosted · paid</button>` : nothing}`
        : html`<p>Connect a fal key above to publish this draft or run it.</p>`}
    </section>`
  }
  function draw() {
    render(html`<header><h2>Hosted workflows</h2><button aria-label="Close" @click=${() => dialog.close()}>×</button></header>
      <p>Publish connected fal models or run an existing workflow with your own key. Runs cost money.</p>
      <p aria-live="polite" .textContent=${message}></p>
      <button data-stop-stream ?hidden=${!streaming} @click=${() => job?.abort()}>Stop watching · jobs may continue</button>
      <fieldset ?disabled=${busy}>
        ${!ready() ? html`<p>Connect a key with workflow read and write access to open or create hosted copies.</p>
          <button @click=${() => { modules.operations.connect(); document.querySelector('body > dialog')?.addEventListener('close', draw, { once: true }) }}>Connect a fal key</button>` :
          html`<div class="wfv-save"><label>Search your workflows<input data-query></label>
            <button @click=${action(() => find())}>Search</button></div>
            ${results.map((r) => html`<button @click=${action(() => open(r.user_nickname + '/' + r.name))}>${r.title} · ${r.name}</button>`)}
            ${cursor ? html`<button @click=${action(() => find(true))}>Show more</button>` : nothing}
            <div class="wfv-save"><label>Owner/name or endpoint<input data-path placeholder="team/demo"></label>
            <button @click=${action(() => open($('[data-path]').value))}>Open</button></div>`}
        <button @click=${action(() => convert(snapshot()))}>Use canvas</button>
        <button @click=${action(() => {
          const graph = template('remix')
          graph.name = 'Morning edit'
          Object.assign(graph.nodes[1], { type: 'fal', model: 'fal-ai/flux/schnell' })
          return convert(graph)
        })}>Try a two-step example</button>
        <label>Import fal workflow<input type="file" accept=".json" @change=${action(async (el) => {
          const file = el.files[0]
          el.value = ''
          if (!file || file.size > 16 * 1024 * 1024) throw Error('Choose a workflow JSON file up to 16 MB.')
          const draft = parse(await file.text())
          select(hostedBody(draft), draft.workflow && draft.inputs ? parse(pretty(draft.inputs)) : null)
        })}></label>
        ${saved.length ? html`<label>Open draft<select @change=${action(async (el) => {
          const entry = await drafts.projects.get(el.value)
          if (!entry) throw Error('This draft was removed. Choose another workflow.')
          const { events: previous = [], journal, ...draft } = entry
          project = draft
          events = previous
          opened = entry.name
          el.value = ''
          history.reset(journal)
        })}><option value="" disabled selected>Choose a saved copy</option>${saved.map((n) => html`<option>${n}</option>`)}</select></label>` : nothing}
        <button data-undo>Undo</button><button data-redo>Redo</button>
        ${editor()}
      </fieldset>
      ${(ready() ? runningSteps(events) : []).map((step) => html`
        <button ?disabled=${cancellations.has(step.request_id)} @click=${() => cancel(step)}>
          ${cancellations.get(step.request_id) || 'Cancel step'} · ${step.node_id}
        </button>`)}
      ${project?.lastOutput && !events.some((e) => e.type === 'output')
        ? html`<p>Previous successful run · ${files(project.lastOutput)}
            <button @click=${() => exportJSON(project.lastOutput, 'previous-result')}>Save previous result</button></p>`
        : nothing}
      <ol data-events>${events.map((event) => html`<li>${describe(event)}
        ${event.output != null ? html`${files(event.output)}
          <button @click=${() => exportJSON(event.output, event.node_id || 'result')}>Save ${event.type === 'output' ? 'result' : 'step'} JSON</button>
          <details><summary>Inspect output</summary><pre>${pretty(event.output)}</pre></details>` : nothing}
      </li>`)}</ol>`, dialog)
  }
  // Keep history commands inside this editor while the canvas sits behind it.
  dialog.addEventListener('keydown', (e) => {
    e.stopPropagation()
    if (busy && (e.ctrlKey || e.metaKey) && /^[yz]$/i.test(e.key)) e.preventDefault()
  })
  draw()
  history = editorHistory(dialog, {
    limit: 12,
    read() {
      if (!project) return
      const { lastOutput, ...copy } = project
      return copy
    },
    apply(value) {
      project = { ...value, lastOutput: project.lastOutput }
      draw()
    },
  })
  history.reset()
  drafts.projects.toCollection().primaryKeys().then((names) => {
    saved = names
    if (dialog.isConnected && !busy) draw()
  }).catch(() => note('Browser storage unavailable. Export your workflow before closing.'))
  dialog.showModal()
}
