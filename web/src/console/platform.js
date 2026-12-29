import { html, nothing, render } from 'lit-html'
import { download } from './store.js'
import { groups, selection, label, fieldType, parseFields, initialBody } from './platform-fields.js'
import './platform.css'

const names = {
  models: 'Models', assets: 'Assets', workflows: 'Workflows', storage: 'Storage',
  serverless: 'Apps and logs', compute: 'Compute', keys: 'Access keys', account: 'Account',
  organization: 'Organization', meta: 'Network information',
}
const actions = {
  getMeta: 'Show webhook addresses', getModels: 'Search models', serverlessLogsStream: 'Watch logs',
  serverlessFlushAppQueue: 'Clear the queue', deleteComputeInstance: 'Terminate instance',
  createApiKey: 'Create access key', deleteApiKey: 'Revoke key (legacy)', revokeApiKey: 'Revoke key',
}
const warnings = {
  deleteRequestPayloads: 'This permanently removes the saved request and its output files.',
  updateStorageSettings: 'Load your current settings first. Saving replaces both settings. Clearing file access makes new uploads public.',
  setStorageFileAcl: 'Load the current rules for this file first. Saving replaces all access rules. Allowing everyone makes the file public.',
  signStorageFileUrl: 'Anyone with the new link can open this file until the link expires.',
  serverlessFlushAppQueue: 'This removes all waiting requests for this app.',
  deleteComputeInstance: 'This permanently removes this instance.',
  deleteApiKey: 'This legacy action revokes the key immediately and keeps its audit record.',
  revokeApiKey: 'Applications using this key will immediately lose access.',
}
const title = op => actions[op.id] || label(op.id)
const json = data => JSON.stringify(data, null, 2)

function field({ name, schema, required }, op) {
  const type = fieldType(schema)
  const options = schema.enum || (type === 'boolean' && ['true', 'false'])
  const storedFile = name === 'url' && op.path.startsWith('/storage/files/')
  const suggestion = storedFile ? 'Original upload URL without extra parameters' :
    schema.format === 'date-time' || schema.anyOf?.some(option => option.format === 'date-time')
      ? '2026-12-01T00:00:00Z' : schema.format || ''
  const preset = name === 'Idempotency-Key' ? crypto.randomUUID() :
    op.id === 'getModels' && name === 'limit' ? '10' : ''
  const numeric = ['integer', 'number'].includes(type)
  return html`<label>${name === 'q' ? 'Search terms' : label(name)}${required ? ' *' : ''}
    ${options ? html`<select name=${name} ?required=${required}>
      <option value="">${required ? 'Choose' : 'Default'}</option>
      ${options.map(o => html`<option>${o}</option>`)}
    </select>` : type === 'array' ?
      html`<textarea rows="2" name=${name} ?required=${required} placeholder="One value per line"></textarea>` :
      html`<input name=${name} value=${preset} placeholder=${suggestion} ?required=${required}
        type=${numeric ? 'number' : storedFile ? 'url' : 'text'} step=${type === 'integer' ? '1' : 'any'}
        pattern=${storedFile ? '[^?#]+' : nothing}
        min=${schema.minimum ?? nothing} max=${schema.maximum ?? nothing} />`}
  </label>`
}

function fileBody(file) {
  if (!file?.size || file.size > 11 * 1024 ** 2) throw Error('Choose a nonempty file up to 11 MiB.')
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(Error('Select the file again.'))
    reader.onload = () => resolve({ name: file.name, base64: reader.result.split(',')[1] })
    reader.readAsDataURL(file)
  })
}

export function platform({ id, runner, paint, root, handle, signal, note }) {
  const op = selection(id)
  const group = op.path.split('/')[1]
  const fields = op.params.filter(p => p.place !== 'header')
  const headers = op.params.filter(p => p.place === 'header')
  const requiresKey = op.auth && !runner.status?.providers?.includes('fal')
  const change = op.method !== 'GET' && !['serverlessLogsStream', 'serverlessLogsHistory', 'estimatePricing', 'signStorageFileUrl'].includes(op.id)
  const hasFile = op.input === 'multipart/form-data'
  const dashboard = op.id === 'createApiKey'
  const readBeforeEdit = { updateStorageSettings: 'getStorageSettings', setStorageFileAcl: 'getStorageFileAcl' }[op.id]
  const availability = group === 'compute' ? 'Your account needs compute access.' :
    group === 'organization' && op.id !== 'listOrganizationAuditEvents' ? 'Use a key from the root team of an enabled organization.' :
    op.type === 'text/csv' ? 'Your account needs this enterprise report enabled.' : ''
  const go = event => { location.hash = 'platform/' + event.target.value }
  let pending

  function show(content) {
    if (!signal.aborted) render(content, root.querySelector('.pa-response'))
  }
  function clear() {
    show(html`<p>Results appear here. Only downloads you choose are saved.</p>`)
  }
  async function display(response, form) {
    const status = html`<span class="oc-pill" data-state="completed">HTTP ${response.status}</span>`
    if (!response.ok) {
      const details = await response.json().catch(() => ({}))
      throw Error(details.error || 'Request failed. Check your connection and try again.')
    }
    if (response.status === 204 || !response.body) return show(html`${status}<p>Request completed.</p>`)
    if (op.type === 'text/event-stream') {
      let logs = ''
      const view = () => html`${status}<pre>${logs || 'Waiting for log entries…'}</pre>`
      show(view())
      try {
        for await (const part of response.body.pipeThrough(new TextDecoderStream())) {
          logs = (logs + part).slice(-100000)
          show(view())
        }
      } finally {
        show(html`${status}${logs ? html`<pre>${logs}</pre>` : nothing}
          <p>${logs ? 'Stream ended. Showing up to the last 100,000 characters.' : 'Stream ended without log entries.'}</p>
          ${logs && html`<button @click=${() => download(new Blob([logs]), 'logs.txt')}>Save logs</button>`}`)
      }
      return
    }
    const blob = await response.blob()
    if (signal.aborted) return
    const binary = op.type === 'application/octet-stream'
    const ext = binary ? 'bin' : op.type === 'text/csv' ? 'csv' : op.type === 'application/json' ? 'json' : 'txt'
    const text = binary ? '' : await blob.text()
    const result = text && ext === 'json' ? JSON.parse(text) : undefined
    if (op.id.startsWith('serverlessUpload') && result !== true)
      throw Error('Upload failed. Check the file and destination.')
    const failed = result?.cdn_delete_results?.filter?.(item => item.exception)?.length
    if (failed) note(failed + ' output files could not be deleted. Review the errors below.')
    const filename = binary ? form.elements.namedItem('file').value.split('/').pop() : op.id + '.' + ext
    const cursor = form.elements.namedItem('cursor')
    show(html`<div class="oc-actions">${failed ? html`<span class="oc-pill" data-state="failed">Partial deletion</span>` : status}
      <button @click=${() => download(blob, filename)}>Save ${binary ? 'file' : ext.toUpperCase()}</button>
      ${result?.next_cursor && cursor ? html`<button @click=${() => {
        cursor.value = result.next_cursor
        form.requestSubmit()
      }}>Next page</button>` : nothing}
      <button @click=${clear}>Clear</button></div>
      ${binary ? html`<p>${blob.size.toLocaleString()} bytes ready.</p>` :
        html`<pre>${result ? json(result) : text}</pre>`}`)
  }

  async function currentSettings(event) {
    const form = event.currentTarget.form
    const params = parseFields(fields, new FormData(form))
    if (op.id === 'setStorageFileAcl' && !params.url) throw Error('Enter a file URL first.')
    const controls = form.querySelector('fieldset')
    controls.disabled = true
    try {
      const response = await runner.platform({ operation: readBeforeEdit, params }, signal)
      const settings = await response.json()
      if (!response.ok) throw Error(settings.error || 'Could not read the current settings.')
      form.elements.namedItem('payload').value = json(settings)
      note('Current settings loaded. Review both access and expiry before replacing them.')
    } finally {
      controls.disabled = false
    }
  }

  function edited(event) {
    const key = event.currentTarget.elements.namedItem('Idempotency-Key')
    if (key && key !== event.target) key.value = crypto.randomUUID()
  }

  async function submit(event) {
    if (dashboard || pending) return
    if (!runner.status || requiresKey) return runner.open(true)
    const form = event.currentTarget
    const values = new FormData(form)
    const params = parseFields(op.params, values)
    const request = { operation: op.id, params }
    if (hasFile) request.body = await fileBody(values.get('upload'))
    else if (op.body) {
      try { request.body = JSON.parse(values.get('payload')) }
      catch { throw Error('Check the JSON for missing quotes, commas or brackets.') }
    }
    if (pending || signal.aborted) return
    if (op.id === 'updateStorageSettings' &&
        (!request.body || !['initial_acl', 'expiration_duration_seconds'].every(k => Object.hasOwn(request.body, k))))
      throw Error('Supply both settings. Use null only to reset a setting.')
    if (readBeforeEdit) {
      const acl = op.id === 'setStorageFileAcl' ? request.body : request.body.initial_acl
      if (!(op.id === 'updateStorageSettings' && acl === null) && !['allow', 'forbid', 'hide'].includes(acl?.default))
        throw Error('Load the current settings or choose a default access rule of allow, forbid or hide.')
      if (op.id === 'updateStorageSettings') {
        const seconds = request.body.expiration_duration_seconds
        if (seconds !== null && (!Number.isInteger(seconds) || seconds < 1))
          throw Error('Set expiry to a positive whole number of seconds or null to reset it.')
      }
    }
    const summary = hasFile ? request.body.name : request.body ? json(request.body) : ''
    if (change && !confirm(title(op) + ' on your hosted account?\n' + json(params) + '\n' +
        summary.slice(0, 1500) + '\n' + (warnings[op.id] || 'This changes live data and may be irreversible.'))) return
    if (op.method !== 'GET') request.confirm = true
    pending = new AbortController()
    const stop = root.querySelector('.pa-stop')
    stop.hidden = false
    form.querySelector('fieldset').disabled = true
    show(html`<p>Waiting for the service…</p>`)
    try {
      const response = await runner.platform(request, AbortSignal.any([signal, pending.signal]))
      await display(response, form)
      const key = form.elements.namedItem('Idempotency-Key')
      if (key) key.value = crypto.randomUUID()
    } catch (error) {
      const detail = pending.signal.aborted ? 'Stopped waiting.' :
        error instanceof TypeError ? 'Connection interrupted.' : error.message
      if (op.type !== 'text/event-stream' || !root.querySelector('.pa-response pre')) clear()
      note(detail + (change ? ' Check the account before sending again.' : ''))
    } finally {
      pending = null
      stop.hidden = true
      form.querySelector('fieldset').disabled = false
    }
  }

  paint(html`<div class="oc-title"><h1>Hosted API</h1><span class="oc-pill">api.fal.ai</span></div>
    <p>Search hosted models or manage your account through your computer. Try searching for “upscale”.</p>
    <div class="oc-actions pa-select">
      <label>Area<select @change=${go}>${Object.entries(names).map(([value, text]) =>
        html`<option value=${value} ?selected=${value === group}>${text}</option>`)}</select></label>
      <label>Action<select @change=${go}>${groups.get(group).map(item =>
        html`<option value=${item.id} ?selected=${op === item}>${title(item)}</option>`)}</select></label>
    </div>
    <div class="pa-layout">
      ${dashboard ? html`<div class="oc-panel">
        <h2>Create a hosted key</h2>
        <p>Sign in to the provider to create a key and choose its permissions. Existing API keys cannot create other keys.</p>
        <a class="oc-main" href="https://fal.ai/dashboard/keys" target="_blank" rel="noreferrer">Open key dashboard</a>
        <p>Keep the new key private. Open <b>Start with provider</b> and select fal to use it on this computer.
          <a href="#keys">Check provider setup →</a></p>
        <a href="#platform/listApiKeys">Check your keys</a>
      </div>` : html`<form class="oc-form" autocomplete="off" @input=${edited} @submit=${handle(submit)}>
        <fieldset>
          <h2>${title(op)}</h2>
          ${availability && html`<small>${availability}</small>`}
          ${warnings[op.id] && html`<p role="note">${warnings[op.id]}</p>`}
          ${requiresKey ? html`<p>Requires your own fal key. Close the local app, open <b>Start with provider</b>,
            choose fal and enter the key in the private prompt. Reconnect here.
            <a href="#keys">Check provider setup →</a></p>` :
            html`<p>${op.auth ? 'Uses your connected account.' : 'Public data. No provider key needed.'}
            ${change ? 'You’ll review the change before it is sent.' : ''}</p>`}
          ${fields.length ? html`<div class="pa-fields">${fields.map(p => field(p, op))}</div>` : nothing}
          ${readBeforeEdit && !requiresKey ? html`<button type="button" @click=${handle(currentSettings)}>Load current settings</button>` : nothing}
          ${hasFile ? html`<label>File up to 11 MiB<input type="file" name="upload" required /></label>`
            : op.body ? html`<label>Request body (JSON)<textarea name="payload" spellcheck="false"
              rows="9" required .value=${json(initialBody(op))}></textarea></label>` : nothing}
          <details>
            <summary>Advanced</summary>
            <pre>${op.method} ${op.path}</pre>
            <p>${op.scopes.length ? 'Permissions required · ' + op.scopes.join(', ') :
              op.auth ? 'A valid account key is required.' : 'This request sends no provider credentials.'}</p>
            ${headers.map(p => field(p, op))}
            ${headers.length ? html`<small>Keep this identifier for a retry of the same request only.</small>` : nothing}
            ${op.body && !hasFile ? html`<details><summary>Allowed fields</summary><pre>${json(op.body)}</pre></details>` : nothing}
            ${op.auth ? html`<p>For a manual runner, configure FAL_KEY before startup. Never paste it into this form.</p>` : nothing}
          </details>
          ${!runner.status || requiresKey ? html`<button type="button" class="oc-main"
            @click=${() => runner.open(true)}>Connect runner</button>` :
            html`<button class="oc-main" type="submit">${change ? 'Review change' : title(op)}</button>`}
        </fieldset>
      </form>`}
      <section class="oc-panel" ?hidden=${dashboard}><div class="oc-title"><h2>Response</h2><button class="pa-stop"
        hidden @click=${() => pending?.abort()}>Stop waiting</button></div>
        <div class="pa-response"></div>
      </section>
    </div>`)
  clear()
}
