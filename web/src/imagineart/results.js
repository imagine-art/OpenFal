import { html, nothing, render } from 'lit-html'
import { db, download, saveAsset, when } from '../console/store.js'
import { handOff } from '../media/bridge.js'
import { checkLink, connected } from './run.js'

function asData(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(Error('Could not open the file. Download the original instead.'))
    reader.readAsDataURL(blob)
  })
}

function outputTile(runner, result, kind, index, signal) {
  const tile = document.createElement('div')
  const url = checkLink(result[kind][index].url, Infinity)
  const image = kind === 'images'
  const name = (result.model || 'ImagineArt') + '-' + result.id + '-' + (index + 1)
  let busy = false, asset, message = ''
  async function save(toAssets) {
    busy = true
    message = 'Retrieving the original…'
    draw()
    try {
      const file = await runner.imagineartResult({ id: result.id, kind, index }, signal)
      signal.throwIfAborted()
      if (!file.size) throw Error('The file was empty. Open the provider link to save the original.')
      if (!toAssets) {
        const ext = file.type === 'video/quicktime' ? 'mov' : file.type.split('/')[1]
        download(file, name + '.' + ext)
        message = 'Download started.'
      } else {
        const key = result.localRequestId
        asset = await saveAsset(await asData(file), name, 'Generated', key ? { request: key } : {})
        message = 'Saved to Assets.'
        if (key && !index) await db.runs.update(key, { asset })
          .catch(() => { message = 'Saved to Assets. History could not link to it.' })
      }
    } catch (error) {
      message = error.name === 'QuotaExceededError' ? 'Storage is full. Download the file instead.' : error.message
    } finally {
      busy = false
      if (!signal.aborted) draw()
    }
  }
  function draw() {
    render(html`
      ${image ? html`<img referrerpolicy="no-referrer" src=${url} alt="Generated image ${index + 1}" />`
        : html`<video controls playsinline preload="metadata" src=${url}></video>`}
      <div class="ia-actions">
        <button type="button" class="black" ?disabled=${busy} @click=${() => save(false)}>Download</button>
        ${!image ? nothing : asset ? html`<a href=${'#assets/' + asset}>View in Assets</a>
          <a href=${'#editor/' + asset}>Edit image</a>`
          : html`<button type="button" ?disabled=${busy} @click=${() => save(true)}>Save to Assets</button>`}
        <a target="_blank" rel="noreferrer" href=${url}>Open original ↗</a>
      </div>
      <small role="status">${message}</small>`, tile)
  }
  draw()
  return tile
}

export function showOutputs(host, result, catalog, runner, signal) {
  const tiles = ['images', 'videos'].flatMap(kind =>
    (result[kind] || []).map((_, index) => outputTile(runner, result, kind, index, signal)))
  const next = catalog.models.find(m => m.inputs.some(f =>
    f.kind === 'draft' && f.from?.models?.includes(result.model) &&
    Object.entries(f.from.input ?? {}).every(([k, v]) => result.input?.[k] === v)))
  render(html`
    ${tiles.length ? tiles : 'This completed request has no file links. Check the request again for fresh links.'}
    ${next ? html`<button type="button" @click=${() => handOff('imagineart/' + next.id,
      { draft_id: result.id, draftLength: result.input?.duration })}>Use this draft in ${next.name}</button>` : nothing}
    <small>Download to keep your files. Private storage links expire after an hour.</small>`, host)
}

// Fetch organization data only on an explicit click. A status lookup never
// resubmits the job, even if its original confirmation was lost.
export function accountList(host, { runner, action, signal, pick, useDraft, catalog }) {
  let rows = [], cursor, pending = false, message = '', opened = false
  const elements = action === 'elements'
  const label = elements ? 'Choose saved elements' : 'Check ImagineArt history'
  async function load(more = false) {
    if (pending || !connected(runner)) return
    pending = true
    message = ''
    draw()
    try {
      const page = await runner.imagineart({ action, ...(more && { cursor }) }, signal)
      if (signal.aborted) return
      cursor = page.pagination?.next_cursor
      rows = more ? rows.concat(page.data) : page.data
      opened = true
      if (!rows.length) message = elements ? 'No saved elements in this account.' : 'No requests in this account.'
    } catch (error) {
      message = error.message
    } finally {
      pending = false
      if (!signal.aborted) draw()
    }
  }
  function row(item) {
    if (elements) return html`<button type="button" @click=${() => pick(item)}>
      ${item.name} · @${item.handle} · ${item.type}
    </button>`
    const model = catalog.models.find(m => m.id === item.model)
    return html`<div class="ia-actions">
      <button type="button" @click=${() => pick(item)}>
        ${model?.name || item.model} · ${item.status} · ${when(Date.parse(item.created_at))}
      </button>
      ${item.status === 'completed' && useDraft?.models?.includes(item.model)
        ? html`<button type="button" @click=${() => useDraft.pick(item)}>Use draft</button>` : nothing}
    </div>`
  }
  function draw() {
    render(html`
      <button type="button" ?disabled=${pending} @click=${() => {
        if (opened) { opened = false; message = ''; draw() }
        else load()
      }}>${pending ? 'Checking…' : opened ? 'Close list' : label}</button>
      ${opened ? html`<div class="ia-account-list">
        ${rows.map(row)}
        ${cursor ? html`<button type="button" ?disabled=${pending} @click=${() => load(true)}>Load more</button>` : nothing}
      </div>` : nothing}
      <small role="status">${message}</small>`, host)
  }
  draw()
}
