import test from 'node:test'
import assert from 'node:assert/strict'
import { editHistory } from '../web/src/media/edit-history.js'

// The shortcut handler compares its scope with the page itself.
globalThis.document ??= new EventTarget()

function editor(saved) {
  const scope = new EventTarget(), controls = new AbortController()
  const undo = { click() { this.onclick() } }, redo = { click() { this.onclick() } }
  const toolbar = {
    querySelector: (name) => name.includes('[data-undo]') ? undo : redo,
    closest: () => undefined,
    getClientRects: () => [{}],
  }
  const changes = []
  const history = editHistory({
    initial: { start: 0, end: 4 }, saved, toolbar, scope, signal: controls.signal,
    apply: (value) => changes.push(value),
  })
  function key(shiftKey) {
    const event = Object.assign(new Event('keydown', { cancelable: true }), {
      ctrlKey: true, key: 'z', shiftKey,
    })
    scope.dispatchEvent(event)
    return event.defaultPrevented
  }
  return { changes, history, undo, redo, key, controls, toolbar }
}

test('a project reopens at the saved edit with both sides of its undo history intact', () => {
  const first = editor()
  first.history.commit({ start: 1, end: 4 })
  first.history.commit({ start: 1, end: 2 })
  first.undo.click()
  const restored = editor(structuredClone(first.history.snapshot()))
  assert.deepEqual(restored.changes, [{ start: 1, end: 4 }])
  assert.equal(restored.undo.disabled, false)
  assert.equal(restored.redo.disabled, false)
  assert(restored.key(true))
  assert.deepEqual(restored.changes.at(-1), { start: 1, end: 2 })
  assert(restored.key(false))
  restored.history.commit({ start: 1, end: 3 })
  assert.equal(restored.redo.disabled, true)
  restored.undo.click()
  restored.undo.click()
  assert.deepEqual(restored.changes.at(-1), { start: 0, end: 4 })
  assert.equal(restored.undo.disabled, true)
})

test('duplicate edits, hidden panels and a closed document never add undo steps or consume shortcuts', () => {
  const session = editor()
  session.history.commit({ start: 1, end: 3 })
  session.history.commit({ start: 1, end: 3 })
  assert.equal(session.history.snapshot().commands.length, 1)
  session.toolbar.getClientRects = () => []
  assert.equal(session.key(false), false)
  session.toolbar.getClientRects = () => [{}]
  session.controls.abort()
  assert.equal(session.key(false), false)
  assert.deepEqual(session.changes, [])
})
