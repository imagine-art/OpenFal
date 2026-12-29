import { readFile } from 'node:fs/promises'
import operations from '../runtime/control/platform-api.json' with { type: 'json' }
import test from 'node:test'
import assert from 'node:assert/strict'
import { groups, selection, label, initialBody, parseFields } from '../web/src/console/platform-fields.js'

test('all operations have a reachable action and request editor', () => {
  assert.equal(groups.size, 10)
  assert.equal(selection().id, 'getModels')
  assert.equal(selection('models').id, 'getModels')
  assert.equal(selection('unrecognized').id, 'getModels')
  const all = [...groups.values()].flat()
  assert.equal(all.length, 90)
  for (const [name, ops] of groups) {
    assert.ok(ops.includes(selection(name)))
    for (const op of ops) {
      assert.equal(selection(op.id), op)
      assert.ok(label(op.id).length)
      if (op.input === 'application/json') {
        const starter = JSON.parse(JSON.stringify(initialBody(op)))
        for (const property of op.body.required || []) assert.ok(Object.hasOwn(starter, property))
      }
    }
  }
  assert.equal(initialBody(selection('setStorageFileAcl')).default, '')
  assert.equal(initialBody(selection('updateStorageSettings')).initial_acl.default, '')
  assert.equal(initialBody(selection('createWorkflow')).is_public, false)
})

test('keep numbers, filters, multi-value fields and optional fields distinct', () => {
  const parse = (id, params) => parseFields(selection(id).params, new Map(Object.entries(params)))
  assert.deepEqual(parse('getModels', { limit: '3', q: ' sky ', category: '  ', endpoint_id: 'x/y\n z/a' }),
    { limit: 3, q: 'sky', endpoint_id: ['x/y', 'z/a'] })
  assert.deepEqual(parse('searchRequests', { min_similarity: '0', only_api_requests: 'false' }),
    { min_similarity: 0, only_api_requests: false })
  assert.deepEqual(parse('listAssets', { media_type: 'image' }), { media_type: ['image'] })
  assert.deepEqual(parse('deleteAssetCollection', { 'Idempotency-Key': 'reuse-1', collection_id: 'archive' }),
    { 'Idempotency-Key': 'reuse-1', collection_id: 'archive' })
})

test('the client covers every platform method and path in the operation checklist', async () => {
  const doc = await readFile(new URL('../docs/api.md', import.meta.url), 'utf8')
  const section = doc.split('### api.fal.ai/v1')[1].split('\n## ')[0]
  const pairs = [...section.matchAll(/^\| `([^`]+)` \| (.+?) \|$/gm)].flatMap(([, path, methods]) =>
    methods.replace(' (deprecated)', '').split(', ').map(method => method + ' ' + path),
  )
  assert.equal(pairs.length, 90)
  assert.deepEqual(operations.map(o => o.method + ' ' + o.path).sort(), pairs.sort())
  assert.equal(new Set(operations.map(o => o.id)).size, pairs.length)
  assert.deepEqual(operations.filter(o => !o.auth).map(o => o.id).sort(), ['getMeta', 'getModels'])
  assert.equal(operations.find(o => o.id === 'deleteApiKey').deprecated, true)
})
