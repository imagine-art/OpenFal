import { jobTracker, resumeVideo } from './jobs.js'
import { runWan } from '../tools/wan.js'
import { kinds, nativeSize } from './graph.js'

const boundedImage = (data, mb) => {
  if (
    !/^data:image\/(?:png|webp|jpeg);base64,/.test(data) ||
    data.length > Math.ceil((mb * 1024 * 1024) / 3) * 4 + 64
  )
    throw Error('Use a PNG, JPEG or WebP frame up to ' + mb + ' MiB. Add a Crop node to resize it.')
  return data
}
async function loadVideo(url, signal) {
  if (!/^data:video\/(mp4|webm);base64,|^https:\/\//i.test(url))
    throw Error('Expected a video. Inspect the result in Queue.')
  const res = await fetch(url, {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(90000)]) : AbortSignal.timeout(90000),
  })
  if (!res.ok) throw Error('Video unavailable. Check the result in Queue.')
  const type = res.headers.get('content-type')?.split(';')[0]
  if (!['video/mp4', 'video/webm'].includes(type))
    throw Error('Expected MP4 or WebM. Open the original in Queue.')
  const parts = []
  let bytes = 0
  for await (const chunk of res.body) {
    bytes += chunk.length
    if (bytes > 48 * 1024 * 1024) throw Error('Video exceeds 48 MiB. Save the original from Queue.')
    parts.push(chunk)
  }
  return new Blob(parts, { type })
}

export function mediaNodes({ moduleFor, runner, engine, readRemote }) {
  const model = moduleFor(async ({ node, input, frames, stopped, progress, signal, ...context }) => {
    const kind = kinds[node.type]
    const item = {
      id: node.model,
      model: node.model,
      provider: kind.provider,
      category: kind.category || 'image-to-image',
    }
    const args = await engine.prepare(item, {
      mode: item.category,
      images: frames.map((data) => boundedImage(data, item.provider === 'fal' ? 10 : 8)),
      prompt: input,
      ratio: node.ratio || '1:1',
      seed: node.seed,
    })
    Object.assign(args.input, nativeSize(node))
    if (stopped()) throw Error('Stopped before submission.')
    const url = await engine.execute(args, (p) => progress(p.requestId || p.state), stopped, { ...context, signal })
    return kind.out === 'image' ? readRemote(url, signal) : loadVideo(url, signal)
  })
  const ltx = moduleFor(async ({ node, input, frames, stopped, progress, signal, ...context }) => {
    const images = frames.map((data) => boundedImage(data, 4))
    const params = { images, prompt: input, ratio: node.ratio, seconds: node.seconds, seed: node.seed }
    const job = await jobTracker('local', 'ltx', params, context)
    const localVideo = resumeVideo(runner, job)
    const status = job.resume ? null : await localVideo({ action: 'inspect', count: images.length })
    if (status && !status.ready)
      throw Error(
        'Check local LTX setup. Missing: ' +
          [...status.nodes, ...status.files.filter((f) => !f.installed).map((f) => f.file)].join(', '),
      )
    if (stopped()) throw Error('Stopped before submission.')
    const id = job.resume || (await localVideo({ action: 'submit', ...params })).id
    if (!id) throw Error('The video was not started. Check local video setup and try again.')
    progress('Waiting for the video on your computer')
    for (let i = 0; i < 900 && !stopped(); i++) {
      const result = await localVideo({ action: 'status', id })
      if (result.state === 'completed') return loadVideo(result.video, signal)
      if (result.state !== 'pending') throw Error(result.reason || 'Local video job failed. Check ComfyUI history.')
      await new Promise((r) => setTimeout(r, 2000))
    }
    if (stopped()) {
      const response = await localVideo({ action: 'cancel', id })
      if (response?.state !== 'cancelled') throw Error('Could not confirm the stop. Check the local video queue.')
      throw Error('Cancelled the local video.')
    }
    throw Error('Tracking stopped. Check the ComfyUI output folder.')
  })
  const clip = moduleFor(async ({ node, input, frames, progress, signal }) => {
    const { encode } = await import('../tools/clip.js')
    const voice = node.type === 'narrate' ? frames[0] : undefined
    const pictures = node.type === 'narrate' ? frames.slice(1) : frames
    const files = await Promise.all(pictures.map(async (f) => (await fetch(boundedImage(f, 8))).blob()))
    return encode({
      script: input,
      voice,
      files,
      ratio: node.ratio,
      seconds: node.seconds,
      format: node.format,
      theme: 'Ink',
      signal: signal || new AbortController().signal,
      onFrame: (n) => progress('Encoding ' + n + '%'),
    })
  })
  return {
    localEdit: model,
    falEdit: model,
    falVideo: model,
    falAnimate: model,
    clip,
    narrate: clip,
    dub: moduleFor(async ({ node, input, frames, progress, signal }) => {
      const { dub } = await import('../tools/narration.js')
      return dub({
        file: input,
        voice: frames[0],
        format: node.format,
        signal: signal || new AbortController().signal,
        onFrame: (n) => progress('Encoding ' + n + '%'),
      })
    }),
    wan: moduleFor(async ({ node, input, frames, stopped, progress, signal, ...context }) => {
      const params = {
        images: frames.map((frame) => boundedImage(frame, 4)),
        prompt: input, ratio: node.ratio, seconds: node.seconds, seed: node.seed,
      }
      const job = await jobTracker('local', 'wan', params, context)
      const result = await runWan(
        { localVideo: resumeVideo(runner, job), get status() { return runner.status }, deviceStatus: () => runner.deviceStatus() },
        params,
        {
          resume: job.resume,
          stopped,
          progress,
          allowInstall: ({ gb }) => confirm('Download Wan 2.1 (' + gb + ' GB, Apache 2.0) to run this step?'),
        },
      )
      if (!result) throw Error('Clip stopped.')
      return loadVideo(result, signal)
    }),
    ltx,
    videoOutput: moduleFor(({ input }) => input),
  }
}
