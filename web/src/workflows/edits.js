import UndoManager from 'undo-manager'

// Store editor inputs, never executable HTML, runner credentials or rendered media.
// Input bursts make a single edit. A command after Undo starts a new branch.
export function editorHistory(root, { read, apply, changed, limit = 60, equal = (a, b) => JSON.stringify(a) === JSON.stringify(b) }) {
  const history = new UndoManager()
  history.setLimit(limit)
  const undo = root.querySelector('[data-undo]')
  const redo = root.querySelector('[data-redo]')
  let current, previous, locked = false, rebuilding = false, invalid = false

  function update() {
    undo.disabled = locked || !history.hasUndo()
    redo.disabled = locked || !history.hasRedo()
  }
  function command(before, after, field, at) {
    const entry = {
      at, field, before, after,
      undo: () => restore(entry.before),
      redo: () => restore(entry.after),
    }
    history.add(entry)
    return entry
  }
  // Save the plain inputs and the active position, never the command closures.
  function journal() {
    previous = undefined
    const commands = history.getCommands()
    if (!commands.length) return
    return {
      states: [commands[0].before, ...commands.map((item) => item.after)],
      index: history.getIndex() + 1,
    }
  }
  function reset(saved) {
    previous = undefined
    invalid = false
    current = read()
    history.clear()
    if (saved?.states?.length <= limit + 1 && Number.isInteger(saved.index) &&
        saved.index >= 0 && saved.index < saved.states.length &&
        equal(current, saved.states[saved.index])) {
      rebuilding = true
      for (let i = 1; i < saved.states.length; i++)
        command(saved.states[i - 1], saved.states[i])
      while (history.getIndex() >= saved.index) history.undo()
      rebuilding = false
    }
    update()
  }
  function restore(state) {
    if (rebuilding) return
    previous = undefined
    invalid = false
    apply(state)
    current = read()
    changed?.(current)
  }
  function record(field) {
    if (locked) return
    let next
    try {
      next = read()
    } catch {
      // While typing a name or number the field may be temporarily invalid.
      // Save and Run still validate the entire snapshot.
      invalid = true
      changed?.()
      return
    }
    const wasInvalid = invalid
    invalid = false
    if (equal(current, next)) {
      if (wasInvalid) changed?.(next)
      return
    }
    const at = performance.now()
    if (field && previous?.field === field && at - previous.at < 600) {
      previous.after = next
      previous.at = at
    } else {
      previous = command(current, next, field, at)
    }
    current = next
    changed?.(next)
  }
  history.setCallback(update)
  undo.onclick = () => history.undo()
  redo.onclick = () => history.redo()
  const document = root.ownerDocument
  const dialog = root.matches?.('dialog')
  const shortcuts = dialog ? root : document
  shortcuts.addEventListener('keydown', (event) => {
    if (root.hidden || !root.getClientRects().length || (!dialog && document.querySelector('dialog[open]')) ||
        event.altKey || event.isComposing || !(event.metaKey || event.ctrlKey) ||
        event.target.matches('input[type=search]')) return
    const key = event.key.toLowerCase()
    // Keep native text undo while typing. Save still applies to the project.
    if (key !== 's' && event.target.matches('textarea, input:not([type=range]):not([type=checkbox])')) return
    const action = key === 's' ? root.querySelector('[data-save]')
      : key === 'y' || (key === 'z' && event.shiftKey) ? redo
      : key === 'z' ? undo
      : null
    if (!action) return
    event.preventDefault()
    if (dialog && key === 's' && event.target.matches('input, textarea')) event.target.blur()
    if (!locked) action.click()
  }, true)
  return { record, reset, journal, lock(active) { locked = active; update() } }
}

// Drawflow emits multiple synchronous changes when replacing a wire or deleting
// a step. Record the resulting typed graph as a single reversible edit.
export function workflowEdits(root, editor, options) {
  const changes = editorHistory(root, options)
  let queued = false
  function remember() {
    if (queued) return
    queued = true
    queueMicrotask(() => {
      queued = false
      changes.record()
    })
  }
  for (const event of ['nodeMoved', 'nodeCreated', 'nodeRemoved', 'connectionCreated', 'connectionRemoved'])
    editor.on(event, remember)
  root.addEventListener('input', ({ target }) => {
    if (target.closest('dialog') || target.hasAttribute('data-wire')) return
    if (target.closest('.drawflow-node') || target.matches('.wf-toolbar input[aria-label]'))
      changes.record(target.matches('textarea, input') ? target : undefined)
  })
  root.addEventListener('change', (e) => {
    if (e.target.closest('.drawflow-node') || e.target.matches('.wf-toolbar input[aria-label]')) remember()
  })
  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-arrange], [data-undo-layout]')) remember()
  })
  // editorHistory leaves the hosted dialog's own shortcuts alone and locks
  // structural changes for the duration of a run.
  return changes
}
