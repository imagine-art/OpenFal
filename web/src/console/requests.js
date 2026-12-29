import { liveQuery } from 'dexie'
import { html, nothing } from 'lit-html'
import { safeLog, unresolved } from '../history/submissions.js'
import { validRequest } from '../history/lifecycle.js'
import { charts } from './charts.js'
import { completionSeconds, elapsed, isError, waiting } from './metrics.js'
import { videoReview } from './video-review.js'
import { chargePanel } from './charges.js'
import { quoted, telemetry } from '../models/charges.js'
import { tile } from './activity.js'
import { db, reconcileSubmission, list, when, periodStart, day, usd, exportJSON } from './store.js'
import './requests.css'

const active = ['queued', 'in_queue', 'in_progress', 'running', 'cancel requested']
const expired = ['expired', 'unavailable']
const duration = row => {
  if (row.recovered || !['completed', 'failed', 'cancelled', 'canceled'].includes(row.state)) return '—'
  const ms = elapsed(row.at, row.ended)
  return ms == null ? '—' : (ms / 1000).toFixed(2) + 's'
}
function estimate(row) {
  if (row.refunded) return 'Refunded'
  if (row.state === 'not submitted') return 'No charge'
  if (row.billable) return quoted(row) !== null ? usd.format(quoted(row)) : 'Unpriced'
  return ['browser', 'editor', 'sprite', 'comfyui', 'local'].includes(row.provider) ? 'Local' : 'Unknown'
}
const state = (name) => html`<span class="oc-pill" data-state=${name}>${name.replaceAll('_', ' ')}</span>`
const pageSize = 12

export function requests(ctx) {
  const { signal, paint, root, handle, note } = ctx
  const { view } = ctx
  const dashboard = view === 'dashboard'
  const plot = view === 'usage' || dashboard ? charts(ctx) : null
  const video = videoReview(ctx, show)
  const billing = chargePanel(ctx, show)
  const filters = { period: '', query: '', provider: '', status: '', endpoint: '' }
  let selected = ctx.id,
    rows = [],
    unavailable = false,
    page = 0,
    picture,
    pictureError,
    assetKey,
    assets,
    opener
  function open(id, button) {
    if (signal.aborted) return
    const dialog = root.querySelector('dialog')
    if (!id) dialog?.close()
    note('')
    video.clear()
    selected = id
    if (button) opener = button
    history.replaceState(null, '', '#' + view + (id ? '/' + id : ''))
    show()
    if (!id) {
      const target = opener?.isConnected ? opener : root.querySelector('[type=search]')
      target?.focus()
      opener = undefined
    }
  }
  function watchPicture(key) {
    if (assetKey === key) return
    assets?.unsubscribe()
    assetKey = key
    picture = undefined
    pictureError = false
    if (key)
      assets = liveQuery(() => db.assets.get(key)).subscribe({
        next(asset) {
          if (assetKey !== key) return
          picture = asset && !asset.deletedAt ? asset : null
          show()
        },
        error() {
          if (assetKey !== key) return
          pictureError = true
          show()
        },
      })
  }
  function details(row) {
    const imagine = row.imagineart && '#imagineart/' + encodeURIComponent(row.input.model)
    const recoverable =
      !row.direct && ['fal', 'local'].includes(row.provider) &&
      row.endpoint !== 'fal-ai/flux-lora-fast-training' &&
      row.external &&
      validRequest(row.endpoint, row.external)
    const canReopen =
      !row.localVideo && row.input && ['browser', 'sprite', 'comfyui', 'fal', 'imagineart', 'replicate'].includes(row.provider)
    const events = row.events?.length ? row.events : [{ state: row.state, at: row.ended }]
    const wait = waiting(row)
    const pending = active.includes(row.state)
    return html` <div class="or-heading"><strong>${row.endpoint}</strong>${state(row.state)}</div>
      <dl>
        <dt>Request ID</dt>
        <dd>${row.external || row.id}</dd>
        <dt>Attempt</dt>
        <dd>${row.attempt || '—'}</dd>
        <dt>Provider</dt>
        <dd>${row.provider}</dd>
        <dt>${row.recovered ? 'Recovered' : 'Started'}</dt>
        <dd>${when(row.at)}</dd>
        <dt>Duration</dt>
        <dd>${duration(row)}</dd>
        ${wait == null ? nothing : html`<dt>Observed wait</dt><dd>${wait.toFixed(3)}s</dd>`}
        <dt>Estimate</dt>
        <dd>${estimate(row)}</dd>
        ${imagine ? html`
          <dt>Price at submission</dt>
          <dd>${row.quote.credits} credits · ${usd.format(row.quote.total)}</dd>
          ${row.credits != null && !row.refunded ? html`
            <dt>Provider report</dt><dd>${row.credits} credits</dd>
          ` : nothing}
        ` : nothing}
      </dl>
      ${billing(row)}
      ${
        row.input?.prompt
          ? html`<h3>Prompt</h3>
              <p>${row.input.prompt}</p>`
          : nothing
      }
      ${row.input?.usedReference ? html`<p>Attach the original reference again before running.</p>` : nothing}
      ${unresolved(row) ? html`<div class="or-alert">
          <strong>Check before sending again</strong>
          <p>Look for this model and start time in your provider history. The same inputs are on hold in this browser until you check. Closing this page leaves the hold in place.</p>
          ${imagine ? html`<a href=${imagine}>Open ImagineArt history →</a>` : nothing}
          ${(row.provider === 'fal' || imagine && ctx.runner.localApp) && validRequest(row.endpoint, row.id) ? html`<form class="oc-form" @submit=${handle(async (e) => {
            const id = e.target.elements.requestId.value.trim()
            if (imagine) {
              const button = e.target.querySelector('button')
              const message = e.target.querySelector('[role=status]')
              button.disabled = true
              message.textContent = 'Checking ImagineArt history…'
              try {
                if (!validRequest(row.endpoint, id)) throw Error('Enter the generation ID from ImagineArt history.')
                const receipt = await ctx.runner.imagineart({ action: 'status', id }, signal)
                await reconcileSubmission(row.id, id, receipt)
              } catch (error) {
                message.textContent = error.message
              } finally {
                button.disabled = false
              }
              return
            }
            if (!validRequest(row.endpoint, id)) throw Error('Enter the ID from your provider history.')
            await reconcileSubmission(row.id, id)
            if (signal.aborted || selected !== row.id) return
            if (row.endpoint === 'fal-ai/flux-lora-fast-training') location.hash = 'training/' + id
            else ctx.recover(row.endpoint, id)
          })}>
            <label>Provider request ID<input required name="requestId" maxlength="128" /></label>
            <button>Link existing request</button>
            ${imagine ? html`<small role="status"></small>` : nothing}
          </form>` : nothing}
          <button @click=${handle(async () => {
            if (confirm('Did your provider accept the request without a recoverable ID? This keeps the spending reserve.'))
              await reconcileSubmission(row.id, null)
          })}>Accepted without a recoverable ID</button>
          <button @click=${handle(async () => {
            if (confirm('Did you verify the provider did not accept this request? This releases the hold without submitting anything.'))
              await reconcileSubmission(row.id, '')
          })}>I verified it was never accepted</button>
        </div>` : nothing}
      ${row.state === 'failed' ? html`<p class="or-alert">This run failed. ${row.error || 'Check the model and inputs before trying again.'}</p>` : nothing}
      ${row.error && row.state !== 'failed' ? html`<p>${row.error}</p>` : nothing}
      ${expired.includes(row.state) ? html`<p class="or-alert">The result is unavailable or has expired. Look in <a href="#assets">Assets</a> for a saved copy.</p>` : nothing}
      ${pictureError ? html`<p role="alert">Could not read the saved image. Check browser storage.
          <button @click=${() => { assetKey = undefined; show() }}>Retry preview</button></p>`
        : picture ? html`<img alt=${picture.name} src=${picture.data} />`
        : picture === null ? html`<p>The image is no longer in Assets.</p>` : nothing}
      ${row.localVideo ? video.details(row, pending) : nothing}
      <div class="oc-actions">
        ${plot ? html`<a href=${'#requests/' + row.id}>View full request →</a>` : nothing}
        ${picture ? html`<a class="oc-main" href=${'#assets/' + row.asset}>View asset →</a>` : nothing}
        ${canReopen ? html`<button @click=${() => ctx.prefill({ ...row.input, ...(row.provider === 'browser' ? picture?.landscape : {}), provider: row.endpoint === 'mini-pixel-art/l-p1' ? 'sprite' : row.provider })}>Open in Playground</button>` : nothing}
        ${row.endpoint === 'fal-ai/flux-lora-fast-training' && row.external && validRequest(row.endpoint, row.external)
          ? html`<a class="oc-main" href=${'#training/' + row.external}>Open training job</a>`
          : nothing}
        ${row.external && ['fal', 'local'].includes(row.provider) ? html`<a href=${'#hooks/' + encodeURIComponent(row.external)}>Delivery history →</a>` : nothing}
        ${recoverable ? html`<button @click=${() => ctx.recover(row.endpoint, row.external)}>Recover in Queue</button>` : nothing}
        ${imagine && row.external ? html`<a class="oc-main" href=${imagine + '?id=' + encodeURIComponent(row.external)}>
          Open ImagineArt request →
        </a>` : nothing}
      </div>
      ${recoverable && pending ? html`<p>Use Queue to check progress or request cancellation. Checking will not submit a new run.</p>` : nothing}
      ${imagine && pending && row.external ? html`<p>Resume checks in ImagineArt without starting another run. Stopping checks leaves this generation running.</p>` : nothing}
      <h3>Recorded progress</h3>
      <ol>
        ${events.map((event) => html`<li><time>${when(event.at)}</time>${state(event.state)}</li>`)}
      </ol>
      <details>
        <summary>Advanced · request log</summary>
        <pre>${JSON.stringify(row, null, 2)}</pre>
      </details>
      <div class="oc-actions">
        <button @click=${() => exportJSON(row, 'openfal-request')}>Download log</button>
        <button @click=${() => exportJSON(safeLog(row), 'openfal-request-redacted')}>Download without inputs</button>
        <button
          ?disabled=${unresolved(row)}
          @click=${handle(async () => {
            if (
              !confirm(
                'Delete this log and its billing details from browser history? Spending reserves, saved pictures and provider jobs stay in place.',
              )
            )
              return
            await db.runs.delete(row.id)
            if (selected === row.id) open()
          })}
        >
          Delete log
        </button>
      </div>`
  }
  function show() {
    if (signal.aborted || unavailable) return
    const from =
      filters.period === 'month'
        ? periodStart('Monthly')
        : filters.period
          ? Date.now() - Number(filters.period) * day
          : 0
    const query = filters.query.trim().toLowerCase()
    const data = rows.filter(
      (row) =>
        row.at >= from &&
        (!filters.provider || filters.provider === row.provider) &&
        (!filters.endpoint || filters.endpoint === row.endpoint) &&
        (!filters.status || filters.status === row.state) &&
        [row.id, row.external, row.endpoint, row.provider, row.input?.model, row.input?.prompt]
          .join(' ')
          .toLowerCase()
          .includes(query),
    )
    const done = data.filter((row) => row.state === 'completed')
    const timed = done.map(completionSeconds).filter(Number.isFinite)
    const total = timed.reduce((sum, seconds) => sum + seconds, 0)
    const costs = telemetry(data)
    const pages = Math.max(1, Math.ceil(data.length / pageSize))
    page = Math.min(page, pages - 1)
    const visible = data.slice(page * pageSize, (page + 1) * pageSize)
    const focus = selected && rows.find((row) => row.id === selected)
    watchPicture(focus?.asset)
    const choose = (field) => (e) => {
      filters[field] = e.target.value
      page = 0
      show()
    }
    const options = (field, key) =>
      [...new Set([...rows.map((r) => r[key]), filters[field]])]
        .filter(Boolean)
        .sort()
        .map(
          (value) =>
            html`<option value=${value} ?selected=${filters[field] === value}>
              ${value.replaceAll('_', ' ')}
            </option>`,
        )
    paint(
      html`<section class="or-history" aria-label="Request history">
        <div class="oc-title">
          <h1>${dashboard ? 'Dashboard' : view === 'usage' ? 'Usage & analytics' : 'Requests'}</h1>
          ${plot ? html`<button @click=${() => { location.hash = view + '/fleet' }}>Fleet analytics</button>
            <select aria-label="Endpoint" .value=${filters.endpoint} @change=${choose('endpoint')}>
              <option value="">All endpoints</option>${options('endpoint', 'endpoint')}
            </select>` : nothing}
          <select aria-label="Period" .value=${filters.period} @change=${choose('period')}>
            <option value="">All time</option>
            <option value="1">Last 24 hours</option>
            <option value="7">Last 7 days</option>
            <option value="month">This month</option>
          </select>
          <button ?disabled=${!data.length} @click=${() => exportJSON(data, 'openfal-requests')}>
            Export JSON
          </button>
        </div>
        ${dashboard ? html`<p>Create pictures, open saved work and check how your requests are progressing in this browser.</p>
          <div class="oc-actions"><a class="oc-main" href="#agent">Start an image project</a>
            <a href="#assets">Browse assets</a><a href="#workflows">Build a workflow</a><a href="#usage">Explore usage</a>
          </div>` : plot ? html`<p>Compare recorded requests and estimated costs in this browser.
            Estimates use saved provider quotes when available and your reserve otherwise.
            Deleting a log removes it from these totals. <a href="#spending">Spending controls →</a></p>`
          : html`<p>Review local and hosted requests, reopen saved work or check a pending job in Queue.</p>`}
        <div class="oc-stats">
          ${tile('Requests', data.length, 'This browser')}
          ${tile('Completed', done.length, data.filter(isError).length + ' failed or unavailable')}
          ${tile('Mean time', timed.length ? (total / timed.length).toFixed(2) + 's' : '—', timed.length + ' of ' + done.length + ' completions timed')}
          ${tile('Estimated spend', costs.estimated === null ? '—' : usd.format(costs.estimated),
            !costs.count ? 'No hosted requests recorded' : costs.priced + ' of ' + costs.count + ' priced · quotes and reserves')}
          ${plot ? tile('Confirmed charges', costs.total === null ? '—' : usd.format(costs.total),
            !costs.count ? 'No hosted requests recorded' : !costs.charged ? 'No billing records' :
              costs.charged + ' of ' + costs.count + ' with billing records') : nothing}
        </div>
        ${plot ? plot(data, show) : nothing}
        ${plot ? html`<div class="oc-title"><h3>Request history</h3><a href="#spending">Review limits →</a></div>` : nothing}
        <div class="or-filters">
          <input
            type="search"
            aria-label="Search requests"
            placeholder="Search requests…"
            .value=${filters.query}
            @input=${choose('query')}
          />
          <select aria-label="Provider" .value=${filters.provider} @change=${choose('provider')}>
            <option value="">All providers</option>
            ${options('provider', 'provider')}
          </select>
          <select aria-label="State" .value=${filters.status} @change=${choose('status')}>
            <option value="">All statuses</option>
            ${options('status', 'state')}
          </select>
          <button
            @click=${() => {
              for (const field in filters) filters[field] = ''
              page = 0
              show()
            }}
          >
            Reset
          </button>
        </div>
        ${
          data.length
            ? html`<div class="oc-table">
                <table aria-label="Request history">
                  <thead>
                    <tr>
                      <th>Endpoint</th>
                      <th>Status</th>
                      <th>Recorded</th>
                      <th>Duration</th>
                      <th>Estimate</th>
                      <th>Request ID</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${visible.map(
                      (row) =>
                        html`<tr @click=${(e) => open(row.id, e.currentTarget.querySelector('button'))}>
                          <td>
                            <button class="oc-link">${row.endpoint}</button><small>${row.provider}</small>
                          </td>
                          <td>${state(row.state)}</td>
                          <td>${when(row.at)}</td>
                          <td><span>Duration </span>${duration(row)}</td>
                          <td><span>Estimate </span>${estimate(row)}</td>
                          <td title=${row.external || row.id}>${row.external || row.id}</td>
                        </tr>`,
                    )}
                  </tbody>
                </table>
              </div>`
            : html`<p class="oc-empty">
                ${rows.length ? 'No matching requests. Change a filter or reset your search.' : html`There are no requests in this browser. <a href="#playground/browser">Open Playground →</a>`}
              </p>`
        }
        <div class="or-footer">
          <small>Exports include matching prompts and request details across all pages.</small>
          ${
            pages > 1
              ? html`<div>
                  <button
                    ?disabled=${page === 0}
                    @click=${() => {
                      page--
                      show()
                    }}
                  >
                    Previous
                  </button>
                  <span>${page + 1} / ${pages}</span
                  ><button
                    ?disabled=${page + 1 >= pages}
                    @click=${() => {
                      page++
                      show()
                    }}
                  >
                    Next
                  </button>
                </div>`
              : nothing
          }
        </div>
        ${
          selected
            ? html`<dialog
                class="oc-detail"
                aria-labelledby="or-title"
                @cancel=${(e) => {
                  e.preventDefault()
                  open()
                }}
              >
                <div class="oc-title">
                  <h2 id="or-title">Request details</h2>
                  <button autofocus @click=${() => open()}>Close</button>
                </div>
                <div data-console-message class="or-alert" role="alert" hidden></div>
                ${focus ? details(focus) : html`<p>This log is unavailable in this browser. Check the link or choose another request.</p>`}
              </dialog>`
            : nothing
        }
      </section>`,
    )
    const dialog = root.querySelector('dialog')
    if (dialog && !dialog.open) dialog.showModal()
  }
  const subscription = liveQuery(() => list('runs')).subscribe({
    next(data) {
      rows = data
      show()
    },
    error() {
      unavailable = true
      video.clear()
      assets?.unsubscribe()
      paint(html`<h1>Request history</h1>
        <p role="alert">Could not read your requests. Allow storage for this site and reload the page.</p>
        <button @click=${() => location.reload()}>Reload</button>
        <a href="#jobs">Check an existing request by ID →</a>`)
    },
  })
  signal.addEventListener('abort', () => {
    subscription.unsubscribe()
    assets?.unsubscribe()
  })
}
