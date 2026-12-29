import assert from 'node:assert/strict';
import { test } from 'node:test';
import { testApp } from '../../test/helpers.ts';
import playground from './index.ts';

test('serves the page and its assets with a strict content policy', async (t) => {
  const app = await testApp(t, { modules: [playground] });
  for (const [path, type] of [['/', 'text/html'], ['/playground.js', 'text/javascript'], ['/playground.css', 'text/css']]) {
    const response = await fetch(app.url + path);
    assert.equal(response.status, 200);
    assert.ok(response.headers.get('content-type')!.startsWith(type!));
    assert.match(response.headers.get('content-security-policy')!, /default-src 'none'/);
  }
});

test('the script parses', async (t) => {
  const app = await testApp(t, { modules: [playground] });
  const source = await (await fetch(`${app.url}/playground.js`)).text();
  assert.doesNotThrow(() => new Function(source));
});
