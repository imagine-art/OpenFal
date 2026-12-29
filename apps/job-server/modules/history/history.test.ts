import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { finished, runModel, tempDir, testApp } from '../../test/helpers.ts';
import type { Module } from '../../src/types.ts';
import history from './index.ts';

function models() {
  const runs: string[] = [];
  const module: Module = {
    id: 'fake',
    models: [
      { id: 'quick', title: 'Quick', inputs: {}, run: async (_input, ctx) => (runs.push(ctx.jobId), { files: [ctx.saveFile('a.txt', 'hi')] }) },
      {
        id: 'stuck',
        title: 'Stuck',
        inputs: {},
        run: (_input, ctx) => (runs.push(ctx.jobId), new Promise((_resolve, reject) => ctx.signal.addEventListener('abort', () => reject(new Error('stop'))))),
      },
    ],
  };
  return { module, runs };
}

test('keeps results and request keys across a restart and never reruns an interrupted job', async (t) => {
  const dataDir = tempDir(t);
  const first = models();
  const before = await testApp(t, { dataDir, modules: [first.module, history] });
  const done = before.jobs.submit('quick', {}, 'key-1').job;
  await finished(before, done.id);
  const interrupted = before.jobs.submit('stuck', {}).job;
  const waiting = before.jobs.submit('quick', {}).job;
  assert.equal(waiting.status, 'queued');
  await before.close();

  writeFileSync(join(dataDir, 'jobs', 'broken.json'), '{');
  const second = models();
  const after = await testApp(t, { dataDir, modules: [second.module, history] });
  await finished(after, waiting.id);

  assert.equal(after.jobs.get(done.id)!.status, 'succeeded');
  assert.equal((await fetch(after.url + after.jobs.get(done.id)!.output!.files![0]!.url)).status, 200);
  assert.equal(after.jobs.submit('quick', {}, 'key-1').job.id, done.id);
  assert.equal(after.jobs.get(interrupted.id)!.status, 'failed');
  assert.match(after.jobs.get(interrupted.id)!.error!, /not run again/);
  assert.deepEqual(second.runs, [waiting.id]);
  assert.equal(after.jobs.get(waiting.id)!.status, 'succeeded');
});

test('a fresh data folder starts empty', async (t) => {
  const app = await testApp(t, { modules: [models().module, history] });
  assert.equal(app.jobs.list().length, 0);
  assert.equal((await runModel(app, 'quick', {})).status, 'succeeded');
});
