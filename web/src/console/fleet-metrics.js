import { mean, quantile, sum } from 'simple-statistics'
import { elapsed, isError } from './metrics.js'

// Only timing and attribution data cross into the analytics export. In particular,
// don't export prompts, output images, key labels or error messages by default.
export function fleetRows({ jobs, releases }, hourlyRate) {
  const engines = new Map(releases.map((r) => [r.name + '/' + r.rev, r.config.engine]))
  return jobs.map(({ id, name, rev, status, submitted, started, finished, worker }) => {
    const engine = engines.get(name + '/' + rev) || 'unknown'
    const execution = elapsed(started, finished)
    return {
      id, at: submitted, started, ended: finished, state: status,
      endpoint: name + ' v' + rev,
      provider: worker || (started == null ? 'Unassigned' : 'Local · ' + engine),
      engine,
      waitMs: elapsed(submitted, started),
      executionMs: execution,
      estimate: execution != null && Number.isFinite(hourlyRate) && hourlyRate >= 0 ? execution * hourlyRate / 3600000 : null,
    }
  })
}

export function metrics(rows) {
  const completed = rows.filter(r => r.state === 'completed')
  const latency = completed.map(r => elapsed(r.at, r.ended)).filter(Number.isFinite)
  const waits = rows.map((r) => r.waitMs).filter(Number.isFinite)
  const executions = rows.map(r => r.executionMs).filter(Number.isFinite)
  const estimates = rows.map(r => r.estimate).filter(Number.isFinite)
  const errors = rows.filter(isError).length
  const terminal = errors + completed.length
  return {
    completed: completed.length,
    errors,
    errorRate: terminal ? errors / terminal : null,
    queued: rows.filter((r) => ['queued', 'in_queue'].includes(r.state)).length,
    running: rows.filter((r) => ['running', 'in_progress'].includes(r.state)).length,
    meanMs: latency.length ? mean(latency) : null,
    p50Ms: latency.length ? quantile(latency, 0.5) : null,
    p90Ms: latency.length ? quantile(latency, 0.9) : null,
    waitP90Ms: waits.length ? quantile(waits, 0.9) : null,
    executionMs: executions.length ? sum(executions) : null,
    estimatedUSD: estimates.length ? sum(estimates) : null,
  }
}
