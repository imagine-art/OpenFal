import test from 'node:test'
import assert from 'node:assert/strict'
import { assetName, browse, folderName, parents, byDay, updateTags } from '../web/src/console/asset-model.js'

test('batch tags use filter matching, retain other labels and enforce the per-picture limit', () => {
  const tagged = updateTags('Snow, blue', 'BLUE, Review, review, Ｓｎｏｗ, , Oak', false)
  assert.equal(tagged, 'Snow, blue, Review, Oak')
  assert.equal(updateTags(tagged, 'review, SNOW', true), 'blue, Oak')
  assert.equal(updateTags('blue', 'BLUE', true), '')
  assert.equal(updateTags('', 'One, Two', false), 'One, Two')
  assert.throws(() => updateTags('old', ' , , ', true), /at least one/)
  assert.throws(() => updateTags('x'.repeat(140), 'new', false), /140/)
})
const items = [
  { id: 'a', name: 'First light', tags: 'Snow, blue', folder: 'Winter', at: Date.now(), request: 'r' },
  {
    id: 'b',
    name: 'Sky',
    tags: 'white, blue',
    folder: 'Edits',
    at: Date.now() - 3 * 86400000,
    parents: ['a', 'a'],
  },
  {
    id: 'c',
    name: 'Beach',
    tags: 'yellow',
    folder: 'Winter',
    at: Date.now() - 4 * 86400000,
    workflow: 'Summer',
  },
]
test('folder aliases, separate words, exact tag matching, lineage, source and day groups', () => {
  assert.equal(folderName('  winter ', items), 'Winter')
  for (const invalid of [' ', '.', '..', 'un/der', 'a\\b', 'a'.repeat(81)])
    assert.throws(() => folderName(invalid, items))
  assert.deepEqual(browse(items, { tags: 'blue, snow', every: true }), [items[0]])
  assert.deepEqual(browse(items, { tags: 'BLUE, snow' }), items.slice(0, 2))
  assert.deepEqual(browse(items, { tags: 'blu' }), [])
  assert.deepEqual(browse(items, { source: 'generated', text: 'WINTER light' }), [items[0]])
  assert.deepEqual(browse(items, { source: 'edited' }), [items[1]])
  assert.deepEqual(browse(items, { folder: 'Winter', sort: 'oldest' }), [items[2], items[0]])
  assert.deepEqual(browse(items, { source: 'workflow', text: 'summer' }), [items[2]])
  assert.deepEqual(parents(items[1]), ['a'])
  assert.equal(byDay(items, 'newest').size, 3)
  assert.equal(byDay(items, 'name').size, 1)
  assert.equal(assetName({ name: 'A:B.png', data: 'data:image/jpeg;base64,AA==' }), 'A-B.jpg')
})
