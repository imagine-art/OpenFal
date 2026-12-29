import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { access, lstat, mkdir, open, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { imageSize } from 'image-size'
import { z } from 'zod'
import recipe from './z-image.json' with { type: 'json' }

const base = z.literal('z-image')
const id = z.uuid()
const prompt = z.string().trim().min(1).max(900)
const submit = z.object({
  action: z.literal('submit'), base, rights: z.literal(true), trigger: z.string().regex(/^[a-z0-9_]{2,32}$/i),
  epochs: z.int().min(1).max(50), prompt,
  items: z.array(z.object({ data: z.string(), caption: z.string().trim().min(1).max(1000) }).strict()).min(3).max(30),
}).strict()
const requests = z.union([
  submit,
  z.object({ action: z.literal('inspect') }).strict(),
  z.object({ action: z.enum(['status', 'delete', 'deleteDataset', 'cancel', 'checkpoint', 'weights']), id }).strict(),
  z.object({ action: z.literal('resume'), base, id }).strict(),
  z.object({ action: z.literal('render'), base, id, prompt, scale: z.number().min(0.1).max(2), seed: z.int().min(0).max(2147483647) }).strict(),
])
const toolkitRequests = z.union([
  submit.omit({ epochs: true }).extend({
    prompt: prompt.refine((text) => !text.includes('--')),
    steps: z.int().min(10).max(4000),
  }),
  z.object({ action: z.literal('setup'), confirmed: z.literal(true) }).strict(),
  z.object({ action: z.literal('stopSetup') }).strict(),
  ...requests.options.slice(1),
])
const running = new Set(['training', 'generating', 'stopping'])
const exists = (path) => access(path).then(() => true, () => false)
const json = async (path) => JSON.parse(await readFile(path, 'utf8'))
const write = async (file, data) => {
  await writeFile(file + '.tmp', JSON.stringify(data), { mode: 0o600 })
  await rename(file + '.tmp', file)
}
const readPicture = async (path) => {
  const stat = await lstat(path).catch(() => null)
  if (!stat?.isFile() || stat.size > 4 * 1024 * 1024) return
  const bytes = await readFile(path)
  if (bytes.length > 8 && bytes.readUInt32BE() === 0x89504e47)
    return 'data:image/png;base64,' + bytes.toString('base64')
}

export async function prepare(input, dir, model) {
  const folder = join(dir, 'images')
  await mkdir(folder, { mode: 0o700 })
  let size = 0
  for (const [index, item] of input.items.entries()) {
    const prefix = /^data:image\/(jpeg|png|webp);base64,/.exec(item.data)
    if (!prefix) throw Error('Use PNG, JPEG or WebP pictures.')
    const encoded = item.data.slice(prefix[0].length)
    const bytes = Buffer.from(encoded, 'base64')
    if (!bytes.length || bytes.toString('base64') !== encoded || (size += bytes.length) > 10 * 1024 * 1024)
      throw Error('Choose a dataset up to 10 MB.')
    const { type, width, height } = imageSize(bytes)
    if ((type === 'jpg' ? 'jpeg' : type) !== prefix[1] || width * height > 24000000 ||
        Math.min(width, height) < 16 || Math.max(width, height) > 32 * Math.min(width, height))
      throw Error('Use valid images at least 16 pixels on each side and up to 24 megapixels.')
    const name = join(folder, 'photo-' + index)
    await writeFile(name + '.' + type, bytes, { mode: 0o600 })
    await writeFile(name + '.txt', item.caption, { mode: 0o600 })
  }
  const info = { at: Date.now(), base: recipe.model, trigger: input.trigger, prompt: input.prompt }
  if (input.steps) return { ...info, total: input.steps, engine: 'ai-toolkit' }
  const config = structuredClone(recipe)
  const total = input.epochs * input.items.length
  config.model_path = model
  config.training_loop.num_epochs = input.epochs
  config.checkpoint.save_frequency = Math.ceil(total / 4)
  config.monitoring.generate_image_frequency = total
  config.checkpoint.output_path = join(dir, 'training')
  await writeFile(join(folder, 'preview.txt'), input.trigger + ' ' + input.prompt, { mode: 0o600 })
  await write(join(dir, 'train.json'), config)
  return { ...info, total }
}

export function localTrainer(options) {
  const mac = trainer(options, false)
  let gpu
  return {
    call(body, response) {
      if (body?.engine !== 'ai-toolkit') return mac.call(body, response)
      const { engine, ...input } = body
      gpu ??= trainer(options, true)
      return gpu.call(input, response)
    },
    close() { mac.close(); gpu?.close() },
  }
}

function trainer({ env = process.env, acquire, home = join(homedir(), '.openfal') }, toolkit) {
  const setupDir = join(home, 'ai-toolkit')
  const root = toolkit ? join(setupDir, 'jobs') : join(home, 'training')
  const python = toolkit ? join(setupDir, 'venv', 'bin', 'python')
    : env.OPENFAL_TRAINING_PYTHON || join(home, 'trainer', 'bin', 'python3')
  const model = join(home, 'models', 'z-image')
  const script = fileURLToPath(new URL(toolkit ? './ai_toolkit.py' : './worker.py', import.meta.url))
  const supported = toolkit ? process.platform === 'linux' && process.arch === 'x64'
    : process.platform === 'darwin' && process.arch === 'arm64'
  let active
  async function installed() {
    if (toolkit) {
      const source = join(setupDir, 'source')
      if (!await exists(join(setupDir, 'installed.json')) ||
          !await exists(join(source, 'run.py')) ||
          !await exists(join(source, 'toolkit', 'job.py')) ||
          !await exists(join(source, 'config', 'examples', 'train_lora_lumina.yaml'))) return false
    }
    return supported &&
      await exists(python) && await exists(join(model, 'model_index.json')) &&
      await exists(join(model, 'transformer', 'diffusion_pytorch_model.safetensors.index.json'))
  }
  function launch(action, dir) {
    const setup = action === 'setup'
    const executable = setup ? env.OPENFAL_TOOLKIT_PYTHON || 'python3.11' : python
    const args = ['-I', script, action]
    if (toolkit) args.push(setupDir, model)
    return spawn(executable, args, {
      cwd: dir, stdio: ['ignore', 'ignore', 'pipe'], detached: toolkit,
      env: {
        HOME: toolkit ? setupDir : homedir(), PATH: '/usr/local/bin:/usr/bin:/bin',
        HF_HUB_DISABLE_TELEMETRY: '1', HF_HUB_DISABLE_IMPLICIT_TOKEN: '1',
        GIT_TERMINAL_PROMPT: '0', WANDB_MODE: 'disabled', DO_NOT_TRACK: '1',
        PYTHON_DOTENV_DISABLED: '1', NO_ALBUMENTATIONS_UPDATE: '1',
        ...(!setup && { HF_HUB_OFFLINE: '1', TRANSFORMERS_OFFLINE: '1' }),
      },
    })
  }
  function stop() {
    const entry = active
    if (!entry?.child?.pid || entry.stopping) return
    entry.stopping = true
    if (!toolkit) return entry.child.kill('SIGTERM')
    // Stop the isolated group, including pip, the trainer and data loaders.
    const kill = (signal) => {
      try { process.kill(-entry.child.pid, signal) } catch (error) {
        if (error.code !== 'ESRCH') throw error
      }
    }
    kill('SIGTERM')
    const timer = setTimeout(() => kill('SIGKILL'), 10000)
    timer.unref()
    entry.child.once('close', () => clearTimeout(timer))
  }
  async function setup() {
    if (!supported) throw Error('Pair a 64-bit Linux runner on a machine with an NVIDIA GPU.')
    if (active) throw Error('Stop the active job before starting setup.')
    const release = acquire()
    const entry = active = { id: 'setup' }
    try {
      await mkdir(setupDir, { recursive: true, mode: 0o700 })
      await rm(join(setupDir, 'installed.json'), { force: true })
      await write(join(setupDir, 'progress.json'), { stage: 'Starting setup' })
      const child = entry.child = launch('setup', setupDir)
      let tail = ''
      child.stderr.on('data', (chunk) => { tail = (tail + chunk).slice(-1800) })
      child.once('error', () => { tail = 'Install Python 3.11 with venv and Git on the runner.' })
      child.once('close', async (code) => {
        try {
          const problem = entry.stopping ? 'Setup stopped. Choose Install to continue.'
            : code === 0 && await installed() ? '' : tail.trim() || 'Setup failed. Check disk space and retry.'
          await write(join(setupDir, 'progress.json'), { problem })
        } catch {
          // The next inspection will check the installation marker again.
        } finally {
          active = undefined
          release()
        }
      })
      return { installing: true }
    } catch (error) {
      active = undefined
      release()
      throw error
    }
  }
  async function metadata(key) {
    const dir = join(root, key)
    if (!(await lstat(dir).catch(() => null))?.isDirectory()) throw Error('Training job not found. Refresh saved jobs.')
    const info = await json(join(dir, 'job.json'))
    if (info.base !== recipe.model || toolkit !== (info.engine === 'ai-toolkit'))
      throw Error('Use the original base model for this job.')
    if (running.has(info.state) && active?.id !== key) info.state = 'interrupted'
    if (active?.id === key && active.stopping) info.state = 'stopping'
    return { ...info, id: key }
  }
  async function detail(key) {
    const dir = join(root, key)
    const info = await metadata(key)
    const progress = await json(join(dir, 'progress.json')).catch(() => ({}))
    const previews = toolkit ? join(dir, 'training', 'style', 'samples') : join(dir, 'training', 'preview')
    const frame = (await readdir(previews).catch(() => []))
      .filter((name) => toolkit ? name.endsWith('.png') : /^\d{7}_preview_image_preview\.png$/.test(name) && !name.startsWith('0000000_'))
      .sort().at(-1)
    const metrics = await json(join(dir, 'loss.json')).catch(() => ({}))
    return {
      ...info, stage: progress.stage,
      step: progress.step ?? metrics.step, loss: progress.loss ?? metrics.loss,
      sample: await readPicture(join(dir, 'output.png')) || (frame && await readPicture(join(previews, frame))),
      weights: await exists(join(dir, 'adapter.safetensors')),
      checkpoint: await exists(join(dir, 'latest.zip')), dataset: await exists(join(dir, 'images')),
    }
  }
  async function start(input) {
    if (!(await installed())) throw Error('Set up the local trainer and Z-Image base first.')
    if (active) throw Error('Wait for the current style job to finish.')
    const release = acquire()
    const fresh = input.action === 'submit'
    const key = fresh ? randomUUID() : input.id
    const dir = join(root, key)
    const entry = active = { id: key }
    try {
      let info
      if (fresh) {
        await mkdir(dir, { recursive: true, mode: 0o700 })
        info = await prepare(input, dir, model)
      } else {
        info = await metadata(key)
        if (input.action === 'resume' && (!await exists(join(dir, 'latest.zip')) ||
            !await exists(join(dir, 'images')) || await exists(join(dir, 'adapter.safetensors'))))
          throw Error('The saved checkpoint and original pictures are required to resume unfinished training.')
        if (toolkit && input.action === 'resume') {
          // Recover the last observations even if the runner exited before the close handler ran.
          const last = await json(join(dir, 'progress.json')).catch(() => null)
          if (last?.loss) await write(join(dir, 'loss.json'), last)
        }
        if (input.action === 'render') {
          if (!await exists(join(dir, 'adapter.safetensors'))) throw Error('Finish training before using this style.')
          await write(join(dir, 'sample.json'), { prompt: info.trigger + ' ' + input.prompt, seed: input.seed, scale: input.scale })
        }
      }
      delete info.problem
      info.state = input.action === 'render' ? 'generating' : 'training'
      await write(join(dir, 'job.json'), info)
      await write(join(dir, 'progress.json'), { stage: 'Starting' })
      // A fixed entrypoint in an isolated environment. Do not pass provider keys or
      // user-selected paths, and never let a training job start a model download.
      const child = entry.child = launch(input.action, dir)
      let tail = ''
      child.stderr.on('data', (chunk) => { tail = (tail + chunk.toString()).slice(-1000) })
      child.on('error', () => { tail = 'Cannot launch the trainer. Check the installation in Advanced.' })
      child.once('close', async (code) => {
        try {
          const output = input.action === 'render' ? 'output.png' : 'adapter.safetensors'
          if (entry.stopping) info.state = 'cancelled'
          else if (code === 0 && await exists(join(dir, output))) info.state = 'ready'
          else {
            info.state = 'failed'
            info.problem = tail.trim() || 'Check your installation, model files and available memory.'
          }
          if (input.action !== 'render') {
            const metrics = await json(join(dir, 'progress.json')).catch(() => null)
            if (metrics?.loss) await write(join(dir, 'loss.json'), metrics)
          }
          await write(join(dir, 'job.json'), info)
        } catch {
          // A failed disk write leaves a recoverable interrupted job, never a synthetic success.
        } finally {
          active = undefined
          release()
        }
      })
      return { ...info, id: key }
    } catch (e) {
      active = undefined
      release()
      if (fresh) await rm(dir, { recursive: true, force: true })
      throw e
    }
  }
  async function call(body, response) {
    const parsed = (toolkit ? toolkitRequests : requests).safeParse(body)
    if (!parsed.success) throw Error('Check your training settings, input images and permission.')
    const input = parsed.data
    if (input.action === 'setup') return setup()
    if (input.action === 'stopSetup') {
      if (active?.id !== 'setup') throw Error('Setup has already stopped. Refresh to see its status.')
      stop()
      return { stopping: true }
    }
    if (input.action === 'inspect') {
      const keys = await readdir(root).catch(() => [])
      const jobs = await Promise.all(keys.filter((key) => id.safeParse(key).success).map((key) => metadata(key).catch(() => null)))
      const progress = toolkit ? await json(join(setupDir, 'progress.json')).catch(() => ({})) : {}
      return {
        installed: await installed(), supported, installing: active?.id === 'setup',
        setupStage: active?.stopping ? 'Stopping' : progress.stage, setupProblem: progress.problem,
        jobs: jobs.filter(Boolean).sort((a, b) => b.at - a.at),
      }
    }
    if (['submit', 'resume', 'render'].includes(input.action)) return start(input)
    const key = input.id
    const dir = join(root, key)
    if (input.action === 'status') return detail(key)
    await metadata(key)
    if (input.action === 'cancel') {
      if (active?.id !== key || !active.child) throw Error('This job is no longer running.')
      stop()
      return { id: key, state: 'stopping' }
    }
    if (active?.id === key) throw Error('Stop this style job first.')
    if (input.action === 'delete' || input.action === 'deleteDataset') {
      await rm(input.action === 'delete' ? dir : join(dir, 'images'), { recursive: true, force: true })
      return { deleted: true }
    }
    const name = input.action === 'weights' ? 'adapter.safetensors' : 'latest.zip'
    const file = await open(join(dir, name), constants.O_RDONLY | constants.O_NOFOLLOW)
    const stream = file.createReadStream()
    response.writeHead(200, {
      'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store',
      'Content-Disposition': 'attachment; filename="' + name + '"',
    })
    response.once('close', () => stream.destroy())
    stream.on('error', () => response.destroy()).pipe(response)
  }
  return { call, close: stop }
}
