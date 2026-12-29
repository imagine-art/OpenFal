import { html, render } from 'lit-html'
import { editSession, mediaKey } from './edit-session.js'
import { editHistory, projectPicker } from '../media/projects.js'
import { dimensions, draw, encode, openPhoto, sceneLines } from './clip.js'

export function mountCaptionTool(root, signal, editFilm) {
  const host = root.querySelector('.ft-clip')
  const prompt = root.querySelector('[name=prompt]')
  let url, job, exported, history, historySession, quick, preparing = false, dirty = false
  render(
    html`<details>
      <summary>Make a caption video in your browser or replace a soundtrack</summary>
      <p>
        Write one line per scene, then add photos in order or choose a backdrop.
        Photos repeat to fill the script. A longer recording stretches the scenes to fit.
      </p>
      <form>
        <fieldset>
          <label
            >Make a video<select name="mode">
              <option value="clip">From captions and photos</option>
              <option value="dub">Replace a video's soundtrack</option>
            </select></label
          >
          <div class="film-actions">
            <button type="button" data-undo>Undo</button>
            <button type="button" data-redo>Redo</button>
            <button type="button" data-scene data-example>Try two captions</button>
          </div>
          <div data-scene class="film-script">
            <label>Scene captions
              <textarea name="script" aria-label="Scene captions" rows="5" maxlength="2000"
                placeholder="First light over the bay&#10;A fishing boat heads out"></textarea>
              <small>Up to 12 lines of 160 characters each. Shared with the description above.</small>
            </label>
            <div>
              <canvas hidden aria-label="Caption preview"></canvas>
              <label hidden>Preview scene<select name="scene"></select></label>
              <small data-hint></small>
            </div>
          </div>
          <label hidden data-dub
            >Source video<input type="file" name="movie" accept="video/webm,video/mp4"
          /></label>
          <label data-scene
            >Scene photos<input type="file" accept="image/jpeg,image/png,image/webp" multiple name="photos"
          /></label>
          <button type="button" hidden data-clear="photos">Remove photos</button>
          <button type="button" hidden data-clear="movie">Remove video</button>
          <label
            ><span data-voice>Optional narration</span
            ><input name="narration" accept=".wav,audio/wav" type="file"
          /></label>
          <button type="button" hidden data-clear="narration">Remove recording</button>
          <label data-scene
            >Frame shape<select name="shape">
              ${Object.keys(dimensions).map((r) => html`<option>${r}</option>`)}
            </select></label
          >
          <label data-scene
            >Seconds per line<select name="seconds">
              ${[2, 3, 4, 5].map((t) => html`<option>${t}</option>`)}
            </select></label
          >
          <label data-theme
            >Backdrop<select name="theme">
              <option>Blue</option>
              <option>Lime</option>
              <option>Ink</option>
            </select></label
          >
          <label
            >Format<select name="format">
              <option value="mp4">MP4</option>
              <option value="webm">WebM</option>
            </select></label
          >
          <button class="black">Create clip</button>
        </fieldset>
      </form>
      <button hidden data-cancel type="button" @click=${() => job?.abort()}>Cancel export</button>
      <p role="status"></p>
      <video hidden controls playsinline></video><a hidden class="button"></a>
      <button type="button" hidden data-cut @click=${() => {
        player.pause()
        editFilm(signal, { clip: exported, withSound: !!files.narration.length })
      }}>Open this clip on the timeline</button>
      <fieldset class="film-projects"></fieldset>
      <p>Saving a project keeps your files, edit history and any finished clip in this browser. Change the name to save a copy.</p>
    </details>`,
    host,
  )
  const form = host.querySelector('form'),
    fieldset = form.querySelector('fieldset'),
    cancel = host.querySelector('[data-cancel]'),
    status = host.querySelector('[role=status]'),
    player = host.querySelector('video'),
    link = host.querySelector('a'),
    panel = host.querySelector('details'),
    projects = host.querySelector('.film-projects'),
    controls = form.elements,
    mode = controls.mode,
    script = controls.script,
    scene = controls.scene,
    canvas = host.querySelector('canvas'),
    hint = host.querySelector('[data-hint]')
  const clear = () => {
    job?.abort()
    exported = undefined
    player.onloadedmetadata = null
    player.pause()
    if (url) URL.revokeObjectURL(url)
    url = undefined
    player.removeAttribute('src')
    player.load()
    link.removeAttribute('href')
    host.querySelector('[data-cut]').hidden = player.hidden = link.hidden = true
  }
  signal.addEventListener('abort', () => {
    clear()
    historySession?.abort()
    clearTimeout(timer)
  }, { once: true })
  const intro = host.querySelector('details > p')
  const description = intro.textContent
  function update() {
    const replace = mode.value === 'dub'
    for (const row of form.querySelectorAll('[data-scene]')) row.hidden = replace
    form.querySelector('[data-dub]').hidden = !replace
    form.querySelector('[data-theme]').hidden = replace || !!controls.photos.files.length
    for (const button of form.querySelectorAll('[data-clear]')) {
      const name = button.dataset.clear
      button.hidden = !controls[name].files.length || (name === 'movie' && !replace) || (name === 'photos' && replace)
    }
    form.querySelector('[data-voice]').textContent = replace ? 'New soundtrack (WAV)' : 'Optional narration'
    intro.textContent = replace
      ? 'Add your own video and a WAV recording, each up to one minute. The new audio replaces all sound. A longer track holds the last frame. The video stays on this device.'
      : description
    refreshPreview()
  }
  // The preview uses the export renderer at the midpoint of the selected scene.
  let timer, frame = 0, selected = 0
  function refreshPreview() {
    clearTimeout(timer)
    const ticket = ++frame
    canvas.hidden = true
    hint.textContent = ''
    if (!panel.open || mode.value === 'dub') return
    let lines
    try {
      lines = sceneLines(script.value)
    } catch (error) {
      scene.parentElement.hidden = true
      hint.textContent = script.value.trim() ? error.message : 'Try the example or write your first caption.'
      return
    }
    selected = Math.min(selected, lines.length - 1)
    scene.parentElement.hidden = lines.length < 2
    scene.replaceChildren(...lines.map((line, i) => new Option((i + 1) + ' · ' + line, i)))
    scene.value = String(selected)
    const photos = controls.photos.files
    if (photos.length > lines.length) {
      hint.textContent = 'Add a caption for each photo, or select fewer photos.'
      return
    }
    timer = setTimeout(async () => {
      let photo
      try {
        photo = await openPhoto(photos.length ? photos[selected % photos.length] : null)
        await document.fonts.ready
        if (ticket !== frame || signal.aborted) return
        const [width, height] = dimensions[controls.shape.value]
        Object.assign(canvas, { width, height })
        draw(canvas.getContext('2d'), lines[selected], photo, 0.5, controls.theme.value)
        canvas.hidden = false
      } catch (error) {
        if (ticket === frame) hint.textContent = error.message
      } finally {
        photo?.close()
      }
    }, 100)
  }
  function show(blob, time = 0) {
    const format = blob.type === 'video/webm' ? 'webm' : 'mp4'
    exported = blob
    url = URL.createObjectURL(blob)
    player.onloadedmetadata = () => {
      if (time > 0) player.currentTime = Math.min(time, player.duration)
    }
    player.src = link.href = url
    host.querySelector('[data-cut]').hidden = player.hidden = link.hidden = false
    link.textContent = 'Download ' + format.toUpperCase()
    link.download = 'openfal-clip.' + format
  }
  player.onerror = () => {
    if (url) status.textContent = 'The player cannot open this file. Download it or try another format.'
  }

  // Store File objects, never object URLs or file input paths. Share immutable
  // media between commands so editing a caption does not duplicate the movie.
  const settings = ['mode', 'script', 'shape', 'seconds', 'theme', 'format']
  const media = ['photos', 'narration', 'movie']
  const files = Object.fromEntries(media.map((key) => [key, Array.from(controls[key].files)]))
  let commitTimer
  function read() {
    return { ...files, ...Object.fromEntries(settings.map((key) => [key, controls[key].value])) }
  }
  function commit() {
    clearTimeout(commitTimer)
    history.commit(read())
  }
  function changed(typing = false) {
    if (preparing) return
    if (url || job) clear()
    dirty = true
    quick?.changed()
    status.textContent = 'Unsaved changes.'
    update()
    clearTimeout(commitTimer)
    if (typing) commitTimer = setTimeout(commit, 350)
    else commit()
  }
  function restoreHistory(saved) {
    historySession?.abort()
    historySession = new AbortController()
    history = editHistory({
      initial: read(),
      saved,
      toolbar: form,
      signal: historySession.signal,
      scope: form,
      apply(state) {
        clearTimeout(commitTimer)
        if (url) clear()
        for (const key of settings) controls[key].value = state[key]
        if (prompt.value !== state.script) {
          prompt.value = state.script
          prompt.dispatchEvent(new Event('film-restore'))
        }
        for (const key of media) {
          const transfer = new DataTransfer()
          for (const file of state[key]) transfer.items.add(file)
          controls[key].files = transfer.files
          files[key] = state[key]
        }
        dirty = true
        quick?.changed()
        status.textContent = 'Unsaved changes.'
        update()
      },
    })
  }
  script.value = prompt.value
  restoreHistory()
  signal.addEventListener('abort', () => clearTimeout(commitTimer), { once: true })
  panel.ontoggle = refreshPreview
  script.oninput = () => {
    prompt.value = script.value
    prompt.dispatchEvent(new Event('film-restore'))
    changed(true)
  }
  prompt.addEventListener('input', () => {
    script.value = prompt.value
    changed(true)
  }, { signal })
  prompt.addEventListener('change', () => {
    if (!preparing) commit()
  }, { signal })
  form.onchange = (event) => {
    if (event.target === scene) {
      selected = Number(scene.value)
      refreshPreview()
    } else {
      if (event.target.type === 'file') files[event.target.name] = Array.from(event.target.files)
      changed()
    }
  }
  panel.prepareExample = (usePrompt, photos) => {
    if (fieldset.disabled) return false
    preparing = true
    try {
      if (usePrompt() === false) return false
      mode.value = 'clip'
      script.value = prompt.value
      controls.photos.files = photos
      files.photos = Array.from(photos)
      selected = 0
    } finally {
      preparing = false
    }
    changed()
  }
  form.querySelector('[data-example]').onclick = () => {
    prompt.value = script.value = 'First light over the bay\nA fishing boat heads out'
    prompt.dispatchEvent(new Event('film-restore'))
    selected = 0
    changed()
  }
  for (const button of form.querySelectorAll('[data-clear]'))
    button.onclick = () => {
      controls[button.dataset.clear].value = ''
      files[button.dataset.clear] = []
      changed()
    }
  const project = {
    status(message) {
      if (message.startsWith('Saved ')) dirty = false
      status.textContent = message
    },
    async action(run) {
      if (fieldset.disabled) return
      commit()
      const previous = prompt.readOnly
      fieldset.disabled = projects.disabled = prompt.readOnly = true
      try {
        await run(signal)
      } catch (error) {
        status.textContent = error.message
      } finally {
        fieldset.disabled = projects.disabled = false
        prompt.readOnly = previous
      }
    },
    snapshot() {
      return { edits: history.snapshot(), selected, exported, time: player.currentTime }
    },
    restore(project, check = true) {
      if (check && dirty && !confirm('Discard unsaved changes and open the saved project?'))
        throw Error('Kept your changes.')
      selected = project.selected
      restoreHistory(project.edits)
      if (project.exported) show(project.exported, project.time)
      dirty = false
    },
  }
  quick = editSession({
    key: mediaKey(host, 'clip'),
    host: projects,
    read: project.snapshot,
    editing: () => true,
    action: project.action,
    notice: project.status,
    restore(saved) {
      if (saved.edits) return project.restore(saved, false)
      // Existing single-slot caption saves predate the named project format.
      const value = { script: saved.prompt }
      for (const key of settings) if (key !== 'script') value[key] = saved[key]
      for (const key of media) value[key] = Array.from(saved[key] || [])
      project.restore({ edits: { commands: [], value, index: -1 }, selected: 0, exported: saved.rendered }, false)
    },
  })
  projectPicker({ root: projects, tool: 'film', ...project })
  panel.onkeydown = (event) => {
    if (panel.open && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
      event.preventDefault()
      projects.querySelector('[data-save]').click()
    }
  }
  form.onsubmit = async (e) => {
    e.preventDefault()
    if (fieldset.disabled) return
    commit()
    clear()
    const data = new FormData(form),
      format = data.get('format')
    job = new AbortController()
    const previous = prompt.readOnly
    fieldset.disabled = projects.disabled = prompt.readOnly = true
    cancel.hidden = false
    status.textContent = 'Preparing export…'
    try {
      const settings = {
        voice: form.elements.narration.files[0],
        format,
        signal: job.signal,
        onFrame: (n) => (status.textContent = 'Encoding ' + n + '%'),
      }
      const blob =
        mode.value === 'dub'
          ? await (await import('./narration.js')).dub({ ...settings, file: form.elements.movie.files[0] })
          : await encode({
              ...settings,
              script: script.value,
              files: Array.from(form.elements.photos.files),
              seconds: Number(data.get('seconds')),
              ratio: data.get('shape'),
              theme: data.get('theme'),
            })
      job.signal.throwIfAborted()
      show(blob)
      dirty = true
      quick.changed()
      status.textContent = 'Ready. Download the clip or save the project before you leave.'
    } catch (error) {
      status.textContent = job.signal.aborted ? 'Export cancelled.' : error.message
    } finally {
      job = undefined
      fieldset.disabled = projects.disabled = false
      prompt.readOnly = previous
      cancel.hidden = true
    }
  }
}
