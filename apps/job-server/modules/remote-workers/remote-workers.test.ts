import assert from 'node:assert/strict';
import { test } from 'node:test';
import { finished, runModel, testApp } from '../../test/helpers.ts';
import type { Module } from '../../src/types.ts';
import { parseRemotes, remoteWorkers } from './index.ts';

const KEY = 'remote-key';

/** The "other machine": real models behind a Bearer key. */
function machine() {
  let aborted = 0;
  const module: Module = {
    id: 'machine',
    guard(req, res) {
      if (req.headers.authorization === `Bearer ${KEY}`) return false;
      res.writeHead(401).end('{"error":"no key"}');
      return true;
    },
    models: [
      {
        id: 'copy',
        title: 'Copy',
        inputs: { doc: { type: 'file', required: true } },
        run: async (input, ctx) => ({ files: [ctx.saveFile('copy.txt', ctx.readFile(String(input.doc)))], text: 'ok' }),
      },
      {
        id: 'wait',
        title: 'Wait',
        inputs: {},
        run: (_input, ctx) => new Promise((_resolve, reject) => ctx.signal.addEventListener('abort', () => ((aborted += 1), reject(new Error('stop'))))),
      },
    ],
  };
  return { module, aborted: () => aborted };
}

const until = async (check: () => unknown) => {
  for (let i = 0; i < 300 && !check(); i += 1) await new Promise((done) => setTimeout(done, 10));
  assert.ok(check());
};

test('runs jobs on another server, moving files both ways, and cancels them there', async (t) => {
  const other = machine();
  const gpu = await testApp(t, { modules: [other.module] });
  const env = { OPENFAL_REMOTES: `gpu=${gpu.url}/`, OPENFAL_REMOTE_KEY_GPU: KEY };
  const app = await testApp(t, { modules: [remoteWorkers({ pollMs: 10 })], env });
  assert.deepEqual([...app.models.keys()], ['gpu.copy', 'gpu.wait']);

  const local = app.files.save('earlier', 'note.txt', 'from this machine');
  const job = await runModel(app, 'gpu.copy', { doc: local.url });
  assert.equal(job.status, 'succeeded', job.error);
  assert.equal(job.output!.text, 'ok');
  const file = job.output!.files![0]!;
  assert.ok(file.url.includes(job.id));
  assert.equal(await (await fetch(app.url + file.url)).text(), 'from this machine');
  assert.equal(gpu.jobs.list()[0]!.requestKey, `remote-${job.id}`);

  const waiting = app.jobs.submit('gpu.wait', {}).job;
  await until(() => gpu.jobs.list().some((remote) => remote.model === 'wait' && remote.status === 'running'));
  app.jobs.cancel(waiting.id);
  await finished(app, waiting.id);
  await until(() => other.aborted() === 1);
});

test('starts without an unreachable server and adds its models later', async (t) => {
  const gpu = await testApp(t, { modules: [] });
  const port = new URL(gpu.url).port;
  await gpu.close();
  const env = { OPENFAL_REMOTES: `gpu=http://127.0.0.1:${port}`, OPENFAL_REMOTE_KEY_GPU: KEY };
  const app = await testApp(t, { modules: [remoteWorkers({ retryMs: 20 })], env });
  assert.equal(app.models.size, 0);
  await testApp(t, { modules: [machine().module], port: Number(port) });
  await until(() => app.models.has('gpu.copy'));
});

test('rejects a bad remote list', () => {
  assert.throws(() => parseRemotes({ OPENFAL_REMOTES: 'http://host' }), /name=http/);
  assert.throws(() => parseRemotes({ OPENFAL_REMOTES: 'a=ftp://host' }), /name=http/);
  assert.deepEqual(parseRemotes({}), []);
});

test('tries a failed result download again, but not a refused one', async (t) => {
  const other = machine();
  const faults: ('drop' | number)[] = [];
  let downloads = 0;
  const flaky: Module = {
    id: 'flaky',
    guard(_req, res, url) {
      if (!url.pathname.startsWith('/files/')) return false;
      downloads += 1;
      const fault = faults.shift();
      if (fault === undefined) return false;
      if (fault === 'drop') {
        // Headers and part of the file arrive, then the connection ends.
        res.writeHead(200, { 'content-length': '100' });
        res.write('part', () => res.destroy());
      } else res.writeHead(fault).end();
      return true;
    },
  };
  const gpu = await testApp(t, { modules: [flaky, other.module] });
  const env = { OPENFAL_REMOTES: `gpu=${gpu.url}`, OPENFAL_REMOTE_KEY_GPU: KEY };
  const app = await testApp(t, { modules: [remoteWorkers({ pollMs: 10, downloadDelaysMs: [5, 5, 5] })], env });
  const doc = app.files.save('earlier', 'note.txt', 'whole file').url;

  faults.push(503, 'drop', 429);
  const job = await runModel(app, 'gpu.copy', { doc });
  assert.equal(job.status, 'succeeded', job.error);
  assert.equal(await (await fetch(app.url + job.output!.files![0]!.url)).text(), 'whole file');
  assert.equal(downloads, 4);

  faults.push(404);
  downloads = 0;
  const gone = await runModel(app, 'gpu.copy', { doc });
  assert.equal(gone.status, 'failed');
  assert.match(gone.error!, /status 404/);
  assert.equal(downloads, 1);
});
