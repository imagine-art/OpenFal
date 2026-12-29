import UndoManager from 'undo-manager'

// Commands only hold references to immutable image strings. A drag or a typed
// number changes one command until the field commits. Keep comparison position
// with that edit, without filling the history with preview-only gestures.
export function imageHistory(initial, saved, validate) {
  const stack = new UndoManager()
  let current = initial
  let active
  function add(next) {
    const before = current
    stack.add({
      before,
      after: next,
      undo: () => (current = before),
      redo: () => (current = next),
    })
    current = next
  }
  function push(next) {
    // Limit both command count and the cost of keeping older full-size results.
    let count = 1
    const previous = stack.getCommands()
    const seen = new Set([next.result, next.source, current.result, current.source])
    let size = 0
    for (let i = stack.getIndex(); i >= 0 && count < 40; --i) {
      for (const image of [previous[i].before.result, previous[i].before.source]) {
        if (image && !seen.has(image)) {
          size += image.length
          seen.add(image)
        }
      }
      if (size > 48 * 1024 * 1024) break
      count++
    }
    stack.setLimit(count)
    add(next)
  }
  if (saved) {
    const invalid = () => { throw Error('This saved edit is incomplete. Choose another saved copy or open the original picture.') }
    if (!Array.isArray(saved.states) || !Array.isArray(saved.images) ||
        !Number.isInteger(saved.index) || saved.index < 0 || saved.index >= saved.states.length) invalid()
    const image = (index) => {
      if (index === -1) return undefined
      if (!Number.isInteger(index) || typeof saved.images[index] !== 'string' || !saved.images[index]) invalid()
      return saved.images[index]
    }
    const states = saved.states.map((state) => {
      if (!state || typeof state !== 'object') invalid()
      const restored = { ...state, source: image(state.source), result: image(state.result) }
      validate?.(restored)
      return restored
    })
    // The saved stack was bounded at edit time. Pruning intermediate states
    // again during replay could shift the cursor and lose the user's redo.
    current = states[0]
    for (const state of states.slice(1)) add(state)
    for (let i = states.length - 1; i > saved.index; --i) stack.undo()
  }
  return {
    get state() { return current },
    get canUndo() { return stack.hasUndo() },
    get canRedo() { return stack.hasRedo() },
    change(next, field) {
      if (field && active === field) Object.assign(current, next)
      else push(next)
      active = field
    },
    commit() { active = undefined },
    undo() { active = undefined; stack.undo() },
    redo() { active = undefined; stack.redo() },
    snapshot() {
      active = undefined
      const commands = stack.getCommands()
      const steps = commands.length ? [commands[0].before, ...commands.map((c) => c.after)] : [current]
      // Store each picture only once, even if many steps use it.
      const images = new Map()
      function reference(image) {
        if (!image) return -1
        if (!images.has(image)) images.set(image, images.size)
        return images.get(image)
      }
      const states = steps.map((state) => ({
        ...state, source: reference(state.source), result: reference(state.result),
      }))
      return { states, images: [...images.keys()], index: stack.getIndex() + 1 }
    },
  }
}

export function imageShortcuts(signal, undo, redo, save, root) {
  document.addEventListener('keydown', (event) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.defaultPrevented || event.isComposing ||
        document.querySelector('dialog[open]') || (root && !root.getClientRects().length)) return
    if (event.target.isContentEditable ||
        (!root?.contains(event.target) && event.target.matches?.('input[type=search],input[type=text],textarea'))) return
    const key = event.key.toLowerCase()
    if (key !== 's' && event.target.closest?.('.mf-project')) return
    const action = key === 's' ? save : key === 'y' || (event.shiftKey && key === 'z') ? redo : key === 'z' ? undo : null
    if (!action) return
    event.preventDefault()
    if (!event.repeat) action()
  }, { signal })
}
