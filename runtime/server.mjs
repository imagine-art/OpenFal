import { localClient } from './local-client.mjs'
import { assetLinks } from './control/asset-links.mjs'
import { serverNodes, workflowService } from './control/workflow-api.mjs'
import { startDesktop } from './desktop.mjs'
import { createWan } from './workflows/wan.mjs'
import { localVideo } from './control/ltx/index.mjs'
import { upscale } from './control/upscale.mjs'
import { checkComfy } from './control/check-comfy.mjs'
import { templateJobs } from './control/template-jobs.mjs'
import { httpQueue } from './control/http-queue.mjs'
import { platform } from './control/platform.mjs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { inference } from './inference.mjs'
import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { checkpointDir, hardware, install, recommend, installationChoice } from './models.mjs'
import { createProviders } from './providers.mjs'
import { selectModules } from './modules.mjs'

async function body(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw Error('Expected JSON.')
  let size = 0
  const data = []
  for await (const chunk of req) {
    if ((size += chunk.length) > 16 * 1024 * 1024) throw Error('Request exceeds 16 MiB.')
    data.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(data).toString())
  } catch {
    throw Error('Invalid JSON.')
  }
}

export function runner(token, { modules, env = process.env, ...overrides } = {}) {
  const selected = selectModules(modules)
  const videos = new Set()
  const deps = {
    localVideo: (input) => localVideo(input, { owned: videos }),
    upscale,
    checkComfy,
    httpQueue,
    hardware,
    checkpointDir,
    ...createProviders(selected, env),
    inference: (input) => inference(input, undefined, selected['fal-queue'], env),
    install: (model, directory, report) => install(model, directory, report, selected.huggingface.download),
    ...overrides,
  }
  const video = createWan(overrides.wan)
  const state = { installing: false, progress: 0 }
  let busy = false
  async function status() {
    const [directory, { comfy, devices, models }] = await Promise.all([
      deps.checkpointDir(),
      deps.inventory(),
    ])
    const hw = await deps.hardware(devices, directory)
    const providers = deps.configured()
    if (comfy) providers.unshift('comfyui')
    const result = { ...hw, comfy, models, providers, ...recommend(hw, models), ...state }
    if (providers.includes(deps.preferredProvider)) result.preferredProvider = deps.preferredProvider
    if (deps.desktop) {
      const mode = await deps.desktop.state(comfy)
      if (mode) result.desktop = mode
    }
    return { directory, result }
  }
  const control = platform({
    file: env.OPENFAL_DB || ':memory:',
    available: () => !busy && !state.installing,
    installed: async () => (await deps.inventory()).models,
    execute: async (engine, input) => {
      if (engine === 'landscape') {
        const [{ createCanvas }, { landscape }] = await Promise.all([
          import('@napi-rs/canvas'),
          import('../web/src/landscape.js'),
        ])
        return landscape(input, createCanvas)
      }
      if (!(await deps.inventory()).models.includes(input.model)) throw Error('Checkpoint unavailable.')
      return deps.generate(input)
    },
    notify: env.OPENFAL_HOOK
      ? async (entry) => {
          const url = new URL(env.OPENFAL_HOOK)
          if (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === '127.0.0.1'))
            throw Error('Use HTTPS or loopback.')
          const r = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(entry),
            signal: AbortSignal.timeout(8000),
            redirect: 'error',
          })
          if (!r.ok) throw Error('Delivery failed.')
        }
      : undefined,
  })
  const workflows = workflowService(
    env.OPENFAL_DB || ':memory:',
    serverNodes(deps, selected),
    deps.configured,
  )
  const sharedImages = assetLinks()
  const templates = templateJobs({
    video: (input) => video({ model: 'wan-t2v', ...input }, { status }),
    acquire() {
      if (busy || control.active || state.installing) throw Error('Wait for the current job to finish.')
      busy = true
      return () => {
        busy = false
      }
    },
  })
  const server = createServer(async (req, res) => {
    const reply = (code, obj) => {
      res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(obj))
    }
    const origin = req.headers.origin
    const port = req.socket.localPort
    if (!['127.0.0.1:' + port, 'localhost:' + port].includes(req.headers.host))
      return reply(403, { error: 'Use the loopback address.' })
    if (origin) {
      const allowed =
        /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) ||
        origin === 'https://imagine-art.github.io' ||
        (origin !== 'null' && origin === env.STUDIO_ORIGIN)
      if (!allowed) return reply(403, { error: 'Unrecognized studio origin.' })
      res.setHeader('Access-Control-Allow-Origin', origin)
      res.setHeader('Vary', 'Origin')
      res.setHeader('Access-Control-Allow-Headers', 'authorization,content-type')
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,OPTIONS')
      res.setHeader('Access-Control-Allow-Private-Network', 'true')
    }
    if (req.method === 'OPTIONS') return reply(204)
    if (req.method === 'GET' && req.url.startsWith('/asset-view/')) return sharedImages.serve(req.url, res)
    const local = req.url.startsWith('/local/')
    const owner =
      token &&
      (req.headers.authorization === 'Bearer ' + token ||
        (local && req.headers.authorization === 'Key ' + token))
    const secret = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : ''
    if (!owner && !(req.url === '/control' && control.hasKey(secret)))
      return reply(401, { error: 'Enter the pairing token printed by the local runner.' })
    try {
      if (req.method === 'POST' && req.url === '/asset-links')
        return reply(200, sharedImages.call(await body(req), port))
      if (req.url.startsWith('/templates/')) return await templates.handle(req, res, reply, () => body(req))
      if (req.url === '/workflows') {
        if (req.method === 'GET') return reply(200, { releases: workflows.list() })
        if (req.method === 'POST') {
          const { action, ...payload } = await body(req)
          if (action === 'publish') return reply(201, workflows.publish(payload))
          if (action === 'revoke') return reply(200, workflows.revoke(payload))
          throw Error('Choose Publish or Revoke.')
        }
      }
      const match = /^\/workflows\/([a-z][a-z0-9-]{0,47})\/([1-9]\d{0,9})$/.exec(req.url)
      if (match) {
        const key = { name: match[1], revision: Number(match[2]) }
        if (req.method === 'GET') return reply(200, workflows.get(key))
        if (req.method === 'POST') {
          const payload = await body(req)
          if (busy || control.active || state.installing)
            return reply(409, { error: 'Wait for the current job to finish.' })
          const controller = new AbortController()
          res.once('close', () => controller.abort())
          busy = true
          try {
            return reply(200, await workflows.run(key, payload, controller.signal))
          } finally {
            busy = false
          }
        }
      }
      if (local)
        return await deps.httpQueue.handle({
          method: req.method,
          path: req.url,
          port,
          read: () => body(req),
          control,
          reply,
          res,
        })
      if (req.url === '/control' && req.method === 'POST')
        return reply(200, await control.call(await body(req), owner ? undefined : secret))
      if (req.url === '/start-comfy' && req.method === 'POST')
        return await startDesktop(deps.desktop, origin, await body(req), status, reply)
      if (req.url === '/status' && req.method === 'GET') return reply(200, (await status()).result)
      if (
        req.method !== 'POST' ||
        ![
          '/check-comfy',
          '/upscale',
          '/local-video',
          '/install',
          '/generate',
          '/inference',
          '/estimate',
          '/score',
          '/media',
          '/agent',
        ].includes(req.url)
      )
        return reply(404, { error: 'Unknown route.' })
      const input = await body(req)
      if (req.url === '/local-video' && input.model === 'wan-t2v') {
        const locked = () => busy || state.installing || control.active
        const submit = input.action === 'submit'
        if ((submit || input.action === 'install') && locked())
          return reply(409, { error: 'Wait for the current job to finish.' })
        if (submit) busy = true
        try {
          const result = await video(input, { status, install: deps.install, state, locked })
          return reply(input.action === 'install' ? 202 : 200, result)
        } finally {
          if (submit) busy = false
        }
      }
      if (req.url === '/local-video') {
        if (input.action === 'submit' && (busy || state.installing || control.active))
          return reply(409, { error: 'Wait for the current job to finish.' })
        const submitting = input.action === 'submit'
        if (submitting) busy = true
        try {
          return reply(200, await deps.localVideo(input))
        } finally {
          if (submitting) busy = false
        }
      }
      if (req.url === '/check-comfy' || req.url === '/upscale') {
        if (busy || control.active || state.installing)
          return reply(409, { error: 'Wait for the current job to finish.' })
        busy = true
        try {
          return reply(200, req.url === '/upscale' ? await deps.upscale(input) : await deps.checkComfy())
        } finally {
          busy = false
        }
      }
      if (req.url === '/score') return reply(200, await selected.score.run(input, env))
      if (req.url === '/media') return reply(200, await selected.media.run(input, env))
      if (req.url === '/agent') return reply(200, await selected.agent.run(input))
      if (req.url === '/estimate') {
        if (!env.FAL_KEY) throw Error('Configure FAL_KEY on the runner.')
        const quote = await fetch('https://api.fal.ai/v1/models/pricing/estimate', {
          method: 'POST',
          headers: { Authorization: 'Key ' + env.FAL_KEY, 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: [{ endpoint_id: input.endpoint, input: input.input }] }),
          redirect: 'error',
          signal: AbortSignal.timeout(20000),
        })
        if (!quote.ok) throw Error('Pricing unavailable, HTTP ' + quote.status)
        return reply(200, await quote.json())
      }
      if (req.url === '/inference') {
        if (typeof input.endpoint === 'string' && input.endpoint.startsWith('local/')) {
          if (
            !/^local\/[a-z][a-z0-9-]{0,47}$/.test(input.endpoint) ||
            !['status', 'cancel', 'result'].includes(input.action)
          )
            return reply(400, { error: 'Use the local deployment to start a job.' })
          // Route only to this authenticated runner. The SDK transport rejects
          // remote destinations and preserves the original local request ID.
          return reply(200, await inference(input, localClient(token, port).queue))
        }
        return reply(200, await deps.inference(input))
      }
      if (req.url === '/install') {
        if (input.id !== 'z-image' && input.acceptLicense !== true)
          return reply(400, { error: 'Accept the model license before installing.' })
        const { directory, result } = await status()
        const model = installationChoice(result, input)
        if (state.installing || busy || control.active)
          return reply(409, { error: 'Wait for the current job to finish.' })
        if (!directory || result.diskGB === null)
          return reply(409, {
            error: 'Open ComfyUI Desktop, then restart this app to locate your model folder.',
          })
        if (!model) return reply(409, { error: 'Refresh the device check before installing.' })
        Object.assign(state, { installing: true, progress: 0, error: undefined })
        void deps
          .install(model, directory, (n) => {
            state.progress = n
          })
          .catch((e) => {
            state.error =
              e?.code === 'ENOSPC'
                ? 'Free disk space and try the download again.'
                : e?.message || 'Connection interrupted. Select Download again to resume.'
          })
          .finally(() => {
            state.installing = false
          })
        return reply(202, state)
      }
      if (input.provider === 'comfyui') {
        const { result } = await status()
        input.model ||= result.recommendation?.installed ? result.recommendation.name : ''
        if (!result.comfy || !result.models.includes(input.model))
          return reply(409, { error: 'Start ComfyUI and select an installed checkpoint.' })
      }
      if (busy || control.active || state.installing)
        return reply(409, { error: 'Wait for the current job to finish.' })
      busy = true
      try {
        return reply(200, { image: await deps.generate(input) })
      } finally {
        busy = false
      }
    } catch (e) {
      return reply(400, { error: e.message || 'Request failed.' })
    }
  })
  server.once('close', () => {
    templates.close()
    sharedImages.close()
    workflows.close()
    control.close()
  })
  return server
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const token = randomBytes(24).toString('base64url')
  process.umask(0o077)
  let server
  try {
    server = runner(token, {
      env: {
        ...process.env,
        OPENFAL_DB: process.env.OPENFAL_DB || join(homedir(), '.openfal', 'control.sqlite'),
      },
    })
  } catch (err) {
    if (err.code !== 'RUNNER_ACTIVE') throw err
    console.error(err.message)
    process.exit(1)
  }
  server.on('error', (err) => {
    console.error(
      err.code === 'EADDRINUSE'
        ? 'Port 8789 in use. Pair with the running studio runner or stop it first.'
        : err.message,
    )
    process.exitCode = 1
  })
  server.listen(8789, '127.0.0.1', () => {
    console.log('Local image runner · http://127.0.0.1:8789')
    console.log('Paste this private pairing token only into your trusted studio. Ctrl+C revokes it.')
    console.log(token)
  })
}
