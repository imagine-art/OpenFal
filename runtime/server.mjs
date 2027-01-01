import { writeDraft } from './hosted-writer.mjs'
import { attachRealtime } from './control/streams.mjs'
import { sdkGateway } from './sdk/gateway.mjs'
import { localClient } from './local-client.mjs'
import { assetLinks } from './control/asset-links.mjs'
import { workflowStream } from './control/workflow-stream.mjs'
import { serverNodes, workflowService } from './control/workflow-api.mjs'
import { startDesktop } from './desktop.mjs'
import { createWan } from './workflows/wan.mjs'
import { localVideo } from './control/ltx/index.mjs'
import { upscale } from './control/upscale.mjs'
import { cluster } from './control/cluster.mjs'
import { verifySample } from './control/release-check.mjs'
import { lambdaCloud } from './control/lambda.mjs'
import { checkComfy } from './control/check-comfy.mjs'
import { localTrainer } from './control/training/index.mjs'
import { templateJobs } from './control/template-jobs.mjs'
import { httpQueue } from './control/http-queue.mjs'
import { platformClient, servePlatform } from './control/platform-api.mjs'
import { workerSettings } from './control/replicas.mjs'
import { platform } from './control/platform.mjs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { hostedImage } from './adapters/hosted-image.mjs'
import { inference } from './inference.mjs'
import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { checkpointDir, hardware, install, recommend, installationChoice, imagePackBytes } from './models.mjs'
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
  if (!env.IMAGINEART_API_KEY && env.IMAGINE_API_KEY)
    env = { ...env, IMAGINEART_API_KEY: env.IMAGINE_API_KEY }
  const selected = selectModules(modules)
  const gpu = lambdaCloud(env, overrides.lambda)
  const videos = new Set()
  const deps = {
    localVideo: (input) => localVideo(input, { owned: videos }),
    upscale,
    checkComfy,
    httpQueue,
    hardware,
    checkpointDir,
    ...createProviders(selected, env),
    imagineWorkflow: async context => {
      const { workflowImage } = await import('./adapters/imagineart-api.mjs')
      return workflowImage(env.IMAGINEART_API_KEY, context)
    },
    inference: (input, signal) => inference(input, undefined, selected['fal-queue'], env, signal),
    install: (model, directory, report, signal) => install(model, directory, report, selected.huggingface.download, signal),
    ...overrides,
  }
  const video = createWan(overrides.wan)
  const imageConnection = randomBytes(16).toString('hex')
  const state = { installing: false, progress: 0 }
  let imageDownload
  let busy = false
  async function status() {
    const [directory, { comfy, devices, models }] = await Promise.all([
      deps.checkpointDir(),
      deps.inventory(),
    ])
    const hw = await deps.hardware(devices, directory)
    const providers = deps.configured()
    if (comfy) providers.unshift('comfyui')
    const result = { ...hw, comfy, models, providers, ...recommend(hw, models, await imagePackBytes(directory)), ...state }
    if (providers.some(id => ['fal', 'imagineart', 'replicate'].includes(id))) {
      result.hostedImages = 1
      result.imageCatalog = 1
      result.imageConnection = imageConnection
    }
    if (providers.includes('imagineart')) result.imagineart = 1
    if (deps.writing) result.writers = [deps.writing.provider]
    if (providers.includes(deps.preferredProvider)) result.preferredProvider = deps.preferredProvider
    if (gpu.configured) result.lambda = { writable: gpu.writable }
    if (deps.desktop) {
      const mode = await deps.desktop.state(comfy)
      if (mode) result.desktop = mode
    }
    return { directory, result }
  }
  const control = platform({
    cluster: cluster(env),
    verifySample,
    workers: workerSettings(env.OPENFAL_WORKERS),
    file: env.OPENFAL_DB || ':memory:',
    available: () => !busy && !state.installing,
    installed: async () => (await deps.inventory()).models,
    execute: async (engine, input, signal) => {
      if (engine === 'landscape') {
        const [{ createCanvas }, { landscape }] = await Promise.all([
          import('@napi-rs/canvas'),
          import('../web/src/landscape.js'),
        ])
        return landscape(input, createCanvas)
      }
      if (!(await deps.inventory()).models.includes(input.model)) throw Error('Checkpoint unavailable.')
      return deps.generate(input, undefined, signal)
    },
    hookOptions: { env, transport: overrides.hookTransport },
  })
  const sdk = sdkGateway({ control, inference: deps.inference, configured: deps.configured })
  const workflows = workflowService(
    env.OPENFAL_DB || ':memory:',
    serverNodes(deps, selected),
    deps.configured,
  )
  const runHosted = workflowStream({ key: env.FAL_KEY, transport: overrides.workflowFetch })
  const hostedApi = platformClient({ key: env.FAL_KEY, transport: overrides.platformFetch })
  const sharedImages = assetLinks()
  function acquire() {
    if (busy || control.active || state.installing) throw Error('Wait for the current job to finish.')
    busy = true
    return () => { busy = false }
  }
  const trainer = localTrainer({ env, acquire })
  const templates = templateJobs({
    video: (input) => video({ model: 'wan-t2v', ...input }, { status }),
    acquire,
  })
  const trusted = ({ headers: { host, origin }, socket: { localPort } }) =>
    ['127.0.0.1:' + localPort, 'localhost:' + localPort].includes(host) &&
    (!origin || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) ||
      origin === 'https://imagine-art.github.io' ||
      (origin !== 'null' && origin === env.STUDIO_ORIGIN))
  const server = createServer(async (req, res) => {
    // Abort only this request's work when its browser stops listening.
    const imageSignal = () => {
      const controller = new AbortController()
      if (res.destroyed) controller.abort()
      else res.once('close', () => controller.abort())
      return controller.signal
    }
    const reply = (code, obj) => {
      res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(obj))
    }
    const origin = req.headers.origin
    const port = req.socket.localPort
    if (!trusted(req)) return reply(403, { error: 'Use a trusted studio and the loopback address.' })
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin)
      res.setHeader('Vary', 'Origin')
      res.setHeader('Access-Control-Allow-Headers', 'authorization,content-type')
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,OPTIONS')
      res.setHeader('Access-Control-Allow-Private-Network', 'true')
    }
    if (req.method === 'OPTIONS') return reply(204)
    if (req.method === 'GET' && req.url.startsWith('/asset-view/')) return sharedImages.serve(req.url, res)
    if (req.url === '/webhooks/fal') return control.receiveHook(req, reply)
    const local = req.url.startsWith('/local/')
    const owner =
      token &&
      (req.headers.authorization === 'Bearer ' + token ||
        (local && req.headers.authorization === 'Key ' + token))
    const secret = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : ''
    if (req.url === '/sdk/jobs' || req.url.startsWith('/sdk/jobs/'))
      return await sdk.handle({ secret, method: req.method, url: req.url, port, read: () => body(req), reply, res })
    if (!owner && !(req.url === '/control' && control.hasKey(secret)))
      return reply(401, { error: 'Enter the pairing token printed by the local runner.' })
    // Public Pages can read prices, but only the paired local app can use the key.
    const localApp = !origin || (deps.desktop?.origin
      ? origin === deps.desktop.origin()
      : /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))
    const openApp = () => reply(403, { error: 'Open the local app to use your ImagineArt key.', notSubmitted: true })
    const reviewPrice = () => reply(409, { error: 'Choose an ImagineArt model and confirm its current price in the app.', notSubmitted: true })
    try {
      if (owner && req.method === 'POST' && req.url === '/sdk/grants')
        return reply(200, sdk.manage(await body(req), port))
      if (owner && req.method === 'POST' && req.url === '/training') {
        const result = await trainer.call(await body(req), res)
        if (result) reply(200, result)
        return
      }
      if (req.method === 'POST' && req.url === '/asset-links')
        return reply(200, sharedImages.call(await body(req), port))
      if (req.url.startsWith('/templates/')) return await templates.handle(req, res, reply, () => body(req))
      if (owner && req.method === 'POST' && req.url === '/platform')
        return await servePlatform(hostedApi, await body(req), res)
      if (owner && req.method === 'POST' && req.url === '/workflow-stream')
        return await servePlatform(runHosted, await body(req), res)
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
          if (!localApp && workflows.get(key).approvals.some(step => step.provider === 'imagineart')) return openApp()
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
      if (owner && req.method === 'POST' && req.url === '/gpu')
        return reply(200, await gpu.call(await body(req)))
      if (owner && req.method === 'POST' && ['/imagineart', '/imagineart/upload', '/imagineart/result'].includes(req.url)) {
        if (!localApp) return openApp()
        const { serveImagineArt } = await import('./adapters/imagineart-api.mjs')
        return await serveImagineArt({
          key: env.IMAGINEART_API_KEY, req, res, signal: imageSignal(), read: () => body(req), reply,
        })
      }
      if (owner && req.url === '/hosted-image' && req.method === 'POST') {
        const input = await body(req)
        if (!localApp && input.provider === 'imagineart') return openApp()
        if (input.provider === 'imagineart' && input.action === 'submit') return reviewPrice()
        return reply(200, await hostedImage(input, env))
      }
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
      if (req.url === '/generate' && input.provider === 'imagineart') return localApp ? reviewPrice() : openApp()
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
          return reply(200, req.url === '/upscale' ? await deps.upscale(input, { signal: imageSignal() }) : await deps.checkComfy())
        } finally {
          busy = false
        }
      }
      if (req.url === '/score') return reply(200, await selected.score.run(input, env))
      if (req.url === '/media') return reply(200, await selected.media.run(input, env))
      if (req.url === '/agent' && input?.writer) {
        if (!origin || origin !== deps.desktop?.origin?.()) return reply(403, { error: 'Open the local studio to use a writing key.' })
        const stop = new AbortController()
        res.once('close', () => stop.abort())
        return reply(200, await writeDraft(input, deps.writing, stop.signal))
      }
      if (req.url === '/agent') return reply(200, await selected.agent.run(input, env))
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
        const direct = input.action === 'run' ? new AbortController() : null
        if (direct) res.once('close', () => direct.abort())
        try {
          return reply(200, await deps.inference(input, direct?.signal))
        } catch (error) {
          if (Number.isInteger(error.status) && error.status >= 400 && error.status < 600)
            return reply(error.status, { error: error.message })
          throw error
        }
      }
      if (req.url === '/install') {
        if (input.action === 'cancel') {
          if (!imageDownload || input.ticket !== state.downloadTicket)
            return reply(409, { error: 'This download has ended. Refresh to check the current model.' })
          imageDownload.abort()
          return reply(202, { stopping: true })
        }
        if (input.action && input.action !== 'install') return reply(400, { error: 'Unknown model action.' })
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
        const controller = new AbortController()
        imageDownload = controller
        Object.assign(state, {
          installing: true, progress: 0, error: undefined, installingModel: model.id,
          downloadTicket: randomBytes(16).toString('hex'),
        })
        void deps
          .install(model, directory, (n) => {
            state.progress = n
          }, controller.signal)
          .catch((e) => {
            if (controller.signal.aborted) {
              state.error = model.files
                ? 'Download stopped. Select the model again to continue from the saved files.'
                : 'Download stopped. Select the model again to restart.'
              return
            }
            state.error =
              e?.code === 'ENOSPC'
                ? 'Free disk space and try the download again.'
                : e?.message || 'Connection interrupted. Select Download again to resume.'
          })
          .finally(() => {
            imageDownload = null
            delete state.downloadTicket
            delete state.installingModel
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
        return reply(200, { image: await deps.generate(input, undefined, imageSignal()) })
      } finally {
        busy = false
      }
    } catch (e) {
      return reply(400, {
        error: e.message || 'Request failed.',
        ...(req.url === '/hosted-image' && e.notSubmitted === true && { notSubmitted: true }),
      })
    }
  })
  attachRealtime(server, control, token, trusted)
  server.once('close', () => {
    trainer.close()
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
