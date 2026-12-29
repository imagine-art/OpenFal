import { modelOptions, promptKeys } from './controls.js'
import { cropSettings, editPhoto, looks, photoTask } from './photos.js'
import { displayName } from '../model-choice.js'
import { compatibleFields, fieldSpec, validateInput } from '../models/schema.js'

export const modes = {
  'text-to-image': 'Text to Image',
  [photoTask]: 'Color and crop',
  'image-to-image': 'Edit Images',
  'text-to-video': 'Text to Video',
  'image-to-video': 'Image to Video',
}
export const ratios = {
  '1:1': [768, 768],
  '16:9': [1024, 576],
  '9:16': [576, 1024],
  '3:2': [768, 512],
  '2:3': [512, 768],
  '4:3': [768, 576],
  '3:4': [576, 768],
}
const imageSizes = {
  '1:1': 'square_hd',
  '16:9': 'landscape_16_9',
  '9:16': 'portrait_16_9',
  '4:3': 'landscape_4_3',
  '3:4': 'portrait_4_3',
}
export const fixed = [
  { id: 'browser', title: 'Landscape Studio', provider: 'browser', category: 'text-to-image' },
  { id: 'replicate', title: 'FLUX.1 Schnell', provider: 'replicate', category: 'text-to-image' },
]
export function choicesFor(category, status, catalog) {
  if (!Object.hasOwn(modes, category)) return []
  if (category === photoTask) return looks
  const choices = fixed.filter((item) => item.category === category)
  if (category.endsWith('-image')) {
    const checkpoints = status?.models?.length ? status.models : ['']
    choices.push(
      ...checkpoints.map((model) => ({
        id: 'comfyui:' + model,
        provider: 'comfyui',
        title: model ? displayName(model) : 'Best for this computer',
        category,
        model,
      })),
    )
  }
  for (const item of catalog)
    if (item.category === category && (item.kind === 'inference' || item.kind === undefined)) choices.push({ ...item, provider: 'fal' })
  return choices
}
export function isPaid(item) {
  return !['browser', 'comfyui', 'deployment'].includes(item.provider)
}
export function parameters(schema, { prompt, ratio, seed, images, mode, options }) {
  const props = schema.properties || {}
  const key = promptKeys.find((name) => Object.hasOwn(props, name) && !props[name].readOnly)
  if (!key) throw Error('This endpoint has a custom input. Open its Playground.')
  const [width, height] = ratios[ratio]
  const input = { [key]: prompt, ...modelOptions(schema, options) }
  if (props.seed) Object.assign(input, compatibleFields(schema, { seed }))
  const warnings = []
  if (input.seed == null) warnings.push('Seed unsupported · provider chooses')
  if (key !== 'prompt') warnings.push('Prompt sent as ' + key)
  if (props.aspect_ratio && compatibleFields(schema, { aspect_ratio: ratio }).aspect_ratio)
    input.aspect_ratio = ratio
  else if (props.image_size) {
    const options =
      fieldSpec(props.image_size).type === 'string'
        ? [imageSizes[ratio]]
        : [{ width, height }, imageSizes[ratio]]
    for (const value of options) {
      if (value && compatibleFields(schema, { image_size: value }).image_size) {
        input.image_size = value
        break
      }
    }
    if (!input.image_size) warnings.push('Provider default size')
  } else if (props.width && props.height) {
    const dimensions = compatibleFields(schema, { width, height })
    if (dimensions.width && dimensions.height) Object.assign(input, dimensions)
    else warnings.push('Requested dimensions unsupported · provider default size')
  } else warnings.push('Provider default size')
  if (mode.startsWith('image-')) {
    if (!images.length) throw Error('Add an input image.')
    const array = ['image_urls', 'reference_image_urls', 'input_image_urls', 'images'].find(
      (k) => props[k] && !props[k].readOnly && fieldSpec(props[k]).type === 'array',
    )
    const single = [
      'image_url',
      'start_image_url',
      'first_frame_url',
      'input_image_url',
      'reference_image_url',
      'source_image_url',
      'source_image',
      'input_image',
      'image',
    ].find((k) => props[k] && !props[k].readOnly)
    if (array) {
      const spec = fieldSpec(props[array])
      if (images.length > spec.maxItems || images.length < spec.minItems)
        throw Error('The reference count does not match this endpoint.')
      input[array] = images
    } else if (single && images.length === 1) input[single] = images[0]
    else if (single && images.length === 2 && (props.end_image_url || props.last_frame_url)) {
      input[single] = images[0]
      input[props.end_image_url ? 'end_image_url' : 'last_frame_url'] = images[1]
    } else
      throw Error(
        single ? 'Only one input image is supported.' : 'Unsupported image input. Open the Playground.',
      )
  }
  return { input: validateInput(schema, input), warnings }
}
export function mediaUrl(result) {
  const media =
    result?.images?.[0] ??
    result?.image ??
    result?.video ??
    result?.videos?.[0] ??
    (Array.isArray(result?.output) ? result.output[0] : result?.output) ??
    result?.url
  const url = typeof media === 'string' ? media : media?.url
  if (!/^https:\/\//i.test(url) && !/^data:(image\/(?:png|jpeg|webp)|video\/(?:webm|mp4));base64,/i.test(url))
    throw Error('No previewable media. Inspect the full result in Queue.')
  return url
}
export function validPrice(quote) {
  if (
    quote?.currency !== 'USD' ||
    quote.status !== 'complete' ||
    !['number', 'string'].includes(typeof quote.cost_total) ||
    String(quote.cost_total).trim() === ''
  )
    return null
  const n = Number(quote.cost_total)
  return Number.isFinite(n) && n >= 0 ? n : null
}
export function comparisonEngine({
  runner,
  schema,
  operations,
  cancelSubmitted,
  sleep = () => new Promise((r) => setTimeout(r, 2000)),
}) {
  async function prepare(item, config) {
    const { prompt, images, ratio, seed, mode } = config
    if (mode !== photoTask && (!prompt?.trim() || prompt.length > 2000))
      throw Error('Enter a prompt of up to 2,000 characters.')
    if (
      !Object.hasOwn(ratios, ratio) ||
      !Object.hasOwn(modes, mode) ||
      !Number.isInteger(seed) ||
      seed < 0 ||
      seed > 2147483647
    )
      throw Error('Invalid aspect ratio, operation or seed.')
    if (item.category !== mode) throw Error('Select a model for this task.')
    if (mode === photoTask) {
      const look = looks.find((entry) => entry.id === item.id)
      if (!look || images.length !== 1) throw Error('Choose one picture and a color treatment.')
      const [width, height] = ratios[ratio]
      const crop = modelOptions(cropSettings, config.settings?.[item.id])
      return { item, input: { width, height, src: images[0], style: look.title, ...crop }, warnings: [] }
    }
    if (item.provider === 'fal') {
      const model = await schema.load(item.id)
      if (model.category && model.category !== mode)
        throw Error('This endpoint now uses a different operation. Check its Playground.')
      const fields = parameters(model.input, { ...config, options: config.settings?.[item.id] })
      if (model.bundled) fields.warnings.push('Using the saved schema')
      return { ...fields, item }
    }
    if (item.provider === 'imagineart') {
      const { prepareOfficial } = await import('../models/imagineart.js')
      return prepareOfficial(item, config)
    }
    if (item.provider === 'replicate')
      return {
        item,
        input: { provider: item.provider, prompt },
        warnings: ['Provider default size and seed'],
      }
    if (item.provider === 'deployment') {
      if (!runner.status || !/^[a-z][a-z0-9-]{0,47}$/.test(item.model) || mode !== 'text-to-image')
        throw Error('Reconnect your computer and choose the endpoint again.')
      if (prompt.length > 1500) throw Error('Use at most 1,500 characters with a local endpoint.')
      return { item, input: { prompt, seed }, warnings: ['Uses the endpoint’s image size'] }
    }
    if (!['browser', 'comfyui'].includes(item.provider)) throw Error('Unknown provider.')
    const [width, height] = ratios[ratio]
    const input = { provider: item.provider, prompt, width, height, seed }
    if (item.provider === 'comfyui') {
      if (!item.model || !runner.status?.models.includes(item.model))
        throw Error('Choose an installed checkpoint.')
      input.model = item.model
      if (mode === 'image-to-image') {
        if (images.length !== 1) throw Error('ComfyUI uses one image at a time.')
        input.image = images[0]
        const amount = config.settings?.[item.id]?.strength ?? 0.65
        if (!Number.isFinite(amount) || amount < 0.05 || amount > 1)
          throw Error('Set redraw strength between 0.05 and 1.')
        input.strength = amount
      }
    }
    return { item, input, warnings: [] }
  }
  async function execute(prepared, onUpdate, stopped, { signal, approval } = {}) {
    const { item, input } = prepared
    if (stopped()) throw Error('Stopped before submission.')
    if (item.category === photoTask) return editPhoto(input, stopped)
    if (item.provider === 'imagineart') {
      const { executeOfficial } = await import('../models/imagineart.js')
      return executeOfficial(runner, prepared, {
        signal, approval,
        onProgress: (state, requestId) => onUpdate(requestId ? { state, requestId } : { state }),
      })
    }
    if (item.provider === 'browser') return runner.render(input, { signal })
    if (item.provider === 'deployment') {
      const { id } = await runner.control({ action: 'submit', name: item.model, input })
      onUpdate({ state: 'Waiting on this computer', localId: id })
      for (let n = 0; n < 1800; n++) {
        const job = await runner.control({ action: 'result', id })
        if (job.status === 'completed') return mediaUrl({ image: job.image })
        if (!['queued', 'running'].includes(job.status)) throw Error(job.error || job.status)
        if (stopped()) {
          try {
            await runner.control({ action: 'cancel', id })
          } catch {
            // A finished job, or one on another worker, cannot be cancelled from here.
            throw Error(job.status === 'queued'
              ? 'Could not cancel this job. Check the queue on your computer.'
              : 'Tracking stopped. Check your local queue.')
          }
          throw Error(job.status === 'queued'
            ? 'Cancelled before rendering.'
            : 'Cancellation requested. Check your local queue.')
        }
        onUpdate({ state: job.status === 'running' ? 'Rendering on this computer' : 'Queued locally' })
        await sleep()
      }
      throw Error('Check your local queue before starting another run.')
    }
    if (item.provider !== 'fal') return (await runner.generate(input, signal)).image
    const id = await operations.submit(item.id, input)
    onUpdate({ requestId: id, state: 'Queued' })
    for (let i = 0; i < 900; i++) {
      if (stopped()) {
        // Editors can stop immediately after acceptance. A tracking-only caller
        // leaves the remote request intact, even after observing a pending job.
        if (!(cancelSubmitted ?? (i > 0))) throw Error('Tracking stopped. Check the request in Queue.')
        try {
          await operations.cancel(item.id, id)
        } catch {
          throw Error('Could not confirm cancellation. Check the request in Queue before retrying.')
        }
        throw Error('Cancellation requested. Check Queue for the final status.')
      }
      const state = await operations.status(item.id, id)
      onUpdate({ state: state.label })
      if (state.complete) return mediaUrl(await operations.result(item.id, id))
      if (!state.pending) throw Error(state.label || 'Queue failed.')
      await sleep()
    }
    throw Error('Check the pending request in Queue before trying again.')
  }
  return {
    contract: 1,
    version: '1.0.0',
    prepare,
    execute,
    async estimate({ item, input, price }) {
      if (!isPaid(item)) return 0
      if (item.provider === 'imagineart') return price.usd
      if (item.provider !== 'fal') return null
      return validPrice(await runner.estimate({ endpoint: item.id, input }))
    },
  }
}
