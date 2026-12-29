import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import commands from '../modules/commands/index.ts';
import type { Lane, Model, Module } from '../src/types.ts';
import { finished, tempDir, testApp } from './helpers.ts';

/** Models that run until the test releases them. */
function held(lanes: Record<string, Lane | undefined>) {
  const release = new Map<string, () => void>();
  const models: Model[] = Object.entries(lanes).map(([id, lane]) => ({
    id,
    title: id,
    inputs: {},
    lane,
    run: (_input, ctx) => new Promise((resolve) => release.set(ctx.jobId, () => resolve({}))),
  }));
  const module: Module = { id: 'held', models };
  return { module, release };
}

test('a full lane does not hold up the others, and each keeps its own order', async (t) => {
  const gpu = { name: 'gpu', jobs: 1 };
  const api = { name: 'api', jobs: 2 };
  const { module, release } = held({ local: undefined, gpu, api });
  const app = await testApp(t, { modules: [module] });
  const submit = (model: string) => app.jobs.submit(model, {}).job;
  const [gpu1, gpu2, local1, local2, api1, api2, api3] = ['gpu', 'gpu', 'local', 'local', 'api', 'api', 'api'].map(submit);
  const running = () => app.jobs.list().filter((job) => job.status === 'running').map((job) => job.id).sort();
  const ids = (...jobs: (typeof gpu1)[]) => jobs.map((job) => job!.id).sort();

  assert.deepEqual(running(), ids(gpu1, local1, api1, api2));
  release.get(local1!.id)!();
  await finished(app, local1!.id);
  assert.deepEqual(running(), ids(gpu1, local2, api1, api2));

  // Cancelling frees the slot of that lane only.
  app.jobs.cancel(gpu1!.id);
  release.get(gpu1!.id)!();
  await new Promise((done) => setImmediate(done));
  assert.deepEqual(running(), ids(gpu2, local2, api1, api2));
  assert.equal(app.jobs.get(api3!.id)!.status, 'queued');
});

test('commands with the same lane share it, and others keep the local slot', async (t) => {
  const path = join(tempDir(t), 'commands.json');
  const sleep = [process.execPath, '-e', 'setTimeout(() => {}, 60000)'];
  const model = (id: string, lane?: string) => ({ id, command: sleep, lane });
  writeFileSync(path, JSON.stringify({ models: [model('render', 'gpu'), model('upscale', 'gpu'), model('quick')] }));
  const app = await testApp(t, { modules: [commands], env: { OPENFAL_COMMANDS: path } });
  const [render, upscale, quick] = ['render', 'upscale', 'quick'].map((id) => app.jobs.submit(id, {}).job);
  assert.deepEqual([render!.status, upscale!.status, quick!.status], ['running', 'queued', 'running']);
  writeFileSync(path, JSON.stringify({ models: [model('bad', 'Not Valid')] }));
  await assert.rejects(testApp(t, { modules: [commands], env: { OPENFAL_COMMANDS: path } }), /"lane"/);
  for (const job of [upscale, render, quick]) app.jobs.cancel(job!.id);
});
