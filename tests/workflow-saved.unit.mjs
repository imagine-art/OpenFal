import test from 'node:test'
import assert from 'node:assert/strict'
import { copyName, draftName, saveWorkflow } from '../web/src/workflows/saved.js'

const flow = (name, prompt) => ({ name, prompt })

test('a new workflow never replaces a saved one with the same name', () => {
  const first = flow('Golden hour', 'harbor')
  const next = saveWorkflow([first], flow('Golden hour', 'forest'))
  assert.equal(next.saved.name, 'Golden hour · Copy 1')
  assert.deepEqual(next.all, [flow('Golden hour · Copy 1', 'forest'), first])
  const third = saveWorkflow(next.all, flow('Golden hour', 'desert'))
  assert.equal(third.saved.name, 'Golden hour · Copy 2')
  assert.equal(third.all.length, 3)
})

test('saving the open workflow again updates it in place', () => {
  const all = [flow('Golden hour', 'harbor'), flow('Lake', 'mist')]
  const next = saveWorkflow(all, flow('Lake', 'rain'), 'Lake')
  assert.deepEqual(next.all, [flow('Lake', 'rain'), flow('Golden hour', 'harbor')])
})

test('renaming the open workflow keeps the original and any workflow using the new name', () => {
  const all = [flow('Golden hour', 'harbor'), flow('Lake', 'mist')]
  assert.equal(saveWorkflow(all, flow('Coast', 'harbor'), 'Golden hour').all.length, 3)
  const clash = saveWorkflow(all, flow('Lake', 'harbor'), 'Golden hour')
  assert.equal(clash.saved.name, 'Lake · Copy 1')
  assert.equal(clash.all.length, 3)
})

test('a copy whose first name came back with undo is saved in place', () => {
  const all = [flow('Golden hour · Copy 1', 'forest'), flow('Golden hour', 'harbor')]
  const next = saveWorkflow(all, flow('Golden hour', 'desert'), 'Golden hour · Copy 1')
  assert.deepEqual(next.all, [flow('Golden hour · Copy 1', 'desert'), flow('Golden hour', 'harbor')])
})

test('copy names are numbered once and stay within the name limit', () => {
  assert.equal(copyName('Lake · Copy 1', [flow('Lake · Copy 1')]), 'Lake · Copy 2')
  assert.ok(copyName('a'.repeat(80), []).length <= 80)
})

test('a hosted draft is numbered when its short name is taken, and saved in place when it is open', () => {
  assert.equal(draftName('project', []), 'project')
  assert.equal(draftName('project', ['project']), 'project-2')
  assert.equal(draftName('project', ['project', 'project-2']), 'project-3')
  assert.equal(draftName('project', ['project'], 'project'), 'project')
  assert.equal(draftName('project', ['project', 'project-2'], 'project-2'), 'project-2')
  assert.equal(draftName('lake', ['project', 'lake'], 'project'), 'lake-2')
  const long = 'a'.repeat(128)
  assert.match(draftName(long, [long]), /^[a-z0-9_-]{1,128}$/)
})
