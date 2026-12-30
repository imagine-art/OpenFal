import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Module } from '../src/types.ts';
import { post, testApp } from './helpers.ts';
import { accessKeys } from '../modules/access-keys/index.ts';

function gate() {
  const releases: (() => void)[] = [];
  const module: Module = {
    id: 'events-test',
    models: [{
      id: 'gate',
      title: 'Gate',
      inputs: { secret: { type: 'string' } },
      run: (_input, ctx) => new Promise((resolve, reject) => {
        releases.push(() => resolve({ ok: true }));
        ctx.signal.addEventListener('abort', () => reject(new Error('aborted')));
      }),
    }],
  };
  return { module, releases };
}

type Event = { event: string; id?: number; data: Record<string, unknown> };

async function openStream(url: string, headers: Record<string, string> = {}) {
  const response = await fetch(url, { headers });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'text/event-stream; charset=utf-8');
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  return {
    async next(): Promise<Event> {
      for (;;) {
        const boundary = buffer.indexOf('\n\n');
        if (boundary >= 0) {
          const block = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          const lines = block.split('\n');
          const event = lines.find((line) => line.startsWith('event:'))?.slice(6).trim() ?? '';
          const id = lines.find((line) => line.startsWith('id:'))?.slice(3).trim();
          const data = lines.find((line) => line.startsWith('data:'))?.slice(5).trim();
          if (!data) continue;
          return { event, id: id === undefined ? undefined : Number(id), data: JSON.parse(data) };
        }
        const result = await reader.read();
        if (result.done) throw new Error('SSE stream ended before the next event');
        buffer += decoder.decode(result.value, { stream: true });
      }
    },
    close() {
      return reader.cancel();
    },
  };
}

test('streams to multiple clients and replays only events after the cursor', async (t) => {
  const { module, releases } = gate();
  const app = await testApp(t, { modules: [module] });
  const first = await openStream(`${app.url}/v1/jobs/events`);
  const second = await openStream(`${app.url}/v1/jobs/events`);
  const created = await post(app, '/v1/jobs', { model: 'gate', input: { secret: 'do-not-stream-this' } }, { 'idempotency-key': 'private-key' });
  const id = (await created.json()).id as string;

  const firstQueued = await first.next();
  const secondQueued = await second.next();
  assert.equal(firstQueued.data.status, 'queued');
  assert.equal(secondQueued.data.id, id);
  const running = await first.next();
  assert.equal(running.data.status, 'running');
  assert.equal((await second.next()).id, running.id);
  assert.equal(running.data.input, undefined);
  assert.equal(running.data.requestKey, undefined);

  releases[0]!();
  const finished = await first.next();
  assert.equal(finished.data.status, 'succeeded');
  assert.equal((await second.next()).id, finished.id);
  await first.close();
  await second.close();

  const replay = await openStream(`${app.url}/v1/jobs/events`, { 'last-event-id': String(running.id) });
  const replayed = await replay.next();
  assert.equal(replayed.id, finished.id);
  assert.equal(replayed.data.status, 'succeeded');
  await replay.close();
});

test('sends a reset when the replay cursor has expired', async (t) => {
  const { module, releases } = gate();
  const app = await testApp(t, { modules: [module], eventRetention: 2 });
  const created = app.jobs.submit('gate', { secret: 'not in events' }).job;
  app.jobs.cancel(created.id);
  releases[0]?.();

  const stream = await openStream(`${app.url}/v1/jobs/events?cursor=0`);
  const reset = await stream.next();
  assert.equal(reset.event, 'reset');
  assert.equal(reset.data.reason, 'retention');
  assert.equal(reset.data.cursor, 1);
  assert.equal((await stream.next()).id, 2);
  assert.equal((await stream.next()).id, 3);
  await stream.close();
});

test('applies access keys to the event stream and removes subscriptions on disconnect', async (t) => {
  const { module } = gate();
  const key = 'events-test-key-0123456789';
  const app = await testApp(t, { modules: [accessKeys(), module], env: { OPENFAL_API_KEYS: key } });
  assert.equal((await fetch(`${app.url}/v1/jobs/events`)).status, 401);
  const stream = await openStream(`${app.url}/v1/jobs/events`, { authorization: `Bearer ${key}` });
  assert.equal(app.jobs.eventSubscribers(), 1);
  await stream.close();
  for (let i = 0; i < 50 && app.jobs.eventSubscribers(); i += 1) await new Promise((done) => setTimeout(done, 5));
  assert.equal(app.jobs.eventSubscribers(), 0);
});
