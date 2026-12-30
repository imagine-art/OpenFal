import assert from 'node:assert/strict';
import { request } from 'node:http';
import { test } from 'node:test';
import { loadModules } from '../src/app.ts';
import testCard from '../modules/test-card/index.ts';
import type { Module } from '../src/types.ts';
import { finished, post, testApp } from './helpers.ts';

/** A model that waits until it is cancelled or released. */
function gate() {
  let runs = 0;
  const releases: (() => void)[] = [];
  const module: Module = {
    id: 'gate',
    models: [
      {
        id: 'gate',
        title: 'Gate',
        inputs: { n: { type: 'number', min: 0, max: 9 } },
        run: (_input, ctx) =>
          new Promise((resolve, reject) => {
            runs += 1;
            releases.push(() => resolve({ ok: true }));
            ctx.signal.addEventListener('abort', () => reject(new Error('aborted')));
          }),
      },
    ],
  };
  return { module, releases, runs: () => runs };
}

test('finds modules by folder', async () => {
  const modules = await loadModules(new URL('../modules', import.meta.url).pathname);
  assert.ok(modules.some((module) => module.id === 'test-card'));
});

test('submits a job and serves its result file', async (t) => {
  const app = await testApp(t, { modules: [testCard] });
  const created = await post(app, '/v1/jobs', { model: 'test-card', input: { text: '<script>' } });
  assert.equal(created.status, 201);
  const job = await finished(app, (await created.json()).id);
  assert.equal(job.status, 'succeeded');
  const file = await fetch(app.url + job.output!.files![0]!.url);
  assert.equal(file.headers.get('content-type'), 'image/svg+xml');
  assert.match(file.headers.get('content-security-policy')!, /sandbox/);
  const svg = await file.text();
  assert.ok(!svg.includes('<script>'));

  const part = await fetch(app.url + job.output!.files![0]!.url, { headers: { range: 'bytes=0-3' } });
  assert.equal(part.status, 206);
  assert.equal(await part.text(), '<svg');
});

test('a retried request key returns the first job', async (t) => {
  const { module, releases, runs } = gate();
  const app = await testApp(t, { modules: [module] });
  const send = (n: number) => post(app, '/v1/jobs', { model: 'gate', input: { n } }, { 'idempotency-key': 'abc' });
  const first = await (await send(1)).json();
  const again = await send(1);
  assert.equal(again.status, 200);
  assert.equal((await again.json()).id, first.id);
  assert.equal((await send(2)).status, 409);
  releases[0]!();
  await finished(app, first.id);
  assert.equal(runs(), 1);
});

test('runs one job at a time and cancels queued and running jobs', async (t) => {
  const { module, runs } = gate();
  const app = await testApp(t, { modules: [module] });
  const a = app.jobs.submit('gate', {}).job;
  const b = app.jobs.submit('gate', {}).job;
  assert.equal(a.status, 'running');
  assert.equal(b.status, 'queued');
  assert.equal((await post(app, `/v1/jobs/${b.id}/cancel`, {})).status, 200);
  assert.equal((await post(app, `/v1/jobs/${a.id}/cancel`, {})).status, 200);
  assert.equal((await finished(app, a.id)).status, 'cancelled');
  assert.equal(b.status, 'cancelled');
  assert.equal(runs(), 1);
  assert.equal((await post(app, `/v1/jobs/${a.id}/cancel`, {})).status, 409);
});

test('rejects bad input, other websites and path tricks', async (t) => {
  const { module } = gate();
  const app = await testApp(t, { modules: [module, testCard] });
  const submit = (body: unknown, headers?: Record<string, string>) => post(app, '/v1/jobs', body, headers).then((r) => r.status);
  assert.equal(await submit({ model: 'nope' }), 404);
  assert.equal(await submit({ model: 'gate', input: { n: 10 } }), 400);
  assert.equal(await submit({ model: 'gate', input: { extra: 1 } }), 400);
  assert.equal(await submit({ model: 'gate' }, { origin: 'https://example.com' }), 403);
  assert.equal(await submit({ model: 'gate' }, { 'content-type': 'text/plain' }), 415);
  assert.equal((await fetch(`${app.url}/files/..%2F..%2Fetc/passwd`)).status, 400);
  assert.equal((await fetch(`${app.url}/nothing`)).status, 404);

  // fetch() cannot set Host, so send a DNS-rebinding style request by hand.
  const status = await new Promise<number>((resolve, reject) => {
    request(`${app.url}/v1/jobs`, { headers: { host: 'evil.example' } }, (res) => resolve(res.statusCode!)).on('error', reject).end();
  });
  assert.equal(status, 403);
});

test('submits valid batch items, reports validation failures, and aggregates progress', async (t) => {
  const { module, releases, runs } = gate();
  const app = await testApp(t, { modules: [module], concurrency: 1 });
  const response = await post(app, '/v1/batches', {
    model: 'gate',
    items: [{ id: 'first', input: { n: 1 } }, { id: 'bad', input: { n: 10 } }, { id: 'second', input: { n: 2 } }],
  });
  assert.equal(response.status, 201);
  const batch = await response.json();
  assert.equal(batch.items.length, 3);
  assert.equal(batch.items.find((item: { id: string }) => item.id === 'bad').status, 'failed');
  assert.equal(batch.counts.running, 1);
  assert.equal(batch.counts.queued, 1);
  assert.equal(batch.counts.failed, 1);
  assert.equal(batch.progress, 1 / 3);

  releases[0]!();
  await finished(app, batch.items[0].jobId);
  releases[1]!();
  await finished(app, batch.items[2].jobId);
  const result = await (await fetch(`${app.url}/v1/batches/${batch.id}`)).json();
  assert.deepEqual(result.counts, { queued: 0, running: 0, succeeded: 2, failed: 1, cancelled: 0 });
  assert.equal(result.progress, 1);
  assert.equal(result.status, 'failed');
  assert.equal(runs(), 2);
});

test('replays a batch and its items without duplicate work, and cancels queued work', async (t) => {
  const { module, releases, runs } = gate();
  const app = await testApp(t, { modules: [module], concurrency: 1 });
  const body = { model: 'gate', items: [{ id: 'one', input: { n: 1 } }, { id: 'two', input: { n: 2 } }] };
  const firstResponse = await post(app, '/v1/batches', body, { 'idempotency-key': 'batch-retry' });
  const first = await firstResponse.json();
  const replay = await post(app, '/v1/batches', body, { 'idempotency-key': 'batch-retry' });
  assert.equal(replay.status, 200);
  assert.equal((await replay.json()).id, first.id);
  const itemReplay = await (await post(app, '/v1/batches', body)).json();
  assert.equal(itemReplay.items[0].jobId, first.items[0].jobId);
  assert.equal(itemReplay.items[1].jobId, first.items[1].jobId);
  assert.equal(runs(), 1);

  const cancelled = await (await post(app, `/v1/batches/${first.id}/cancel`, {})).json();
  assert.equal(cancelled.counts.cancelled, 2);
  assert.equal(cancelled.status, 'cancelled');
  assert.equal((await post(app, '/v1/batches', { ...body, items: [{ id: 'one', input: { n: 2 } }] })).status, 201);
  releases[0]?.();
});

test('rejects malformed batch envelopes but keeps malformed items local to the batch', async (t) => {
  const app = await testApp(t, { modules: [testCard] });
  assert.equal((await post(app, '/v1/batches', { model: 'test-card' })).status, 400);
  const response = await post(app, '/v1/batches', {
    model: 'test-card',
    items: [{ input: { text: 'missing id' } }, { id: 'valid', input: { text: 'works' } }],
  });
  assert.equal(response.status, 201);
  const batch = await response.json();
  assert.equal(batch.counts.failed, 1);
  assert.equal(batch.items.find((item: { id: string }) => item.id === 'valid').status, 'running');
});
