import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { finished, post, tempDir, testApp } from '../../test/helpers.ts';
import type { Module } from '../../src/types.ts';
import history from '../history/index.ts';
import { retention } from './index.ts';

const release: (() => void)[] = [];
const models: Module = {
  id: 'fake',
  models: [
    { id: 'make', title: 'Make', inputs: {}, run: async (_input, ctx) => ({ files: [ctx.saveFile('a.txt', 'hi')] }) },
    { id: 'use', title: 'Use', inputs: { doc: { type: 'file', required: true } }, run: () => new Promise((resolve) => release.push(() => resolve({}))) },
  ],
};

const remove = (url: string, id: string, headers: Record<string, string> = {}) => fetch(`${url}/v1/jobs/${id}`, { method: 'DELETE', headers });

test('deleting a job removes its files and record for good, once nothing needs them', async (t) => {
  const dataDir = tempDir(t);
  const app = await testApp(t, { dataDir, modules: [models, history] });
  const made = app.jobs.submit('make', {}, 'key').job;
  await finished(app, made.id);
  const url = made.output!.files![0]!.url;
  const user = app.jobs.submit('use', { doc: url }).job;

  assert.equal((await remove(app.url, user.id)).status, 409);
  assert.match(((await (await remove(app.url, made.id)).json()) as { error: string }).error, /still needs/);
  assert.equal((await remove(app.url, made.id, { origin: 'https://other.example' })).status, 403);
  assert.equal((await fetch(app.url + url)).status, 200);

  app.jobs.cancel(user.id);
  // Cancelled, but the model has not returned yet.
  assert.equal((await remove(app.url, user.id)).status, 409);
  release.pop()!();
  await new Promise((done) => setImmediate(done));

  assert.equal((await remove(app.url, made.id)).status, 200);
  assert.equal((await remove(app.url, made.id)).status, 404);
  assert.equal((await fetch(app.url + url)).status, 404);
  assert.equal(existsSync(join(dataDir, 'files', made.id)), false);
  assert.deepEqual(readdirSync(join(dataDir, 'jobs')), [`${user.id}.json`]);
  const again = (await (await post(app, '/v1/jobs', { model: 'make' }, { 'idempotency-key': 'key' })).json()) as { id: string };
  assert.notEqual(again.id, made.id);

  await finished(app, again.id);
  await app.close();
  const after = await testApp(t, { dataDir, modules: [models, history] });
  assert.equal(after.jobs.get(made.id), undefined);
});

test('expires old jobs, including ones loaded from disk, and keeps what is still needed', async (t) => {
  const dataDir = tempDir(t);
  const before = await testApp(t, { dataDir, modules: [models, history] });
  const old = before.jobs.submit('make', {}).job;
  await finished(before, old.id);
  await before.close();
  await new Promise((done) => setTimeout(done, 100));

  // 0.000001 days is under 0.1 seconds.
  const env = { OPENFAL_RETENTION_DAYS: '0.000001' };
  const app = await testApp(t, { dataDir, env, modules: [models, history, retention(20)] });
  const until = async (check: () => boolean) => {
    for (let i = 0; i < 200 && !check(); i += 1) await new Promise((done) => setTimeout(done, 10));
    assert.ok(check());
  };
  await until(() => !app.jobs.get(old.id));
  assert.equal(existsSync(join(dataDir, 'files', old.id)), false);

  const source = app.jobs.submit('make', {}).job;
  await finished(app, source.id);
  const user = app.jobs.submit('use', { doc: source.output!.files![0]!.url }).job;
  await new Promise((done) => setTimeout(done, 200));
  assert.ok(app.jobs.get(source.id), 'kept while a running job uses it');
  release.pop()!();
  await until(() => !app.jobs.get(source.id) && !app.jobs.get(user.id));
});

test('keeps everything by default and refuses a setting it cannot read', async (t) => {
  const app = await testApp(t, { modules: [models, retention(10)] });
  const job = app.jobs.submit('make', {}).job;
  await finished(app, job.id);
  await new Promise((done) => setTimeout(done, 60));
  assert.ok(app.jobs.get(job.id));
  for (const value of ['seven', '0', '-1']) {
    await assert.rejects(testApp(t, { modules: [retention()], env: { OPENFAL_RETENTION_DAYS: value } }), /OPENFAL_RETENTION_DAYS/);
  }
});
