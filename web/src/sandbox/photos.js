import { presets } from '../workflows/graph.js'
import { grade } from '../workflows/grade.js'

export const photoTask = 'image-to-crop'
export const looks = presets.filter.map((title) => ({
  category: photoTask, provider: 'browser', title, id: 'look:' + title,
}))
const offset = { type: 'integer', minimum: 0, maximum: 100, default: 50 }
export const cropSettings = {
  properties: {
    x: { ...offset, title: 'Horizontal position (%)' },
    y: { ...offset, title: 'Vertical position (%)' },
    zoom: { type: 'integer', title: 'Zoom (%)', minimum: 100, maximum: 400, default: 100 },
  },
}

// Use the same Cropper.js adapter as Resize Image. Preview on a small copy,
// leaving the original untouched for the final render and gallery archive.
export async function showCrops(dialog, items, source, [width, height], signal) {
  const [{ framing }] = await Promise.all([import('../tools/framing.js'), import('../tools/photo-page.css')])
  if (signal.aborted) return
  const image = new Image()
  image.src = source
  await image.decode()
  if (signal.aborted) return
  const scale = Math.min(1, 768 / Math.max(image.naturalWidth, image.naturalHeight))
  const small = document.createElement('canvas')
  small.width = Math.max(1, Math.round(image.naturalWidth * scale))
  small.height = Math.max(1, Math.round(image.naturalHeight * scale))
  small.getContext('2d').drawImage(image, 0, 0, small.width, small.height)
  const graded = document.createElement('canvas')
  graded.width = small.width
  graded.height = small.height
  for (const [i, block] of dialog.querySelectorAll('fieldset').entries()) {
    if (signal.aborted) return
    const fields = { width: { valueAsNumber: width }, height: { valueAsNumber: height } }
    for (const input of block.querySelectorAll('[data-key]')) {
      const key = input.dataset.key
      fields[key] = {
        get valueAsNumber() {
          return input.value && input.validity.valid ? input.valueAsNumber : cropSettings.properties[key].default
        },
        get value() { return input.value },
        set value(n) { input.value = String(Math.round(n)) },
        dispatchEvent: (event) => input.dispatchEvent(event),
      }
    }
    const frame = framing(block.querySelector('.sb-crop'), fields, signal)
    const preview = grade(graded, small, items[i].title)
    await frame.show(preview)
    block.addEventListener('input', () => frame.show(preview), { signal })
  }
}

// Apply exactly the same crop and color tools as the image and workflow editors.
export async function editPhoto({ src, style, width, height, x = 50, y = 50, zoom = 100 }, stopped) {
  const { transform } = await import('../tools/image.js')
  if (stopped()) throw Error('Stopped before editing.')
  const image = new Image()
  image.src = await transform(src, 'resize-image', { width, height, x, y, zoom })
  await image.decode()
  if (stopped()) throw Error('Stopped before applying the color treatment.')
  const output = document.createElement('canvas')
  output.width = width
  output.height = height
  return grade(output, image, style)
}
