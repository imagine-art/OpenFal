import assert from 'node:assert/strict';
import { test } from 'node:test';
import { post, testApp } from '../../test/helpers.ts';
import { accessKeys } from './index.ts';

const KEY = 'test-key-0123456789';

test('does nothing until keys are configured', async (t) => {
  const app = await testApp(t, { modules: [accessKeys()] });
  assert.equal((await fetch(`${app.url}/v1/jobs`)).status, 200);
});

test('requires a key or a signed-in browser', async (t) => {
  const app = await testApp(t, { modules: [accessKeys()], env: { OPENFAL_API_KEYS: `${KEY}, second-key-0123456789` } });
  const get = (headers: Record<string, string> = {}, path = '/v1/jobs') => fetch(app.url + path, { headers, redirect: 'manual' });

  assert.equal((await get()).status, 401);
  assert.equal((await get({}, '/files/a/b')).status, 401);
  assert.equal((await get({ authorization: 'Bearer wrong-key-0123456789' })).status, 401);
  assert.equal((await get({ authorization: `Bearer ${KEY}` })).status, 200);
  assert.equal((await get({ authorization: 'Bearer second-key-0123456789' })).status, 200);
  assert.equal((await post(app, '/v1/jobs', { model: 'x' })).status, 401);
  assert.equal((await get({ accept: 'text/html' }, '/')).headers.get('location'), '/login');

  const signIn = (key: string) => fetch(`${app.url}/login`, { method: 'POST', body: new URLSearchParams({ key }), redirect: 'manual' });
  assert.equal((await signIn('wrong')).status, 401);
  const signedIn = await signIn(KEY);
  assert.equal(signedIn.status, 303);
  const cookie = signedIn.headers.get('set-cookie')!;
  assert.match(cookie, /HttpOnly; SameSite=Strict/);
  assert.ok(!cookie.includes(KEY));
  assert.equal((await get({ cookie: cookie.split(';')[0]! })).status, 200);
  assert.equal((await get({ cookie: 'openfal_session=deadbeef' })).status, 401);
});

test('refuses short keys', async (t) => {
  await assert.rejects(testApp(t, { modules: [accessKeys()], env: { OPENFAL_API_KEYS: 'short' } }), /16 characters/);
});
