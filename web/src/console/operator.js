import { setup } from './setup.js'
import { releaseTools } from './release-tools.js'
import { livePanel } from './live.js'
import { html } from 'lit-html'
import { when, saveAsset } from './store'
import { estimator, tile } from './activity.js'
import { workerPicker, workersPanel, recoveryPanel } from './replicas.js'
import { generateUrl } from '../runner.js'
import { charts } from './charts.js'
import { fleetRows } from './fleet-metrics.js'

const runnerURL = new URL(generateUrl)
const intro = {
  serverless: 'Run image jobs on this computer or share the work across computers you trust.',
  deployments: 'Create a named image service that your apps can call with a prompt.',
  local: 'Send a prompt to a local service, follow the job and save the picture.',
}

const labels = {
  serverless: 'Serverless',
  deployments: 'Deployments',
  local: 'Local queue',
  keys: 'API keys',
  hooks: 'Webhooks',
  mcp: 'MCP server',
  compute: 'Compute',
  estimate: 'Estimate a request',
}
export async function operator(ctx) {
  const { paint, view, runner, signal, handle, note } = ctx
  const status = runner.status
  const paired = html`<button @click=${runner.open}>Runner settings</button>`
  const snippet = (code) =>
    html`<pre>${code}</pre>
      <button
        @click=${handle(async () => {
          try {
            await navigator.clipboard.writeText(code)
            note('Copied')
          } catch {
            note('The browser blocked copying. Select the example and copy it manually.')
          }
        })}
      >
        Copy
      </button>`
  const bar = html`<div class="oc-title">
    <h1>${labels[view]}</h1>
    ${status ? paired : ''}
  </div>${intro[view] ? html`<p>${intro[view]}</p>` : ''}`
  if (view === 'compute' || view === 'mcp') return setup(ctx, { bar, snippet })
  if (view === 'estimate')
    return paint(
      html`${bar}
        <div class="oc-panel">
          <h2>Hosted request estimate</h2>
          ${estimator(ctx)}
          <a href="#spending">Manage spending controls →</a>
        </div>
        <div class="oc-panel">
          <h2>Local and browser runs</h2>
          <p>
            No API charges for browser tools or local endpoints. Hardware, electricity and hosted GPU rental
            costs are separate.
          </p>
          <a href="#compute">Calculate compute cost →</a>
        </div>`,
    )
  if (view === 'hooks') return (await import('./hooks.js')).showHooks(ctx, bar)
  if (view === 'keys') return (await import('./keys.js')).keys(ctx, bar)
  if (!status)
    return paint(
      html`${bar}
        <div class=${view === 'serverless' ? 'oc-panel oc-service' : 'oc-panel'}>
          <h2>Start with a landscape</h2>
          <p>Connect the runner, then deploy Landscape Studio to turn a prompt like “Pines at dusk” into a picture. No model download or API key required.</p>
          <button class="oc-main" @click=${runner.open}>Connect this computer</button>
          <p><a href="#compute">Hardware and setup →</a></p>
          <details><summary>Advanced · Start the runner from the repository</summary>
            ${snippet('npm ci --prefix runtime\nnode runtime/server.mjs')}
          </details>
        </div>`,
    )
  const samples = releaseTools(ctx)
  const chart = view === 'serverless' && charts(ctx, true)
  let data, selected = ctx.id, result, rolling = false, revision = 0, timer, updated, refreshError
  let engine = 'landscape', query = '', state = '', submitting = false
  const chosen = new Set()
  const call = (action, body) => runner.control({ action, ...body })
  function closeResult() {
    selected = result = undefined
    window.history.replaceState(null, '', '#' + view)
    show()
  }
  async function refresh() {
    if (signal.aborted) return
    clearTimeout(timer)
    const request = ++revision, target = selected
    try {
      await fetchSnapshot(request, target)
    } catch (error) {
      if (signal.aborted || request !== revision) return
      refreshError = 'Could not refresh. Check the runner connection. ' + error.message
      if (data) show()
      else paint(html`${bar}${retry()}`)
    } finally {
      if (!signal.aborted && request === revision && data && !refreshError &&
          ((view !== 'local' && (data.workers?.length || rolling)) ||
           data.jobs.some(j => ['running', 'queued'].includes(j.status)) ||
           ['running', 'queued'].includes(result?.status))) {
        timer = setTimeout(refresh, 1800)
      }
    }
  }
  const retry = () => html`<div class="oc-actions" role="alert">
    ${refreshError} ${updated ? 'Showing data from ' + when(updated) + '.' : ''}
    <button @click=${handle(refresh)}>Retry refresh</button>
  </div>`
  async function fetchSnapshot(request, target) {
    const next = await call('summary')
    if (signal.aborted || request !== revision) return
    if (![next?.apps, next?.releases, next?.jobs].every(Array.isArray))
      throw Error('The runner sent an incomplete summary.')
    data = next
    updated = Date.now()
    refreshError = undefined
    if (target && target === selected) {
      try {
        const response = await call('result', { id: target })
        if (signal.aborted || request !== revision || target !== selected) return
        result = response
      } catch (error) {
        if (signal.aborted || request !== revision || target !== selected) return
        closeResult()
        note('Could not open this job. Check the request ID or refresh the queue. ' + error.message)
        return
      }
    }
    show()
  }
  const action = (type, body) =>
    handle(async () => {
      await call(type, body)
      await refresh()
    })
  async function submit(name, input, rev) {
    if (submitting) return
    submitting = true
    show()
    try {
      const { id } = await call('submit', { name, input, rev })
      if (!signal.aborted) location.hash = 'local/' + id
    } finally {
      submitting = false
      show()
    }
  }
  const home = () =>
    html`<div class="oc-stats">
      ${tile('Endpoints', data.apps.length)}
      ${tile('Waiting', data.jobs.filter(x => x.status === 'queued').length)}
      ${tile('Running', data.jobs.filter(x => x.status === 'running').length,
        data.localWorker ? 'This computer · ' + data.localWorker.state + ' · ' + (data.workers?.length || 0) + ' peers' : 'Worker details unavailable')}
      ${tile('Completed', data.jobs.filter(x => x.status === 'completed').length)}
    </div><p>Job counts cover ${data.jobs.length} recent requests. Checked ${when(updated)}.</p>`
  async function rollout(operation, payload, targets) {
    if (rolling) return
    if (targets?.length && !confirm('Send settings to ' + targets.join(', ') +
      ' and render a warm-up image on each computer? New prompts will be sent to these workers.')) return
    rolling = true
    show()
    note(targets?.length ? 'Warming replicas…' : 'Updating revision…')
    try {
      const saved = await samples.check({ action: operation, ...payload }, targets)
      note('Activated ' + saved.name + ' v' + saved.rev)
    } finally {
      rolling = false
      await refresh()
    }
  }
  function deployments() {
    const peers = (data.workers || []).filter(w => chosen.has(w.name))
    const models = peers.length
      ? (peers[0].models || []).filter(m => peers.every(w => w.models?.includes(m)))
      : status.comfy ? status.models || [] : []
    const ready = peers.length === chosen.size && peers.every(w => w.state === 'ready')
    return html`<div class="oc-panel">
        <h2>Deploy an endpoint</h2>
        <p>Deploying checks a sample on each selected computer first. Reusing a name switches new jobs only after the sample passes.</p>
        <form
          class="oc-form"
          @submit=${handle(async (e) => {
            const { name, engine, model, prefix, size, seed, sample } = Object.fromEntries(new FormData(e.target))
            const workers = [...chosen]
            await rollout('deploy', {
              name, sample,
              config: {
                engine,
                ...(workers.length && { workers }),
                model: engine === 'landscape' ? '' : model,
                prefix,
                size,
                seed: Number(seed),
              },
            }, workers)
          })}
        >
          ${workerPicker(data.workers, chosen, show)}
          <div class="oc-actions">
            <label
              >Endpoint name<input required name="name" maxlength="48" pattern="[a-z][a-z0-9\\-]{0,47}" value="my-studio"
                title="Start with a lowercase letter. Use lowercase letters, digits and hyphens."
            /></label>
            <label
              >Engine<select name="engine" @change=${e => { engine = e.target.value; show() }}>
                <option value="landscape" ?selected=${engine === 'landscape'}>Landscape Studio · CPU</option>
                <option value="comfyui" ?selected=${engine === 'comfyui'} ?disabled=${!models.length}>ComfyUI</option>
              </select></label
            >
            <label
              >ComfyUI checkpoint<select name="model" ?disabled=${engine !== 'comfyui'} ?required=${engine === 'comfyui'}>
                <option value="">Select for ComfyUI</option>
                ${models.map((m) => html`<option>${m}</option>`)}
              </select></label
            >
          </div>
          ${!models.length ? html`<small>${peers.length ? 'No shared image model on these workers.' : 'No connected image model.'}
            <a href="#compute">Set up ComfyUI →</a></small>` : ''}
          ${ready || rolling ? '' : html`<p>Wait for the selected workers to become ready or clear the unavailable ones.</p>`}
          <label>Sample prompt<input name="sample" required maxlength="1500" value="A red boat on a quiet lake at sunrise" /></label>
          <label
            >Prompt prefix<input
              name="prefix"
              maxlength="500"
              placeholder="Optional instructions for every run"
          /></label>
          <div class="oc-actions">
            <label
              >Size<select name="size">
                <option>wide</option>
                <option>square</option>
                <option>tall</option>
              </select></label
            >
            <label>Seed<input name="seed" type="number" value="42" min="0" max="2147483647" required /></label
            ><button class="oc-main" ?disabled=${rolling || !ready || engine === 'comfyui' && !models.length}>
              ${rolling ? 'Updating…' : chosen.size ? 'Deploy replicas' : 'Deploy locally'}
            </button>
          </div>
        </form>
      </div>
      ${samples.panel}
      ${data.apps.map(
        (a) =>
          html`<div class="oc-panel">
            <div class="oc-title">
              <h2>${a.name} · v${a.rev}</h2>
              <button @click=${action('pause', { name: a.name, value: !a.paused })}>
                ${a.paused ? 'Resume' : 'Pause'}
              </button>
            </div>
            <form
              class="oc-actions"
              @submit=${handle(e => submit(a.name, { prompt: e.target.prompt.value }))}
            >
              <input name="prompt" aria-label=${'Prompt for ' + a.name} required maxlength="1500" placeholder="Test a prompt" /><button
                ?disabled=${!!a.paused || submitting}
                class="oc-main"
              >
                Submit job
              </button>
            </form>
            <details>
              <summary>Revisions and API</summary>
              <p>Each example submits one job. Set STUDIO_TOKEN privately to the pairing token on this computer.</p>
              ${a.paused ? html`<p>Resume this endpoint before submitting jobs to any revision.</p>` : ''}
              ${data.releases
                .filter((r) => r.name === a.name)
                .map(
                  (r) =>
                    html`<div class="oc-entry">
                      <b>v${r.rev}</b
                      ><span
                        >${r.config.engine} · ${r.config.model} · ${r.config.size} · seed ${r.config.seed} ·
                        ${r.config.prefix} · ${r.config.workers?.join(', ') || 'local'}</span
                      >
                      <button
                        ?disabled=${rolling || r.rev === a.rev}
                        @click=${handle(() => rollout('activate', { name: a.name, rev: r.rev }, r.config.workers))}
                      >
                        ${r.rev === a.rev ? 'Active' : r.rev < a.rev ? 'Roll back' : 'Activate'}
                      </button>
                      ${r.sample ? html`<button @click=${samples.reopen(r.name, r.rev)}>View saved sample</button>
                        <details>
                          <summary>Run this exact revision</summary>
                          <p>This example uses v${r.rev} even after you activate a different version.</p>
                          ${snippet('curl ' + runnerURL.origin + '/control -H "Authorization: Bearer $STUDIO_TOKEN" -H "Content-Type: application/json" -d ' +
                            String.fromCharCode(39) + JSON.stringify({ action: 'submit', name: r.name, rev: r.rev, input: { prompt: r.sample } }).replaceAll("'", "'\\''") + String.fromCharCode(39))}
                        </details>` : ''}
                    </div>`,
                )}
              <p>The examples below use the active revision. The control request returns a job ID you can open in <a href="#local">Local queue</a>.</p>
              ${snippet('curl ' + runnerURL.origin + '/control -H "Authorization: Bearer $STUDIO_TOKEN" -H "Content-Type: application/json" -d ' + String.fromCharCode(39) + JSON.stringify({ action: 'submit', name: a.name, input: { prompt: 'A pine forest' } }) + String.fromCharCode(39))}
              <h4>Local queue API</h4>
              <p>
                The submission returns status, cancel and result URLs. Send the same Authorization header
                when checking status or fetching a result with GET. Use PUT to cancel a waiting or running job.
              </p>
              ${snippet('curl ' + runnerURL.origin + '/local/' + a.name + ' -H "Authorization: Key $STUDIO_TOKEN" -H "Content-Type: application/json" -d ' + String.fromCharCode(39) + JSON.stringify({ prompt: 'A pine forest' }) + String.fromCharCode(39))}
              <p>For Node.js, save this as <code>example.mjs</code> in the OpenFal folder and run <code>node example.mjs</code>.</p>
              ${snippet('import { localClient } from "./runtime/local-client.mjs"\nconst client = localClient(process.env.STUDIO_TOKEN, ' + (runnerURL.port || 80) + ')\nconst { data } = await client.subscribe("local/' + a.name + '", { input: { prompt: "A pine forest" } })\nconsole.log(data.images[0].url)')}
              <pre>${JSON.stringify(data.inputSchema, null, 2)}</pre>
            </details>
          </div>`,
      )}`
  }
  const live = view === 'local' && livePanel(ctx, show, refresh)
  // A job on another worker can only be cancelled while it waits.
  const canCancel = (job) => job.status === 'queued' || (job.status === 'running' && !job.worker && !job.stopping)
  function show() {
    if (signal.aborted) return
    const jobs = data.jobs.filter(j => (!state || j.status === state) &&
      [j.name, 'v' + j.rev, j.worker, j.id].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
    const finished = result && !['running', 'queued'].includes(result.status)
    const active = result && data.apps.find(app => app.name === result.name && !app.paused)
    const queue = html`<div class="oc-title">
        <h3>Local requests</h3>
        <button @click=${handle(refresh)}>Refresh</button>
      </div>
      <div class="oc-actions">
        <input type="search" aria-label="Search local jobs" placeholder="Endpoint, worker or request ID"
          .value=${query} @input=${e => { query = e.target.value; show() }}>
        <select aria-label="Job status" @change=${e => { state = e.target.value; show() }}>
          <option value="">All statuses</option>
          ${['queued','running','completed','cancelled','failed','interrupted'].map(value => html`
            <option ?selected=${state === value}>${value}</option>`)}
        </select>
        <small>${jobs.length} of ${data.jobs.length} recent jobs</small>
        ${query || state ? html`<button @click=${() => { query = state = ''; show() }}>Clear filters</button>` : ''}
      </div>
      ${!jobs.length ? html`<p>${query || state ? 'No jobs match those filters.' : 'No local jobs yet. Submit a prompt to see its progress here.'}</p>` : ''}
      ${jobs.map(
        (j) =>
          html`<div class="oc-entry">
            <b>${j.name} v${j.rev}</b><span>${when(j.submitted)}</span><span>${j.status}</span>
            ${recoveryPanel(j, action)}
            ${canCancel(j) ? html`<button @click=${action('cancel', { id: j.id })}>Cancel</button>` : ''}
            ${j.stopping ? html`<span>Stopping…</span>` : ''}
            <button
              @click=${handle(async () => {
                window.history.replaceState(null, '', '#' + view + '/' + j.id)
                result = null
                selected = j.id
                await refresh()
              })}
            >
              Inspect
            </button>
          </div>`,
      )}
      ${
        result
          ? html`<section class="oc-detail" aria-label="Local job">
              <div class="oc-title">
                <h3>${result.name} v${result.rev} · ${result.status}</h3>
                <button @click=${closeResult}>Close</button>
              </div>
              <div class="oc-actions">
                <button @click=${() => ctx.recover('local/' + result.name, result.id)}>Track in Queue</button>
                <a href=${'#hooks/' + result.id}>Delivery history →</a>
              </div>
              <p>Submitted ${when(result.submitted)}<br>
                Started ${when(result.started)} · Finished ${when(result.finished)}<br>
                Worker · ${result.worker || (result.started ? 'This computer' : 'Unassigned')}</p>
              <pre>
${result.id}
${result.body.prompt}
${result.error || ''}</pre>
              ${
                result.image
                  ? html`<img src=${result.image} alt="Local endpoint result" />
                    <div class="oc-actions">
                      <a href=${result.image} download=${result.name + '-v' + result.rev + '.' + result.image.split(';')[0].split('/').at(-1)}>Download picture</a>
                      <button
                        class="oc-main"
                        @click=${handle(async () => {
                          const id = await saveAsset(result.image, result.body.prompt, 'Local queue', {
                            request: result.id, origin: 'local',
                          })
                          if (!signal.aborted) location.hash = 'assets/' + id
                        })}
                      >
                        Save to assets
                      </button>
                    </div>`
                  : ''
              }
              ${canCancel(result) ? html`<button @click=${action('cancel', { id: result.id })}>Cancel job</button>` : ''}
              ${result.stopping ? html`<p role="status">Stopping the render…</p>` : ''}
              ${finished ? html`<div class="oc-actions">
                ${active ? html`<button ?disabled=${submitting} @click=${handle(() => {
                  if (confirm('Submit another job with the same input and workers? The original job may still finish.'))
                    return submit(result.name, result.body, result.rev)
                })}>Run again on v${result.rev}</button>`
                  : html`<a href="#deployments">Resume the endpoint to run again →</a>`}
              <button
                @click=${handle(async () => {
                  if (confirm('Delete stored request and result?')) {
                    await call('remove', { id: result.id })
                    if (signal.aborted) return
                    closeResult()
                    await refresh()
                  }
                })}
              >
                Delete
              </button>
              </div>` : ''}
            </section>`
          : ''
      }`
    paint(html`${bar}${refreshError ? retry() : ''}${view === 'serverless' ? '' : home()}${view === 'deployments' ? deployments()
      : view === 'local' ? html`<a href="#mcp">Connect JavaScript, Python, CLI or MCP →</a>${live(data.apps)}${queue}`
      : html`<section class="oc-panel oc-service">
          <h2>Inference service</h2>
          <p>Deploy a CPU landscape renderer or an installed image model. Each request keeps its settings even after an update.</p>
          <div class="oc-actions">
            <a class="oc-main" href="#deployments">Deploy an endpoint →</a>
            <a href="#usage/fleet">Fleet analytics →</a>
            <a href="#local">Try a live prompt →</a>
          </div>
        </section>
        ${home()}
        ${data.jobs.length ? chart(fleetRows(data, null), show) : ''}
        ${workersPanel(data, action)}
        ${queue}`}`)
  }
  signal.addEventListener('abort', () => clearTimeout(timer), { once: true })
  await refresh()
}
