import { html, nothing } from 'lit-html'
import { download } from './store.js'

const modes = {
  service: 'Private web service',
  queue: 'Queue workers',
  batch: 'Parallel batch',
}
const predictors = html`<details><summary>Advanced · Connect a custom model</summary>
  <p>To blur your own picture with the included example, install Docker and Cog on the paired
    computer. Use a local Docker context and start Docker. Set <code>OPENFAL_COG_BLUR=1</code>
    on the runner, restart it and reconnect. Choose <b>Blur a picture</b> under Run a custom model.</p>
  <p>For an existing Cog service, set OPENFAL_COG_SERVICES on the runner to a list like this,
    then restart and reconnect.</p>
  <pre>[{"id":"blur","url":"http://127.0.0.1:5001"}]</pre>
  <p>For a remote worker, use its trusted HTTPS address. To authenticate with a bearer token,
    add "tokenEnv":"OPENFAL_COG_TOKEN_BLUR" to the entry and set that variable privately on
    the paired computer. Keep credentials out of the address. Use a dedicated token per service.</p>
  <p>For a worker you deployed here, use an approved private gateway to its service.
    Keep its internal address private. Review network and storage access first.</p>
</details>`
const setup = html`<details><summary>Advanced · Connect your Kubernetes cluster</summary>
  <p>On the paired computer, install kubectl and authenticate with a trusted context.
    Grant only the necessary permissions in a dedicated namespace. Use a separate context for each target region.
    Set OPENFAL_CLUSTER_PROFILES to a JSON array on the runner, then restart and reconnect.</p>
  <pre>[{
  "id": "photo-studio",
  "region": "west",
  "context": "my-cluster",
  "namespace": "studio",
  "kind": "service",
  "image": "your-registry/path@sha256:&lt;64 hex digits&gt;",
  "gpu": 1,
  "limit": 2
}]</pre>
  <p>Use an existing non-root container pinned by digest. Each profile owns a resource named openfal- plus its ID.
    A service uses Knative Serving and a cluster-only address. Set port and health for your HTTP server
    (defaults 5000 and /health-check). If required, enable Knative’s volume and security features.
    A batch uses Kubernetes indexed jobs. Its program must use JOB_COMPLETION_INDEX to select work.
    A queue uses KEDA with a Prometheus queue-depth metric. Add prometheus (HTTPS server address) and query
    to that profile. Each job must take and finish work from your queue.</p>
  <p>For optional credentials, supply secret as the name of an existing Kubernetes Secret, never its value.
    For cached model weights, supply volume as a claim name mounted read-only at /models.
    Container networking follows your cluster’s network policies. Review access before enabling changes
    with OPENFAL_CLUSTER_WRITE=1. Charges and storage follow the account behind your context.</p>
</details>`

export async function clusterPanel({ paint, runner, note, handle, signal }) {
  const heading = html`<h1>Cluster workloads</h1>
    <p>Run approved model containers in your own region, scale workers and inspect startup problems.</p>`
  if (!runner.status) return paint(html`${heading}<button class="oc-main" @click=${runner.open}>Connect runner</button>${predictors}${setup}`)
  const call = (task, body) => runner.control({ action: 'cluster', task, ...body })
  let profiles, writable, profile, state, logs, predictor, busy = ''
  const work = (title, run) => handle(async event => {
    if (busy || signal.aborted) return
    busy = title
    try {
      const task = run(event)
      draw()
      await task
    } finally {
      busy = ''
      draw()
    }
  })
  async function inspect() {
    state = logs = undefined
    state = await call('inspect', { id: profile.id })
  }
  async function change(task, details) {
    const action = task === 'deploy' ? 'Deploy or update' : task === 'stop' ? 'Remove and stop' : 'Switch all traffic on'
    if (!confirm(action + ' ' + profile.id + ' in ' + profile.region + '?\n' +
      (task === 'stop' ? 'This removes the workload and its workers. Save outputs first.' :
        'Your cluster may charge for running workers. Review the result before retrying.'))) return
    const version = state.resource?.version || null
    state = logs = undefined
    const message = await call(task, { id: profile.id, version, confirm: profile.id, ...details })
    note(message.message)
    await inspect()
  }
  const start = work('Checking your cluster and submitting…', e => {
    const values = Object.fromEntries([...new FormData(e.currentTarget)].map(([key, value]) => [key, Number(value)]))
    return change('deploy', { values })
  })
  function form() {
    if (!writable) return html`<p>Read-only access. See Advanced to allow changes.</p>`
    if (profile.kind === 'batch' && state.resource) return nothing
    return html`<form class="oc-form" @submit=${start}>
      <div class="oc-actions">
        <label>Maximum workers<input type="number" name="replicas" value="1" min="1" max=${profile.limit} required /></label>
        ${profile.kind === 'batch' ?
          html`<label>Total tasks<input type="number" name="completions" min="1" max="500" value="1" required /></label>` :
          html`<label>Workers to keep warm<input type="number" name="minimum" min="0" max=${profile.limit} value="0" required /></label>
          <label>${profile.kind === 'service' ? 'Concurrent requests per worker' : 'Queued items per worker'}
            <input type="number" name="target" min="1" max="500" value="1" required /></label>`}
      </div>
      <p>The cluster checks this setup before applying changes. Running workers may cost money.</p>
      <button class="oc-main" ?disabled=${!!busy}>${state.resource ? 'Update workload' : 'Start workload'}</button>
    </form>`
  }
  function overview() {
    const item = state.resource
    return html`<div class="oc-panel">
      <h2>${modes[profile.kind]} · ${profile.id}</h2>
      <p>${profile.region} · ${profile.gpu} GPU per worker · up to ${profile.limit} workers
        ${profile.secret ? ' · dedicated secret' : ''}${profile.volume ? ' · model storage' : ''}</p>
      <details><summary>Approved image</summary><pre>${profile.image}</pre></details>
      ${item ? html`<p>Created ${new Date(item.created).toLocaleString()}</p>
        ${item.url ? html`<p>Internal service address</p><pre>${item.url}</pre>` : nothing}
        ${item.conditions.map(c => html`<p>${c.type} · ${c.status} ${c.reason || ''}</p>`)}
        ${profile.kind === 'batch' ? html`<p>${item.active ?? '—'} active · ${item.succeeded ?? '—'} complete · ${item.failed ?? '—'} failed</p>` : nothing}
        ${state.revisions.map(rev => {
          const routes = item.traffic?.filter(t => t.revisionName === rev.name)
          const percent = routes?.length && routes.every(t => Number.isFinite(t.percent))
            ? routes.reduce((sum, t) => sum + t.percent, 0) : null
          return html`<div class="oc-entry"><b>${rev.name}</b>
            <span>${rev.ready ? 'Ready' : 'Unavailable'} · ${percent == null ? 'Traffic share unavailable' : percent + '% of traffic'}</span>
            ${writable && rev.ready && percent !== 100 ? html`<button ?disabled=${!!busy}
              @click=${work('Switching traffic…', () => change('rollback', { revision: rev.name }))}>Use this revision</button>` : nothing}
          </div>`
        })}
      ` : html`<p>No workload with this name.</p>`}
      ${form()}
      ${item && writable ? html`<button ?disabled=${!!busy} @click=${work('Requesting removal…', () => change('stop'))}>
        Stop and remove workload</button>` : nothing}
    </div>
    <div class="oc-panel">
      <h2>Workers</h2>
      ${!state.pods.length ? html`<p>No workers returned. Refresh to check for changes.</p>` : nothing}
      ${state.pods.map(pod => html`<div class="oc-entry">
        <b>${pod.name}</b><span>${pod.phase} · ${pod.state || (pod.ready ? 'Ready' : 'Not ready')}</span>
        <span>${pod.node || 'Waiting for placement'}</span>
        <button ?disabled=${!!busy} @click=${work('Loading worker logs…', async () => {
          logs = undefined
          logs = { pod: pod.name, ...(await call('logs', { id: profile.id, pod: pod.name })) }
        })}>View logs</button>
      </div>`)}
      ${logs ? html`<h3>${logs.pod} · latest 500 lines</h3><pre>${logs.logs || 'No logs returned.'}</pre>
        <button @click=${() => download(new Blob([logs.logs]), logs.pod + '.txt')}>Save logs</button>
        <button @click=${() => { logs = undefined; draw() }}>Close logs</button>` : nothing}
    </div>`
  }
  function draw() {
    paint(html`${heading}
      ${predictor || html`<button ?disabled=${!!busy} @click=${work('Opening custom models…', async () => {
        const { cogPanel } = await import('./cog.js')
        predictor = await cogPanel({ call, handle, signal })
      })}>Run a custom model</button>`}
      ${predictors}
      ${setup}
      ${!profiles?.length ? html`<p>To manage Kubernetes workloads, connect a cluster under Advanced.</p>` :
        html`<div class="oc-actions">
          <label>Workload and region<select ?disabled=${!!busy} @change=${event => {
            profile = profiles.find(p => p.id === event.target.value)
            state = logs = undefined
            draw()
          }}>
            ${profiles.map(p => html`<option value=${p.id}>${p.id} · ${p.region}</option>`)}
          </select></label>
          <button ?disabled=${!!busy} @click=${work('Checking workers…', inspect)} class="oc-main">
            ${state ? 'Refresh status' : 'Check workload'}</button>
        </div>`}
      <p role="status">${busy}</p>
      ${state ? overview() : nothing}`)
  }
  const settings = await call('profiles')
  profiles = settings.profiles
  writable = settings.writable
  profile = profiles[0]
  draw()
}
