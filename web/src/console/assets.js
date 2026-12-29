import { html, nothing } from 'lit-html'
import { keyed } from 'lit-html/directives/keyed.js'
import { liveQuery } from 'dexie'
import { db, list, when } from './store.js'
import { fileData } from './file-data.js'
import { collectionLinks } from './collection-links.js'
import { archive } from './image-archive.js'
import { folderName, assetName, browse, byDay, parents, activeAssets, trashedAssets } from './asset-model.js'
import './assets.css'

export async function assets({ paint, handle, id, prefill, runner, signal, note, root }) {
  let all = [],
    loaded = false,
    unavailable = false,
    focus,
    request,
    link,
    minutes = 15,
    shareLoading = false,
    selecting = false,
    selected = new Set(),
    drawerId = id,
    expiry,
    query = 0
  const options = { folder: '', sort: 'newest', tags: '', text: '', source: '', every: false, trash: false }
  const links = collectionLinks({ runner, signal, handle, note }, show)
  const refreshLinks = () => links.refresh().catch(() => note('Reconnect to check active collection links.'))
  window.addEventListener('focus', refreshLinks, { signal })
  document.querySelector('body > dialog')?.addEventListener('close', refreshLinks, { signal })
  if (runner.status) refreshLinks()
  const filename = (a) => assetName(a)
  const label = (a) =>
    html`<img
        src=${a.data}
        alt=${a.name}
        loading="lazy"
        @load=${(e) => {
          const img = e.currentTarget
          img.style.imageRendering = img.naturalWidth < 64 ? 'pixelated' : 'auto'
        }}
      /><strong>${a.name}</strong><small>${a.folder} · ${when(a.at)}</small>`
  const choose = (entry) => {
    if (signal.aborted || unavailable) return
    drawerId = entry?.id
    history.replaceState(null, '', drawerId ? '#assets/' + drawerId : '#assets')
    display()
  }
  function preview(data) {
    clearTimeout(expiry)
    link = data?.expires > Date.now() ? data : null
    if (link)
      expiry = setTimeout(
        () => {
          link = null
          show()
        },
        Math.max(0, link.expires - Date.now()),
      )
  }
  async function display() {
    const previous = focus?.id
    focus = all.find((row) => row.id === drawerId && !row.deletedAt)
    if (previous !== focus?.id) {
      const current = ++query
      request = null
      preview(null)
      shareLoading = false
      if (focus) {
        const row = focus
        if (row.request && row.origin !== 'local') {
          try {
            const record = await db.runs.get(row.request)
            if (current === query) request = record
          } catch {
            if (current === query) note('The picture is available, but its request could not be read. Check browser storage and reopen the picture.')
          }
        }
        if (signal.aborted || current !== query) return
        if (runner.status)
          runner
            .assetLinks({ action: 'check', id: row.id })
            .then((value) => {
              if (!signal.aborted && current === query && !shareLoading) {
                preview(value)
                show()
              }
            })
            .catch(() => {
              if (!signal.aborted && current === query)
                note('Could not check this preview link. Reconnect the local app and reopen the picture.')
            })
      }
    }
    if (!signal.aborted) {
      show()
      if (previous !== focus?.id) root.querySelector('.oa-detail')?.scrollTo(0, 0)
    }
  }
  const sub = liveQuery(() => list('assets')).subscribe({
    next: (rows) => {
      loaded = true
      all = rows
      const visible = rows.filter((a) => (options.trash ? a.deletedAt : !a.deletedAt))
      const valid = new Set(visible.map((a) => a.id))
      selected = new Set([...selected].filter((key) => valid.has(key)))
      if (options.folder && !visible.some((a) => a.folder === options.folder)) options.folder = ''
      display()
    },
    error() {
      unavailable = true
      query++
      clearTimeout(expiry)
      paint(html`<h1>Assets</h1>
        <p role="alert">Could not read your pictures. Allow storage for this site and reload.</p>
        <button @click=${() => location.reload()}>Reload</button>`)
    },
  })
  signal.addEventListener(
    'abort',
    () => {
      sub.unsubscribe()
      clearTimeout(expiry)
    },
    { once: true },
  )
  async function share(action) {
    if (!runner.status) {
      runner.open()
      return
    }
    if (shareLoading) return
    const item = focus
    const current = ++query
    shareLoading = true
    show()
    try {
      const result = await runner.assetLinks({
        action,
        id: item.id,
        ...(action === 'share' ? { image: item.data, minutes } : {}),
      })
      if (action === 'share') {
        try {
          const saved = await db.assets.update(item.id, { previewUntil: result.expires })
          if (!saved) throw Error('This picture was removed in another tab.')
        } catch {
          try {
            await runner.assetLinks({ action: 'revoke', id: item.id })
          } catch {
            throw Error('Could not save or revoke the link. Reconnect and check active links before deleting this picture.')
          }
          throw Error('The preview link was revoked because this picture could not be updated. Check browser storage.')
        }
      } else await db.assets.update(item.id, { previewUntil: 0 })
      if (!signal.aborted && current === query) preview(result)
    } finally {
      if (current === query) shareLoading = false
      show()
    }
  }
  async function remove() {
    const item = focus
    if (
      !confirm(
        'Move this picture to Trash and revoke its preview and collection links on the connected computer? You can restore it from Trash.',
      )
    )
      return
    if (runner.status) {
      await runner.assetLinks({ action: 'remove', id: item.id })
      await refreshLinks()
    } else if (link || item.sharedUntil > Date.now() || item.previewUntil > Date.now())
      throw Error('Reconnect to revoke active links or wait for them to expire.')
    const saved = await db.assets.update(item.id, {
      deletedAt: Date.now(),
      previewUntil: 0,
      sharedUntil: 0,
    })
    if (!saved) throw Error('This picture was removed in another tab.')
    if (drawerId === item.id) choose(null)
  }
  function toggleTrash() {
    options.trash = !options.trash
    options.folder = ''
    selected.clear()
    selecting = false
    choose(null)
    show()
  }
  async function restoreSelected() {
    const ids = [...selected]
    if (!ids.length) return
    await db.transaction('rw', db.assets, async () => {
      const found = await db.assets.bulkGet(ids)
      if (found.some((x) => !x || !x.deletedAt)) throw Error('A picture has changed or been restored. Select it again.')
      await db.assets.bulkPut(found.map(({ deletedAt, ...asset }) => asset))
    })
    selected.clear()
    selecting = false
    note('Restored ' + ids.length + (ids.length === 1 ? ' picture.' : ' pictures.'))
    show()
  }
  async function purgeSelected() {
    const ids = [...selected]
    if (!ids.length) return
    if (!confirm('Delete ' + ids.length + (ids.length === 1 ? ' picture' : ' pictures') + ' permanently? This cannot be undone.'))
      return
    await db.transaction('rw', db.assets, async () => {
      const found = await db.assets.bulkGet(ids)
      if (found.some((x) => !x || !x.deletedAt)) throw Error('A picture has changed or been restored. Select it again.')
      await db.assets.bulkDelete(ids)
    })
    selected.clear()
    selecting = false
    note('Deleted ' + ids.length + (ids.length === 1 ? ' picture' : ' pictures') + ' permanently.')
    show()
  }
  async function move(event) {
    const target = folderName(new FormData(event.target).get('destination'), all)
    const ids = [...selected]
    await db.transaction('rw', db.assets, async () => {
      const found = await db.assets.bulkGet(ids)
      if (found.some((x) => !x)) throw Error('A picture has moved or been removed. Select it again.')
      await db.assets.bulkPut(found.map((a) => ({ ...a, folder: target })))
    })
    selected.clear()
    selecting = false
    options.folder = target
    note('Moved ' + ids.length + ' to ' + target)
    show()
  }
  async function upload(e) {
    const field = e.target,
      files = [...field.files]
    field.value = ''
    if (!files.length) return
    if (files.reduce((n, f) => n + f.size, 0) > 64 * 1024 * 1024)
      throw Error('Choose up to 64 MiB of pictures at a time.')
    const items = []
    for (const f of files)
      items.push({
        id: crypto.randomUUID(),
        at: Date.now(),
        name: f.name,
        data: await fileData(f),
        folder: options.folder || 'Uploads',
        origin: 'upload',
        tags: '',
      })
    await db.transaction('rw', db.assets, () => db.assets.bulkAdd(items))
    Object.assign(options, { text: '', tags: '', source: '' })
    note('Added ' + items.length + ' to ' + items[0].folder)
  }
  const change = (key) => (e) => {
    options[key] = e.target.value
    show()
  }
  function related(key) {
    const row = activeAssets(all).find((a) => a.id === key)
    return row
      ? html`<button type="button" @click=${() => choose(row)}>${row.name}</button>`
      : html`<small>Original removed</small>`
  }
  function detail(item) {
    const source = parents(item),
      edits = activeAssets(all).filter((a) => parents(a).includes(item.id))
    const reusable =
      request?.state === 'completed' &&
      request.input?.prompt &&
      ['browser', 'comfyui', 'replicate', 'imagineart', 'fal'].includes(request.provider)
    return html`<div class="oc-detail oa-detail" data-asset=${item.id}>
      <div class="oc-title">
        <h3>Asset details</h3>
        <button @click=${() => choose(null)}>Close</button>
      </div>
      ${label(item)}
      <form
        class="oc-form"
        @submit=${handle(async (e) => {
          const data = Object.fromEntries(new FormData(e.target))
          if (!data.name.trim()) throw Error('Enter a picture name.')
          const folder = folderName(data.folder, all)
          const saved = await db.assets.update(item.id, {
            name: data.name.trim(),
            tags: data.tags.trim(),
            folder,
          })
          if (!saved) throw Error('This picture was removed in another tab.')
          options.folder = ''
          note('Changes saved.')
        })}
      >
        ${['name', 'folder', 'tags'].map((field) => html`<label>${field}<input type="text" name=${field} .value=${item[field] || ''} ?required=${field !== 'tags'} maxlength=${field === 'folder' ? 80 : 140} list=${field === 'folder' ? 'oa-folders' : nothing} /></label>`)}
        <button>Save changes</button>
      </form>
      <div class="oc-actions">
        <a href=${item.data} download=${filename(item)}>Download</a>
        <a href=${'#editor/' + item.id}>Edit</a>
        ${item.world?.version === 1 ? html`<a href=${'#worlds/' + item.id}>Reopen panorama</a>` : nothing}
        ${item.layers ? html`<small>Editable layers saved</small>` : nothing}
        <button @click=${() => prefill({ provider: 'comfyui', image: item.data, prompt: item.name })}>
          Use as reference
        </button>
        <button ?disabled=${shareLoading} @click=${handle(remove)}>Move to Trash</button>
      </div>
      <section>
        <h4>Source and edits</h4>
        ${item.workflow ? html`<p>Workflow · ${item.workflow}</p>` : nothing}
        ${request ? html`<a href=${'#requests/' + request.id}>View request · ${request.endpoint}</a>`
          : item.request && (item.origin === 'local' || item.folder === 'Local queue')
            ? html`<a href=${'#local/' + item.request}>View local job →</a>` : nothing}
        ${reusable ? html`<button @click=${() => prefill({ ...request.input, ...(request.provider === 'browser' ? item.landscape : {}), provider: request.endpoint === 'mini-pixel-art/l-p1' ? 'sprite' : request.provider })}>${request.input.usedReference ? 'Reuse prompt and settings' : 'Reuse settings'}</button>` : nothing}
        ${request?.input?.usedReference ? html`<p>Add the original reference again in Playground.</p>` : nothing}
        ${
          source.length
            ? html`<p>Originals</p>
                ${source.map(related)}`
            : !request && !item.workflow
              ? html`<small>Saved on this device.</small>`
              : nothing
        }
        ${
          edits.length
            ? html`<p>Derived images</p>
                ${edits.map((r) => related(r.id))}`
            : nothing
        }
      </section>
      <section>
        <h4>Share a preview</h4>
        <p>
          Anyone using this computer with the link can see this image until it expires or the app stops.
          Downloaded copies stay with the viewer.
        </p>
        ${
          link
            ? html` <a href=${link.url} target="_blank" rel="noreferrer">Open preview</a>
                <small>Expires ${when(link.expires)}</small>
                <button
                  @click=${handle(async () => {
                    await navigator.clipboard.writeText(link.url)
                    note('Local preview link copied.')
                  })}
                >
                  Copy link
                </button>
                <button ?disabled=${shareLoading} @click=${handle(() => share('revoke'))}>
                  Revoke link
                </button>`
            : html`<select
                  aria-label="Preview duration"
                  @change=${(e) => {
                    minutes = Number(e.target.value)
                  }}
                >
                  ${[5, 15, 60].map((n) => html`<option value=${n} ?selected=${minutes === n}>${n} minutes</option>`)}
                </select>
                <button ?disabled=${shareLoading} @click=${handle(() => share('share'))}>
                  ${runner.status ? 'Create local link' : 'Connect for a local link'}
                </button>`
        }
      </section>
    </div>`
  }
  function show() {
    if (signal.aborted || !loaded || unavailable) return
    const active = activeAssets(all)
    const trashed = trashedAssets(all)
    const pool = options.trash ? trashed : active
    const filtered = browse(pool, options)
    const chosen = pool.filter((a) => selected.has(a.id))
    const folders = [...new Set(pool.map((a) => a.folder))].sort()
    const activeFolders = [...new Set(active.map((a) => a.folder))].sort()
    paint(
      html`<div class="oa-library">
        <div class="oc-title">
          <h1>${options.trash ? 'Trash' : 'Assets'}</h1>
          <button @click=${toggleTrash}>${options.trash ? 'Back to Assets' : 'Trash (' + trashed.length + ')'}</button>
          <button
            @click=${() => {
              selecting = !selecting
              selected.clear()
              show()
            }}
          >
            ${selecting ? 'Done selecting' : 'Select'}
          </button>
          ${options.trash
            ? nothing
            : html`<button ?disabled=${!(selecting ? chosen : filtered).length}
                @click=${handle(() => archive(selecting ? chosen : filtered))}>Download ZIP</button>
              <a href="#training">Build dataset →</a>
              <label class="oa-upload"
                >Upload pictures<input
                  aria-label="Upload assets"
                  type="file"
                  multiple
                  accept="image/png,image/jpeg,image/webp"
                  @change=${handle(upload)}
              /></label>`}
        </div>
        ${options.trash
          ? html`<p>Pictures in Trash are hidden from Assets. Restore them or delete them permanently.</p>`
          : html`<p>Pictures are saved on this device. Export them before clearing browser data.</p>`}
        ${drawerId && !focus ? html`<p role="status">That picture is unavailable on this device.
          <button @click=${() => choose(null)}>Dismiss</button></p>` : nothing}
        <datalist id="oa-folders">${activeFolders.map((name) => html`<option value=${name}></option>`)}</datalist>
        <div class="oc-actions">
          <input
            type="search"
            aria-label="Search assets"
            placeholder="Search name or tags"
            .value=${options.text}
            @input=${change('text')}
          />
          <select aria-label="Folder" @change=${change('folder')}>
            <option value="" ?selected=${!options.folder}>All folders</option>
            ${folders.map((f) => html`<option ?selected=${options.folder === f}>${f}</option>`)}
          </select>
          <select aria-label="Sort assets" @change=${change('sort')}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="name">Name</option>
          </select>
          <details>
            <summary>Filters</summary>
            <div class="oc-actions">
              <input
                aria-label="Filter by tags"
                placeholder="Tags, separated by commas"
                .value=${options.tags}
                @input=${change('tags')}
              />
              <label
                ><input
                  type="checkbox"
                  .checked=${options.every}
                  @change=${(e) => {
                    options.every = e.target.checked
                    show()
                  }}
                />
                Match all tags</label
              >
              <select aria-label="Source" @change=${change('source')} .value=${options.source}>
                <option value="">All sources</option>
                <option value="uploads">Uploads</option>
                <option value="generated">Generated</option>
                <option value="edited">Edits</option>
                <option value="workflow">Workflows</option>
              </select>
            </div>
          </details>
        </div>
        ${
          selecting
            ? options.trash
              ? html`<div class="oc-actions oa-move">
                  <b>${chosen.length} selected</b>
                  <button
                    type="button"
                    @click=${() => {
                      selected = new Set(filtered.map((a) => a.id))
                      show()
                    }}
                  >
                    Select visible
                  </button>
                  <button type="button" ?disabled=${!chosen.length} @click=${handle(restoreSelected)}>Restore</button>
                  <button type="button" ?disabled=${!chosen.length} @click=${handle(purgeSelected)}>Delete permanently</button>
                </div>`
              : html`<form class="oc-actions oa-move" @submit=${handle(move)}>
                  <b>${chosen.length} selected</b>
                  <button
                    type="button"
                    @click=${() => {
                      selected = new Set(filtered.map((a) => a.id))
                      show()
                    }}
                  >
                    Select visible
                  </button>
                  <input
                    placeholder="Folder name"
                    name="destination"
                    aria-label="Move to folder"
                    list="oa-folders"
                    required
                    maxlength="80"
                  />
                  <button ?disabled=${!chosen.length}>Move</button>
                </form>`
            : nothing
        }
        ${options.trash ? nothing : links.controls(selecting, chosen, active)}
        ${
          filtered.length
            ? [...byDay(filtered, options.sort)].map(
                ([day, items]) =>
                  html`<h3>${day} <small>${items.length}</small></h3>
                    <div class="oc-grid">
                      ${items.map(
                        (a) =>
                          html`<button
                            ?data-selected=${selected.has(a.id)}
                            aria-pressed=${selecting ? String(selected.has(a.id)) : nothing}
                            @click=${() => {
                              if (!selecting) return choose(a)
                              if (selected.has(a.id)) selected.delete(a.id)
                              else selected.add(a.id)
                              show()
                            }}
                          >
                            ${label(a)}
                          </button>`,
                      )}
                    </div>`,
              )
            : html`<p class="oc-empty">
                ${options.trash
                  ? trashed.length
                    ? 'No matches. Try another folder or filter.'
                    : 'Trash is empty.'
                  : active.length
                    ? 'No matches. Try another folder or filter.'
                    : 'No images here yet. Upload a picture or run a model in the Playground.'}
              </p>`
        }
        ${focus ? keyed(focus.id, detail(focus)) : nothing}
      </div>`,
    )
  }
}
