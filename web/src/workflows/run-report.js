const terminal = new Set(['Done', 'Reused', 'Failed', 'Skipped', 'Stopped'])

// Only scheduler phases and monotonic timings belong in the report. No graph
// settings, media, prompts, provider URLs, credentials or error strings.
export function createRunReport(now = () => performance.now()) {
  let began, finished, steps = [], byId = new Map(), outcome
  const elapsed = (start, end) => Math.max(0, Math.round(end - start))
  function start(nodes) {
    began = now()
    finished = undefined
    outcome = undefined
    steps = nodes.map(({ id, type }, index) => ({ id, type, order: index + 1, state: 'Waiting' }))
    byId = new Map(steps.map(step => [step.id, step]))
  }
  function report(node, phase) {
    const step = byId.get(node.id)
    if (finished !== undefined || !step || terminal.has(step.state) || phase === 'Waiting') return
    const at = now()
    if (terminal.has(phase)) {
      step.state = phase
      if (step.started !== undefined) step.durationMs = elapsed(step.started, at)
      else if (phase === 'Reused') step.durationMs = 0
    } else if (step.state !== 'Running') {
      step.started = at
      step.state = 'Running'
    }
  }
  function finish(stopped) {
    if (began === undefined || finished !== undefined) return
    finished = now()
    for (const step of steps) {
      if (terminal.has(step.state)) continue
      if (step.started !== undefined) step.durationMs = elapsed(step.started, finished)
      step.state = stopped && step.started !== undefined ? 'Stopped' : 'Skipped'
    }
    outcome = stopped ? 'Stopped' : steps.every(s => ['Done', 'Reused'].includes(s.state)) ? 'Complete' : 'Needs attention'
  }
  function snapshot() {
    if (finished === undefined) return
    return {
      format: 'openfal-workflow-run-report-v1',
      outcome,
      durationMs: elapsed(began, finished),
      steps: steps.map(({ order, type, state, durationMs }) => ({
        order, type, state, ...(durationMs !== undefined && { durationMs }),
      })),
    }
  }
  return { start, report, finish, snapshot }
}
