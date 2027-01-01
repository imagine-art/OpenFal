import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
test.beforeEach(async ({ page }) => {
  await page.route('https://**', (r) => r.abort())
})
async function connect(page, template, provider, handle) {
  await page.route('http://127.0.0.1:8789/**', (r) =>
    r.request().url().endsWith('/status')
      ? r.fulfill({ json: { providers: [provider], comfy: provider === 'comfyui', models: [] } })
      : r.fulfill({ json: handle(r.request().postDataJSON()) }),
  )
  await page.goto('/#workflows/' + template)
  await page.locator('#connect').click()
  await page.locator('[data-route="advanced"]').click()
  if (!(await page.locator('#manual').evaluate((el) => el.open)))
    await page.locator('#manual summary').click()
  await page.locator('#token').fill('temporary-test-pairing-token')
  await page.locator('#pair button').click()
  await expect(page.locator('#hardware')).toBeVisible()
  await page.locator('#close').click()
  return page.locator('#workflows')
}
test('render two scenes in-browser, export graph and change size and codec without rerunning inputs', async ({
  page,
}) => {
  await page.goto('/#workflows/clip')
  const root = page.locator('#workflows'),
    v = root.locator('video'),
    status = root.getByRole('status')
  await expect(root.locator('.main-path')).toHaveCount(4)
  await root.locator('[data-run]').click()
  await expect(status).toContainText('Completed · 1 output', { timeout: 15000 })
  await expect
    .poll(() => v.evaluate((el) => [el.videoWidth, el.videoHeight, Math.round(el.duration)]))
    .toEqual([1280, 720, 6])
  await expect(root.locator('.videoOutput a')).toHaveAttribute('download', 'workflow.mp4')
  await root.locator('[data-shape]').selectOption('9:16')
  await root.locator('[data-format]').selectOption('webm')
  await root.locator('[data-seconds]').selectOption('2')
  await root.locator('[data-replay]').click()
  await expect(status).toContainText('Completed · 1 output · 3 reused', { timeout: 15000 })
  await expect
    .poll(() => v.evaluate((el) => [el.videoWidth, el.videoHeight, Math.round(el.duration)]))
    .toEqual([720, 1280, 4])
  await expect(root.locator('.videoOutput a')).toHaveAttribute('download', 'workflow.webm')
  const downloading = page.waitForEvent('download')
  await root.locator('[data-export]').click()
  const file = await (await downloading).path()
  const { nodes, edges } = JSON.parse(await readFile(file))
  const findId = (type) => nodes.find((n) => n.type === type).id
  expect(edges).toContainEqual([findId('browser'), findId('clip'), 2])
  await root.locator('[data-seconds]').selectOption('5')
  await root.locator('[type=file]').setInputFiles(file)
  await expect(root.locator('[data-seconds]')).toHaveValue('2')
  await expect(root.locator('[data-shape]')).toHaveValue('9:16')
  await expect(root.locator('[data-format]')).toHaveValue('webm')
})
test('inspect the local graph before uploading any frames', async ({ page }) => {
  const calls = []
  const root = await connect(page, 'ltx', 'comfyui', (body) => {
    calls.push(body)
    return { ready: false, nodes: [], files: [{ file: 'missing.safetensors', installed: false }] }
  })
  page.once('dialog', (d) => d.accept())
  await root.locator('[data-run]').click()
  await expect(root.getByRole('status')).toContainText('missing.safetensors')
  expect(calls).toEqual([{ action: 'inspect', count: 1 }])
})
test('consent covers prompt and attached pixels, changes can reuse a paid edit', async ({ page }) => {
  const calls = []
  const image =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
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
  const root = await connect(page, 'remix', 'fal', (body) => {
    calls.push(body)
    return {
      submit: { request_id: 'job123' },
      status: { status: 'COMPLETED' },
      result: { data: { images: [{ url: image }] } },
    }[body.action]
  })
  page.once('dialog', (d) => d.dismiss())
  await root.locator('[data-run]').click()
  expect(calls).toHaveLength(0)
  page.once('dialog', (d) => d.accept())
  await root.locator('[data-run]').click()
  await expect(root.getByRole('status')).toContainText('1 output')
  expect(calls.map((c) => c.action)).toEqual(['submit', 'status', 'result'])
  expect(calls[0]).toMatchObject({
    input: {
      prompt: 'Change the time of day to blue hour.',
      image_url: expect.stringMatching(/^data:image\//),
    },
  })
  await root.locator('[data-replay]').click()
  await expect(root.getByRole('status')).toContainText('5 reused')
  expect(calls).toHaveLength(3)
})
test('phone step editor connects without dragging and preserves the graph when rotated', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#workflows/clip')
  const root = page.locator('#workflows')
  const step = root.locator('.wf-steps .clip')
  await expect(step.getByLabel('First frame from')).toHaveValue(/\d+/)
  await expect(step.getByLabel('Text from')).toHaveValue(/\d+/)
  expect(await step.evaluate((n) => n.getBoundingClientRect().width)).toBeGreaterThan(300)
  await step.getByLabel('First frame from').selectOption('')
  await root.locator('[data-run]').click()
  await expect(root.getByRole('status')).toContainText('unused Landscape Studio')
  await step.getByLabel('First frame from').selectOption({ index: 1 })
  await root.getByLabel('Prompt', { exact: true }).last().fill('Light returns')
  await root.getByText('Show graph', { exact: true }).click()
  await expect(root.locator('.main-path')).toHaveCount(4)
  await root.getByText('Edit steps', { exact: true }).click()
  await expect(step.getByLabel('First frame from')).toHaveValue(/\d+/)
  await root.locator('[data-run]').click()
  await expect(root.getByRole('status')).toContainText('Completed · 1 output', { timeout: 15000 })
  await page.setViewportSize({ width: 1240, height: 900 })
  await expect(root.locator('.wf-steps')).toHaveCount(0)
  await expect(root.getByLabel('Prompt', { exact: true }).last()).toHaveValue('Light returns')
  await expect(root.locator('video')).toBeVisible()
  await root.locator('[data-replay]').click()
  await expect(root.getByRole('status')).toContainText('5 reused')
})
test('leaving the graph while a schema loads prevents a later paid submission', async ({ page }) => {
  const calls = []
  const root = await connect(page, 'remix', 'fal', (body) => {
    calls.push(body)
    return {}
  })
  let resume, loaded
  const hold = new Promise((resolve) => {
    resume = resolve
  })
  const request = new Promise((resolve) => {
    loaded = resolve
  })
  await page.route('https://api.fal.ai/v1/models?**', async (r) => {
    loaded()
    await hold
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
    await r.fulfill({ json: { models: [{ endpoint_id, metadata: {}, openapi }] } })
  })
  page.once('dialog', (d) => d.accept())
  await root.locator('[data-run]').click()
  await request
  await page.goto('/#tools')
  await expect(root).toBeHidden()
  resume()
  await expect(root.getByRole('status', { includeHidden: true })).toContainText('Stopped')
  expect(calls).toHaveLength(0)
})
test('Alpine postcard needs a paired GPU and can switch to browser resizing', async ({ page }) => {
  await page.goto('/#workflows/postcard')
  const root = page.locator('#workflows')
  await root.locator('[data-run]').click()
  await page.locator('[data-route="advanced"]').click()
  await expect(page.locator('#automaticChoice')).toBeVisible()
  await expect(page.locator('#token')).toBeHidden()
  await page.locator('#close').click()
  await root.getByLabel('Upscale preset').selectOption('2')
  await root.locator('[data-run]').click()
  await expect(root.getByRole('status')).toContainText('Completed · 2 outputs', { timeout: 15000 })
  await expect.poll(() => root.locator('video').evaluate((v) => Math.round(v.duration))).toBe(6)
  const still = root.locator('.output img')
  await expect
    .poll(() => still.evaluate((img) => [img.naturalWidth, img.naturalHeight]))
    .toEqual([1536, 1024])
})

test('postcard can switch to local model generation and retain its prompt, clip, and output wiring', async ({ page }) => {
  await page.goto('/#workflows/postcard')
  const root = page.locator('#workflows')
  const prompt = root.getByLabel('Prompt', { exact: true }).first()
  await prompt.fill('Moonlit valley with willow trees')
  await root.locator('[data-swap]').click()
  await page.locator('[data-route="advanced"]').click()
  await expect(page.locator('#automaticChoice')).toBeVisible()
  await page.locator('#close').click()
  await expect(root.getByLabel('Image size', { exact: true })).toHaveValue('wide')
  await expect(prompt).toHaveValue('Moonlit valley with willow trees')
  const pending = page.waitForEvent('download')
  await root.locator('[data-export]').click()
  const graph = JSON.parse(await readFile(await (await pending).path()))
  const model = graph.nodes.find((n) => n.type === 'comfyui')
  expect(model.size).toBe('wide')
  const upscale = graph.nodes.find((n) => n.type === 'upscale')
  expect(graph.edges).toContainEqual([model.id, upscale.id])
  expect(graph.edges.filter(([id]) => id === upscale.id)).toHaveLength(2)
  await root.locator('[data-swap]').click()
  await expect(root.locator('.drawflow-node.browser')).toHaveCount(1)
  await expect(prompt).toHaveValue('Moonlit valley with willow trees')
})

test('save a rendered movie, reopen with its actual file, then clear it', async ({ page }) => {
  await page.goto('/#workflows/clip')
  const root = page.locator('#workflows')
  await root.locator('[data-save]').click()
  await expect(root.getByRole('status')).toContainText('Saved in this browser')
  await root.locator('[data-run]').click()
  // The save message also says "Completed steps", so wait for the finished run itself.
  await expect(root.getByRole('status')).toContainText('Completed · 1 output', { timeout: 30000 })
  const bytes = () => root.locator('video').evaluate(async (v) => Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', await (await fetch(v.src)).arrayBuffer())),
  ))
  const before = await bytes()
  await page.reload()
  await root.getByLabel('Open workflow').selectOption('0')
  await expect(root.getByRole('status')).toContainText('Restored 5 steps')
  await expect(root.locator('video')).toBeVisible()
  expect(await bytes()).toEqual(before)
  await root.locator('[data-replay]').click()
  await expect(root.getByRole('status')).toContainText('5 reused')
  page.once('dialog', (d) => d.accept())
  await root.locator('[data-clear-progress]').click()
  await expect(root.locator('video')).not.toHaveAttribute('src')
  await page.reload()
  await root.getByLabel('Open workflow').selectOption('0')
  await expect(root.locator('[data-clear-progress]')).toBeHidden()
  await expect(root.locator('video')).not.toHaveAttribute('src')
})
