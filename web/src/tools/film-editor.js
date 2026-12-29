import { projectShelf } from '../media/projects.js'
import './film-editor.css'

// One same-origin document per cut. Removing it disposes the timeline's global
// pointer listeners, media object URLs, animation clock and custom elements.
export function editFilm(signal, { media = [], shelf = 'Video timeline', clip, withSound } = {}) {
  if (signal.aborted) return
  const dialog = document.createElement('dialog')
  dialog.className = 'of-film'
  dialog.setAttribute('aria-label', 'Video timeline')
  dialog.innerHTML = `
    <header><strong>Video timeline</strong><div data-projects></div><button data-close>Close</button></header>
    <div data-stage></div>
    <footer><span role="status">Opening the timeline…</span>
      <button data-cancel hidden>Cancel export</button>
      <a hidden data-output></a>
      <select aria-label="Video format"><option value="auto">Best format</option>
        <option value="mp4">MP4</option><option value="webm">WebM</option></select>
      <button data-export>Export video</button>
    </footer>`
  const find = selector => dialog.querySelector(selector)
  const stage = find('[data-stage]')
  const format = find('footer select')
  const output = find('[data-output]')
  const status = message => { find('[role=status]').textContent = message }
  const lifetime = new AbortController()
  let editor, job, dirty = false
  const clear = () => {
    if (output.hasAttribute('href')) URL.revokeObjectURL(output.href)
    output.removeAttribute('href')
    output.hidden = true
  }
  function changed() {
    if (!dirty || !output.hidden) status('Save your changes to reopen this version on this device.')
    dirty = true
    clear()
  }
  function dismiss(force = false) {
    if (!force && (dirty || job) && !confirm('Close the editor? Unsaved changes and any export in progress will be lost.')) return
    job?.abort()
    lifetime.abort()
    clear()
    dialog.close()
    dialog.remove()
  }
  signal.addEventListener('abort', () => dismiss(true), { once: true, signal: lifetime.signal })
  dialog.oncancel = event => { event.preventDefault(); dismiss() }
  find('[data-close]').onclick = () => dismiss()
  find('[data-cancel]').onclick = () => job?.abort()
  format.onchange = changed
  async function action(fn, exporting = false) {
    if (job) return
    job = new AbortController()
    stage.inert = find('[data-projects]').inert = format.disabled = find('[data-export]').disabled = true
    find('[data-cancel]').hidden = !exporting
    try {
      await fn(job.signal)
    } catch (error) {
      status(job.signal.aborted ? 'Export stopped. Your edits are unchanged.' :
        error.name === 'QuotaExceededError' ? 'Storage is full. Remove an older save or download the video.' : error.message)
    } finally {
      job = null
      stage.inert = find('[data-projects]').inert = format.disabled = find('[data-export]').disabled = false
      find('[data-cancel]').hidden = true
    }
  }
  async function open(data, signal) {
    if (dirty && !confirm('Discard unsaved changes and open this version?')) throw Error('Kept your current cut.')
    const frame = document.createElement('iframe')
    frame.title = 'Edit video, pictures, titles and audio'
    frame.allowFullscreen = true
    frame.src = './film.html'
    frame.style.visibility = 'hidden'
    try {
      const connect = await new Promise((resolve, reject) => {
        frame.openFilm = resolve
        frame.onload = () => reject(Error('Could not load the editor. Reload the page and try again.'))
        frame.onerror = () => reject(Error('Check your connection and reopen the timeline.'))
        signal.addEventListener('abort', () => reject(signal.reason), { once: true })
        stage.append(frame)
      })
      editor?.pause()
      const next = await connect({ data, media, changed, status, signal,
        save: () => find('[data-save]').click(), close: () => dismiss() })
      signal.throwIfAborted()
      editor = next
      for (const child of [...stage.children]) if (child !== frame) child.remove()
      frame.style.visibility = ''
      format.value = data?.format || 'auto'
      dirty = !!data?.clip
      clear()
      status('Use + to add a file to a track. Drag either end to trim. Videos start muted.')
    } catch (error) {
      frame.remove()
      throw error
    }
  }
  projectShelf(find('[data-projects]'), shelf, {
    action, status, restore: open,
    snapshot() {
      if (!editor) throw Error('Reopen the timeline to save your project.')
      return { ...editor.snapshot(), format: format.value }
    },
    onSaved: () => { dirty = false },
  })
  find('[data-export]').onclick = () => action(async signal => {
    if (!editor) throw Error('Reopen the timeline before exporting.')
    clear()
    status('Preparing sound and frames…')
    const blob = await editor.exportVideo(format.value, signal, percent => status('Encoding ' + percent + '%'))
    signal.throwIfAborted()
    const extension = blob.type === 'video/webm' ? 'webm' : 'mp4'
    output.href = URL.createObjectURL(blob)
    output.download = 'openfal-film.' + extension
    output.textContent = 'Download ' + extension.toUpperCase()
    output.hidden = false
    status('Your video is ready.')
    output.focus()
  }, true)
  document.body.append(dialog)
  dialog.showModal()
  action(signal => open({ clip, withSound }, signal))
}
