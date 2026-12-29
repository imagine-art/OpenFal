import UndoManager from 'undo-manager'

// Keep immutable edits and share references to unchanged files across commands.
// Rebuild both sides of the history when reopening a project.
export function editHistory({ initial, saved, apply, toolbar, signal, scope = document }) {
  const commands = new UndoManager()
  commands.setLimit(80)
  const undo = toolbar.querySelector('[data-undo], [data-undo-caption]')
  const redo = toolbar.querySelector('[data-redo], [data-redo-caption]')
  let current = initial
  let restoring = true
  function set(value) {
    current = value
    if (!restoring) apply(value)
  }
  function add(before, after) {
    commands.add({ before, after, undo: () => set(before), redo: () => set(after) })
  }
  if (saved) {
    for (const { before, after } of saved.commands) add(before, after)
    while (commands.hasUndo() && commands.getIndex() > saved.index) commands.undo()
    current = saved.value
  }
  restoring = false
  function sync() {
    undo.disabled = !commands.hasUndo()
    redo.disabled = !commands.hasRedo()
  }
  commands.setCallback(sync)
  sync()
  undo.onclick = () => commands.undo()
  redo.onclick = () => commands.redo()
  scope.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.isComposing || !(event.ctrlKey || event.metaKey) || event.altKey ||
        !toolbar.getClientRects().length || toolbar.closest('[inert], [hidden]') ||
        event.target.closest?.('dialog') !== toolbar.closest('dialog') ||
        event.target.closest?.('input:not([type=range], [type=checkbox]),textarea,[contenteditable]')) return
    const key = event.key.toLowerCase()
    const button = key === 'y' || (key === 'z' && event.shiftKey) ? redo : key === 'z' ? undo : null
    if (!button) return
    // A caption or script shortcut belongs to that panel even at the end
    // of its history. Don't let it fall through and undo a waveform edit.
    if (scope !== document || !button.disabled) event.preventDefault()
    if (!button.disabled) button.click()
  }, { signal })
  if (saved) apply(current)
  return {
    commit(value) {
      if (Object.keys(value).every((key) => value[key] === current[key])) return
      add(current, value)
      current = value
    },
    snapshot() {
      return {
        value: current,
        index: commands.getIndex(),
        commands: commands.getCommands().map(({ before, after }) => ({ before, after })),
      }
    },
  }
}
