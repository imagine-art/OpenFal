import Dexie from 'dexie'
import { exportJSON } from '../console/store.js'
import { editHistory } from '../media/history.js'
import './field-controls.css'

const storage = new Dexie('openfal-model-inputs')
storage.version(1).stores({ saved: 'id' })

// Drafts can contain local files. Only a deliberate Save writes to IndexedDB.
export function inputProject({ id, form, read, restore, remember = () => {}, panel, signal, equal, ready, withHistory = true }) {
  const box = document.createElement('div')
  box.className = 'input-project'
  box.innerHTML = `
    ${withHistory ? '<button type="button" data-undo>Undo</button><button type="button" data-redo>Redo</button>' : ''}
    <button type="button" data-save>Save inputs</button><button type="button" data-open disabled>Reopen</button>
    <button type="button" data-delete disabled>Forget</button><button type="button" data-export>Export inputs</button>
    <small role="status">Saved inputs include your files and stay in this browser.</small>`
  if (panel) panel.append(box)
  else form.querySelector('#fields').after(box)
  signal?.addEventListener('abort', () => box.remove(), { once: true })
  const note = box.querySelector('small')
  const open = box.querySelector('[data-open]')
  const forget = box.querySelector('[data-delete]')
  const saved = (exists) => { open.disabled = forget.disabled = !exists }
  storage.saved.get(id).then((entry) => saved(!!entry)).catch(() => {
    note.textContent = 'Browser storage is unavailable. Export your inputs to keep them.'
  })
  const apply = (value) => {
    if (signal?.aborted) return
    restore(value)
    remember(value)
    note.textContent = 'Inputs restored. Review your files before you run.'
  }
  // An editor with its own timeline must own every undo, including imported inputs.
  const history = withHistory ? editHistory(form, read, apply, 24, { signal, equal }) : null
  function capture() {
    try {
      const value = read()
      if (!value || typeof value !== 'object' || Array.isArray(value)) return
      remember(value)
      history?.capture()
    } catch {
      // While typing JSON, only record complete objects.
    }
  }
  const action = (fn) => async () => {
    try {
      ready?.()
      if (form.querySelector('.attachment[aria-busy]')) throw Error('Wait for the file to finish loading.')
      await fn()
    } catch (e) {
      note.textContent = 'Could not finish. ' + e.message
    }
  }
  // Playground updates include async file reads and button actions.
  if (!panel) form.addEventListener('input', capture, { signal })
  box.querySelector('[data-save]').onclick = action(async () => {
    const input = read()
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Enter an input object.')
    await storage.saved.put({ id, input })
    saved(true)
    note.textContent = 'Saved on this device. Choose Reopen to restore these inputs.'
  })
  open.onclick = action(async () => {
    const entry = await storage.saved.get(id)
    if (!entry) {
      saved(false)
      throw Error('This draft has been removed.')
    }
    apply(entry.input)
    history?.capture()
  })
  forget.onclick = action(async () => {
    if (!confirm('Remove these saved inputs and files from this browser?')) return
    await storage.saved.delete(id)
    saved(false)
    note.textContent = 'Saved copy removed. Your current edits are still open.'
  })
  box.querySelector('[data-export]').onclick = action(() => {
    if (panel) {
      exportJSON(read(), 'playground-inputs')
      note.textContent = 'Choose Import inputs to reopen the file.'
      return
    }
    exportJSON(read(), 'model-input')
    note.textContent = 'To reuse this file, paste its contents into JSON mode.'
  })
  if (panel) {
    const file = document.createElement('input')
    file.type = 'file'
    file.accept = '.json'
    file.hidden = true
    const load = document.createElement('button')
    load.type = 'button'
    load.textContent = 'Import inputs'
    load.onclick = () => file.click()
    file.onchange = action(async () => {
      const entry = file.files[0]
      file.value = ''
      if (!entry) return
      if (entry.size > 12 * 1024 * 1024) throw Error('Choose a smaller Playground file.')
      const data = JSON.parse(await entry.text())
      if (signal?.aborted) return
      apply(data)
      history?.capture()
    })
    note.before(load, file)
  }
  return capture
}
