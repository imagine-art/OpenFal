import { releaseInput } from './release-check.mjs'
import { logDrain } from './log-drain.mjs'
import { webhooks } from './webhooks.mjs'
import { EventEmitter } from 'node:events'
import { teamService } from './teams.mjs'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID, randomBytes } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { z } from 'zod'
import { workerReceipts, recoveryChecks } from './worker-receipts.mjs'
import { replicas, workerName } from './replicas.mjs'

const slug = z.string().regex(/^[a-z][a-z0-9-]{0,47}$/)
const seed = z.number().int().min(0).max(2147483647)
const config = z
  .object({
    engine: z.enum(['landscape', 'comfyui']),
    model: z.string().max(512).default(''),
    workers: z.array(workerName).max(12).refine(a => new Set(a).size === a.length).default([]),
    prefix: z.string().max(500).default(''),
    seed: seed.default(42),
    size: z.enum(['square', 'wide', 'tall']).default('wide'),
  })
  .strict()
const params = z.object({ prompt: z.string().trim().min(1).max(1500), seed: seed.optional() }).strict()
export const inputSchema = z.toJSONSchema(params)
// Hold an exclusive lock beside the database for the life of the runner. The operating
// system releases it when the process ends, so a crash never leaves a stale lock.
function claim(file) {
  const lock = new DatabaseSync(file + '.lock')
  try {
    lock.exec('BEGIN EXCLUSIVE')
  } catch (error) {
    lock.close()
    // SQLITE_BUSY
    if (error.errcode !== 5) throw error
    throw Object.assign(
      Error('Another OpenFal runner is using this job database. Use that runner or stop it first.'),
      { code: 'RUNNER_ACTIVE' },
    )
  }
  return lock
}
export function platform({ file = ':memory:', execute, installed, verifySample, notify, hookOptions, available = () => true, workers = [], workerRequest, cluster }) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  // Claim the database first. Opening it marks unfinished jobs as interrupted.
  const lock = file === ':memory:' ? undefined : claim(file)
  const db = new DatabaseSync(file)
  const updates = new EventEmitter()
  const keys = new Map()
  const all = (q, ...a) => db.prepare(q).all(...a)
  const one = (q, ...a) => db.prepare(q).get(...a)
  const run = (q, ...a) => db.prepare(q).run(...a)
  db.exec(`
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS releases (name TEXT,rev INTEGER,created INTEGER,config TEXT,PRIMARY KEY(name,rev));
    CREATE TABLE IF NOT EXISTS release_samples (name TEXT,rev INTEGER,prompt TEXT,image TEXT,width INTEGER,height INTEGER,elapsed INTEGER,PRIMARY KEY(name,rev));
    CREATE TABLE IF NOT EXISTS apps (name TEXT PRIMARY KEY,rev INTEGER,paused INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY,name TEXT,rev INTEGER,submitted INTEGER,started INTEGER,finished INTEGER,status TEXT,body TEXT,image TEXT,error TEXT);
    CREATE TABLE IF NOT EXISTS drained_workers (name TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS events (idx INTEGER PRIMARY KEY,id TEXT,at INTEGER,kind TEXT,delivery TEXT);
    UPDATE jobs SET status='interrupted',error='Runner stopped during execution. Review before retrying.' WHERE status='running';
  `)
  if (!all('PRAGMA table_info(jobs)').some(c => c.name === 'worker'))
    db.exec('ALTER TABLE jobs ADD COLUMN worker TEXT')
  const teams = teamService({ db, all, one, run })
  let drained = !!one("SELECT name FROM drained_workers WHERE name='local'")
  let trial, active = false,
    closed = false,
    wake
  // Jobs rendering on this computer, so that they can be asked to stop.
  const running = new Map()
  const detail = (name, rev) => one('SELECT * FROM releases WHERE name=? AND rev=?', name, rev)
  const logs = logDrain(hookOptions)
  const hooks = webhooks(db, { ...hookOptions, notify })
  const event = (id, kind) => {
    hooks.event(id, kind)
    logs?.push?.(id, kind)
    if (id.length === 36) updates.emit('job:' + id)
  }
  const receipts = workerReceipts(db)
  const pool = replicas({
    heartbeat: worker => recovery.heartbeat(worker),
    workers,
    drained: all('SELECT name FROM drained_workers').map(r => r.name),
    wake: () => schedule(),
    change: (name, state) => event('worker/' + name, state),
    request: workerRequest,
  })
  const recovery = recoveryChecks(db, pool, event)
  function schedule(delay = 0) {
    if (closed) return
    clearTimeout(wake)
    wake = setTimeout(() => void pump(), delay)
    wake.unref()
  }
  function pump() {
    if (closed) return
    const waiting = all(
      "SELECT jobs.* FROM jobs JOIN apps USING(name) WHERE status='queued' AND paused=0 ORDER BY submitted,jobs.rowid",
    )
    for (const job of waiting) {
      const c = JSON.parse(detail(job.name, job.rev).config)
      const worker = c.workers?.length ? pool.choose(c.workers) : null
      if (c.workers?.length && !worker) continue
      if (!worker && drained) continue
      if (!worker && (active || !available())) {
        if (!active) schedule(500)
        continue
      }
      void start(job, c, worker)
    }
  }
  async function start(job, c, worker) {
    const controller = worker ? undefined : new AbortController()
    if (controller) {
      active = true
      running.set(job.id, controller)
    }
    run("UPDATE jobs SET status='running', started=?, worker=? WHERE id=?", Date.now(), worker, job.id)
    event(job.id, 'running')
    try {
      const input = JSON.parse(job.body)
      const image = worker
        ? await pool.run(worker, c, input, job.id)
        : await execute(c.engine, releaseInput(c, input), controller.signal)
      if (closed) return
      run("UPDATE jobs SET status='completed',image=?,finished=? WHERE id=?", image, Date.now(), job.id)
      event(job.id, 'completed')
    } catch (e) {
      if (closed) return
      // The renderer rejects with the abort reason only once it has really stopped. Any other
      // error, including a stop that could not be confirmed, is reported as a failure.
      const stopped = controller?.signal.aborted && e === controller.signal.reason
      const status = stopped ? 'cancelled' : 'failed'
      run('UPDATE jobs SET status=?,error=?,finished=? WHERE id=?', status, stopped ? null : e.message, Date.now(), job.id)
      event(job.id, status)
    } finally {
      running.delete(job.id)
      if (!worker) active = false
      schedule()
    }
  }
  async function check(c) {
    if (c.workers?.length) return
    if (c.engine === 'comfyui' && (!c.model || !(await installed()).includes(c.model)))
      throw Error('Select a checkpoint currently installed in ComfyUI.')
  }
  async function preview(c, sample = 'A red boat on a quiet lake at sunrise', ticket = randomUUID()) {
    const remote = !!c.workers?.length
    if (!verifySample && !remote) return
    const { prompt } = params.parse({ prompt: sample })
    const input = releaseInput(c, { prompt })
    if (trial || (!remote && (active || !available())))
      throw Error('Wait for the current job to finish before testing this model.')
    trial = { id: z.uuid().parse(ticket), controller: new AbortController() }
    if (!remote) active = true
    const at = Date.now()
    try {
      const image = remote
        ? await pool.warm(c, prompt, ticket, trial.controller.signal)
        : await execute(c.engine, input, trial.controller.signal)
      const size = await verifySample?.(image, input)
      if (trial.controller.signal.aborted || closed) throw Error('Check cancelled. No changes were made.')
      if (size) return { ...size, image, prompt, elapsed: Date.now() - at }
    } finally {
      trial = undefined
      if (!remote) active = false
      schedule()
    }
  }
  async function prepareRevision(name, c, sample, ticket) {
    const current = () => one('SELECT rev FROM apps WHERE name=?', name)?.rev
    const before = current()
    await check(c)
    const proof = await preview(c, sample, ticket)
    if (current() !== before) throw Error('The active revision changed during setup. Review it and try again.')
    return proof
  }
  const actions = {
    ...(cluster && { cluster }),
    async testModel({ model, prompt, ticket }) {
      if (!verifySample) throw Error('This runner cannot check installed models.')
      const c = config.parse({ engine: 'comfyui', model, size: 'square' })
      await check(c)
      return preview(c, prompt, ticket)
    },
    cancelCheck({ ticket }) {
      if (!trial || trial.id !== z.uuid().parse(ticket)) throw Error('This check has already ended.')
      trial.controller.abort(Error('Check cancelled. No changes were made.'))
      return { cancelled: true }
    },
    releaseSample({ name, rev }) {
      const row = one('SELECT * FROM release_samples WHERE name=? AND rev=?', slug.parse(name), z.number().int().positive().parse(rev))
      if (!row) throw Error('No sample was saved for this revision.')
      return row
    },
    summary() {
      return {
        localWorker: {
          name: 'local', drained,
          state: drained ? (active ? 'draining' : 'drained') : (active ? 'running' : available() ? 'ready' : 'busy'),
        },
        workers: pool.summary(),
        apps: all('SELECT * FROM apps ORDER BY name'),
        releases: all('SELECT r.*,s.prompt AS sample,s.elapsed,s.width,s.height FROM releases r LEFT JOIN release_samples s USING(name,rev) ORDER BY created DESC').map((r) => ({
          ...r,
          config: JSON.parse(r.config),
        })),
        jobs: all(
          `SELECT j.id,name,rev,submitted,started,finished,status,error,worker,c.state AS recovery,c.checked
           FROM jobs j LEFT JOIN recovery_checks c USING(id) ORDER BY submitted DESC,j.rowid DESC LIMIT 200`,
        ).map((job) => (running.get(job.id)?.signal.aborted ? { ...job, stopping: true } : job)),
        events: hooks.recent(),
        logDrain: logs?.status,
        webhook: hooks.enabled,
        keys: Array.from(keys.values(), (k) => ({ ...k })),
        inputSchema,
      }
    },
    async deploy({ name, config: raw, sample, ticket }) {
      slug.parse(name)
      const c = config.parse(raw)
      const proof = await prepareRevision(name, c, sample, ticket)
      const rev = one('SELECT COALESCE(MAX(rev),0)+1 AS n FROM releases WHERE name=?', name).n
      db.exec('BEGIN IMMEDIATE')
      try {
        run('INSERT INTO releases VALUES(?,?,?,?)', name, rev, Date.now(), JSON.stringify(c))
        if (proof)
          run('INSERT INTO release_samples VALUES(?,?,?,?,?,?,?)', name, rev, proof.prompt, proof.image, proof.width, proof.height, proof.elapsed)
        run(
          'INSERT INTO apps(name,rev) VALUES(?,?) ON CONFLICT(name) DO UPDATE SET rev=excluded.rev',
          name,
          rev,
        )
        db.exec('COMMIT')
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
      event(name, 'deployed v' + rev)
      return { name, rev }
    },
    async activate({ name, rev, ticket }) {
      const target = detail(slug.parse(name), z.number().int().parse(rev))
      if (!target) throw Error('Unknown revision.')
      const sample = one('SELECT prompt FROM release_samples WHERE name=? AND rev=?', name, rev)
      await prepareRevision(name, JSON.parse(target.config), sample?.prompt, ticket)
      run('UPDATE apps SET rev=? WHERE name=?', rev, name)
      event(name, 'activated v' + rev)
      return { name, rev }
    },
    pause({ name, value }) {
      if (
        !run('UPDATE apps SET paused=? WHERE name=?', Number(z.boolean().parse(value)), slug.parse(name))
          .changes
      )
        throw Error('Unknown endpoint.')
      event(name, value ? 'paused' : 'resumed')
      schedule()
      return { paused: value }
    },
    submit({ name, input, rev }) {
      const app = one('SELECT * FROM apps WHERE name=?', slug.parse(name))
      if (!app || app.paused) throw Error('Endpoint missing or paused.')
      if (rev !== undefined && !detail(name, z.number().int().positive().parse(rev))) throw Error('Unknown revision.')
      const targets = JSON.parse(detail(name, rev ?? app.rev).config).workers
      if (targets?.length && !workers.some(w => targets.includes(w.name)))
        throw Error('Restore the configured workers or deploy another revision.')
      if (one("SELECT COUNT(*) AS n FROM jobs WHERE status='queued'").n >= 32) throw Error('Queue full.')
      const id = randomUUID()
      run(
        "INSERT INTO jobs(id,name,rev,submitted,status,body) VALUES (?,?,?,?,'queued',?)",
        id,
        name,
        rev ?? app.rev,
        Date.now(),
        JSON.stringify(params.parse(input)),
      )
      event(id, 'queued')
      schedule()
      return { id, rev: rev ?? app.rev }
    },
    result({ id }) {
      const job = one('SELECT * FROM jobs WHERE id=?', z.uuid().parse(id))
      if (!job) throw Error('Unknown request.')
      return { ...job, body: JSON.parse(job.body), ...(running.get(id)?.signal.aborted && { stopping: true }) }
    },
    cancel({ id }) {
      if (
        run(
          "UPDATE jobs SET status='cancelled',finished=? WHERE id=? AND status='queued'",
          Date.now(),
          z.uuid().parse(id),
        ).changes
      ) {
        event(id, 'cancelled')
        return { id }
      }
      // A running job stays 'running' until the renderer confirms that it stopped.
      const controller = running.get(id)
      if (controller) {
        controller.abort()
        return { id, stopping: true }
      }
      if (one("SELECT id FROM jobs WHERE id=? AND status='running'", id))
        throw Error('This job is running on another worker and cannot be cancelled from here.')
      throw Error('Only waiting or running jobs can be cancelled.')
    },
    remove({ id }) {
      if (
        !run("DELETE FROM jobs WHERE id=? AND status NOT IN ('queued','running')", z.uuid().parse(id)).changes
      )
        throw Error('Finish or cancel the request first.')
      run('DELETE FROM recovery_checks WHERE id=?', id)
      return { id }
    },
    teams: teams.manage,
    issue({ name, label }) {
      if (!one('SELECT name FROM apps WHERE name=?', slug.parse(name))) throw Error('Unknown endpoint.')
      const secret = randomBytes(32).toString('base64url')
      keys.set(secret, {
        id: randomUUID(),
        name,
        label: z.string().trim().min(1).max(64).parse(label),
        created: Date.now(),
      })
      return { secret }
    },
    revoke({ id }) {
      for (const [secret, k] of keys)
        if (k.id === id) {
          keys.delete(secret)
          return { id }
        }
      throw Error('Key expired.')
    },
    ...hooks.actions,
    async workerCheck() {
      const models = await installed()
      return { models, busy: drained || active || !available() }
    },
    workerReceipt: ({ id }) => receipts.receipt(id),
    checkReceipt: ({ id }) => recovery.check(id),
    async workerRun({ config: raw, input, ticket, dispatchId }) {
      const c = config.parse(raw)
      if (c.workers.length) throw Error('Workers cannot forward another worker request.')
      if (drained || active || !available()) throw Error('Worker busy or drained.')
      const body = params.parse(input)
      if (ticket && verifySample) {
        await check(c)
        if (drained) throw Error('Worker drained.')
        return preview(c, body.prompt, ticket)
      }
      active = true
      try {
        await check(c)
        return { image: await receipts.render(dispatchId, () => execute(c.engine, releaseInput(c, body))) }
      } finally {
        active = false
        schedule()
      }
    },
    refreshWorkers: () => pool.refresh(),
    drainWorker({ name, value }) {
      z.boolean().parse(value)
      if (name === 'local') {
        drained = value
        schedule()
      } else pool.drain(workerName.parse(name), value)
      run(value ? 'INSERT OR IGNORE INTO drained_workers VALUES(?)' : 'DELETE FROM drained_workers WHERE name=?', name)
      event('worker/' + name, value ? 'draining' : 'resumed')
      return { name, drained: value }
    },
  }
  schedule()
  return {
    receiveHook: hooks.receive,
    watch(id, fn) {
      updates.on('job:' + id, fn)
      return () => updates.off('job:' + id, fn)
    },
    position(id){
      return all("SELECT id FROM jobs WHERE status='queued' ORDER BY submitted,rowid").findIndex(row=>row.id===id)
    },
    hasKey: (secret) => keys.has(secret) || (secret?.startsWith('team_') && teams.hasKey(secret)),
    call(input, secret) {
      if (secret !== undefined) {
        if (secret?.startsWith('team_') && !keys.has(secret)) return teams.authorize(input, secret, actions)
        const k = keys.get(secret)
        if (!k || !input || input.action !== 'submit' || input.rev !== undefined || k.name !== input.name)
          throw Error('Key is restricted to submitting to its endpoint.')
        k.lastUsed = Date.now()
      }
      if (!input || typeof input.action !== 'string' || !Object.hasOwn(actions, input.action)) throw Error('Unknown control action.')
      return actions[input.action](input)
    },
    get active() {
      return active
    },
    close() {
      closed = true
      trial?.controller.abort()
      clearTimeout(wake)
      receipts.close()
      logs?.close?.()
      hooks.close()
      pool.close()
      db.close()
      lock?.close()
    },
  }
}
