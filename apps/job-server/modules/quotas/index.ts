import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { principal } from '../../src/auth.ts';
import { HttpError } from '../../src/errors.ts';
import { json } from '../../src/http.ts';
import type { Job, Module, QuotaController } from '../../src/types.ts';

interface Rule { requests?: number; windowSeconds?: number; concurrency?: number }
interface Counter { timestamps: number[]; active: number }
interface Audit { at: string; key: string; action: string; model?: string; jobId?: string; reason?: string }

function parseRules(text: string | undefined): Record<string, Required<Rule>> {
  if (!text) return {};
  let value: unknown;
  try { value = JSON.parse(text); } catch { throw new Error('OPENFAL_QUOTAS is not valid JSON'); }
  if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error('OPENFAL_QUOTAS must map key names to limits');
  const result: Record<string, Required<Rule>> = {};
  for (const [name, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!/^[A-Za-z0-9._-]{1,64}$/.test(name) || !raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`Invalid quota for ${name}`);
    const rule = raw as Record<string, unknown>;
    const requests = rule.requests === undefined ? Infinity : Number(rule.requests);
    const windowSeconds = rule.windowSeconds === undefined ? 60 : Number(rule.windowSeconds);
    const concurrency = rule.concurrency === undefined ? Infinity : Number(rule.concurrency);
    if (![requests, windowSeconds, concurrency].every((n) => n === Infinity || (Number.isFinite(n) && n > 0 && Number.isInteger(n)))) throw new Error(`Invalid quota for ${name}`);
    result[name] = { requests, windowSeconds, concurrency };
  }
  return result;
}

function auditSafe(line: string): Audit | undefined {
  try { const value = JSON.parse(line) as Audit; return typeof value.key === 'string' && typeof value.action === 'string' ? value : undefined; } catch { return undefined; }
}

export function quotas(): Module {
  let rules: Record<string, Required<Rule>> = {};
  const counters = new Map<string, Counter>();
  let records: Audit[] = [];
  let auditPath = '';
  const reservations = new Map<string, string>();

  const record = (entry: Audit) => {
    records.push(entry);
    if (records.length > 1000) records = records.slice(-1000);
    appendFileSync(auditPath, JSON.stringify(entry) + '\n', { mode: 0o600 });
  };
  const reject = (req: IncomingMessage, model: string, reason: string, retryAfter: number): never => {
    const key = principal(req)!;
    record({ at: new Date().toISOString(), key, action: 'rejected', model, reason });
    throw new HttpError(429, `Quota exceeded for key "${key}": ${reason}`, retryAfter);
  };

  const controller: QuotaController = {
    admit(req, model, job: Job) {
      const key = principal(req);
      if (!key || !rules[key]) return;
      const rule = rules[key];
      const now = Date.now();
      const counter = counters.get(key) ?? { timestamps: [], active: 0 };
      counter.timestamps = counter.timestamps.filter((at) => at > now - rule.windowSeconds * 1000);
      if (counter.timestamps.length >= rule.requests) reject(req, model, 'request rate limit reached', Math.max(1, Math.ceil((counter.timestamps[0]! + rule.windowSeconds * 1000 - now) / 1000)));
      if (counter.active >= rule.concurrency) reject(req, model, 'concurrency limit reached', 1);
      counter.timestamps.push(now);
      counter.active += 1;
      counters.set(key, counter);
      reservations.set(job.id, key);
      record({ at: new Date().toISOString(), key, action: 'accepted', model, jobId: job.id });
    },
    audit(_req: IncomingMessage, res: ServerResponse) { json(res, 200, { events: records.slice(-500) }); },
  };

  return {
    id: 'quotas',
    routes: [{ method: 'GET', path: '/v1/usage/audit', handler: (req, res) => controller.audit(req, res) }],
    init(app) {
      rules = parseRules(app.env.OPENFAL_QUOTAS);
      if (!Object.keys(rules).length) return;
      auditPath = join(app.dataDir, 'usage-audit.jsonl');
      mkdirSync(app.dataDir, { recursive: true, mode: 0o700 });
      if (existsSync(auditPath)) records = readFileSync(auditPath, 'utf8').split('\n').flatMap((line) => line ? [auditSafe(line)].filter((x): x is Audit => Boolean(x)) : []).slice(-1000);
      app.quotas = controller;
      app.jobs.onChange((job) => {
        if (!['succeeded', 'failed', 'cancelled'].includes(job.status)) return;
        const key = reservations.get(job.id);
        if (!key) return;
        reservations.delete(job.id);
        const counter = counters.get(key);
        if (counter) counter.active = Math.max(0, counter.active - 1);
        record({ at: new Date().toISOString(), key, action: 'released', model: job.model, jobId: job.id, reason: job.status });
      });
    },
  };
}

export default quotas();
