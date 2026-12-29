import { html, render, nothing } from 'lit-html'
import { liveQuery } from 'dexie'
import { db, list, when, exportJSON } from '../console/store.js'
import { unresolved } from './submissions.js'
import { addEvent, validRequest, requestPage, queueError } from './lifecycle.js'
import './queue.css'

async function recordProgress(endpoint, external, state) {
  const provider = endpoint.startsWith('local/') ? 'local' : 'fal'
  return db.transaction('rw', db.runs, async () => {
    const existing = await db.runs
      .where('provider')
      .equals(provider)
      .filter((r) => r.endpoint === endpoint && r.external === external)
      .first()
    const row = existing || {
      id: crypto.randomUUID(),
      at: Date.now(),
      external,
      endpoint,
      provider,
      state,
      billable: false,
      recovered: true,
    }
    addEvent(row, state)
    await db.runs.put(row)
    return row
  })
}
const events = (row) =>
  html`<details>
    <summary>Progress</summary>
    <ol>
      ${(row.events || [{ state: row.state, at: row.at }]).map((e) => html`<li><time>${when(e.at)}</time> ${e.state.replaceAll('_', ' ')}</li>`)}
    </ol>
  </details>`

export function mountQueue(root, { operations, output, showModel }) {
  const active = new Map(),
    latest = new Map()
  const prior = root.querySelector('#priorRequests'),
    records = root.querySelector('#records'),
    form = root.querySelector('#recover'),
    filter = root.querySelector('.q-filter'),
    note = root.querySelector('.q-notice')
  let rows = [],
    page = 0,
    subscription,
    pending
  const resumeKey = 'openfal.queue.auto'
  let automatic = false
  try {
    automatic = localStorage.getItem(resumeKey) === '1'
  } catch {
    note.textContent = 'Automatic checks are off. Allow site storage to remember your preference.'
  }
  const resumeWaiting = () => {
    if (root.hidden || !automatic || pending) return
    const waiting = requestPage(rows, active, { state: 'pending' })
    for (const { endpoint, external } of waiting.items)
      if (operations.ready(endpoint)) track(endpoint, external)
  }
  const connect = (endpoint, id) => {
    if (!validRequest(endpoint, id)) {
      note.textContent = 'Check the model name and request ID.'
      return
    }
    if (!operations.ready(endpoint)) {
      pending = { endpoint, id }
      note.textContent = endpoint.startsWith('local/')
        ? 'Connect this computer to check this request.'
        : 'Connect your fal account to check this request.'
      operations.connect(endpoint)
      return
    }
    pending = undefined
    note.textContent = ''
    track(endpoint, id)
    show()
  }
  form.onsubmit = (e) => {
    e.preventDefault()
    connect(form.elements[0].value.trim(), form.elements[1].value.trim())
  }
  filter.onsubmit = (e) => e.preventDefault()
  filter.oninput = () => {
    page = 0
    show()
  }
  function show() {
    const { items, count, current, pages } = requestPage(rows, active, {
      term: filter.elements.query.value,
      state: filter.elements.state.value,
      page,
    })
    page = current
    const uncertain = rows.filter(unresolved)
    render(
      html`${uncertain.length ? html`<section class="job">
            <h2>Check with your provider</h2>
            <p>These requests have no reply yet. Verify them before paying again.</p>
            ${uncertain.map((row) => html`<p><a href=${'#requests/' + row.id}>${row.endpoint} · ${when(row.at)} →</a></p>`)}
          </section>` : nothing}
        <label>
          <input type="checkbox" .checked=${automatic} @change=${(e) => {
            automatic = e.target.checked
            try { localStorage.setItem(resumeKey, automatic ? '1' : '0') } catch {
              note.textContent = 'Your preference only applies to this tab.'
            }
            resumeWaiting()
            show()
          }} />
          Resume waiting requests (up to 12 at a time) on this device when I open Queue and connect
        </label>
        <div class="q-heading">
          <h2>Recent requests</h2>
          <span>${count} saved</span>
        </div>
        ${
          items.length
            ? items.map(
                (row) =>
                  html`<article class="q-record">
                    <button
                      type="button"
                      title=${row.external}
                      @click=${() => connect(row.endpoint, row.external)}
                    >
                      <span>${row.endpoint}</span><code>${row.external}</code
                      ><span class="q-state">${row.state.replaceAll('_', ' ')}</span
                      ><time>${when(row.at)}</time>
                    </button>
                    <div>${events(row)}<a href=${'#requests/' + row.id}>Details</a></div>
                  </article>`,
              )
            : html`<div class="rh-empty">
                <strong
                  >${filter.elements.query.value || filter.elements.state.value ? 'No matching requests' : 'No other saved requests'}</strong
                >
                <p>Connect a computer or provider to check an existing request.</p>
                <a href="#models">Explore models →</a>
              </div>`
        }
        ${
          pages > 1
            ? html`<div class="rh-counter">
                <button
                  ?disabled=${current === 0}
                  @click=${() => {
                    page--
                    show()
                  }}
                >
                  Previous</button
                ><span>${current + 1} / ${pages}</span
                ><button
                  ?disabled=${current + 1 === pages}
                  @click=${() => {
                    page++
                    show()
                  }}
                >
                  Next
                </button>
              </div>`
            : nothing
        }`,
      prior,
    )
  }
  function track(endpoint, id) {
    const key = endpoint + ' ' + id
    latest.set(endpoint, key)
    if (active.has(key)) return active.get(key).resume()
    const node = document.createElement('article')
    node.className = 'job'
    const header = document.createElement('div'),
      box = document.createElement('div')
    box.className = 'outputs'
    node.append(header, box)
    records.prepend(node)
    let label = 'Checking request…',
      details,
      media,
      log,
      timer,
      busy = false,
      waiting = false,
      paused = false,
      warning = '',
      reading = false,
      live,
      cancelSent = false
    const display = () => {
      if (latest.get(endpoint) === key) showModel(endpoint, id, label, media, details)
    }
    const draw = () => {
      render(
        html`<div class="q-heading">
            <strong>${endpoint}</strong><span class="q-state" role="status">${label}</span>
          </div>
          <code>${id}</code>
          <div class="rh-links">
            <button
              ?disabled=${busy}
              @click=${() => {
                paused = false
                poll()
              }}
            >
              ${paused ? 'Resume checks' : 'Refresh'}
            </button>
            ${
              waiting && !paused
                ? html`<button
                    @click=${() => {
                      clearTimeout(timer)
                      paused = true
                      draw()
                    }}
                  >
                    Pause checks
                  </button>`
                : nothing
            }
            ${operations.readLog && !endpoint.startsWith('local/') ? html`<button ?disabled=${reading} @click=${readLog}>${reading ? 'Reading live log…' : 'Read live log'}</button>` : nothing}
            ${waiting && !cancelSent ? html`<button ?disabled=${busy} @click=${cancel}>Cancel request</button>` : nothing}
            ${log ? html`<a href=${'#requests/' + log.id}>Details</a><button @click=${() => exportJSON({ endpoint, requestId: id, events: log.events }, 'request-log')}>Save log</button>` : nothing}
            <a
              href=${endpoint.startsWith('local/') ? '#local/' + id : '#detail/' + encodeURIComponent(endpoint)}
              >${endpoint.startsWith('local/') ? 'Local job' : 'Open model'}</a
            >
            <button
              ?disabled=${busy}
              @click=${() => {
                clearTimeout(timer)
                active.delete(key)
                node.remove()
                show()
              }}
            >
              Close
            </button>
          </div>
          ${live ? html`<details open><summary>Provider stream · up to 5 seconds</summary><pre>${live}</pre></details>` : nothing}
          ${log ? events(log) : nothing} ${warning ? html`<p role="alert">${warning}</p>` : nothing}
          ${media === undefined && box.childElementCount
            ? html`<p>Showing the last result loaded for this request. Its file links may have expired.</p>`
            : nothing}
          ${
            details
              ? html`<details>
                  <summary>Response</summary>
                  <pre>${details}</pre>
                </details>`
              : nothing
          }`,
        header,
      )
      display()
    }
    const save = async (state) => {
      try {
        log = await recordProgress(endpoint, id, state)
      } catch {
        warning = 'Browser storage unavailable. Keep the request ID to check again.'
      }
    }
    const schedule = () => {
      if (!paused && waiting) timer = setTimeout(poll, 2500)
    }
    async function readLog() {
      if (reading) return
      reading = true
      draw()
      try {
        const { events } = await operations.readLog(endpoint, id)
        live = events.map(({ status, logs }) => [status, ...logs.map((item) =>
          [item.timestamp, item.level, item.message].join(' '))].join('\n')).join('\n') || 'No events in this window.'
      } catch {
        live = 'Stream unavailable. Check the connection and your log permissions.'
      } finally {
        reading = false
        draw()
      }
    }
    async function cancel() {
      if (
        busy ||
        !waiting ||
        cancelSent ||
        !confirm(
          endpoint.startsWith('local/')
            ? 'Cancel this job? A render that has started will be stopped.'
            : 'Ask fal to cancel this request? Work already running may still finish and incur charges.',
        )
      )
        return
      clearTimeout(timer)
      busy = true
      draw()
      try {
        const result = await operations.cancel(endpoint, id)
        cancelSent = true
        const removed = result?.status === 'Cancelled'
        waiting = !removed
        label = removed ? 'Cancelled' : 'Cancellation requested'
        await save(removed ? 'cancelled' : 'cancel requested')
      } catch {
        warning = 'Could not confirm cancellation. Check progress before trying again.'
      } finally {
        busy = false
        draw()
        schedule()
      }
    }
    async function poll() {
      if (busy) return
      clearTimeout(timer)
      // Keep the prior preview available, but only report a new result after a successful read.
      media = details = undefined
      if (!operations.ready(endpoint)) {
        paused = true
        label = 'Reconnect to resume checking.'
        draw()
        if (!root.hidden) connect(endpoint, id)
        return
      }
      busy = true
      warning = ''
      draw()
      try {
        const state = await operations.status(endpoint, id)
        label =
          state.label +
          (Number.isInteger(state.data?.queue_position) ? ' · Position ' + state.data.queue_position : '')
        waiting = state.pending
        details = JSON.stringify(state.data, null, 2)
        await save(state.label)
        if (state.complete) {
          const result = await operations.result(endpoint, id)
          if (result == null) throw Error('Missing result')
          output(result, box)
          media = result
          details = JSON.stringify(
            media,
            (_key, value) =>
              typeof value === 'string' && value.startsWith('data:') ? '[file available above]' : value,
            2,
          )
        }
        schedule()
      } catch (error) {
        const problem = queueError(error)
        label = problem.label
        if (problem.state) {
          waiting = false
          await save(problem.state)
        } else paused = true
      } finally {
        busy = false
        draw()
      }
    }
    active.set(key, {
      resume: () => {
        paused = false
        return poll()
      },
      display,
    })
    poll()
  }
  return {
    contract: 1,
    track,
    detach(id) { latest.delete(id) },
    display(id) {
      active.get(latest.get(id))?.display()
    },
    connected() {
      if (!root.hidden && pending && operations.ready(pending.endpoint)) connect(pending.endpoint, pending.id)
      if (!root.hidden && automatic) {
        resumeWaiting()
        show()
      }
    },
    view(open) {
      subscription?.unsubscribe()
      if (!open) {
        pending = undefined
        return
      }
      let opening = true
      subscription = liveQuery(() => list('runs')).subscribe({
        next(value) {
          rows = value
          if (opening) resumeWaiting()
          opening = false
          show()
        },
        error() {
          prior.textContent = 'Allow browser storage or enter a model name and request ID above.'
        },
      })
    },
  }
}
