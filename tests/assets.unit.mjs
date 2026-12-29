import test from 'node:test'
import assert from 'node:assert/strict'
import { assetName, browse, folderName, parents, byDay } from '../web/src/console/asset-model.js'
import { packAssets, parseAssetsArchive } from '../web/src/console/asset-archive.js'
import { zipSync, strToU8 } from 'fflate'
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

test('Assets archive keeps names, folders, tags and duplicate filenames unique', async () => {
  const data = 'data:image/png;base64,' + Buffer.from('firstbytes').toString('base64')
  const blob = packAssets([
    { name: 'Same.png', folder: 'Winter', tags: 'snow, blue', data },
    { name: 'Same', folder: 'Winter', tags: 'snow', data },
  ])
  const parsed = parseAssetsArchive(new Uint8Array(await blob.arrayBuffer()))
  assert.deepEqual(parsed.map((x) => x.file), ['assets/Same.png', 'assets/Same-2.png'])
  assert.deepEqual(
    { name: parsed[0].name, folder: parsed[0].folder, tags: parsed[0].tags, type: parsed[0].type },
    { name: 'Same.png', folder: 'Winter', tags: 'snow, blue', type: 'image/png' },
  )
  assert.equal(Buffer.from(parsed[1].bytes).toString(), 'firstbytes')
  assert.throws(() => parseAssetsArchive(zipSync({ 'assets.json': strToU8('{"version":1,"assets":[]}') }, { level: 0 })), /no pictures/)
  assert.throws(() => parseAssetsArchive(zipSync({ 'assets.json': strToU8('{"version":1') }, { level: 0 })), /Assets archive/)
  assert.throws(() => parseAssetsArchive(zipSync({ 'assets.json': strToU8('{"version":1,"assets":[{"file":"assets/missing.png","name":"x","folder":"Uploads","tags":""}]}') }, { level: 0 })), /Assets archive/)
})
