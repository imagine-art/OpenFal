import { mediaType } from './field-controls.js'
import { copy } from './reference-copy.js'
import { readResult } from '../media/bridge.js'
import { list, saveAsset, download } from '../console/store.js'
import { html, render, nothing } from 'lit-html'
import './attachments.css'
const cap = 10 * 1024 * 1024
const read = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(Error('Cannot read the file.'))
    reader.onabort = () => reject(Error('Opening the file stopped. Choose it again.'))
    reader.readAsDataURL(file)
  })
const types = {
  image: 'image/png,image/jpeg,image/webp,image/avif,image/gif,image/heic,image/heif',
  video: 'video/mp4,video/webm,video/quicktime',
  audio: 'audio/mpeg,audio/mp4,audio/wav,audio/x-wav,audio/ogg,audio/webm,audio/flac',
}
const warning = 'Use up to 10 MiB of files in a request, or use a hosted URL.'
export function attachField({ el, k, spec }, label) {
  const many = spec.type === 'array'
  const type = mediaType(k, spec)
  if (!type) return
  const kind = type === 'file' ? '' : type
  const accept = types[kind] || Object.values(types).join(',') + ',application/pdf,application/zip'
  const host = document.createElement('section')
  host.className = 'attachment'
  label.after(host)
  el.classList.add('attachment-value')
  const picker = document.createElement('input')
  picker.type = 'file'
  picker.hidden = true
  picker.multiple = many
  picker.accept = accept
  picker.setAttribute('aria-label', 'Upload ' + k)
  label.after(picker)
  let message = '',
    assets,
    seq = 0
  function values() {
    if (!el.value.trim()) return []
    const parts = many ? JSON.parse(el.value) : [el.value]
    if (!Array.isArray(parts) || !parts.every((v) => typeof v === 'string'))
      throw Error('Enter a JSON list of URLs.')
    return parts
  }
  function set(items) {
    const value = items.length ? (many ? JSON.stringify(items) : items[0]) : ''
    if (value.length > 14 * 1024 * 1024) throw Error(warning)
    if (items.length > spec.maxItems) throw Error('This field accepts up to ' + spec.maxItems + ' files.')
    el.value = value
    assets = null
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }
  function add(items) {
    if (!many && items.length > 1) throw Error('Choose one file for this field.')
    set(many ? [...values(), ...items] : items)
  }
  async function load(files) {
    if (!files.length) return
    const ticket = ++seq
    try {
      if (files.reduce((n, f) => n + f.size, 0) > cap) throw Error(warning)
      if (files.some((f) => !f.size || !accept.split(',').includes(f.type)))
        throw Error('Choose a supported non-empty file.')
      host.setAttribute('aria-busy', 'true')
      message = 'Opening files…'
      draw()
      const media = await Promise.all(files.map(read))
      if (ticket === seq) add(media)
    } catch (e) {
      if (ticket !== seq) return
      message = e.message
      draw()
    } finally {
      if (ticket === seq || !el.isConnected) host.removeAttribute('aria-busy')
    }
  }
  picker.onchange = () => {
    load([...picker.files])
    picker.value = ''
  }
  function paste(e) {
    const files = [...e.clipboardData.files]
    if (files.length) {
      e.preventDefault()
      load(files)
    }
  }
  for (const target of [host, el]) {
    target.onpaste = paste
    target.ondragover = (e) => {
      e.preventDefault()
      host.classList.add('over')
    }
    target.ondragleave = () => host.classList.remove('over')
    target.ondrop = (e) => {
      e.preventDefault()
      host.classList.remove('over')
      const url = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain')
      if (e.dataTransfer.files.length) load([...e.dataTransfer.files])
      else if (/^https:\/\//.test(url)) {
        try {
          add([url])
        } catch (err) {
          message = err.message
          draw()
        }
      } else {
        message = 'Drop a supported file or an HTTPS link.'
        draw()
      }
    }
  }
  async function library() {
    try {
      assets = assets ? null : (await list('assets')).filter((a) => !a.deletedAt)
    } catch (e) {
      message = e.message
    }
    draw()
  }
  function move(from, to) {
    const items = values()
    items.splice(to, 0, ...items.splice(from, 1))
    set(items)
  }
  function draw() {
    let items = []
    try {
      items = values()
    } catch {
      message = 'Check the list of URLs. Use one quoted address per item inside square brackets.'
    }
    el.hidden = items.some((v) => v.startsWith('data:'))
    render(
      html`<div class="attachment-bar">
          <button type="button" @click=${() => picker.click()}>＋ Add ${kind || 'file'}</button>
          ${kind === 'image' || !kind ? html`<button type="button" @click=${library}>Assets</button>` : nothing}
          ${items.length ? html`<button type="button" @click=${() => set([])}>Clear</button>` : nothing}
          <span>Drop or paste here · 10 MiB total</span>
        </div>
        ${
          assets
            ? html`<div class="attachment-assets">
                ${
                  assets.length
                    ? assets.map(
                        (a) =>
                          html`<button
                            type="button"
                            @click=${() => {
                              try {
                                add([a.data])
                              } catch (e) {
                                message = e.message
                                draw()
                              }
                            }}
                          >
                            <img src=${a.data} alt="" />${a.name}
                          </button>`,
                      )
                    : 'Your asset library is empty.'
                }
              </div>`
            : nothing
        }
        <div class="attachment-previews">
          ${items.map(
            (v, i) =>
              html`<div>
                ${
                  v.startsWith('data:image/')
                    ? html`<img src=${v} alt="Input ${i + 1}" />`
                    : v.startsWith('data:video/')
                      ? html`<video controls src=${v}></video>`
                      : v.startsWith('data:audio/')
                        ? html`<audio controls src=${v}></audio>`
                        : v.startsWith('data:')
                          ? v.split(';')[0].slice(5, 60)
                          : many
                            ? v.slice(0, 45)
                            : nothing
                }
                ${many && i > 0 ? html`<button type="button" aria-label="Move input ${i + 1} earlier" @click=${() => move(i, i - 1)}>↑</button>` : nothing}
                ${many && i < items.length - 1 ? html`<button type="button" aria-label="Move input ${i + 1} later" @click=${() => move(i, i + 1)}>↓</button>` : nothing}
                ${many ? html`<button type="button" aria-label="Remove input ${i + 1}" @click=${() => set(items.filter((_, j) => j !== i))}>×</button>` : nothing}
              </div>`,
          )}
        </div>
        <span role="alert">${message}</span>`,
      host,
    )
  }
  function refresh() {
    // Restoring or undoing a draft replaces the field without an input event.
    // A previous file read must never overwrite the restored value.
    seq++
    host.removeAttribute('aria-busy')
    message = ''
    draw()
  }
  el.addEventListener('input', refresh)
  draw()
  return refresh
}
export function validateUpload(form, input) {
  if (form.querySelector('.attachment[aria-busy]')) throw Error('Wait for the file to finish loading.')
  if (new Blob([JSON.stringify(input)]).size > 15 * 1024 * 1024) throw Error(warning)
}
export function resultActions(url, kind) {
  const actions = document.createElement('div')
  actions.className = 'attachment-bar'
  const local = /^(?:blob|data):/.test(url)
  let message = '', busy = false
  async function perform(action) {
    if (busy) return
    busy = true
    message = 'Opening result…'
    draw()
    try {
      const file = local
        ? await (await fetch(url)).blob()
        : await readResult(url, AbortSignal.timeout(60000))
      if (!file.size) throw Error('The result is empty.')
      if (action === 'download') {
        const extension = kind === 'mesh' ? 'glb' : file.type.split(';')[0].split('/')[1]?.replace(/[^a-z0-9]/gi, '')
        download(file, 'result.' + (extension || 'bin'))
        message = 'Check your downloads for the result.'
      } else {
        const id = await saveAsset(await read(file), 'Model result', 'Generated')
        if (action === 'edit' && actions.isConnected && !actions.closest('[hidden]')) location.hash = 'editor/' + id
        message = 'Saved to Assets'
      }
    } catch (e) {
      message = e.message + (action === 'download'
        ? local ? ' Reopen the result and try again.' : ' Try opening the result directly.'
        : ' Download the original and check browser storage.')
    } finally {
      busy = false
      draw()
    }
  }
  function draw() {
    render(
      html`${url.startsWith('blob:') ? nothing : copy(url, local ? 'Copy data URL' : 'Copy URL')}
        <button type="button" ?disabled=${busy} @click=${() => perform('download')}>Download</button>
        ${kind === 'img' ? html`<button type="button" ?disabled=${busy} @click=${() => perform('save')}>Save to Assets</button>
          <button type="button" ?disabled=${busy} @click=${() => perform('edit')}>Edit</button>` : nothing}
        <span role="status">${message}</span>`,
      actions,
    )
  }
  draw()
  return actions
}
