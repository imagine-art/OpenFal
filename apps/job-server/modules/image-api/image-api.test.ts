import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { runModel, testApp } from '../../test/helpers.ts';
import imageApi, { retry } from './index.ts';

retry.delaysMs = [5, 5];

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');

/** A stand-in for a provider. It only checks the request shape we send. */
async function provider(t: TestContext) {
  const calls: { url: string; auth?: string; body: any }[] = [];
  const server = createServer(async (req, res) => {
    let text = '';
    for await (const chunk of req) text += chunk;
    calls.push({ url: req.url!, auth: req.headers.authorization, body: text ? JSON.parse(text) : undefined });
    if (req.url === '/result.png') return res.end(PNG);
    if (req.url === '/flaky.png') return calls.filter((call) => call.url === req.url).length < 3 ? res.writeHead(503).end() : res.end(PNG);
    if (req.url === '/gone.png') return res.writeHead(404).end();
    if (req.url === '/dropped.png') return res.destroy();
    const prompt = JSON.parse(text).prompt;
    if (prompt === 'refuse') return res.writeHead(400).end(JSON.stringify({ error: { message: 'bad prompt' } }));
    if (prompt === 'hang up') return res.destroy();
    const self = `http://${req.headers.host}`;
    const links = /^links (.+)$/.exec(prompt);
    if (links) return res.end(JSON.stringify({ data: links[1]!.split(' ').map((name) => ({ url: `${self}/${name}.png` })) }));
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

test('retries a download that failed in passing, without asking for a new image', async (t) => {
  const { base, calls } = await provider(t);
  const app = await testApp(t, { modules: [imageApi], env: { OPENFAL_IMAGES_MODEL: 'm', OPENFAL_IMAGES_BASE_URL: base } });
  const job = await runModel(app, 'image-api', { prompt: 'links flaky' });
  assert.equal(job.status, 'succeeded', job.error);
  assert.equal(job.output!.files!.length, 1);
  assert.equal(job.output!.text, undefined);
  assert.deepEqual(calls.map((call) => call.url), ['/v1/images/generations', '/flaky.png', '/flaky.png', '/flaky.png']);
});

test('keeps the images that arrived and says what is missing', async (t) => {
  const { base, calls } = await provider(t);
  const app = await testApp(t, { modules: [imageApi], env: { OPENFAL_IMAGES_MODEL: 'm', OPENFAL_IMAGES_BASE_URL: base } });
  const partial = await runModel(app, 'image-api', { prompt: 'links gone result', count: 2 });
  assert.equal(partial.status, 'succeeded', partial.error);
  assert.deepEqual(partial.output!.files!.map((file) => file.name), ['image-2.png']);
  assert.match(String(partial.output!.text), /^1 of 2 images could not be retrieved.*status 404.*charged/);
  assert.equal(calls.filter((call) => call.url === '/gone.png').length, 1);

  const none = await runModel(app, 'image-api', { prompt: 'links dropped' });
  assert.equal(none.status, 'failed');
  assert.match(none.error!, /Could not download the image.*charged/);
  assert.equal(calls.filter((call) => call.url === '/dropped.png').length, 3);
});
