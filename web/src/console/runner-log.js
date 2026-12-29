import { html } from 'lit-html'
import { exportJSON, when } from './store.js'
import { eventGroups, timeline, shellCommand, workerTimes } from '../../../runtime/control/run-events.mjs'

export async function runnerLog({ runner, id, signal, paint, note, root, handle }) {
  let data, sampledAt, chart, timer, busy = false, live = false, newest
  let query = '', level = '', worker = '', range, selected = Number(id)
  let notificationStatus = '', clipboardFallback = '', chartVersion = 0
  const copy = async text => {
    try {
      await navigator.clipboard.writeText(text)
      clipboardFallback = ''
      note('Copied')
    } catch {
      clipboardFallback = text
    }
    show()
  }
  const chooseRange = bucket => { range = bucket; show() }
  const alerts = handle(async e => {
    live = e.target.checked
    notificationStatus = ''
    if (!live) {
      clearTimeout(timer)
      return show()
    }
    try {
      const permission = window.Notification?.permission === 'default'
        ? await Notification.requestPermission() : window.Notification?.permission
      if (permission !== 'granted')
        notificationStatus = 'Errors will appear here. Enable browser notifications for desktop alerts.'
    } catch {
      notificationStatus = 'This browser could not enable desktop notifications. Errors will appear here.'
    }
    if (live && !signal.aborted) {
      show()
      await refresh()
    }
  })
  async function refresh() {
    if (busy || signal.aborted) return
    busy = true
    note('')
    clearTimeout(timer)
    show()
    try {
      const next = await runner.control({ action: 'summary' })
      if (!Array.isArray(next?.events) || !Array.isArray(next?.jobs))
        throw Error('This runner did not send a complete activity log.')
      data = next
      sampledAt = Date.now()
      if (signal.aborted) return
      const issues = timeline(data).filter(row => row.level === 'error' && row.idx > newest)
      if (live && newest !== undefined && issues.length) {
        const alert = issues.length + ' new errors. Filter by Error to check the affected requests.'
        note(alert)
        if (window.Notification?.permission === 'granted') {
          try {
            new Notification('OpenFal runner logs', { body: alert })
          } catch {
            notificationStatus = 'Desktop notification failed. Check new errors on this page.'
          }
        }
      }
      newest = data.events[0]?.idx || 0
    } catch (error) {
      live = false
      note('Could not refresh. Check the paired runner. ' + error.message)
    } finally {
      busy = false
      if (!signal.aborted) {
        show()
        if (live) timer = setTimeout(refresh, 10000)
      }
    }
  }
  function show() {
    if (signal.aborted) return
    const version = ++chartVersion
    chart?.destroy()
    const workers = data ? [data.localWorker, ...(data.workers || [])].filter(Boolean) : []
    const all = data ? timeline(data) : []
    const matches = all.filter(row => (!level || level === row.level) && (!worker || worker === row.worker)
      && [row.id, row.kind, row.worker, row.app].join(' ').toLowerCase().includes(query.toLowerCase()))
    const groups = eventGroups(matches)
    const workerNames = new Set([...workers.map(w => w.name), ...all.map(row => row.worker), worker].filter(Boolean))
    if (range && !groups.some(group => group.from === range.from && group.to === range.to)) range = undefined
    const visible = matches.filter(row => (!selected || selected === row.idx) &&
      (!range || row.at >= range.from && row.at < range.to))
    const drain = data?.logDrain
    paint(html`<h1>Runner logs</h1>
      <p>See what happened to each request, from the moment it joined the queue to its result.</p>
      <div class="oc-actions">
        ${!runner.status ? html`<button class="oc-main" @click=${runner.open}>Connect runner</button>` :
          html`<button class="oc-main" ?disabled=${busy} @click=${refresh}>${busy ? 'Checking…' : 'Refresh logs'}</button>`}
        ${data ? html`<label><input type="checkbox" .checked=${live} @change=${alerts} />
          Check every 10 seconds and notify me of errors while this page is open</label>` : ''}
      </div>
      ${live && notificationStatus ? html`<p role="status">${notificationStatus}</p>` : ''}
      ${data ? html`<section class="oc-panel">
        <div class="oc-title"><h2>Workers</h2><a href="#serverless">Manage workers →</a></div>
        <p>Checked ${when(sampledAt)}. Activity covers ${data.jobs.length} recent requests.
          Busy time includes work in progress and finished jobs with recorded start and end times.</p>
        ${workers.map(slot => {
          const stats = workerTimes(slot.name, data.jobs, sampledAt)
          return html`<div class="oc-entry">
          <b>${slot.name}</b><span>${slot.state}</span>
          <span>${slot.lastSeen ? 'Last seen ' + when(slot.lastSeen) : slot.name === 'local' ? 'This computer' : 'Waiting for connection'}</span>
          ${stats ? html`<span>${stats.count} started · ${(stats.busy / 1000).toFixed(1)}s busy
            ${stats.percent == null ? '' : '(' + stats.percent.toFixed(1) + '% since ' + when(stats.start) + ')'}
          </span>` : html`<span>No recorded activity</span>`}
          <button @click=${() => { worker = slot.name; query = level = ''; selected = range = undefined; show() }}>Show ${slot.name} events</button>
        </div>`})}
        <a href="#cluster">Startup and logs for cluster workers →</a>
        <a href="#usage/fleet">View usage and waiting times →</a>
      </section>
      <section class="oc-panel">
        <div class="oc-title"><h2>Recent changes</h2>
          <button ?disabled=${!visible.length} @click=${() => exportJSON(visible, 'runner-events')}>Export visible events</button>
        </div>
        <p>Search the last 100 changes for an app name, request ID or action like “deployed”.</p>
        <div class="oc-actions">
          <input type="search" aria-label="Search events" .value=${query} placeholder="App, request or action"
            @input=${e => { query = e.target.value; selected = range = undefined; show() }}/>
          <select aria-label="Severity" @change=${e => { level = e.target.value; selected = range = undefined; show() }}>
            <option value="" ?selected=${!level}>All levels</option>
            ${['info', 'warning', 'error'].map(l => html`<option value=${l} ?selected=${l === level}>${l}</option>`)}
          </select>
          <select aria-label="Worker" @change=${e => { worker = e.target.value; selected = range = undefined; show() }}>
            <option value="" ?selected=${!worker}>All workers</option>
            ${Array.from(workerNames, name => html`<option ?selected=${worker === name}>${name}</option>`)}
          </select>
          <button @click=${() => { worker = level = query = ''; selected = range = undefined; show() }}>Clear filters</button>
        </div>
        ${matches.length && !selected ? html`
          <div style="height:155px"><canvas aria-label="Event counts by time. Select a bar to filter."></canvas></div>
          <select aria-label="Time range" @change=${e => chooseRange(groups[e.target.value])}>
            <option value="" ?selected=${!range}>All times</option>
            ${groups.map((bucket, i) => html`<option value=${i} ?selected=${range?.from === bucket.from}>
              ${when(bucket.from)} – ${when(bucket.to - 1)} · ${bucket.total}
            </option>`)}
          </select>
        ` : ''}
        ${visible.length ? visible.map(row => html`<div class="oc-entry">
          <span>${when(row.at)}</span><b>${row.level} · ${row.kind}</b>
          <span>${row.job ? row.app + ' v' + row.revision + ' ' + row.worker : row.id}</span>
          ${row.job ? html`<a href=${'#local/' + row.job}>Inspect ${row.job} →</a>` : ''}
          <button @click=${handle(() => copy(location.href.split('#')[0] + '#runners/' + row.idx))}>Copy event link</button>
        </div>`) : html`<p>${selected ? 'That event is outside the recent history on this runner.' :
          all.length ? 'No matching events. Try clearing filters.' : 'No changes yet. Deploy an app or submit a request to see events.'}</p>`}
        <small>Links need access to the same runner and work while the event is in recent history.</small>
      </section>` : ''}
      <details class="oc-panel">
        <summary>Advanced · Send events to another service</summary>
        <p>Set OPENFAL_LOG_DRAIN on the runner to your trusted OpenTelemetry HTTP logs address, for example
          http://127.0.0.1:4318/v1/logs. Restart the runner. This sends future local event names, times and IDs without prompts or outputs.</p>
        ${drain ? html`<p>${drain.issue || drain.host + ' · since restart · sent ' + drain.sent + ' · failed or dropped ' + drain.rejected}</p>` : ''}
        <a href="#hooks">Choose events and set up signed webhooks →</a>
      </details>
      <details class="oc-panel"><summary>Advanced · Hosted runners</summary>
        <p>Use your own account with permission to read app logs.</p>
        ${!runner.status?.providers?.includes('fal') ? html`<button @click=${() => runner.open(true)}>Connect your fal key</button>` :
          html`<div class="oc-actions">
            <a href="#platform/serverlessListAppEvents">Startup and app events →</a>
            <a href="#platform/serverlessGetRunnerHistory">Runner history →</a>
            <a href="#platform/serverlessLogsHistory">Find logs and tracebacks →</a>
            <a href="#platform/serverlessLogsStream">Watch live logs →</a>
            <a href="#platform/serverlessGetMetrics">Measurements →</a>
          </div>`}
        <p><a href="https://fal.ai/dashboard/drains" target="_blank" rel="noreferrer">Configure hosted log drains as an admin ↗</a></p>
        <h3>Open a hosted shell</h3>
        <p>Requires an authorized account. In your terminal, install the
          <a href="https://github.com/fal-ai/fal" rel="noreferrer" target="_blank">fal CLI</a>,
          sign in with <code>fal auth login</code> and run <code>fal runners list</code>.
          Copy the shell command below and run it in the same terminal. Access is checked by the provider. Use macOS or Linux for an interactive session.</p>
        <form class="oc-actions" @submit=${handle(e => copy(shellCommand(e.currentTarget.elements.runnerId.value.trim())))}>
          <label>Runner ID<input name="runnerId" required maxlength="128" /></label>
          <button>Copy shell command</button>
        </form>
      </details>
      ${clipboardFallback ? html`<dialog aria-label="Copy manually" @cancel=${() => { clipboardFallback = ''; show() }}>
        <p>The browser blocked copying. Select and copy this text.</p>
        <pre>${clipboardFallback}</pre>
        <button @click=${() => { clipboardFallback = ''; show() }}>Close</button>
      </dialog>` : ''}`)
    const dialog = root.querySelector('dialog')
    if (dialog && !dialog.open) dialog.showModal()
    const canvas = root.querySelector('canvas')
    if (canvas) import('chart.js/auto').then(({ default: Chart }) => {
      if (!canvas.isConnected || signal.aborted || version !== chartVersion) return
      chart?.destroy()
      chart = new Chart(canvas, {
        type: 'bar',
        data: {
          labels: groups.map(bucket => new Date(bucket.from).toLocaleTimeString()),
          datasets: [
            { label: 'Errors', data: groups.map(g => g.errors), backgroundColor: '#ff917f' },
            { label: 'Other changes', data: groups.map(g => g.total - g.errors), backgroundColor: '#b59bff' },
          ],
        },
        options: {
          animation: false, maintainAspectRatio: false,
          scales: { x: { stacked: true }, y: { stacked: true, ticks: { precision: 0 } } },
          onClick: (_, hits) => { if (hits.length) chooseRange(groups[hits[0].index]) },
        },
      })
    }).catch(() => note('The chart could not load. You can still select a time below.'))
  }
  signal.addEventListener('abort', () => { clearTimeout(timer); chart?.destroy() })
  if (runner.status) await refresh()
  else show()
}
