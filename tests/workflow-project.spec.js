import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { unzipSync, strFromU8, zipSync } from 'fflate'

for (const width of [390, 1440])
  test(
    'pack a photo edit, reopen on a clean device and verify output bytes at ' + width,
    async ({ page, browser, baseURL }) => {
      test.setTimeout(60000)
      await page.setViewportSize({ width, height: 900 })
      await page.route('https://**', (r) => r.abort())
      await page.goto('/#workflows')
      const root = page.locator('#workflows')
      await root.getByLabel('Open workflow').selectOption('photo')
      const pick = page.waitForEvent('filechooser')
      await root.locator('[data-upload]').click()
      await (await pick).setFiles('docs/real-runs/workflow.png')
      await expect(root.getByRole('status')).toContainText('Added to Assets')
      await root.locator('[data-run]').click()
      await expect(root.getByRole('status')).toContainText('Completed')
      const original = await root.locator('img').getAttribute('src')
      await root.locator('[data-keep]').click()
      await expect(root.getByRole('status')).toContainText('Saved to Assets')
      await expect(root.locator('[data-keep]')).toHaveText('View in Assets')
      const download = page.waitForEvent('download')
      page.once('dialog', (dialog) => dialog.accept())
      await root.locator('[data-pack]').click()
      const file = await download
      const packed = unzipSync(await readFile(await file.path()))
      expect(file.suggestedFilename()).toMatch(/\.zip$/)
      expect(strFromU8(packed['project.json'])).not.toContain('workflow.png')
      const meta = JSON.parse(strFromU8(packed['project.json']))
      const reference = meta.graph.nodes.find((n) => n.type === 'asset')
      expect(reference.model).toBe('inputs/' + reference.id + '.png')
      expect(meta.references[0].path).toBe(reference.model)
      expect(Buffer.from(packed[reference.model])).toEqual(await readFile('docs/real-runs/workflow.png'))
      expect(Object.keys(packed).some((k) => k.startsWith('outputs/'))).toBeTruthy()
      const clean = await browser.newPage({ baseURL, viewport: { width, height: 900 } })
      try {
        await clean.route('https://**', (r) => r.abort())
        await clean.goto('/#workflows')
        const fresh = clean.locator('#workflows')
        const offered = clean.waitForEvent('dialog')
        await fresh.locator('input[type=file]').setInputFiles(await file.path())
        // The name is unchanged before the question appears, so wait for the question itself.
        await (await offered).dismiss()
        await expect(fresh.getByLabel('Workflow name')).toHaveValue('Golden hour')
        packed[reference.model][30] ^= 1
        await fresh.locator('input[type=file]').setInputFiles({
          name: 'broken.zip',
          mimeType: 'application/zip',
          buffer: Buffer.from(zipSync(packed, { level: 0 })),
        })
        await expect(fresh.getByRole('status')).toContainText('changed')
        await expect(fresh.getByLabel('Workflow name')).toHaveValue('Golden hour')
        clean.once('dialog', (d) => d.accept())
        await fresh.locator('input[type=file]').setInputFiles(await file.path())
        await expect(fresh.getByLabel('Workflow name')).toHaveValue('Photo treatment')
        await expect(fresh.locator('img')).not.toHaveAttribute('src')
        await fresh.locator('[data-run]').click()
        await expect(fresh.getByRole('status')).toContainText('Completed')
        expect(await fresh.locator('img').getAttribute('src')).toEqual(original)
        await fresh.getByLabel('Color grade preset').selectOption('Cool')
        const changed = clean.waitForEvent('download')
        clean.once('dialog', (d) => d.accept())
        await fresh.locator('[data-pack]').click()
        const smaller = unzipSync(await readFile(await (await changed).path()))
        expect(Object.keys(smaller).filter((n) => n.startsWith('outputs/'))).toHaveLength(0)
        expect(await clean.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      } finally {
        await clean.close()
      }
      await root.locator('[data-keep]').click()
      await expect(page.locator('.oc-detail img')).toHaveAttribute('src', original)
    },
  )

test('local film runs from the restored graph and retries video independently with protocol fixtures', async ({
  page,
}) => {
  test.setTimeout(90000)
  const [still, movie, wav] = await Promise.all(
    ['workflow.png', 'story.mp4', 'speech.wav'].map((f) => readFile('docs/real-runs/' + f)),
  )
  const calls = []
  const name = 'Z-Image Turbo'
  const status = {
    comfy: true,
    providers: ['comfyui'],
    models: [name],
    recommendation: { name, id: 'z-image', license: 'Apache-2.0', installed: true },
  }
  let retry = false
  await page.route('https://**', (r) => r.abort())
  await page.route('**/speech-worker-*.js', (r) =>
    r.fulfill({
      contentType: 'text/javascript',
      body:
        'self.onmessage=()=>self.postMessage({blob:new Blob([Uint8Array.from(atob("' +
        wav.toString('base64') +
        '"),x=>x.charCodeAt(0))],{type:"audio/wav"})})',
    }),
  )
  await page.route('http://127.0.0.1:8789/**', (r) => {
    if (r.request().url().endsWith('/status')) return r.fulfill({ json: status })
    const data = r.request().postDataJSON()
    calls.push(data)
    if (data.provider === 'comfyui')
      return r.fulfill({ json: { image: 'data:image/png;base64,' + still.toString('base64') } })
    return r.fulfill({
      json: {
        inspect: { ready: true },
        submit: { id: 'video' },
        status: retry
          ? { state: 'completed', video: 'data:video/mp4;base64,' + movie.toString('base64') }
          : { state: 'failed', reason: 'Lost connection' },
      }[data.action],
    })
  })
  await page.goto('/#workflows/film')
  const root = page.locator('#workflows')
  await expect(root.locator('.drawflow-node')).toHaveCount(13)
  await root.locator('[data-save]').click()
  await page.reload()
  await root.getByLabel('Open workflow').selectOption('0')
  await expect(root.getByLabel('Image size', { exact: true })).toHaveValue('square')
  await page.locator('#connect').click()
  if (!(await page.locator('#manual').evaluate((e) => e.open))) await page.locator('#manual summary').click()
  await page.locator('#token').fill('temporary-test-pairing-token')
  await page.locator('#pair button').click()
  await expect(page.locator('#hardware')).toBeVisible()
  await page.locator('#close').click()
  page.once('dialog', (d) => d.dismiss())
  await root.locator('[data-run]').click()
  expect(calls).toHaveLength(0)
  page.on('dialog', (d) => d.accept())
  await root.locator('[data-run]').click()
  await expect(root.getByRole('status')).toContainText('Lost connection', { timeout: 15000 })
  await expect(root.locator('img')).toBeVisible()
  await expect(root.locator('audio')).toBeVisible()
  expect(calls[0]).toMatchObject({
    model: name,
    width: 768,
    height: 768,
    quality: 'full',
    provider: 'comfyui',
  })
  expect(calls.find((c) => c.action === 'submit').images[0]).toMatch(/^data:image\/png/)
  retry = true
  await root.getByText('Retry failed steps').click()
  await expect(root.getByRole('status')).toContainText('Completed · 3 outputs · 10 reused', {
    timeout: 30000,
  })
  expect(calls.filter((c) => c.provider === 'comfyui')).toHaveLength(1)
  await expect.poll(() => root.locator('video').evaluate((v) => v.readyState)).toBeGreaterThanOrEqual(2)
  const download = page.waitForEvent('download')
  await root.locator('.wan [data-original]').click()
  expect(await readFile(await (await download).path())).toEqual(movie)
  await root.getByLabel('Make speech preset').selectOption('Emma')
  await root.locator('[data-replay]').click()
  await expect(root.getByRole('status')).toContainText('Completed · 3 outputs · 9 reused', { timeout: 30000 })
  expect(calls.filter((c) => c.action === 'submit')).toHaveLength(2)
})

test('all connected image and motion starters reach output with deterministic provider contracts and consent', async ({
  page,
}) => {
  test.setTimeout(90000)
  const image = 'data:image/png;base64,' + (await readFile('docs/real-runs/workflow.png')).toString('base64')
  const video = 'data:video/mp4;base64,' + (await readFile('docs/real-runs/story.mp4')).toString('base64')
  const calls = []
  const name = 'Z-Image Turbo'
  let current
  await page.route('https://**', (r) => r.abort())
  await page.route('https://api.fal.ai/v1/models?**', (r) => {
    const endpoint_id = new URL(r.request().url()).searchParams.get('endpoint_id')
    const schema = {
      type: 'object',
      properties: { prompt: { type: 'string' }, image_url: { type: 'string' } },
    }
    const openapi = {
      paths: {
        ['/' + endpoint_id]: { post: { requestBody: { content: { 'application/json': { schema } } } } },
      },
    }
    return r.fulfill({ json: { models: [{ endpoint_id, metadata: {}, openapi }] } })
  })
  await page.route('http://127.0.0.1:8789/**', (r) => {
    const url = new URL(r.request().url())
    const body = r.request().postDataJSON()
    if (url.pathname === '/status')
      return r.fulfill({
        json: {
          providers: ['comfyui', 'fal', 'replicate', 'imagineart'],
          models: [name],
          comfy: true,
          recommendation: { name, license: 'Apache-2.0', installed: true, id: 'z-image' },
        },
      })
    if (body.action === 'summary') return r.fulfill({ json: { apps: [{ name: 'mountains', rev: 2 }] } })
    calls.push(body)
    if (url.pathname === '/generate') return r.fulfill({ json: { image } })
    if (url.pathname === '/control')
      return r.fulfill({ json: body.action === 'submit' ? { id: 'job' } : { status: 'completed', image } })
    if (url.pathname === '/local-video')
      return r.fulfill({
        json: { inspect: { ready: true }, submit: { id: 'job' }, status: { state: 'completed', video } }[
          body.action
        ],
      })
    return r.fulfill({
      json: {
        submit: { request_id: 'job' },
        status: { status: 'COMPLETED' },
        result: { data: current === 'movie' ? { video: { url: video } } : { images: [{ url: image }] } },
      }[body.action],
    })
  })
  await page.goto('/#workflows')
  await page.locator('#connect').click()
  if (!(await page.locator('#manual').evaluate((e) => e.open))) await page.locator('#manual summary').click()
  await page.locator('#token').fill('temporary-test-pairing-token')
  await page.locator('#pair button').click()
  await expect(page.locator('#hardware')).toBeVisible()
  await page.locator('#close').click()
  const root = page.locator('#workflows')
  for (current of [
    'comfyui',
    'localEdit',
    'fal',
    'replicate',
    'imagineart',
    'deployment',
    'movie',
    'remix',
    'ltx',
    'wan',
  ]) {
    await test.step(current, async () => {
      calls.length = 0
      await root.getByLabel('Open workflow').selectOption(current)
      if (current === 'deployment')
        await root.getByLabel('Local endpoint', { exact: true }).selectOption('mountains')
      if (current === 'localEdit') await root.getByLabel('Image size', { exact: true }).selectOption('tall')
      if (!['comfyui', 'deployment', 'imagineart'].includes(current)) {
        page.once('dialog', (d) => d.dismiss())
        await root.locator('[data-run]').click()
        expect(calls).toEqual([])
        page.once('dialog', (d) => d.accept())
      }
      await root.locator('[data-run]').click()
      if (current === 'imagineart') {
        // Paid ImagineArt steps run only from the app, not from a browser paired by hand.
        await expect(root.getByRole('status')).toContainText('Open the app to use your key')
        expect(calls).toEqual([])
        return
      }
      await expect(root.getByRole('status')).toContainText('Completed · 1 output', { timeout: 10000 })
      expect(calls.length).toBeGreaterThan(0)
      if (current === 'localEdit')
        expect(calls.at(-1)).toMatchObject({
          image: expect.stringMatching(/^data:image/),
          quality: 'full',
          width: 576,
          height: 1024,
          strength: 0.65,
        })
      if (['movie', 'wan', 'ltx'].includes(current)) {
        await expect.poll(() => root.locator('video').evaluate((v) => v.readyState)).toBeGreaterThanOrEqual(2)
        if (current === 'movie') expect(calls[0].input.image_url).toMatch(/^data:image/)
        else expect(calls.find((c) => c.action === 'submit').images).toHaveLength(1)
      } else await expect.poll(() => root.locator('img').evaluate((img) => img.naturalWidth)).toBe(512)
    })
  }
})

test('automatic export keeps the voice when AAC is unavailable and explicit choices are preserved', async ({
  page,
}) => {
  test.setTimeout(60000)
  await page.addInitScript(() => {
    const support = AudioEncoder.isConfigSupported.bind(AudioEncoder)
    AudioEncoder.isConfigSupported = async (config) =>
      config.codec === 'mp4a.40.2' ? { supported: false, config } : support(config)
  })
  await page.route('https://**', (r) => r.abort())
  const wav = await readFile('docs/real-runs/speech.wav')
  await page.route('**/speech-worker-*.js', (r) =>
    r.fulfill({
      contentType: 'text/javascript',
      body:
        'self.onmessage=()=>self.postMessage({blob:new Blob([Uint8Array.from(atob("' +
        wav.toString('base64') +
        '"),x=>x.charCodeAt(0))],{type:"audio/wav"})})',
    }),
  )
  await page.goto('/#workflows/story')
  const root = page.locator('#workflows')
  await expect(root.locator('[data-format]')).toHaveValue('auto')
  await root.getByLabel('Remove Mini Pixel Art').click()
  await root.locator('[data-run]').click()
  await expect(root.getByRole('status')).toContainText('Completed · 1 output', { timeout: 30000 })
  await expect(root.locator('video+a')).toHaveAttribute('download', 'workflow.webm')
  expect(
    await root
      .locator('video')
      .evaluate(
        async (v) =>
          (
            await new OfflineAudioContext(1, 1, 48000).decodeAudioData(
              await (await fetch(v.src)).arrayBuffer(),
            )
          ).duration,
      ),
  ).toBeGreaterThan(1)
  await root.locator('[data-format]').selectOption('mp4')
  await root.locator('[data-replay]').click()
  await expect(root.getByRole('status')).toContainText('AAC audio encoding is unavailable')
})
