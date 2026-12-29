import { html, nothing, render } from 'lit-html'
import {
  createElement,
  ChartNoAxesCombined,
  Blocks,
  Clock,
  Box,
  Server,
  Gauge,
  KeyRound,
  Users,
  Workflow,
  HardDrive,
  Images,
  Coins,
  Webhook,
  Terminal,
  Braces,
  Sparkles,
  Scissors,
  GraduationCap,
} from 'lucide'
import { spending } from './activity'
import { requests } from './requests.js'
import { fleetAnalytics } from './fleet.js'
import { operator } from './operator'
import { assets } from './assets.js'
import { storageStatus } from './storage-status.js'
import { agent, editor, training } from './studio'
import './console.css'

const overview = ctx => ctx.id === 'fleet' ? fleetAnalytics(ctx) : requests(ctx)
const groups = [
  [
    'Workspace',
    ['dashboard', 'Dashboard', Blocks, overview],
    ['requests', 'Requests', Clock, requests],
    ['assets', 'Assets', Images, assets],
    ['agent', 'Agent', Sparkles, agent],
    ['editor', 'Image tools', Scissors, editor],
    ['training', 'Training', GraduationCap, training],
  ],
  [
    'Infrastructure',
    ['serverless', 'Serverless', Server, operator],
    ['deployments', 'Deployments', Box, operator],
    ['local', 'Local queue', Workflow, operator],
    ['runners', 'Runner logs', Server, async ctx => (await import('./runner-log.js')).runnerLog(ctx)],
    ['compute', 'Compute', HardDrive, operator],
    ['cluster', 'Cluster workloads', Server, async ctx => (await import('./cluster.js')).clusterPanel(ctx)],
  ],
  [
    'Manage',
    ['usage', 'Usage & analytics', ChartNoAxesCombined, overview],
    ['platform', 'Hosted API', Braces, async ctx => (await import('./platform.js')).platform(ctx)],
    ['estimate', 'Estimate a request', Coins, operator],
    ['spending', 'Spending controls', Gauge, spending],
    ['teams', 'Teams & access', Users, async ctx => (await import('./teams.js')).teams(ctx)],
    ['keys', 'API keys', KeyRound, operator],
    ['hooks', 'Webhooks', Webhook, operator],
    ['mcp', 'MCP server', Terminal, operator],
  ],
]
export function createConsole(services, overrides = {}) {
  const host = document.querySelector('#console')
  const modules = new Map()
  for (const [, ...rows] of groups)
    for (const [id, label, , mount] of rows) {
      const plug = overrides[id] ?? { mount, contract: 1, version: '1.0.0' }
      if (plug.contract !== 1 || typeof plug.mount !== 'function' || !plug.version)
        throw Error('Incompatible console module ' + id)
      modules.set(id, { ...plug, label })
    }
  let current
  function show(view, id) {
    current?.abort()
    render(null, host)
    document.body.classList.toggle('operator', modules.has(view))
    if (!modules.has(view)) return false
    const abort = (current = new AbortController()),
      signal = abort.signal
    const mod = modules.get(view)
    document.title = mod.label + ' · OpenFal'
    render(
      html`<aside class="oc-sidebar">
          <a href="#home" class="oc-logo"><img src="./logo-on-light.svg" alt="OpenFal" /></a>
          <div class="oc-quick"><a href="#explore">Explore ↗</a><a href="#workflows">Workflows ↗</a></div>
          ${groups.map(([title, ...items]) => html`<div><small>${title}</small>${items.map(([slug, name, icon]) => html`<a aria-current=${slug === view ? 'page' : 'false'} class=${slug === view ? 'selected' : ''} href=${'#' + slug}>${createElement(icon)} ${name}</a>`)}</div>`)}
        </aside>
        <div class="oc-stage">
          <div class="oc-top">
            <a href="#home">OpenFal</a> /
            <select
              aria-label="Dashboard navigation"
              .value=${view}
              @change=${(e) => (location.hash = e.target.value)}
            >
              ${Array.from(modules, ([id, item]) => html`<option value=${id} ?selected=${view === id}>${item.label}</option>`)}
            </select>
            <button @click=${services.runner.open}>
              ${services.runner.status ? 'Connected' : 'Connect runner'}
            </button>
          </div>
          <div class="oc-message" role="status" hidden></div>
          <div class="oc-body"></div>
          <div class="oc-storage"></div>
        </div>`,
      host,
    )
    const root = host.querySelector('.oc-body'),
      message = host.querySelector('.oc-message')
    let painted = false
    function paint(template) {
      if (signal.aborted) return
      render(template, root)
      painted = true
    }
    function note(s) {
      if (!signal.aborted) {
        const target = root.querySelector('dialog[open] [data-console-message]') || message
        message.hidden = true
        target.textContent = s
        target.hidden = !s
      }
    }
    const handle = (fn) => async (e) => {
      if (e?.type === 'submit') e.preventDefault()
      note('')
      try {
        await fn(e)
      } catch (err) {
        note(err?.message || 'This action failed. Check your connection and try again.')
        if (!painted) paint(html`<h1>${mod.label}</h1>
          <p>This page could not load. Check your connection and browser storage, then try again.</p>
          <button class="oc-main" @click=${() => show(view, id)}>Try again</button>`)
      }
    }
    render(html`<p>Loading ${mod.label}…</p>`, root)
    handle(() => mod.mount({ ...services, view, id, signal, root, paint, note, handle }))()
    const storage = host.querySelector('.oc-storage')
    // Reuse of the host element must not leave this line on another page.
    render(nothing, storage)
    if (view === 'assets') void storageStatus(storage, { signal })
    return true
  }
  return { show, modules }
}
