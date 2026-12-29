import { html, nothing, render } from 'lit-html'
import { db } from '../console/store.js'
import { mediaType } from '../models/field-controls.js'
import { checkLink } from './run.js'

export function fileSource(source) {
  if (source instanceof Blob) return source
  if (typeof source === 'string' && /^data:image\/(png|webp|jpeg);base64,/.test(source)) {
    const [head, encoded] = source.split(',')
    return new Blob([Uint8Array.from(atob(encoded), char => char.charCodeAt(0))], {
      type: head.slice(5, -7),
    })
  }
  return checkLink(source)
}

export function referenceField(host, field, title, change) {
  const type = mediaType(field.name, { type: 'string' }) || 'file'
  const accept = type === 'file' ? 'image/*,audio/*,video/*' : type + '/*'
  const many = field.kind === 'url_list'
  const max = many ? field.max_items ?? Infinity : 1
  const measures = field.measure
  let items = [], assets, warning = '', destroyed = false

  function remove(item) {
    if (item.url) URL.revokeObjectURL(item.url)
    items = items.filter(entry => entry !== item)
    draw()
    change()
  }
  function add(entries, replace = false) {
    if (destroyed) return
    const added = entries.map(({ source, seconds, manual }) => {
      if (source instanceof Blob) {
        if (!source.size || source.size > 100 * 1024 * 1024 ||
            !/^(image|audio|video)\//.test(source.type) || type !== 'file' && !source.type.startsWith(type + '/'))
          throw Error('Choose a nonempty ' + type + ' up to 100 MB.')
      } else checkLink(source, field.max_length)
      return { source, seconds, manual }
    })
    if (added.length + (replace ? 0 : items.length) > max)
      throw Error(title + ' accepts up to ' + max + (max === 1 ? ' file.' : ' files.'))
    if (replace) {
      for (const item of items) if (item.url) URL.revokeObjectURL(item.url)
      items = []
    }
    for (const item of added) {
      if (item.source instanceof Blob) item.url = URL.createObjectURL(item.source)
      items.push(item)
    }
    warning = ''
    assets = undefined
    draw()
    change()
  }
  function choose(sources) {
    try {
      add(sources.map(source => ({ source: fileSource(source) })))
      return true
    } catch (error) {
      warning = error.message
      draw()
    }
  }
  function measured(item, event) {
    if (!measures || !items.includes(item) || item.manual) return
    const seconds = event.target.duration
    if (!Number.isFinite(seconds) || seconds <= 0 || item.seconds === seconds) return
    item.seconds = seconds
    draw()
    change()
  }
  async function saved() {
    if (assets) assets = undefined
    else {
      try {
        assets = []
        await db.assets.orderBy('at').reverse().each(({ id, name, deletedAt }) => {
          if (!deletedAt) assets?.push({ id, name })
        })
      } catch {
        warning = 'Could not open Assets. Choose a file from this computer.'
      }
    }
    draw()
  }
  function row(item, i) {
    const src = item.url
    const kind = item.source.type?.split('/')[0]
    const id = title + ' ' + (i + 1)
    return html`<div class="ia-item">
      ${!src ? html`<span>${new URL(item.source).hostname}</span>`
        : kind === 'image' ? html`<img src=${src} alt=${id} />`
          : kind === 'video' ? html`<video src=${src} controls playsinline preload="metadata"
              @loadedmetadata=${event => measured(item, event)}></video>`
            : html`<audio src=${src} controls preload="metadata" @loadedmetadata=${event => measured(item, event)}></audio>`}
      ${measures ? html`<label>Seconds
        <input type="number" min="0" step="any" aria-label=${id + ' seconds'}
          .value=${String(item.seconds ?? '')} @input=${event => {
            item.seconds = event.target.value
            item.manual = true
            change()
          }} /></label>` : nothing}
      <div class="ia-actions">
        ${i > 0 ? html`<button type="button" aria-label=${'Move ' + id + ' earlier'} @click=${() => {
          items.splice(i - 1, 0, ...items.splice(i, 1))
          draw()
          change()
        }}>↑</button>` : nothing}
        <button type="button" aria-label=${'Remove ' + id} @click=${() => remove(item)}>Remove</button>
      </div>
    </div>`
  }
  function draw() {
    if (destroyed) return
    render(html`<fieldset class="ia-media">
      <legend>${title}${field.required ? '' : ' (optional)'}</legend>
      ${items.map(row)}
      ${items.length < max ? html`<div class="ia-actions">
        <input hidden type="file" accept=${accept} ?multiple=${many} @change=${event => {
          const files = [...event.target.files]
          event.target.value = ''
          if (files.length) choose(files)
        }} />
        <button type="button" @click=${() => host.querySelector('[type=file]').click()}>Add ${type}</button>
        ${type === 'image' ? html`<button type="button" @click=${saved}>${assets ? 'Close Assets' : 'Use Assets'}</button>` : nothing}
        <small>100 MB each ${Number.isFinite(max) && max > 1 ? '· Up to ' + max : ''}</small>
      </div>
      ${assets ? assets.length ? html`<select aria-label="Select from Assets" @change=${async event => {
        const id = event.target.value
        event.target.value = ''
        if (!id) return
        const result = await db.assets.get(id).catch(() => null)
        if (result && !result.deletedAt) choose([result.data])
        else { warning = 'That image is unavailable. Select another.'; draw() }
      }}><option value="">Select from Assets</option>
        ${assets.map(asset => html`<option value=${asset.id}>${asset.name}</option>`)}
      </select>` : html`<small>No saved images yet.</small>` : nothing}
      <details>
        <summary>Advanced · Use a public link</summary>
        <div class="ia-actions">
          <input type="url" aria-label=${title + ' link'} placeholder="https://…" autocomplete="off" @keydown=${event => {
            if (event.key === 'Enter') { event.preventDefault(); event.target.nextElementSibling.click() }
          }} />
          <button type="button" @click=${event => {
            const input = event.currentTarget.previousElementSibling
            if (choose([input.value.trim()])) input.value = ''
          }}>Add link</button>
        </div>
        <small>Keep the link active until generation finishes.</small>
      </details>` : nothing}
      ${measures ? html`<small>Use ${measures.min}–${measures.max} seconds${many ? ' in total' : ''}.
        Check the length above or enter it if missing. A different length changes the price.</small>` : nothing}
      ${warning ? html`<p role="alert">${warning}</p>` : nothing}
    </fieldset>`, host)
  }
  draw()
  return {
    snapshot: () => items.map(({ source, seconds, manual }) => ({ source, seconds, manual })),
    restore: entries => add(entries, true),
    read(input, seconds, slots = 0, strict = false) {
      const count = items.length
      if (strict && (count + slots > max || (count || field.required) && count + slots < (field.min_items ?? 1)))
        throw Error('Check ' + title.toLowerCase() + '. ' + (max === 1 ? 'Choose a file.' : 'Check the number of references.'))
      if (!count) return
      input[field.name] = many ? items.map(item => item.source) : items[0].source
      if (measures) {
        if (items.some(item => !(Number(item.seconds) > 0)))
          throw Error('Enter the length in seconds for ' + title.toLowerCase() + '.')
        seconds[field.name] = items.reduce((sum, item) => sum + Number(item.seconds), 0)
      }
    },
    destroy() {
      destroyed = true
      for (const item of items) if (item.url) URL.revokeObjectURL(item.url)
      render(nothing, host)
    },
  }
}
