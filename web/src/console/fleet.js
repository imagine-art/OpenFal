import { html, nothing } from 'lit-html'
import { fleetRows, metrics } from './fleet-metrics.js'
import { elapsed } from './metrics.js'
import { charts } from './charts.js'
import { tile } from './activity.js'
import { day, periodStart, when, usd, exportJSON } from './store.js'

const seconds = ms => ms == null ? '—' : (ms / 1000).toFixed(3) + 's'

export function fleetAnalytics(ctx) {
  const { runner, signal, paint, handle, view } = ctx
  const chart = charts(ctx)
  const fields = { provider: '', endpoint: '', state: '' }
  let data, focus, updated, search = '', period = '', rate = null, invalidRate = false, loading = false
  const load = handle(async () => {
    if (!runner.status) return runner.open()
    if (loading) return
    loading = true
    show()
    try {
      const snapshot = await runner.control({ action: 'summary' })
      if (![snapshot?.apps, snapshot?.jobs, snapshot?.releases].every(Array.isArray))
        throw Error('The runner sent an incomplete summary. Refresh to try again.')
      data = snapshot
      updated = Date.now()
    } finally {
      loading = false
      show()
    }
  })
  const back = html`<button @click=${() => { location.hash = view }}>Browser history</button>`
  function show() {
    if (signal.aborted) return
    const refresh = html`<button @click=${load} ?disabled=${loading}>
      ${!runner.status ? 'Connect runner' : loading ? 'Refreshing…' : 'Refresh fleet'}</button>`
    if (!data) return paint(html`<h1>Fleet analytics</h1>
      <p>Inspect endpoint activity from your local runner.</p>
      <div class="oc-actions">${refresh}${back}</div>`)
    const from = period === 'month' ? periodStart('Monthly') : period ? Date.now() - Number(period) * day : 0
    const rows = fleetRows(data, rate)
    const matches = rows.filter(row => row.at >= from &&
      Object.entries(fields).every(([key, name]) => !name || row[key] === name) &&
      [row.provider, row.endpoint, row.id].join(' ').toLowerCase().includes(search.trim().toLowerCase()))
    const stats = metrics(matches)
    const measured = {
      latency: matches.filter(r => r.state === 'completed' && elapsed(r.at, r.ended) !== null).length,
      wait: matches.filter(r => r.waitMs != null).length,
      execution: matches.filter(r => r.executionMs != null).length,
    }
    const active = matches.find(r => r.id === focus)
    const selector = (label, key) => html`<select aria-label=${label} @change=${e => {
      fields[key] = e.target.value
      show()
    }}>
      <option value="">All ${label.toLowerCase()}s</option>
      ${[...new Set(rows.map(row => row[key]).concat(fields[key]))].filter(Boolean).sort().map(value =>
        html`<option ?selected=${value === fields[key]}>${value}</option>`)}
    </select>`
    paint(html`
      <div class="oc-title">
        <h1>Fleet analytics</h1>
        ${refresh}${back}
        <select aria-label="Period" @change=${e => { period = e.target.value; show() }}>
          <option value="">All recent requests</option>
          <option value="1">Last 24 hours</option>
          <option value="7">Last 7 days</option>
          <option value="month">This month</option>
        </select>
        <button ?disabled=${!matches.length || invalidRate || loading} @click=${() => exportJSON({
          from, updated, measured, runner: fields.provider, endpoint: fields.endpoint, state: fields.state, search,
          hourlyUSD: rate, stats, requests: matches,
        }, 'openfal-fleet')}>Export JSON</button>
      </div>
      <p>Showing ${matches.length} of ${rows.length} recent deployment requests across ${data.apps.length} endpoints.
        Checked ${when(updated)}. The runner returns up to 200 requests.
        Estimates cover recorded execution time, including failed work. Idle time and storage are excluded.
        <a href="#serverless">Manage runners →</a></p>
      <div class="oc-actions">
        ${selector('Endpoint', 'endpoint')}${selector('Runner', 'provider')}${selector('State', 'state')}
        <input type="search" aria-label="Search requests" placeholder="Search requests…" @input=${e => { search = e.target.value; show() }} />
        <label>USD per execution hour<input type="number" min="0" max="1000000" step="any" placeholder="Unpriced"
          @input=${e => {
            invalidRate = !e.target.validity.valid
            rate = invalidRate || e.target.value === '' ? null : e.target.valueAsNumber
            show()
          }} /></label>
        ${invalidRate ? html`<p role="alert">Enter a rate between 0 and 1,000,000 USD or clear the field.</p>` : nothing}
      </div>
      <div class="oc-stats">
        ${tile('Requests', matches.length, stats.completed + ' completed')}
        ${tile('Queue', stats.queued + ' waiting', stats.running + ' running')}
        ${tile('Errors', stats.errors, stats.errorRate == null ? 'No completions or errors' : (stats.errorRate * 100).toFixed(1) + '% of completions and errors')}
        ${tile('Latency · p90', seconds(stats.p90Ms), 'Median ' + seconds(stats.p50Ms) + ' · mean ' + seconds(stats.meanMs))}
        ${tile('Queue wait · p90', seconds(stats.waitP90Ms), stats.executionMs == null ? 'No execution times' : seconds(stats.executionMs) + ' total execution')}
        ${tile('Estimated spend', stats.estimatedUSD == null ? '—' : usd.format(stats.estimatedUSD),
          rate == null ? 'Enter an hourly rate' : usd.format(rate) + ' per hour · ' + measured.execution + ' of ' + matches.length + ' priced')}
      </div>
      <p>Latency covers ${measured.latency} of ${stats.completed} completions.
        ${measured.wait} requests have a recorded wait and ${measured.execution} have an execution time.</p>
      ${chart(matches,show)}
      ${matches.length ? html`<div class="oc-table">
        <table>
          <thead><tr><th>Endpoint</th><th>Runner</th><th>Status</th><th>Submitted</th><th>Latency</th>
            <th>Wait</th><th>Execution</th><th>Estimate</th><th>Request ID</th></tr></thead>
          <tbody>${matches.map(r => html`<tr @click=${() => { focus = r.id; show() }}>
            <td><button class="oc-link">${r.endpoint}</button></td><td>${r.provider}</td>
            <td><span class="oc-pill" data-state=${r.state}>${r.state}</span></td><td>${when(r.at)}</td>
            <td>${seconds(elapsed(r.at, r.ended))}</td>
            <td>${seconds(r.waitMs)}</td><td>${seconds(r.executionMs)}</td>
            <td>${r.estimate == null ? '—' : usd.format(r.estimate)}</td><td>${r.id.slice(0, 12)}</td>
          </tr>`)}</tbody>
        </table>
      </div>` : html`<p>No matching requests. <a href="#deployments">Submit an endpoint request →</a></p>`}
      ${active ? html`<div class="oc-detail">
        <div class="oc-title"><h3>Request details</h3><button @click=${() => { focus = null; show() }}>Close</button></div>
        <p>${data.jobs.find(job => job.id === focus)?.error}</p>
        <a href=${'#local/' + active.id}>Inspect in local queue →</a>
        <pre>${JSON.stringify(active, null, 2)}</pre>
      </div>` : nothing}`)
  }
  if (runner.status) return load()
  show()
}
