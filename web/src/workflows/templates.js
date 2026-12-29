import { html, render, nothing } from 'lit-html'
import { directoryFooter } from '../directory-footer.js'
import { kinds } from './graph.js'
import { starters, keepCopy, copies } from './template-directory.js'
import { previewPanel } from './template-preview.js'
import './templates.css'

const favoriteKey = 'openfal.templateFavorites.v1'
function liked() {
  try {
    return new Set(JSON.parse(localStorage.getItem(favoriteKey) || '[]'))
  } catch {
    return null
  }
}
function library() {
  const favorites = liked()
  let saved
  try {
    saved = copies()
    if (saved.some((entry) => typeof entry?.name !== 'string')) saved = null
  } catch {
    saved = null
  }
  return {
    favorites,
    count: (item) => saved?.filter((g) => g.name.startsWith(item.name + ' · Copy ')).length ?? '—',
    warning: !favorites || !saved
      ? html`<p role="alert">Allow browser storage to see saved favorites and copy counts. You can still open a template.</p>`
      : nothing,
  }
}
const card = (item, { favorites, count }) =>
  html`<article class="tp-card">
    <img alt="" src=${'./studio-art/' + item.art + '.jpg'} />
    <div>
      <a href=${'#templates/' + item.id}>${item.name}</a>
      <p>${item.summary}</p>
      <small
        >${favorites?.has(item.id) ? '♥ Saved' : '♡'}　⑂
        ${count(item)}　·　${item.paid ? 'Paid provider' : item.category}</small
      >
    </div>
  </article>`
const grid = (items, state) => html`<div class="tp-grid">${items.map((item) => card(item, state))}</div>`
function directory(root) {
  let text = '',
    model = '',
    category = '',
    more = false
  const models = [...new Set(starters.flatMap((t) => t.models))].sort()
  const matched = (item, favorites) =>
    [item.name, item.summary, ...item.models].join(' ').toLowerCase().includes(text.trim().toLowerCase()) &&
    (!model || item.models.includes(model)) &&
    (!category || (category === 'Saved' ? favorites?.has(item.id) : item.category === category))
  function show() {
    const state = library()
    const filtered = !!(text || model || category)
    const items = starters.filter((item) => matched(item, state.favorites))
    render(
      html`<div class="tp-top">
          <div>
            <h1>Workflow templates</h1>
            <p>Choose a starting point for your next project.</p>
          </div>
          <a href="#rates">Compare rates</a>
          <a class="tp-btn tp-primary" href="#workflows">My workflows</a>
        </div>
        <div class="tp-directory">
          ${state.warning}
          <div class="tp-search">
            <input
              type="search"
              aria-label="Search templates"
              placeholder="Search templates…"
              .value=${text}
              @input=${(e) => {
                text = e.target.value
                show()
              }}
            />
            <select
              aria-label="Filter by model"
              .value=${model}
              @change=${(e) => {
                model = e.target.value
                show()
              }}
            >
              <option value="">All models</option>
              ${models.map((v) => html`<option>${v}</option>`)}
            </select>
            <select
              aria-label="Filter by category"
              .value=${category}
              @change=${(e) => {
                category = e.target.value
                show()
              }}
            >
              <option value="">All categories</option>
              ${['Image', 'Video', 'Audio', 'Saved'].map((v) => html`<option>${v}</option>`)}
            </select>
          </div>
          ${
            filtered
              ? html`<section>
                  <div class="tp-line">
                    <h2>${items.length} found</h2>
                    <button
                      class="tp-btn"
                      @click=${() => {
                        text = model = category = ''
                        show()
                      }}
                    >
                      Clear filters
                    </button>
                  </div>
                  ${items.length ? grid(items, state) : html`<p>Try a different search or clear the filters.</p>`}
                </section>`
              : html`<section>
                    <div class="tp-line">
                      <h2>Featured</h2>
                      <button
                        class="tp-btn"
                        aria-expanded=${more}
                        @click=${() => {
                          more = !more
                          show()
                        }}
                      >
                        ${more ? 'Show fewer' : 'More ›'}
                      </button>
                    </div>
                    ${grid(items.slice(0, more ? 6 : 3), state)}
                  </section>
                  <section>
                    <div class="tp-line"><h2>Explore more</h2></div>
                    ${grid(items.slice(more ? 6 : 3), state)}
                  </section>`
          }
        </div>`,
      root,
    )
  }
  show()
}
function details(root, item) {
  const other = starters.filter((t) => t !== item).slice(0, 4)
  let msg = ''
  function open(graph) {
    try {
      const name = keepCopy(graph)
      location.hash = 'workflows/saved-' + encodeURIComponent(name)
    } catch {
      msg = 'Allow site storage or free some space to keep a copy.'
      show()
    }
  }
  function toggle() {
    const selected = liked()
    if (!selected) {
      msg = 'Unable to read favorites. Check browser storage and try again.'
      return show()
    }
    if (selected.has(item.id)) selected.delete(item.id)
    else selected.add(item.id)
    try {
      localStorage.setItem(favoriteKey, JSON.stringify([...selected]))
      msg = ''
    } catch {
      msg = 'Allow site storage to save favorites.'
    }
    show()
  }
  function show() {
    const state = library()
    const selected = !!state.favorites?.has(item.id)
    render(
      html`<div class="tp-top">
          <div>
            <h1>${item.name}</h1>
            <p>${item.summary}</p>
            <a class="tp-btn" href="#templates">← All templates</a>
          </div>
          <div class="tp-actions">
            <button class="tp-btn" @click=${toggle} aria-pressed=${selected} aria-label="Save favorite">
              ${selected ? '♥ Saved' : '♡ Save'}
            </button>
            <button class="tp-btn" data-clone title="Copies in this browser" @click=${() => open(item.graph)}>
              Clone　${state.count(item)}
            </button>
            ${msg ? html`<small role="alert">${msg}</small>` : state.warning}
          </div>
        </div>
        <div class="tp-content">
          <div class="tp-main"></div>
          <aside>
            <div class="tp-panel tp-line">
              <h3>Author</h3>
              <span>OpenFal</span>
            </div>
            <div class="tp-panel tp-line">
              <h3>Provider charge</h3>
              <span>${item.paid ? html`<a href="#rates">Check provider rates</a>` : 'None'}</span>
            </div>
            <div class="tp-panel tp-models">
              <h3>Models and tools</h3>
              ${item.models.map((model) => html`<div>${model}</div>`)}
              ${item.models.includes('Wan 2.1') ? html`<a href="#tools/ai-video-generator">Check local video setup ↗</a>` : nothing}
              ${item.paid ? html`<a href="#spending">Review spending ↗</a>` : nothing}
            </div>
          </aside>
        </div>
        <section class="tp-related">
          <div class="tp-line">
            <h3>More templates</h3>
            <a class="tp-btn" href="#templates">See all</a>
          </div>
          ${grid(other, state)}
        </section>`,
      root,
    )
  }
  show()
  const main = root.querySelector('.tp-main')
  if (item.id === 'pair') return previewPanel(main, item, open)
  const steps = item.graph.nodes
  render(
    html`<div class="tp-panel">
        <div class="tp-line">
          <h2>Workflow</h2>
          <a class="tp-btn" href=${'#workflows/' + item.id}>Try</a>
        </div>
        <div class="tp-preview">
          <div class="tp-flow">${steps.map((n, i) => html`<b>${i + 1} · ${kinds[n.type].title}</b>`)}</div>
          <a class="tp-btn tp-primary" href=${'#workflows/' + item.id}>Open the editor</a>
          <small
            >${item.paid ? 'Running this example requires a paid service and your confirmation.' : 'Review each step and check any model downloads before running.'}</small
          >
        </div>
      </div>
      <div class="tp-panel">
        <div class="tp-line"><h2>Connections</h2></div>
        <div class="tp-code">
          ${item.graph.edges.map(([a, b, port = 1]) => {
            const title = (id) => kinds[steps.find((n) => n.id === id).type].title
            return html`<p>${a}. ${title(a)} → ${b}. ${title(b)} · Input ${port}</p>`
          })}
        </div>
      </div>`,
    main,
  )
}
export function mountTemplates(host, route, id) {
  const root = document.createElement('div')
  root.className = 'tp'
  host.append(root)
  const item = starters.find((t) => t.id === id)
  if (item) {
    document.title = item.name + ' · OpenFal templates'
    details(root, item)
  } else {
    directory(root)
    root.append(directoryFooter())
  }
}
