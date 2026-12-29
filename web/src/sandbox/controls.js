import { html, render, nothing } from 'lit-html'
import { compatibleFields, fieldSpec, parseField } from '../models/schema.js'
import { cropSettings, photoTask, showCrops } from './photos.js'

// A shared prompt and reference set can never be replaced with a hidden per-model URL.
export const promptKeys = ['prompt', 'edit_prompt', 'instruction', 'text', 'description']
const shared = new Set([...promptKeys, 'seed', 'width', 'height', 'image_size', 'aspect_ratio', 'image', 'images'])
export function editableFields(schema) {
  return Object.entries(schema.properties || {}).filter(([key, value]) => {
    const spec = fieldSpec(value)
    return (
      /^[a-z][a-z0-9_]{0,79}$/i.test(key) &&
      !shared.has(key) &&
      !/(^|_)(url|urls|path|token|api_key|secret|password|webhook|credentials?|callback|authorization|base64|file|files|image|images|constructor|prototype)($|_)/i.test(
        key,
      ) &&
      !spec.readOnly &&
      !['uri', 'url', 'binary', 'password', 'byte'].includes(spec.format) &&
      ['number', 'string', 'integer', 'boolean'].includes(spec.type)
    )
  })
}
export function modelOptions(schema, values = {}) {
  const allowed = new Set(editableFields(schema).map(([key]) => key))
  const checked = compatibleFields(schema, values)
  for (const key of Object.keys(values)) {
    if (!allowed.has(key) || !Object.hasOwn(checked, key))
      throw Error('Review the setting for ' + key.replaceAll('_', ' ') + '.')
  }
  return checked
}
const keyLabel = (key) => key.replaceAll('_', ' ').replace(/^./, (ch) => ch.toUpperCase())
export async function settings(root, { items, schema, mode, photo, size, values, apply }) {
  const dialog = document.createElement('dialog')
  dialog.className = 'sb-config'
  dialog.setAttribute('aria-label', 'Model settings')
  dialog.onclose = () => dialog.remove()
  dialog.textContent = 'Loading model controls…'
  root.append(dialog)
  dialog.showModal()
  const specs = await Promise.all(
    items.map(async (item) => {
      const local = item.provider === 'comfyui' && mode === 'image-to-image'
      try {
        const config = item.provider === 'imagineart' ? item.schema :
          item.provider === 'fal'
            ? (await schema.load(item.id)).input
            : mode === photoTask
              ? cropSettings
              : local
                ? { properties: { strength: { type: 'number', minimum: 0.05, maximum: 1, default: 0.65 } } }
                : { properties: {} }
        return { item, config, fields: editableFields(config) }
      } catch {
        return { item, error: 'Settings unavailable. Reconnect and try again.' }
      }
    }),
  )
  if (!dialog.isConnected || !dialog.open) return
  dialog.replaceChildren()
  const input = (key, field, id, required) => {
    const spec = fieldSpec(field)
    const current = values[id]?.[key]
    const options = spec.enum || (spec.type === 'boolean' ? [true, false] : undefined)
    const numeric = ['number', 'integer'].includes(spec.type)
    const hint = spec.default == null ? 'Default' : String(spec.default)
    return html`<label
      >${spec.title || keyLabel(key)}${required ? ' *' : ''}
      ${
        options
          ? html`<select data-key=${key}>
              <option value="">Default</option>
              ${options.map((v) => html`<option ?selected=${current === v} value=${String(v)}>${String(v)}</option>`)}
            </select>`
          : html`<input
              data-key=${key}
              placeholder=${hint}
              type=${numeric ? 'number' : 'text'}
              min=${spec.minimum ?? nothing}
              max=${spec.maximum ?? nothing}
              step=${spec.type === 'integer' ? '1' : 'any'}
              maxlength=${Math.min(spec.maxLength || 2000, 2000)}
              .value=${current == null ? '' : String(current)}
            />`
      }
    </label>`
  }
  const save = (e) => {
    e.preventDefault()
    try {
      const entries = specs.map(({ item, fields, config, error }, index) => {
        if (error) return [item.id, values[item.id] || {}]
        const block = dialog.querySelectorAll('fieldset')[index]
        const opts = {}
        for (const [i, node] of [...block.querySelectorAll('[data-key]')].entries()) {
          if (node.value !== '') opts[node.dataset.key] = parseField(fields[i][1], node.value)
        }
        return [item.id, modelOptions(config, opts)]
      })
      apply({ ...values, ...Object.fromEntries(entries) })
      dialog.close()
    } catch (e) {
      dialog.querySelector('[role=alert]').textContent = e.message
    }
  }
  render(
    html`<form @submit=${save}>
      <h2>${mode === photoTask ? 'Crop settings' : 'Model settings'}</h2>
      <p>${mode === photoTask
        ? photo
          ? 'Drag each frame to position the crop. Raise the zoom to crop closer.'
          : 'Add one picture to preview each crop. Leave the boxes empty for a centered crop.'
        : 'The prompt, shape and seed are shared. Leave a setting blank to use the provider default.'}</p>
      ${specs.map(
        ({ item, config, fields, error }) =>
          html`<fieldset>
            <legend>${item.title || item.id}</legend>
            ${photo ? html`<div class="sb-crop"></div>` : nothing}
            ${error || (fields.length ? fields.map(([key, s]) => input(key, s, item.id, config.required?.includes(key))) : 'Uses the shared settings.')}
          </fieldset>`,
      )}
      <p role="alert"></p>
      <div>
        <button type="button" @click=${() => dialog.close()}>Cancel</button
        ><button
          type="button"
          @click=${() => {
            apply({})
            dialog.close()
          }}
        >
          Reset all</button
        ><button class="primary">Apply settings</button>
      </div>
    </form>`,
    dialog,
  )
  if (photo) {
    const preview = new AbortController()
    dialog.addEventListener('close', () => preview.abort(), { once: true })
    try {
      await showCrops(dialog, items, photo, size, preview.signal)
    } catch {
      if (dialog.open) dialog.querySelector('[role=alert]').textContent =
        'Could not load the crop previews. You can still adjust the positions below.'
    }
  }
}
