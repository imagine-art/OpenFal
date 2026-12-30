import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { finished, post, testApp } from '../../test/helpers.ts';
import testCard from '../test-card/index.ts';
import accessKeys from '../access-keys/index.ts';
import { quotas } from './index.ts';
import type { Module } from '../../src/types.ts';

const A = 'alpha-key-0123456789';
const B = 'bravo-key-0123456789';

test('limits named keys independently and records only redacted audit data', async (t) => {
  const app = await testApp(t, { modules: [accessKeys, quotas(), testCard], env: {
    OPENFAL_API_KEYS: JSON.stringify({ alpha: A, bravo: B }),
    OPENFAL_QUOTAS: JSON.stringify({ alpha: { requests: 1, windowSeconds: 60, concurrency: 1 }, bravo: { requests: 2, concurrency: 1 } }),
  }});
  const send = (key: string) => post(app, '/v1/jobs', { model: 'test-card', input: { text: 'ok' } }, { authorization: `Bearer ${key}` });
  const first = await send(A);
  assert.equal(first.status, 201);
  assert.equal((await send(A)).status, 429);
  assert.match((await send(A)).headers.get('retry-after')!, /\d+/);
  assert.equal((await send(B)).status, 201);
  await finished(app, (await first.json()).id);
  const audit = await fetch(app.url + '/v1/usage/audit', { headers: { authorization: `Bearer ${A}` } });
  const text = await audit.text();
  assert.equal(audit.status, 200);
  assert.ok(!text.includes(A) && !text.includes(B));
  assert.match(text, /alpha/);
  assert.ok(!readFileSync(`${app.dataDir}/usage-audit.jsonl`, 'utf8').includes(A));
});

test('browser cookies use the same named quota identity', async (t) => {
  const app = await testApp(t, { modules: [accessKeys, quotas(), testCard], env: {
    OPENFAL_API_KEYS: JSON.stringify({ browser: A }), OPENFAL_QUOTAS: JSON.stringify({ browser: { requests: 1, concurrency: 1 } }),
  }});
  const signIn = await fetch(app.url + '/login', { method: 'POST', body: new URLSearchParams({ key: A }), redirect: 'manual' });
  const cookie = signIn.headers.get('set-cookie')!.split(';')[0]!;
  const response = await fetch(app.url + '/v1/usage/audit', { headers: { cookie } });
  assert.equal(response.status, 200);
  assert.equal((await post(app, '/v1/jobs', { model: 'test-card', input: { text: 'ok' } }, { cookie })).status, 201);
});

test('releases a concurrency reservation when a job is cancelled', async (t) => {
  const gate: Module = {
    id: 'gate',
    models: [{ id: 'gate', title: 'Gate', inputs: {}, run: (_input, ctx) => new Promise((_resolve, reject) => ctx.signal.addEventListener('abort', () => reject(new Error('aborted')))) }],
  };
  const app = await testApp(t, { modules: [accessKeys, quotas(), gate], env: {
    OPENFAL_API_KEYS: JSON.stringify({ worker: A }), OPENFAL_QUOTAS: JSON.stringify({ worker: { requests: 10, concurrency: 1 } }),
  }});
  const send = () => post(app, '/v1/jobs', { model: 'gate', input: {} }, { authorization: `Bearer ${A}` });
  const first = await send();
  assert.equal(first.status, 201);
  assert.equal((await send()).status, 429);
  const id = (await first.json()).id;
  assert.equal((await post(app, `/v1/jobs/${id}/cancel`, {}, { authorization: `Bearer ${A}` })).status, 200);
  await finished(app, id);
  assert.equal((await send()).status, 201);
});
