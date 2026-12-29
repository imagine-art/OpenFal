import { liveQuery } from 'dexie'
import { html, nothing } from 'lit-html'
import { db, when, periodStart, usd } from './store.js'
import { balance, resetAt, validAmount } from './reservations.js'
import { validPrice } from '../sandbox/engine.js'

export const tile = (title, value, detail = '') =>
  html`<div class="oc-stat"><small>${title}</small><b>${value}</b><small>${detail}</small></div>`

export function estimator({ runner, handle }) {
  function clear(form) {
    form.querySelector('output').textContent = ''
    form.querySelector('pre').textContent = ''
    form.querySelector('details').hidden = true
  }
  return html`
    <p>Get a quote before running a model. This sends the inputs to fal and requires your own
      <a href="https://github.com/imagine-art/OpenFal#provider-keys" target="_blank" rel="noreferrer">fal key on the runner ↗</a>.</p>
    <form class="oc-form" @input=${e => clear(e.currentTarget)} @submit=${handle(async (e) => {
      const form = e.currentTarget
      const button = form.querySelector('button')
      if (button.disabled) return
      const output = form.querySelector('output')
      clear(form)
      if (!runner.status?.providers?.includes('fal')) return runner.open(true)
      const endpoint = form.endpoint.value.trim()
      if (!endpoint) throw Error('Enter the name of the model you want to estimate.')
      let input
      try {
        input = JSON.parse(form.payload.value)
      } catch {
        throw Error('Enter valid JSON. Check for missing quotes and commas.')
      }
      if (!input || Array.isArray(input) || typeof input !== 'object') throw Error('Enter inputs as a JSON object.')
      output.textContent = 'Getting estimate…'
      form.endpoint.readOnly = form.payload.readOnly = button.disabled = true
      try {
        const response = await runner.estimate({ endpoint, input })
        form.querySelector('pre').textContent = JSON.stringify(response, null, 2)
        form.querySelector('details').hidden = false
        const price = validPrice(response)
        output.textContent = price === null ? 'No complete quote returned. Check the model and input.' : usd.format(price)
      } catch (err) {
        output.textContent = err.message
      } finally {
        form.endpoint.readOnly = form.payload.readOnly = button.disabled = false
      }
    })}>
      <label>Endpoint<input name="endpoint" value="fal-ai/flux/schnell" required /></label>
      <label>JSON input<textarea name="payload" rows="4">{"prompt":"A paper kite above the dunes"}</textarea></label>
      <button class="oc-main">${runner.status?.providers?.includes('fal') ? 'Get estimate' : 'Connect a runner with your fal key'}</button>
      <output aria-live="polite"></output>
      <details hidden><summary>Advanced · provider response</summary><pre></pre></details>
    </form>`
}

export function spending(ctx) {
  const { paint, signal, root, handle } = ctx
  let policies = [], rows = [], active = [], updated, editing, removed, timer
  async function checkCurrent(rule) {
    const saved = await db.policies.get(rule.id)
    if (!saved || JSON.stringify(saved) !== JSON.stringify(rule))
      throw Error('This rule changed in another window. Close the form and review the latest settings.')
  }
  function storeRule(rule, previous) {
    return db.transaction('rw', db.policies, async () => {
      if (previous?.id) await checkCurrent(previous)
      const other = (await db.policies.toArray()).filter(p => p.id !== previous?.id)
      if (other.some(p => p.id === rule.id)) throw Error('There is already a rule for this provider and period.')
      const conflict = other.find(p => p.provider === rule.provider && p.reserve !== rule.reserve)
      if (conflict) throw Error('Use the same reserve for all periods on this provider (' + usd.format(conflict.reserve) + ').')
      if (previous?.id && previous.id !== rule.id) await db.policies.delete(previous.id)
      await db.policies.put(rule)
    })
  }
  const remove = p => handle(async () => {
    await db.transaction('rw', db.policies, async () => {
      await checkCurrent(p)
      await db.policies.delete(p.id)
    })
    removed = p
    show()
  })
  const change = (p, state, resume) => handle(async () => {
    if (resume && !confirm('Allow new requests under this rule until the period resets? Other locks still apply.')) return
    await db.transaction('rw', db.policies, async () => {
      await checkCurrent(p)
      if (periodStart(p.period) !== state.start)
        throw Error('The rule or period changed. Check the latest totals.')
      await db.policies.update(p.id, { acknowledged: null, released: resume ? state.start : null })
    })
  })
  const close = () => {
    root.querySelector('dialog')?.close()
    editing = null
    show()
  }
  const save = async (e) => {
    e.preventDefault()
    const form = e.target
    const previous = editing
    const f = Object.fromEntries(new FormData(form))
    const id = f.provider + '/' + f.period, reserve = Number(f.reserve), limit = Number(f.limit)
    const button = form.querySelector('[type=submit]')
    button.disabled = true
    try {
      if (![reserve, limit].every(validAmount))
        throw Error('Enter positive amounts with up to six decimal places.')
      await storeRule({ id, provider: f.provider, period: f.period, reserve, limit, lock: !!f.lock }, previous)
      if (removed?.id === id) removed = null
      if (editing === previous) close()
    } catch (error) {
      form.querySelector('output').textContent = error.message
    } finally {
      button.disabled = false
    }
  }
  function show() {
    if (signal.aborted) return
    const now = Date.now()
    const totals = policies.map(p => ({ p, state: balance(p, rows, now) }))
    const triggered = totals.filter(t => t.state.triggered)
    const locked = totals.filter(t => t.state.blocked)
    const edit = (policy = {}) => {
      editing = policy
      show()
    }
    paint(html`
      <div class="oc-title">
        <h1>Spending controls</h1>
        <button class="oc-main" @click=${() => edit()}>＋ Add alert</button>
      </div>
      <p>Set an estimated amount per request and choose when this browser should warn you or block new submissions.
        For example, reserve $0.10 per request and block requests over $1 a day.</p>
      <div class="oc-stats">
        ${tile('Active', policies.length)}${tile('Triggered', triggered.length)}${tile('Locks', locked.length)}
      </div>
      <div class="oc-note" data-blocked=${!!locked.length} role="status">
        ${locked.length ? 'New submissions blocked for ' + [...new Set(locked.map(t => t.p.provider))].join(', ') : 'No active locks'}
        · Updated ${when(updated)}
      </div>
      <p>Each recorded submission, including training, uses your reserve or the saved provider estimate, whichever is higher.
        Failed attempts count unless the provider confirms a refund. Deleting a log keeps the reserve. Actual charges may differ.
        <a href="#usage">Compare with billing →</a></p>
      <p><a href="#teams/alerts">Team, member and key limits</a> count local app requests.
        <a href="#agent">Agent approvals</a> control when a plan needs your permission.
        These rules only apply to this browser. Existing requests continue.</p>
      ${removed ? html`<div class="oc-actions" role="status">
        Removed the ${removed.period.toLowerCase()} rule for ${removed.provider}.
        <button @click=${handle(async () => {
          const rule = removed
          await storeRule(rule)
          if (removed === rule) removed = null
          show()
        })}>Undo removal</button>
      </div>` : nothing}
      ${totals.map(({ p, state }) => html`<section class="oc-rule">
        <details>
          <summary>${p.provider} · ${p.period} · ${usd.format(state.used)} / ${usd.format(p.limit)}
            <span>${state.released ? 'Unlocked until reset' : state.blocked ? 'Blocked' :
              state.acknowledged ? 'Alert silenced until reset' : state.triggered ? 'Alert reached' : p.lock ? 'Lock enabled' : 'Alert only'}</span>
          </summary>
          <meter aria-label=${p.provider + ' ' + p.period + ' reserves'} min="0" max=${p.limit}
            value=${Math.min(state.used, p.limit)}></meter>
          <p>${usd.format(p.reserve)} reserved per request. Resets ${when(state.reset)} in your time zone.
            ${active.filter(r => r.provider === p.provider).length} recorded as active in this browser.</p>
        </details>
        <div class="oc-actions">
          ${p.lock && !state.released ? html`<button @click=${change(p, state, true)}>Unlock until reset</button>` : nothing}
          ${state.released || state.acknowledged ? html`<button @click=${change(p, state, false)}>Re-arm now</button>` : nothing}
          <button @click=${() => edit(p)}>Edit alert</button>
          <button @click=${remove(p)}>Remove</button>
        </div>
      </section>`)}
      <details class="oc-panel">
        <summary>Advanced · estimate a hosted request</summary>
        ${estimator(ctx)}
        <a href="#compute">Calculate computer rental cost →</a>
      </details>
      ${editing ? html`<dialog class="oc-alert" aria-labelledby="oc-alert-title" @cancel=${close}>
        <form class="oc-form" @submit=${save}>
          <h2 id="oc-alert-title">${editing.id ? 'Edit spending alert' : 'Add a spending alert'}</h2>
          <label>Provider<select name="provider">
            ${['imagineart','fal','replicate'].map(name => html`<option ?selected=${editing.provider === name}>${name}</option>`)}
          </select></label>
          <label>Period · resets at midnight UTC, weeks begin Monday<select name="period">
            ${['Daily','Weekly','Monthly'].map(name => html`<option ?selected=${editing.period === name}>${name}</option>`)}
          </select></label>
          <label>Threshold (USD)<input type="number" required step="0.000001" min="0.000001" name="limit" .value=${String(editing.limit ?? '')} /></label>
          <label>Reserve per submission (USD)<input type="number" required step="0.000001" min="0.000001" name="reserve" .value=${String(editing.reserve ?? '')} /></label>
          <label><input type="checkbox" name="lock" ?checked=${editing.lock} /> Block requests over the threshold</label>
          <output role="alert"></output>
          <div class="oc-actions">
            <button type="button" @click=${close}>Cancel</button>
            <button type="submit" class="oc-main">Save alert</button>
          </div>
        </form>
      </dialog>` : nothing}
    `)
    const dialog = root.querySelector('dialog')
    if (dialog && !dialog.open) dialog.showModal()
    clearTimeout(timer)
    timer = setTimeout(show, resetAt('Daily') - Date.now() + 10)
  }
  const observer = liveQuery(() => db.transaction('r', db.policies, db.reservations, db.runs, () =>
    Promise.all([
      db.policies.toArray(),
      db.reservations.toArray(),
      db.runs.where('state').anyOf('queued', 'running', 'in_progress', 'in_queue', 'cancel requested').toArray(),
    ]))).subscribe({
    next([rules, ledger, running]) {
      policies = rules
      rows = ledger
      active = running
      updated = Date.now()
      show()
    },
    error() {
      clearTimeout(timer)
      paint(html`<h1>Spending controls</h1><p role="alert">Could not read your spending rules.
        Allow storage in this browser and reload to check your limits.</p>
        <button @click=${() => location.reload()}>Reload</button>`)
    },
  })
  signal.addEventListener('abort', () => {
    observer.unsubscribe()
    clearTimeout(timer)
  }, { once: true })
}
