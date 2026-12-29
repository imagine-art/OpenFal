import { Validator } from '@cfworker/json-schema'

// Only form fields belong in a draft. Never restore keys, confirmation flags,
// request identifiers or a remotely hosted reference from a project file.
const validator = new Validator({
  type: 'object',
  additionalProperties: false,
  required: ['provider', 'prompt', 'seed', 'ratio', 'quality', 'strength', 'model', 'image'],
  properties: {
    provider: { type: 'string' },
    prompt: { type: 'string', maxLength: 1800 },
    seed: { type: 'string', pattern: '^[0-9]*$' },
    ratio: { enum: ['square', 'wide', 'tall'] },
    quality: { enum: ['draft', 'full'] },
    strength: { type: 'string', pattern: '^(0[.][0-9]{1,2}|1)$' },
    model: { type: 'string', maxLength: 1024 },
    image: { type: 'string' },
    photo: { type: 'string' },
    opacity: { type: 'integer', minimum: 0, maximum: 100 },
  },
})

export function checkDraft(data, provider, connected, models) {
  if (!validator.validate(data).valid || +data.seed > 2147483647 ||
      +data.strength < 0.05 || !Number.isInteger(+data.strength * 20))
    throw Error('Choose a JSON file exported from Playground.')
  if (data.provider !== provider) throw Error('Open the same model or service that saved these inputs.')
  if (data.model && (provider !== 'comfyui' || !models.includes(data.model)))
    throw Error('Reconnect the original local model before reopening these inputs.')
  if (provider !== 'browser' && ('photo' in data || 'opacity' in data))
    throw Error('Open Landscape Studio to restore a postcard photo.')
  for (const image of [data.image, data.photo]) {
    if (!image) continue
    const length = image.length - image.indexOf(',') - 1
    const padding = image.endsWith('==') ? 2 : image.endsWith('=') ? 1 : 0
    if (length % 4 || length / 4 * 3 - padding > 8 * 1024 * 1024 ||
        !/^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/]+={0,2}$/.test(image))
      throw Error('The reference needs to be a PNG, JPEG or WebP up to 8 MB.')
  }
  if (data.image && provider !== 'comfyui' && !connected)
    throw Error('Connect this provider in Choose model to restore the reference image.')
  return data
}

// Images can be several megabytes. Compare references without making a JSON
// copy of the image on every keystroke.
export const sameDraft = (before, after) =>
  Object.keys(before).length === Object.keys(after).length && Object.keys(before).every(k => before[k] === after[k])
