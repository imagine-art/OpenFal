import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { finished, runModel, tempDir, testApp } from '../../test/helpers.ts';
import commands, { parseConfig } from './index.ts';

const example = fileURLToPath(new URL('./example/commands.json', import.meta.url));

test('runs the example command and publishes its output file', async (t) => {
  const app = await testApp(t, { modules: [commands], env: { OPENFAL_COMMANDS: example } });
  const job = await runModel(app, 'shout', { text: 'hello; echo $HOME' });
  assert.equal(job.status, 'succeeded', job.error);
  assert.equal(await (await fetch(app.url + job.output!.files![0]!.url)).text(), 'HELLO; ECHO $HOME\n');
  assert.match((await runModel(app, 'shout', { text: '--help' })).error!, /cannot start with/);
});

test('handles file inputs, optional inputs, printed output, failures and cancel', async (t) => {
  const dir = tempDir(t);
  const node = (script: string, ...args: string[]) => [process.execPath, '-e', script, ...args];
  const config = {
    models: [
      {
        id: 'read',
        inputs: { doc: { type: 'file', required: true }, tag: { type: 'string' } },
        command: node('const [f, ...rest] = process.argv.slice(1); console.log(require("fs").readFileSync(f, "utf8"), rest.join())', '{input.doc}', 'tag={input.tag}'),
      },
      { id: 'broken', command: node('console.error("out of memory"); process.exit(2)') },
      { id: 'sleep', command: node('setTimeout(() => {}, 60000)') },
    ],
  };
  const path = join(dir, 'c.json');
  writeFileSync(path, JSON.stringify(config));
  const app = await testApp(t, { modules: [commands], env: { OPENFAL_COMMANDS: path } });

  const doc = `data:text/plain;base64,${Buffer.from('contents').toString('base64')}`;
  assert.deepEqual((await runModel(app, 'read', { doc })).output, { text: 'contents' });
  assert.deepEqual((await runModel(app, 'read', { doc, tag: 'a' })).output, { text: 'contents tag=a' });
  assert.match((await runModel(app, 'broken', {})).error!, /out of memory/);

  const sleeping = app.jobs.submit('sleep', {}).job;
  app.jobs.cancel(sleeping.id);
  assert.equal((await finished(app, sleeping.id)).status, 'cancelled');
});

test('explains config mistakes', () => {
  const parse = (model: object) => () => parseConfig(JSON.stringify({ models: [model] }));
  assert.throws(parse({ id: 'Bad Id', command: ['x'] }), /"id"/);
  assert.throws(parse({ id: 'a', command: 'x y' }), /list of strings/);
  assert.throws(parse({ id: 'a', command: ['{input.p}'] }), /program name/);
  assert.throws(parse({ id: 'a', command: ['x', '{input.p}'] }), /undeclared input "p"/);
});

test('gives uploaded files the extension that matches their type', async (t) => {
  const path = join(tempDir(t), 'c.json');
  const script = 'console.log(require("path").extname(process.argv[1]))';
  const model = { id: 'ext', inputs: { media: { type: 'file', required: true } }, command: [process.execPath, '-e', script, '{input.media}'] };
  writeFileSync(path, JSON.stringify({ models: [model] }));
  const app = await testApp(t, { modules: [commands], env: { OPENFAL_COMMANDS: path } });

  const types = {
    'video/quicktime': '.mov', 'audio/mp4': '.m4a', 'audio/x-m4a': '.m4a', 'audio/x-wav': '.wav',
    'image/gif': '.gif', 'image/avif': '.avif', 'image/svg+xml': '.svg', 'application/json': '.json',
  };
  for (const [type, extension] of Object.entries(types)) {
    const media = `data:${type};base64,${Buffer.from('x').toString('base64')}`;
    assert.deepEqual((await runModel(app, 'ext', { media })).output, { text: extension }, type);
  }
});
