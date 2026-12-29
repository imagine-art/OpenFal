import { kinds } from './graph.js'

// A single view of actual scheduler events in graph mode and on touch screens.
export function createRunView({ root, element, inSteps, focus }) {
  const trace = root.querySelector('.wf-trace')
  const meter = root.querySelector('.wf-meter')
  const progress = meter.querySelector('progress')
  const label = meter.querySelector('b')
  const events = new Map()
  const settled = new Set()
  let active
  function clear() {
    events.clear()
    settled.clear()
    active = undefined
    trace.replaceChildren()
    meter.hidden = true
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
