import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { runModel, testApp } from '../../test/helpers.ts';
import imageApi from './index.ts';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');

/** A stand-in for a provider. It only checks the request shape we send. */
async function provider(t: TestContext) {
  const calls: { url: string; auth?: string; body: any }[] = [];
  const server = createServer(async (req, res) => {
    let text = '';
    for await (const chunk of req) text += chunk;
    calls.push({ url: req.url!, auth: req.headers.authorization, body: text ? JSON.parse(text) : undefined });
    if (req.url === '/result.png') return res.end(PNG);
    const prompt = JSON.parse(text).prompt;
    if (prompt === 'refuse') return res.writeHead(400).end(JSON.stringify({ error: { message: 'bad prompt' } }));
    if (prompt === 'hang up') return res.destroy();
    const self = `http://${req.headers.host}`;
    res.end(JSON.stringify({ data: [{ b64_json: PNG.toString('base64') }, { url: `${self}/result.png` }] }));
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return { base: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`, calls };
}

test('stays off without its own settings', async (t) => {
  const app = await testApp(t, { modules: [imageApi], env: { OPENAI_API_KEY: 'x', OPENFAL_IMAGES_MODEL: 'm' } });
  assert.equal(app.models.size, 0);
});

test('saves returned images and keeps the key off result links', async (t) => {
  const { base, calls } = await provider(t);
  const env = { OPENFAL_IMAGES_MODEL: 'some-model', OPENFAL_IMAGES_BASE_URL: `${base}/`, OPENFAL_IMAGES_API_KEY: 'k' };
  const app = await testApp(t, { modules: [imageApi], env });
  const job = await runModel(app, 'image-api', { prompt: 'a lighthouse', size: '1024x1024', count: 2 });
  assert.equal(job.status, 'succeeded', job.error);
  assert.deepEqual(job.output!.files!.map((file) => file.name), ['image-1.png', 'image-2.png']);
  assert.deepEqual(calls[0], { url: '/v1/images/generations', auth: 'Bearer k', body: { model: 'some-model', prompt: 'a lighthouse', n: 2, size: '1024x1024' } });
  assert.equal(calls[1]!.auth, undefined);
});

test('reports refusals and warns about possible charges when the answer is lost', async (t) => {
  const { base, calls } = await provider(t);
  const app = await testApp(t, { modules: [imageApi], env: { OPENFAL_IMAGES_MODEL: 'm', OPENFAL_IMAGES_BASE_URL: base } });
  const refused = await runModel(app, 'image-api', { prompt: 'refuse' });
  assert.match(refused.error!, /status 400\): bad prompt$/);
  const lost = await runModel(app, 'image-api', { prompt: 'hang up' });
  assert.match(lost.error!, /may have received this request and charged/);
  assert.equal(calls.length, 2);
});
