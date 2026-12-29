import { html } from 'lit-html'
import { when } from './store'

export function workersPanel(data, action) {
  const workers = [data.localWorker, ...(data.workers || [])].filter(Boolean)
  if (!data.localWorker) return html`<p>Update the paired runner to manage workers.</p>`
  return html`<section class="oc-panel">
    <div class="oc-title">
      <h2>Workers</h2>
      <button @click=${action('refreshWorkers')}>Check health</button>
    </div>
    <p>Each worker processes one task at a time. Drain lets active work finish and holds new tasks.
      If a connection drops, OpenFal checks the original worker for a result when it reconnects. It never resends the work.
      A worker keeps at most 32 recovery images for up to 24 hours.</p>
    ${workers.map(worker => html`<div class="oc-entry">
      <b>${worker.name}</b>
      <span>${worker.state}${worker.health === 'offline' && worker.drained ? ' · offline' : ''}</span>
      <span>${worker.name === 'local' ? 'This computer' : worker.lastSeen
        ? 'Last seen ' + when(worker.lastSeen) : 'No heartbeat yet'}</span>
      ${worker.job && worker.health === 'offline' ? html`<strong>Stalled · waiting for the original worker</strong>` : ''}
      ${worker.job && worker.job !== 'warm-up'
        ? html`<a href=${'#local/' + worker.job}>Inspect job →</a>` : ''}
      <button aria-label=${(worker.drained ? 'Resume ' : 'Drain ') + worker.name}
        @click=${action('drainWorker', { name: worker.name, value: !worker.drained })}>
        ${worker.drained ? 'Resume' : 'Drain'}
      </button>
    </div>`)}
    <details>
      <summary>Advanced · Connect your own computers</summary>
      <p>On each trusted computer run <code>node runtime/server.mjs</code>. Keep its pairing token private.
        Forward a different local port to each computer and keep the tunnel open.</p>
      <pre>ssh -N -L 127.0.0.1:8791:127.0.0.1:8789 user@your-computer</pre>
      <p>On this computer, set OPENFAL_WORKERS in the runner’s private environment to a JSON list.
        Replace the token locally and restart the coordinating runner. Use lowercase names, digits and hyphens.
        Use a new token if a peer restarts. Never paste the list into chat or a shared file.</p>
      <pre>[{"name":"east","port":8791,"token":"&lt;peer pairing token&gt;"}]</pre>
      <p>Check health, then select ready peers in Deployments. Each selected computer must have
        the chosen engine and checkpoint. The prompt and settings go to the worker that runs the task.</p>
    </details>
    <div class="oc-actions"><a href="#runners">Runner logs →</a><a href="#usage/fleet">Usage and fleet analytics →</a></div>
  </section>`
}

export function workerPicker(workers, selected, redraw) {
  workers ??= []
  const missing = [...selected].filter(name => !workers.some(w => w.name === name))
  if (!workers.length && !missing.length) return html`<a href="#serverless">Connect more workers →</a>`
  return html`<div>
    <h3>Replicas</h3>
    <p>Leave empty to run on this computer. Each selected worker renders one warm-up image.
      The revision changes only after every selected worker succeeds.</p>
    <div class="oc-actions">
      ${missing.map(name => html`<button type="button" @click=${() => {
        selected.delete(name)
        redraw()
      }}>Remove disconnected worker ${name}</button>`)}
      ${workers.map(w => html`<label>
        <input type="checkbox" name="workers" value=${w.name}
          ?disabled=${w.state !== 'ready' && !selected.has(w.name)}
          .checked=${selected.has(w.name)}
          @change=${(e) => {
            if (e.target.checked) selected.add(w.name)
            else selected.delete(w.name)
            redraw()
          }} />
        ${w.name} · ${w.state}
      </label>`)}
    </div>
    <a href="#serverless">Health and drain controls →</a>
  </div>`
}

const receipts = {
  offline: 'Reconnect the original worker to check its result.',
  running: 'The original worker is still rendering.',
  interrupted: 'The worker restarted. Check its queue before retrying.',
  unknown: 'No receipt found. Check the original worker before retrying.',
  failed: 'The worker confirmed that the render failed.',
  expired: 'Completed on the worker. Its recovery copy expired.',
}
export function recoveryPanel(job, action) {
  if (!job.worker || !['failed', 'interrupted'].includes(job.status)) return ''
  return html`<span>
    ${receipts[job.recovery] || 'Waiting to check ' + job.worker + '.'}
    ${job.checked ? html`<small>Checked ${when(job.checked)}</small>` : ''}
    <button @click=${action('checkReceipt', { id: job.id })}>Check original worker</button>
  </span>`
}
