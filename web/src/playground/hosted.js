import { html, render } from 'lit-html'
import { db } from '../console/store.js'

const pause = () => new Promise(resolve => setTimeout(resolve, 3000))
const fileData = file => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(reader.result)
  reader.onerror = () => reject(Error('Could not open this image.'))
  reader.readAsDataURL(file)
})

export function hostedControls(root, runner, resume, update) {
  const panel = document.createElement('div')
  panel.className = 'hosted-controls'
  root.querySelector('#pg-fields').append(panel)
  const progress = document.createElement('div')
  progress.className = 'hosted-controls'
  root.querySelector('.result .body').append(progress)
  let provider, previous = [], image, reading = false, problem = '', view = 0
  let account, inspection, assets, sourceName
  const connectionId = status => status?.imageConnection || status
  const draw = () => {
    render(html`
      <label>Optional image to edit
        <input type="file" accept="image/png,image/jpeg,image/webp" @change=${pick} />
      </label>
      <button type="button" @click=${saved}>${assets ? 'Close saved images' : 'Use a saved image'}</button>
      ${assets ? html`<div>
        ${assets.length ? assets.map(a => html`<button type="button" @click=${() => use(a)}>
          ${a.name} · ${a.folder}</button>`) : 'No images saved here yet.'}
        <a href="#assets">Open Assets</a>
      </div>` : ''}
      ${image ? html`<img src=${image} width="84" alt="Edit reference" />
        ${sourceName ? html`<small>${sourceName} · Stays here until you approve sending it to ${provider}.</small>` : ''}` : ''}
      ${image || problem ? html`<button type="button" @click=${() => replaceImage()}>Remove image</button>` : ''}
      ${reading ? 'Opening image…' : ''}
      ${problem ? html`<p role="alert">${problem}</p>` : ''}
      ${account?.imageCatalog === 1 && account.providers.includes(provider) ? html`
        <button type="button" @click=${inspect} ?disabled=${reading || inspection?.pending}>
          Check ${image ? 'image edit' : 'text model'} access</button>
        <small aria-live="polite">${inspection?.message || 'Checks the account without sending your prompt or image.'}</small>
      ` : ''}
      <details>
        <summary>Recover a provider request</summary>
        ${previous.map(row => html`<button type="button" @click=${event => resume(event, {
          id: row.external, edit: row.input?.usedReference, prompt: row.input?.prompt,
        })}>${row.state} · ${row.external}</button>`)}
        <label>Provider request ID<input type="text" autocomplete="off" maxlength="128"
          @keydown=${event => {
            if (event.key !== 'Enter') return
            event.stopPropagation()
            event.preventDefault()
            panel.querySelector('.check-request').click()
          }} /></label>
        <label><input type="checkbox" /> Image edit</label>
        <button type="button" class="check-request" @click=${event => resume(event, {
          id: panel.querySelector('[type=text]').value.trim(), edit: panel.querySelector('[type=checkbox]').checked,
        })}>Check request</button>
        <small>Checking uses your connected account without starting another job.</small>
      </details>`, panel)
  }
  async function inspect() {
    const current = inspection = { pending: true, message: 'Checking the connected account…' }
    draw()
    try {
      const result = await runner.hosted({ provider, edit: !!image, action: 'catalog' })
      current.message = result.model + ' · ' + result.min + '–' + result.max + ' characters. ' +
        (result.cancel ? 'Can request cancellation.' : 'Stopping checks leaves this job running and may still incur charges.')
    } catch (error) {
      current.message = error.message
    } finally {
      current.pending = false
      if (current === inspection) draw()
    }
  }
  async function saved() {
    if (assets) assets = undefined
    else {
      const ticket = view
      const rows = []
      try {
        await db.assets.orderBy('at').reverse().each(({ id, name, folder, deletedAt }) => {
          if (!deletedAt && rows.length < 12) rows.push({ id, name, folder })
        })
      } catch {
        inspection = { message: 'Could not open your library. Choose a file instead.' }
      }
      if (ticket !== view) return
      assets = rows
    }
    draw()
  }
  async function use(asset) {
    const ticket = view
    const row = await db.assets.get(asset.id).catch(() => null)
    if (ticket !== view) return
    if (!row || row.deletedAt || !/^data:image\/(png|jpeg|webp);base64,/.test(row.data) || row.data.length > 11184840) {
      replaceImage()
      problem = 'Choose a saved PNG, JPEG or WebP up to 8 MiB.'
      draw()
      update()
      return
    }
    replaceImage(row.data, row.name)
  }
  function replaceImage(next, name) {
    view++
    assets = inspection = undefined
    sourceName = name
    image = next
    reading = false
    problem = ''
    panel.querySelector('[type=file]').value = ''
    draw()
    update()
  }
  async function pick(event) {
    const file = event.target.files[0]
    if (!file) return
    const ticket = ++view
    assets = inspection = sourceName = undefined
    reading = true
    image = undefined
    problem = ''
    draw()
    update()
    try {
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024 || !file.size)
        throw Error('Choose a nonempty PNG, JPEG or WebP up to 8 MiB.')
      const data = await fileData(file)
      if (ticket === view) image = data
    } catch (error) {
      if (ticket === view) problem = error.message
    } finally {
      if (ticket === view) {
        reading = false
        draw()
        update()
      }
    }
  }
  async function refresh() {
    const current = provider
    if (!current) return
    const rows = await db.runs.orderBy('at').reverse()
      .filter(r => r.provider === current && r.hostedImage && r.external)
      .limit(8).toArray().catch(() => [])
    if (current === provider) {
      previous = rows
      draw()
    }
  }
  const clear = () => { render(null, progress); progress.hidden = true }
  clear()
  return {
    get image() { return image },
    get blocked() { return reading || !!problem },
    select(next) {
      panel.hidden = !next
      if (provider === next && connectionId(account) === connectionId(runner.status)) return
      account = runner.status
      inspection = assets = sourceName = undefined
      view++
      provider = next
      image = undefined
      reading = false
      previous = []
      problem = ''
      render(null, panel)
      if (next) {
        draw()
        refresh()
      }
    },
    reset(image) { if (provider) replaceImage(image) },
    async run({ provider: chosen, prompt, image }, recovery, show) {
      if (chosen === 'imagineart')
        throw Error('Open ImagineArt to review the model and price or check a previous request.')
      const base = { provider: chosen, edit: recovery ? !!recovery.edit : !!image }
      const connection = runner.status
      let requestId = recovery?.id, stop = false, cancel = false, cancelling = false
      if (recovery && !/^[a-z0-9_-]{1,128}$/i.test(requestId)) throw Error('Check the provider request ID.')
      const controls = () => {
        progress.hidden = false
        render(html`<small>${chosen} · ${requestId}</small>
          <button type="button" @click=${() => { stop = true }}>Stop checks</button>
          <button type="button" ?disabled=${cancelling} @click=${() => {
              if (!confirm('Ask the provider to cancel? Work already started may still incur charges.')) return
              cancel = cancelling = true
              controls()
            }}>${cancelling ? 'Cancellation requested' : 'Cancel request'}</button>`, progress)
      }
      try {
        if (!requestId) {
          const version = view
          show('Checking cost…')
          const price = await runner.hosted({
            ...base, action: 'price', ...(connection.imageCatalog === 1 && { promptLength: prompt.length }),
          })
          if (provider !== chosen || connectionId(runner.status) !== connectionId(connection) || root.hidden ||
            view !== version || root.querySelector('#prompt').value.trim() !== prompt || !confirm(
            'Send your prompt' + (image ? ' and reference image' : '') + ' to ' + chosen +
            ' for ' + price.model + '?\n' + price.rate +
            (price.listed ? ' · published rate, Dec 2026' : '') +
            '. The connected provider account will be billed.' +
            (image ? '\nAnyone with the uploaded image link may be able to view it.' : '')))
            throw new DOMException('Cancelled', 'AbortError')
          show(image ? 'Uploading and submitting…' : 'Submitting…')
          const receipt = await runner.hosted({
            ...base, action: 'submit', confirmed: true, prompt, image,
            ...(connection.imageCatalog === 1 && { model: price.model }),
          }, price.model)
          requestId = receipt.request_id
        }
        controls()
        for (let i = 0; i < 200; i++) {
          if (connectionId(connection) !== connectionId(runner.status)) throw Error('Connection changed. Reconnect the original account.')
          if (stop && !cancel) throw Object.assign(Error('Work may still be billed.'), { state: 'Checks stopped' })
          const action = cancel ? 'cancel' : 'status'
          cancel = false
          const result = await runner.hosted({ ...base, requestId, action })
          if (result.state === 'completed') return result
          if (result.state === 'cancelled') throw new DOMException('Cancelled', 'AbortError')
          if (result.state === 'failed') throw Error('Provider reported an error. Check the request before retrying.')
          show(result.position == null ? result.state : 'Queue position ' + result.position)
          if (!cancel && !stop) await pause()
        }
        throw Error('Still working. Resume checks later.')
      } catch (error) {
        if (requestId && error.name !== 'AbortError')
          throw Object.assign(Error(error.message + ' Recover with ID ' + requestId + '.'), { state: error.state })
        throw error
      } finally {
        clear()
        refresh()
      }
    },
  }
}
