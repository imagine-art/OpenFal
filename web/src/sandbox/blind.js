import { html, render, nothing } from 'lit-html'
import { keyed } from 'lit-html/directives/keyed.js'
import { exportJSON } from '../console/store.js'
import { enoughVotes, pairsFor, standings, voteFor } from './votes.js'

const percent = (score) => Math.round(score * 100) + '%'
const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's')

function open(root, name) {
  const dialog = document.createElement('dialog')
  dialog.className = 'sb-config sb-blind'
  dialog.setAttribute('aria-label', name)
  dialog.tabIndex = -1
  dialog.onclose = () => dialog.remove()
  root.append(dialog)
  return dialog
}

function table(rows) {
  return html`<div class="sb-scores"><table>
    <thead><tr><th scope="col">Model</th><th scope="col">Score</th><th scope="col">Won</th><th scope="col">Tied</th><th scope="col">Lost</th></tr></thead>
    <tbody>${rows.map((row) => html`<tr>
      <th scope="row">${row.label}${row.early ? html`<small>Early result · ${plural(row.votes, 'vote')}</small>` : nothing}</th>
      <td>${percent(row.score)}</td><td>${row.wins}</td><td>${row.ties}</td><td>${row.losses}</td>
    </tr>`)}</tbody>
  </table></div>`
}

// Names, seeds, prices and times stay out of the page until voting ends.
export function voteBlind(root, { round, ballots, again, showRanking, saved }) {
  const pairs = pairsFor(round)
  const dialog = open(root, 'Blind vote')
  const video = round.mode.endsWith('video')
  const votes = []
  let index = 0, busy = false, problem = ''

  async function finish() {
    if (!votes.length) return dialog.close()
    busy = true
    draw()
    try {
      await ballots.save(round, votes.map(({ vote }) => vote))
      problem = ''
      saved?.()
    } catch {
      problem = 'These votes could not be saved. Allow browser storage or free some space to keep a ranking.'
    }
    busy = false
    reveal()
  }
  function choose(choice) {
    if (busy || index >= pairs.length) return
    if (choice) votes.push({ pair: index, vote: voteFor(round, pairs[index], choice) })
    index++
    if (index < pairs.length) draw()
    else void finish()
  }
  function back() {
    if (busy || !index) return
    index--
    // A skipped pair has no vote to take back.
    if (votes.at(-1)?.pair === index) votes.pop()
    draw()
  }
  const side = (name, tile) => html`<figure>
    ${video
      ? html`<video controls loop playsinline preload="metadata" aria-label=${name} src=${tile.url}></video>`
      : html`<img alt=${name} src=${tile.url} />`}
    <figcaption>${name}</figcaption>
  </figure>`
  function draw() {
    const [left, right] = pairs[Math.min(index, pairs.length - 1)]
    render(html`<h2>Which ${video ? 'video' : 'picture'} is better?</h2>
      <p role="status">Pair ${Math.min(index + 1, pairs.length)} of ${pairs.length}. Model names appear when you finish.${again ? ' New votes replace your earlier votes on this comparison.' : ''}</p>
      <p class="sb-prompt">${round.prompt}</p>
      ${/* A new pair gets new elements, so the last pair never shows while it loads. */
        keyed(index, html`<div class="sb-pair">${side('Left', left)}${side('Right', right)}</div>`)}
      <div class="sb-actions sb-choices">
        <button class="primary" ?disabled=${busy} @click=${() => choose('left')}>Left is better</button>
        <button ?disabled=${busy} @click=${() => choose('tie')}>Tie</button>
        <button class="primary" ?disabled=${busy} @click=${() => choose('right')}>Right is better</button>
      </div>
      <div class="sb-actions">
        <button ?disabled=${busy || !index} @click=${back}>Back</button>
        <button ?disabled=${busy} @click=${() => choose()}>Skip</button>
        <button ?disabled=${busy || !votes.length} @click=${finish}>Finish now</button>
        <button @click=${() => dialog.close()}>${votes.length ? 'Discard votes' : 'Close'}</button>
      </div>
      <small>Keys: ← left, → right, T tie, S skip</small>`, dialog)
    // A focused button that becomes disabled would swallow the keys.
    if (document.activeElement?.disabled) dialog.focus()
  }
  function reveal() {
    if (!dialog.open) return
    index = pairs.length
    render(html`<h2>Your votes</h2>
      <p role="status">${plural(votes.length, 'vote')} on ${plural(pairs.length, 'pair')}.</p>
      ${problem ? html`<p role="alert">${problem}</p>` : nothing}
      ${table(standings(votes.map(({ vote }) => vote)))}
      <div class="sb-pairs">${votes.map(({ pair, vote: { winner, a, b } }) => html`<p>
        ${winner === null ? a.label + ' tied with ' + b.label
          : winner === a.id ? a.label + ' beat ' + b.label : b.label + ' beat ' + a.label}
        ${pairs[pair][0].seed == null ? nothing : html`<small>Seed ${pairs[pair][0].seed}</small>`}</p>`)}</div>
      <div class="sb-actions">
        <button class="primary" @click=${() => { dialog.close(); showRanking() }}>See your model ranking</button>
        <button @click=${() => dialog.close()}>Close</button>
      </div>`, dialog)
    dialog.querySelector('.primary').focus()
  }
  // Escape keeps the votes cast so far.
  dialog.oncancel = (event) => {
    if (index >= pairs.length || !votes.length) return
    event.preventDefault()
    if (!busy) void finish()
  }
  dialog.onkeydown = (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat || index >= pairs.length) return
    // Arrow keys seek in a focused video.
    if (event.target.matches('video')) return
    const choice = { ArrowLeft: 'left', ArrowRight: 'right', t: 'tie', s: undefined }
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
    if (!Object.hasOwn(choice, key)) return
    event.preventDefault()
    choose(choice[key])
  }
  draw()
  dialog.showModal()
}

export async function showRanking(root, { ballots, modes, changed }) {
  const dialog = open(root, 'Your model ranking')
  let votes = [], mode = '', problem = '', confirming = false
  try {
    votes = await ballots.load()
  } catch {
    problem = 'Your votes could not be read. Allow browser storage and try again.'
  }
  const used = Object.keys(modes).filter((key) => votes.some((vote) => vote.mode === key))
  // Start with the task voted on last. A score only makes sense within one task.
  mode = votes.reduce((last, vote) => !last || vote.at > last.at ? vote : last, null)?.mode || ''
  async function clear() {
    try {
      await ballots.clear()
      votes = []
      problem = ''
      changed?.()
    } catch {
      problem = 'Your votes could not be deleted. Check browser storage and try again.'
    }
    confirming = false
    draw()
  }
  function draw() {
    const chosen = votes.filter((vote) => vote.mode === mode)
    const rows = standings(chosen)
    render(html`<h2>Your model ranking</h2>
      ${problem ? html`<p role="alert">${problem}</p>` : nothing}
      ${rows.length ? html`
        <label>Task<select aria-label="Ranking task" @change=${(e) => { mode = e.target.value; draw() }}>
          ${used.map((key) => html`<option value=${key} ?selected=${key === mode}>${modes[key]}</option>`)}
        </select></label>
        <p role="status">${plural(chosen.length, 'vote')}. The score estimates how often you would prefer a model over an average one. Fewer than ${enoughVotes} votes is an early result.</p>
        ${table(rows)}` : problem ? nothing : html`<p>No votes yet. Run one prompt on two or more models, then choose <b>Vote blind</b> beside the results.</p>`}
      <p>Votes stay in this browser and remain after you remove a comparison.</p>
      ${confirming ? html`<p role="alert">Delete all ${votes.length} votes for every task? This cannot be undone.</p>` : nothing}
      <div class="sb-actions">
        ${rows.length ? confirming
          ? html`<button @click=${clear}>Delete all votes</button>
              <button @click=${() => { confirming = false; draw() }}>Keep votes</button>`
          : html`<button @click=${() => exportJSON({ task: mode, ranking: rows, votes: chosen }, 'model-ranking')}>Export JSON</button>
              <button @click=${() => { confirming = true; draw() }}>Delete votes</button>` : nothing}
        <button @click=${() => dialog.close()}>Close</button>
      </div>`, dialog)
  }
  draw()
  dialog.showModal()
}
