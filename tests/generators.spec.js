import { test, expect } from '@playwright/test'
import { generators, endpointFor } from '../web/src/tools/generator-catalog.js'
const image =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
test.beforeEach(async ({ page }) => {
  await page.route('https://**', (r) => r.abort())
  await page.route('https://api.fal.ai/v1/models?**', (route) => {
    const id = new URL(route.request().url()).searchParams.get('endpoint_id')
    const properties = {
      prompt: { type: 'string' },
      seed: { type: 'integer' },
      aspect_ratio: { type: 'string' },
      image_url: { type: 'string' },
      resolution: { type: 'string' },
      duration: { type: 'integer' },
      generate_audio: { type: 'boolean' },
    }
    const openapi = {
      paths: {
        '/internal/alias': {
          post: {
            requestBody: { content: { 'application/json': { schema: { type: 'object', properties } } } },
          },
        },
      },
    }
    return route.fulfill({ json: { models: [{ endpoint_id: id, metadata: {}, openapi }] } })
  })
})
test('tools directory exposes all 16 actions and the nine model composers route correctly on phones', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#tools')
  await expect(page.locator('.ft-cards a')).toHaveCount(16)
  await page.getByText('Browse the tools', { exact: true }).click()
  await expect(page.locator('.ft-set').first().locator('.ft-cards a')).toHaveCount(8)
  for (const t of generators) {
    await page.locator('.ft-cards [href="#tools/' + t.slug + '"]').click()
    const root = page.locator('[data-generator="' + t.slug + '"]')
    await expect(root).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
    await expect(root.locator('.fg-doc')).toHaveAttribute(
      'href',
      '#detail/' + encodeURIComponent(endpointFor(t, false)) + '/api',
    )
    await page.goBack()
    await expect(page.locator('.ft-directory')).toBeVisible()
  }
})
test('browser alternative renders a real image and exposes asset, download and Colab handoff', async ({
  page,
}) => {
  const calls = []
  await page.route('http://127.0.0.1:8789/**', (r) => {
    calls.push(r.request().url())
    return r.abort()
  })
  await page.goto('/#ai-image-generator')
  const form = page.locator('.fg-compose')
  await form.getByText('Landscape', { exact: true }).click()
  await form.getByLabel('Generation engine').selectOption('browser')
  await form.getByText('Generate image', { exact: true }).click()
  await expect(page.locator('.fg-output img')).toBeVisible()
  const w = await page.locator('.fg-output img').evaluate(async (el) => {
    await el.decode()
    return el.naturalWidth
  })
  expect(w).toBe(768)
  await page.locator('.fg-output').getByText('Save to Assets').click()
  await expect(page.locator('.fg-output')).toContainText('Saved to Assets')
  await form.getByText('Prepare Colab notebook').click()
  await expect(page.locator('#colab textarea')).toHaveValue(/Pine forest/)
  expect(calls).toEqual([])
})
test('paid generator uses separate quote and generation approvals, then tracks the returned id', async ({
  page,
}) => {
  const calls = []
  await page.route('http://127.0.0.1:8789/**', (route) => {
    const r = route.request()
    if (r.url().endsWith('/status')) return route.fulfill({ json: { providers: ['fal'], models: [] } })
    const body = r.postDataJSON()
    calls.push(body)
    const json = r.url().endsWith('/estimate')
      ? { currency: 'USD', status: 'complete', cost_total: 0.05 }
      : {
          submit: { request_id: 'job123' },
          status: { status: 'COMPLETED' },
          result: { data: { images: [{ url: image }] } },
        }[body.action]
    return route.fulfill({ json })
  })
  await page.goto('/#tools/kling-image-4')
  const form = page.locator('.fg-compose')
  await form.getByLabel('Image prompt').fill('Studio shot')
  await form.getByLabel('Reference image').setInputFiles('docs/real-runs/subjects/portrait.jpg')
  await expect(form.getByText('Remove image')).toBeVisible()
  const submit = form.getByText('Generate image', { exact: true })
  await submit.click()
  await page.locator('[data-route="advanced"]').click()
  if (!(await page.locator('#manual').evaluate((el) => el.open)))
    await page.locator('#manual summary').click()
  await page.locator('#token').fill('temporary-test-pairing-token')
  await page.locator('#pair button').click()
  await expect(page.locator('#hardware')).toBeVisible()
  await page.locator('#close').click()
  page.once('dialog', (d) => d.accept())
  await form.getByText('Estimate cost').click()
  await expect(form).toContainText('$0.050000')
  expect(calls).toHaveLength(1)
  page.once('dialog', (d) => d.dismiss())
  await submit.click()
  await expect(form).toContainText('Cancelled before sending')
  expect(calls).toHaveLength(1)
  page.once('dialog', (d) => d.accept())
  await submit.click()
  await expect(page.locator('.fg-output img')).toHaveAttribute('src', image)
  expect(calls.map((c) => c.action)).toEqual([undefined, 'submit', 'status', 'result'])
  expect(calls[1]).toMatchObject({
    endpoint: 'kling/v4/image-to-image',
    input: { prompt: 'Studio shot', image_url: expect.stringMatching(/^data:image\/jpeg/), resolution: '2K' },
  })
  await expect(form).toContainText('job123')
  expect(calls[0].input).toEqual(calls[1].input)
  await expect(form.getByText('Check charge')).toHaveAttribute('href', /^#requests\//)
})
test('reference video protects the original file, fills local controls and transfers to the hosted form', async ({
  page,
}) => {
  await page.goto('/#tools/grok-imagine-free')
  const form = page.locator('.fg-compose')
  await form.getByLabel('Video prompt').fill('Camera moves right')
  await form.getByText('Generate video').click()
  await expect(form).toContainText('Choose a starting image')
  await form.getByLabel('Reference image').setInputFiles('docs/real-runs/subjects/portrait.jpg')
  await expect(form.getByText('Remove image')).toBeVisible()
  expect(
    await page
      .locator('.ft-local-video')
      .getByLabel('Start frame')
      .evaluate((i) => i.files[0]?.name),
  ).toBe('portrait.jpg')
  await form.getByText('Model options and cost estimate').click()
  await form.getByText('Review in Playground').click()
  await expect(page.locator('#fields textarea').first()).toHaveValue('Camera moves right')
  await expect(page.locator('#fields .attachment-value').first()).toHaveValue(/^data:image\/jpeg/)
})

test('API reference switches queue examples, navigates to fields and exports its published schema', async ({
  page,
}) => {
  await page.goto('/#detail/kling%2Fv4%2Ftext-to-image/api')
  const root = page.locator('.api-manual')
  await expect(root.locator('.am-first pre')).toContainText('fal.subscribe')
  await expect(root.locator('aside button')).toHaveCount(11)
  await root.locator('aside').getByRole('button', { name: 'Other types' }).click()
  await expect(root.locator('[data-step=types]')).toBeFocused()
  await root.getByLabel('Code language').selectOption('Python')
  await expect(root.locator('.am-first pre')).toContainText('fal_client.subscribe')
  await root.locator('.am-tabs').getByRole('button', { name: 'cURL' }).click()
  await expect(root.locator('[data-step=status] pre')).toContainText('$STATUS_URL')
  await expect(root.getByLabel('Code language')).toHaveValue('cURL')
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  }
  await expect(page.locator('#detail .tabs')).toBeHidden()
  await page.getByLabel('Model details and tabs').click()
  await expect(page.locator('#detail .tabs')).toBeVisible()
  await root.getByLabel('Go to API section').selectOption('input')
  await expect(root.locator('[data-step=input]')).toBeFocused()
  const event = page.waitForEvent('download')
  await root.getByRole('button', { name: 'Download input schema' }).click()
  const download = await event
  expect(download.suggestedFilename()).toBe('kling-v4-text-to-image-input.json')
  const content = await (await download.createReadStream()).toArray()
  expect(JSON.parse(Buffer.concat(content).toString()).properties.prompt).toMatchObject({ type: 'string' })
})

test('text-only video opens the actual text endpoint and a new reference locks frame shape', async ({ page }) => {
  await page.goto('/#tools/grok-imagine-free')
  const form = page.locator('.fg-compose')
  await form.getByLabel('Video prompt').fill('A cloud crosses a ridge')
  await form.getByText('Model options and cost estimate').click()
  await form.getByLabel('Use text only').check()
  await form.locator('.fg-ratios label').nth(1).click()
  const tool = generators.find((t) => t.slug === 'grok-imagine-free')
  const reference = page.locator('.fg-doc')
  await expect(reference).toHaveAttribute('href', '#detail/' + encodeURIComponent(tool.endpoint) + '/api')
  await form.getByLabel('Use text only').uncheck()
  await form.getByLabel('Reference image').setInputFiles('docs/real-runs/subjects/portrait.jpg')
  await expect(form.getByText('Remove image')).toBeVisible()
  await expect(reference).toHaveAttribute('href', '#detail/' + encodeURIComponent(tool.reference) + '/api')
  const files = (name) => page.locator('.ft-clip [name=' + name + ']').evaluate((el) => el.files.length)
  expect(await files('photos')).toBe(1)
  expect(await files('movie')).toBe(0)
  await expect(form.locator('.fg-ratios')).toBeHidden()
  await expect(form.getByText('Shape follows the first frame')).toBeVisible()
})

test('saving a generator preserves edits and output bytes after reloading without submitting again', async ({ page }) => {
  await page.goto('/#tools/kling-image-4')
  const form = page.locator('.fg-compose')
  const output = page.locator('.fg-output img')
  await form.getByLabel('Generation engine').selectOption('browser')
  await form.getByLabel('Image prompt').fill('Morning lake')
  await form.locator('.fg-ratios label').nth(1).click()
  await form.getByText('Generate image', { exact: true }).click()
  await expect(output).toBeVisible()
  const bytes = await output.getAttribute('src')
  await form.getByText('Undo', { exact: true }).click()
  await expect(output).toHaveCount(0)
  await form.getByText('Redo', { exact: true }).click()
  await expect(output).toHaveAttribute('src', bytes)
  await form.getByText('Save edit', { exact: true }).click()
  await expect(form).toContainText('Saved in this browser')
  await page.reload()
  await form.getByText('Reopen edit', { exact: true }).click()
  await expect(output).toHaveAttribute('src', bytes)
  await expect(form.getByLabel('Image prompt')).toHaveValue('Morning lake')
  await expect(form.locator('[name=ratio]:checked')).toHaveValue('4:3')
  await expect(form.getByLabel('Generation engine')).toHaveValue('browser')
})
