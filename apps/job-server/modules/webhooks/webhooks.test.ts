import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { runModel, testApp } from '../../test/helpers.ts';
import type { Module } from '../../src/types.ts';
import { sign, webhooks } from './index.ts';

const fake: Module = {
  id: 'fake',
  models: [
    { id: 'ok', title: 'Ok', inputs: { note: { type: 'string' } }, run: async () => ({ text: 'done' }) },
    { id: 'bad', title: 'Bad', inputs: {}, run: async () => Promise.reject(new Error('boom')) },
  ],
};

/** A receiver that answers with the given statuses in turn, then 200. */
async function receiver(t: TestContext, statuses: number[] = []) {
  const calls: { headers: IncomingHttpHeaders; body: string }[] = [];
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    calls.push({ headers: req.headers, body });
    res.writeHead(statuses.shift() ?? 200).end();
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const until = async (count: number) => {
    for (let i = 0; i < 500 && calls.length < count; i += 1) await new Promise((done) => setTimeout(done, 10));
    assert.equal(calls.length, count);
  };
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/hook`, calls, until };
}

test('sends a signed result and retries until accepted', async (t) => {
  const { url, calls, until } = await receiver(t, [500, 302]);
  const app = await testApp(t, { modules: [fake, webhooks([5, 5, 5])], env: { OPENFAL_WEBHOOK_URL: url, OPENFAL_WEBHOOK_SECRET: 's3cret' } });
  const job = await runModel(app, 'ok', { note: 'private' });
  await until(3);
  const { headers, body } = calls[2]!;
  assert.equal(headers['openfal-signature'], sign('s3cret', headers['openfal-timestamp'] as string, body));
  assert.equal(new Set(calls.map((call) => call.headers['openfal-delivery'])).size, 1);
  assert.equal(JSON.parse(body).id, job.id);
  assert.equal(JSON.parse(body).output.text, 'done');
  assert.ok(!body.includes('private'));
});

test('reports failures and stops after the last retry', async (t) => {
  const { url, calls, until } = await receiver(t, [500, 500, 500, 500]);
  const app = await testApp(t, { modules: [fake, webhooks([5, 5])], env: { OPENFAL_WEBHOOK_URL: url } });
  await runModel(app, 'bad', {});
  await until(3);
  await new Promise((done) => setTimeout(done, 50));
  assert.equal(calls.length, 3);
  assert.equal(JSON.parse(calls[0]!.body).error, 'boom');
  assert.equal(calls[0]!.headers['openfal-signature'], undefined);
});

test('rejects a URL that is not http', async (t) => {
  await assert.rejects(testApp(t, { modules: [webhooks()], env: { OPENFAL_WEBHOOK_URL: 'file:///tmp/x' } }), /http or https/);
});
