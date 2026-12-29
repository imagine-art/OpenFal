import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestContext } from 'node:test';
import { startApp } from '../src/app.ts';
import type { AppOptions, RunningApp } from '../src/app.ts';
import type { Job } from '../src/types.ts';

export function tempDir(t: TestContext): string {
  const dir = mkdtempSync(join(tmpdir(), 'openfal-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** Start a server on a free port with its own data folder; closed after the test. */
export async function testApp(t: TestContext, options: Partial<AppOptions> = {}): Promise<RunningApp> {
  const app = await startApp({ modules: [], env: {}, port: 0, dataDir: options.dataDir ?? tempDir(t), ...options });
  t.after(() => (app.server.listening ? app.close() : undefined));
  return app;
}

export function post(app: RunningApp, path: string, body: unknown, headers: Record<string, string> = {}): Promise<Response> {
  return fetch(app.url + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
}

export async function finished(app: RunningApp, id: string, timeoutMs = 30_000): Promise<Job> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const job = app.jobs.get(id);
    if (job && job.status !== 'queued' && job.status !== 'running') return job;
    if (Date.now() > deadline) throw new Error(`Job ${id} did not finish`);
    await new Promise((done) => setTimeout(done, 20));
  }
}

/** Submit a job straight to the queue and wait for it. */
export async function runModel(app: RunningApp, model: string, input: Record<string, unknown>): Promise<Job> {
  return finished(app, app.jobs.submit(model, input).job.id);
}
