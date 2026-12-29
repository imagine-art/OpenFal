import { fieldSpec, validateInput } from './schema.js'

// Only pass data constraints into JSON Editor. Remote schema extensions must
// never select editor plugins, inject templates or request external references.
export function controlSchema(raw, name, depth = 0) {
  if (depth > 16 || raw?.$ref) throw Error('Use JSON for recursive values.')
  const spec = fieldSpec(raw)
  const choices = spec.anyOf || spec.oneOf
  const safe = { title: String(spec.title || name).replace(/[<>{}]/g, '').replaceAll('_', ' ') }
  if (choices?.length) {
    safe.oneOf = choices.map((part) => controlSchema(part, part.type || 'Choice', depth + 1))
    return safe
  }
  if (['array', 'object', 'number', 'integer', 'string', 'boolean', 'null'].includes(spec.type))
    safe.type = spec.type
  for (const k of ['minimum', 'maximum', 'multipleOf', 'minLength', 'maxLength', 'minItems', 'maxItems', 'uniqueItems', 'required', 'enum', 'default'])
    if (Object.hasOwn(spec, k)) safe[k] = spec[k]
  if (spec.format === 'color') safe.format = 'color'
  if (spec.items) safe.items = controlSchema(spec.items, 'Item', depth + 1)
  if (spec.properties) {
    safe.properties = Object.fromEntries(Object.entries(spec.properties).map(([k, v]) => {
      if (!/^[\w-]+$/.test(k) || ['constructor', 'prototype', '__proto__'].includes(k))
        throw Error('Use JSON for fields with special names.')
      return [k, controlSchema(v, k, depth + 1)]
    }))
  }
  if (spec.additionalProperties === false) safe.additionalProperties = false
  return safe
}

export const mediaType = (key, spec) => {
  const item = spec.type === 'array' ? spec.items : spec
  if (!item || item.enum || item.type !== 'string') return
  const type = item.contentMediaType || item['x-fal-type'] || item.format || ''
  const hint = (key + ' ' + type).toLowerCase()
  if (!/(^|_)urls?$|^(images?|videos?|audios?|masks?|files?|references?)$/i.test(key)
    && !/^(?:image|video|audio|binary|file)(?:\b|_)/i.test(type)) return
  if (/video|movie/.test(hint)) return 'video'
  if (/audio|speech|sound/.test(hint)) return 'audio'
  if (/image|photo|frame|mask|portrait/.test(hint)) return 'image'
  return 'file'
}

export function addControl(field, label) {
  const { el, k, spec } = field
  const name = label.firstChild.textContent.replace(/ \*$/, '')
  const update = (value) => {
    el.value = value
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }
  if (spec.enum) return
  if (['integer', 'number'].includes(spec.type) && Number.isFinite(spec.minimum) &&
      Number.isFinite(spec.maximum) && spec.maximum > spec.minimum && spec.maximum - spec.minimum <= 10000) {
    const slider = document.createElement('input')
    slider.type = 'range'
    slider.setAttribute('aria-label', 'Adjust ' + name)
    slider.min = spec.minimum
    slider.max = spec.maximum
    slider.step = spec.multipleOf || (spec.type === 'integer' ? 1 : 'any')
    slider.oninput = () => update(slider.value)
    label.append(slider)
    const sync = () => {
      slider.value = el.value || (spec.default ?? spec.minimum)
      slider.title = el.value || 'Move to set ' + name
    }
    el.addEventListener('input', sync)
    sync()
    return sync
  }
  if (spec.type === 'string' && (spec.format === 'color' || /(^|_)hex_color$/.test(k))) {
    const color = document.createElement('input')
    color.type = 'color'
    color.setAttribute('aria-label', 'Pick ' + name)
    color.oninput = () => update(color.value)
    label.append(color)
    const sync = () => { if (/^#[0-9a-f]{6}$/i.test(el.value)) color.value = el.value }
    el.addEventListener('input', sync)
    sync()
    return sync
  }
  if (!['array', 'object', 'json'].includes(spec.type)) return
  const edit = document.createElement('button')
  edit.type = 'button'
  edit.className = 'nested-edit'
  edit.textContent = 'Edit ' + name
  label.after(edit)
  edit.onclick = async () => {
    const dialog = document.createElement('dialog')
    dialog.className = 'nested-fields'
    dialog.setAttribute('aria-label', name)
    dialog.innerHTML = '<div></div><p role="alert"></p><footer><button type="button">Cancel</button><button type="button" class="black" disabled>Apply</button></footer>'
    const box = dialog.firstChild
    const [close, apply] = dialog.querySelectorAll('button')
    const error = dialog.querySelector('p')
    const controller = new AbortController()
    let editor
    dialog.onclose = () => {
      controller.abort()
      editor?.destroy()
      dialog.remove()
    }
    close.onclick = () => dialog.close()
    window.addEventListener('hashchange', () => dialog.close(), { signal: controller.signal })
    document.body.append(dialog)
    dialog.showModal()
    box.textContent = 'Opening fields…'
    try {
      const module = await import('@json-editor/json-editor')
      if (!dialog.open) return
      const Editor = module.JSONEditor || module.default.JSONEditor
      const schema = controlSchema(spec, name)
      const options = {
        ajax: false, schema, show_opt_in: true, disable_edit_json: true, disable_collapse: true,
        disable_properties: true, prompt_before_delete: false, show_errors: 'never',
      }
      if (el.value) options.startval = JSON.parse(el.value)
      box.textContent = ''
      editor = new Editor(box, options)
      await editor.promise
      if (!dialog.open) return editor.destroy()
      const refresh = () => {
        for (const node of box.querySelectorAll('[data-schemapath][data-schematype="string"]')) {
          const path = node.dataset.schemapath
          const child = editor.getEditor(path)
          if (!child || !mediaType(path.split('.').at(-1), child.schema) || node.querySelector('input[type=file]')) continue
          const file = document.createElement('input')
          file.type = 'file'
          file.setAttribute('aria-label', 'Upload ' + path)
          file.onchange = () => {
            const blob = file.files[0]
            if (!blob) return
            file.value = ''
            if (!blob.size || blob.size > 10 * 1024 * 1024) {
              error.textContent = 'Use a non-empty file up to 10 MiB.'
              return
            }
            // Keep the target row in place while the file is read. Cancel stays available.
            box.inert = apply.disabled = true
            error.textContent = 'Opening file…'
            const reader = new FileReader()
            reader.onerror = () => { error.textContent = 'Cannot read the file. Try another.' }
            reader.onload = () => {
              if (!dialog.open) return
              try {
                if (child !== editor.getEditor(path)) throw Error('The field changed. Select the file again.')
                child.activate?.()
                child.setValue(reader.result)
                child.onChange(true)
                error.textContent = ''
              } catch (e) {
                error.textContent = e.message
              }
            }
            const abort = () => reader.abort()
            controller.signal.addEventListener('abort', abort, { once: true })
            reader.onloadend = () => {
              controller.signal.removeEventListener('abort', abort)
              box.inert = apply.disabled = false
            }
            reader.readAsDataURL(blob)
          }
          node.append(file)
        }
      }
      editor.on('change', refresh)
      refresh()
      apply.disabled = false
      apply.onclick = () => {
        try {
          const value = editor.getValue()
          validateInput({ properties: { [k]: field.raw }, required: [k] }, { [k]: value })
          update(JSON.stringify(value))
          dialog.close()
        } catch (e) {
          error.textContent = e.message
        }
      }
    } catch (e) {
      error.textContent = 'Check the JSON for ' + name + '. ' + e.message
      box.replaceChildren()
    }
  }
}
