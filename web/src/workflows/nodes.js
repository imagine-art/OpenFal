import { pairPictures } from './pair.js'
import { grade } from './grade.js'
import { jobTracker, resumeOperations } from './jobs.js'
import { mediaNodes } from './media-nodes.js'
import { db } from '../console/store.js'
import { comparisonEngine } from '../sandbox/engine.js'
import { kinds, nativeSize } from './graph.js'
const moduleFor = (run) => ({ contract: 1, version: '1.0.0', run })
async function readRemote(url, signal) {
  if (url.startsWith('data:')) return url
  const r = await fetch(url, {
    referrerPolicy: 'no-referrer',
    credentials: 'omit',
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(60000)]) : AbortSignal.timeout(60000),
  })
  if (!r.ok) throw Error('Open the source result in Queue. The media host blocked downloads.')
  const data = await r.blob()
  if (data.size > 32 * 1024 * 1024) throw Error('Image too large for this graph. Open Queue.')
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(Error('Could not load result.'))
    reader.readAsDataURL(data)
  })
}
async function filter(src, style) {
  const img = new Image()
  img.src = src
  await img.decode()
  if (img.width * img.height > 20000000) throw Error('Use a smaller image.')
  const canvas = document.createElement('canvas')
  canvas.width = img.width
  canvas.height = img.height
  return grade(canvas, img, style)
}
export function createNodes({ runner, modules, overrides = {}, findAsset = async (id) => {
  const row = await db.assets.get(id)
  return row && !row.deletedAt ? row : undefined
} }) {
  const base = comparisonEngine({ runner, ...modules, cancelSubmitted: true })
  const engine = {
    prepare: base.prepare,
    async execute(args, progress, stopped, context) {
      if (args.item.provider !== 'fal') return base.execute(args, progress, stopped, context)
      const job = await jobTracker('fal', args.item.id, args.input, context)
      return comparisonEngine({
        runner, ...modules, cancelSubmitted: true, operations: resumeOperations(modules.operations, job),
      }).execute(args, progress, stopped)
    },
  }
  const image = moduleFor(async ({ node, input, stopped, progress, ...context }) => {
    const item = {
      id: node.model || node.type,
      model: node.model,
      category: 'text-to-image',
      provider: node.type,
    }
    const args = await engine.prepare(item, {
      mode: item.category,
      images: [],
      prompt: input,
      ratio: '3:2',
      seed: node.seed,
    })
    Object.assign(args.input, nativeSize(node))
    if (stopped()) throw Error('Stopped before submission.')
    const url = await engine.execute(args, (patch) => progress(patch.requestId || patch.state), stopped, context)
    return readRemote(url, context.signal)
  })
  const imagine = moduleFor(async ({ node, input, frames, signal, progress, approval, ...context }) => {
    const { executeOfficial, prepareOfficial } = await import('../models/imagineart.js')
    if (!approval || approval.model !== node.model || approval.item.category !== kinds[node.type].category)
      throw Error('Review the ImagineArt model and price before running this step.')
    const prepared = prepareOfficial(approval.item, { prompt: input, images: frames, ratio: node.ratio })
    const job = await jobTracker('imagineart', node.model, prepared.input, context)
    return executeOfficial(runner, prepared, {
      job, signal, approval, onProgress: progress, videoBlob: kinds[node.type].out === 'video',
    })
  })
  const transform = moduleFor(async ({ node, input, stopped, progress, signal }) => {
    const edit = await import('../tools/image.js')
    const [x, y] = node.model.split(':').map(Number)
    const task = {
      subject: 'background-remover',
      cutout: 'background-remover',
      upscale: 'image-upscaler',
      crop: 'resize-image',
      extend: 'image-extender',
    }[node.type]
    return edit.transform(input, task, {
      width: Math.round((1024 * x) / Math.max(x, y)),
      height: Math.round((1024 * y) / Math.max(x, y)),
      fill: 'Blur',
      x: 50,
      y: 50,
      factor: node.model,
      subject: node.type === 'subject' ? 'auto' : 'portrait',
      runner,
      signal,
      status: progress,
      cancelled: stopped,
      progress: (n, total, stage) => progress(
        stage
          ? stage + (/^(Downloading|Reading)/.test(stage) && Number.isFinite(n) ? ' · ' + n + '%' : '')
          : 'Tile ' + n + ' / ' + total,
      ),
    })
  })
  const nodes = {
    prompt: moduleFor(({ node }) => node.prompt.trim()),
    suffix: moduleFor(({ node, input }) => [input, node.prompt.trim()].filter(Boolean).join(', ')),
    browser: image,
    sprite: moduleFor(({ node, input, signal, progress }) =>
      runner.render(
        {
          provider: 'sprite',
          model: 'mini-pixel-art/l-p1',
          prompt: input,
          seed: node.seed,
          width: 16,
          height: 16,
        },
        { signal, onProgress: (n, label) => progress(Number.isFinite(n) ? label + ' · ' + n + '%' : label) },
      ),
    ),
    pixelScale: moduleFor(async ({ node, input }) => {
      const img = new Image()
      img.src = input
      await img.decode()
      if (img.width * img.height > 20000000) throw Error('Choose a smaller image before resizing.')
      const canvas = document.createElement('canvas')
      const scale = Number(node.model) / Math.max(img.width, img.height)
      canvas.width = Math.max(1, Math.round(img.width * scale))
      canvas.height = Math.max(1, Math.round(img.height * scale))
      const context = canvas.getContext('2d')
      context.imageSmoothingEnabled = false
      context.drawImage(img, 0, 0, canvas.width, canvas.height)
      return canvas.toDataURL()
    }),
    speech: moduleFor(async ({ node, input, signal, progress }) => {
      const { speechEngine } = await import('../media/speech.js')
      const voice = { Heart: 'af_heart', Bella: 'af_bella', Michael: 'am_michael', Emma: 'bf_emma' }[
        node.model
      ]
      const engine = speechEngine()
      try {
        return await engine.run(
          { prompt: input, voice, speed: 1 },
          signal || new AbortController().signal,
          progress,
        )
      } finally {
        engine.dispose()
      }
    }),
    level: moduleFor(async ({ node, input }) => {
      const { levelSpeech } = await import('../on-device/kokoro.ts')
      return levelSpeech(input, -Number(node.model.slice(1).split(' ')[0]))
    }),
    audioOutput: moduleFor(({ input }) => input),
    comfyui: image,
    fal: image,
    replicate: image,
    imagineart: imagine,
    imagineEdit: imagine,
    imagineVideo: imagine,
    imagineAnimate: imagine,
    deployment: image,
    pair: moduleFor(({ input, frames }) => pairPictures(input, frames[0])),
    asset: moduleFor(async ({ node }) => {
      const asset = await findAsset(node.model)
      if (!asset) throw Error('Select an available image from Assets.')
      return asset.data
    }),
    filter: moduleFor(({ node, input }) => filter(input, node.model)),
    cutout: transform,
    subject: transform,
    crop: transform,
    extend: transform,
    upscale: transform,
    output: moduleFor(({ input }) => input),
    ...mediaNodes({ moduleFor, runner, engine, readRemote }),
    ...overrides,
  }
  for (const [type, m] of Object.entries(nodes))
    if (
      !Object.hasOwn(kinds, type) ||
      m.contract !== 1 ||
      typeof m.run !== 'function' ||
      !/^\d+\.\d+\.\d+$/.test(m.version)
    )
      throw Error('Invalid workflow module ' + type)
  return Object.freeze(nodes)
}
