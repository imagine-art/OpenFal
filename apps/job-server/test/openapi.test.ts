import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openApiDocument } from '../src/openapi.ts';
import { testApp } from './helpers.ts';

function referencesResolve(value: unknown, root: Record<string, unknown>): void {
  if (Array.isArray(value)) {
    for (const item of value) referencesResolve(item, root);
    return;
  }
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    if (key === '$ref') {
      assert.equal(typeof child, 'string');
      assert.match(child, /^#\/components\//);
      let target: unknown = root;
      for (const part of child.slice(2).split('/')) target = (target as Record<string, unknown>)[part];
      assert.notEqual(target, undefined, `Unresolved OpenAPI reference: ${child}`);
    } else referencesResolve(child, root);
  }
}

test('serves a self-consistent OpenAPI 3.1 contract for the core API', async (t) => {
  const app = await testApp(t);
  const response = await fetch(app.url + '/openapi.json');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'application/json');
  const document = await response.json() as typeof openApiDocument;

  assert.deepEqual(document, openApiDocument);
  assert.equal(document.openapi, '3.1.0');
  assert.ok(document.paths['/v1/models']?.get);
  assert.ok(document.paths['/v1/jobs']?.get);
  assert.ok(document.paths['/v1/jobs']?.post);
  assert.ok(document.paths['/v1/jobs/{id}']?.get);
  assert.ok(document.paths['/v1/jobs/{id}/cancel']?.post);
  assert.ok(document.paths['/files/{folder}/{name}']?.get);
  assert.equal(document.components.securitySchemes.bearerAuth.scheme, 'bearer');
  assert.ok(document.components.responses.Unauthorized);
  assert.ok(document.components.schemas.Error);
  referencesResolve(document, document as unknown as Record<string, unknown>);
  for (const [path, item] of Object.entries(document.paths)) {
    for (const [method, operation] of Object.entries(item)) {
      if (!['get', 'post', 'put', 'patch', 'delete', 'head', 'options', 'trace'].includes(method)) continue;
      assert.ok(operation.responses, `${method.toUpperCase()} ${path} must declare responses`);
    }
  }
  assert.equal('/v1/jobs:batch' in document.paths, false);
  assert.equal('/v1/jobs/{id}/events' in document.paths, false);
});
