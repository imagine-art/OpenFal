import { kinds } from './graph.js'
import { createRunReport } from './run-report.js'
import { download } from '../console/store.js'

// A single view of actual scheduler events in graph mode and on touch screens.
export function createRunView({ root, element, inSteps, focus }) {
  const trace = root.querySelector('.wf-trace')
  const meter = root.querySelector('.wf-meter')
  const progress = meter.querySelector('progress')
  const label = meter.querySelector('b')
  const reportButton = root.querySelector('[data-run-report]')
  const runReport = createRunReport()
  reportButton.onclick = () => {
    const result = runReport.snapshot()
    if (result && !reportButton.hidden)
      download(new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' }), 'openfal-run-report.json')
  }
  const events = new Map()
  const settled = new Set()
  let active
  function clear() {
    events.clear()
    settled.clear()
    active = undefined
    trace.replaceChildren()
    meter.hidden = true
    reportButton.hidden = true
    for (const el of root.querySelectorAll('[data-phase]')) delete el.dataset.phase
  }
  function show(id) {
    const el = element(id)
    if (!el) return
    if (inSteps()) el.scrollIntoView({ block: 'center' })
    else focus(id)
    el.tabIndex = -1
    el.focus({ preventScroll: true })
  }
  function start(steps) {
    clear()
    runReport.start(steps.map(({node}) => node))
    progress.max = steps.length
    progress.value = 0
    label.textContent = '0 of ' + steps.length
    for (const { node } of steps) {
      const entry = document.createElement('button')
      entry.onclick = () => show(node.id)
      trace.append(entry)
      events.set(node.id, entry)
      report(node, 'Waiting')
    }
    meter.hidden = false
  }
  function report(node, state, phase = state) {
    const button = events.get(node.id)
    if (!button) return
    const final = ['Done', 'Reused', 'Failed', 'Skipped', 'Stopped'].includes(phase)
    const status = final || phase === 'Waiting' ? phase : 'Running'
    runReport.report(node, status)
    if (status === 'Running') active = node.id
    if (final) {
      if (!settled.has(node.id) && (phase === 'Done' || phase === 'Reused')) progress.value++
      settled.add(node.id)
      label.textContent = progress.value + ' of ' + events.size
    }
    button.dataset.state = status
    button.textContent = kinds[node.type].title + ' · ' + state
    const el = element(node.id)
    if (el) el.dataset.phase = status
  }
  function finish(steps, stopped) {
    for (const { node } of steps) {
      if (!settled.has(node.id)) report(node, stopped && active === node.id ? 'Stopped' : 'Skipped')
    }
    runReport.finish(stopped)
    reportButton.hidden = false
    const failed = progress.value !== events.size
    label.textContent =
      (stopped ? 'Stopped' : failed ? 'Needs attention' : 'Complete') +
      ' · ' +
      progress.value +
      ' of ' +
      events.size
  }
  return { start, clear, report, finish }
}
