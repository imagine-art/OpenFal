import { test, expect } from '@playwright/test'
const image = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
test.beforeEach(async ({ page }) => {
  await page.route('https://**', (route) => route.abort())
  await page.route('https://api.fal.ai/v1/models?**', (route) => {
    const id = new URL(route.request().url()).searchParams.get('endpoint_id')
    const data = {
      type: 'object',
      required: ['prompt', 'image_url'],
      properties: {
        prompt: { type: 'string' },
        image_url: { type: 'string' },
        image_urls: { type: 'array', items: { type: 'string' }, maxItems: 2 },
      },
    }
    return route.fulfill({
      json: {
        models: [
          {
            endpoint_id: id,
            metadata: { category: 'image-to-image' },
            openapi: {
              paths: {
                ['/' + id]: { post: { requestBody: { content: { 'application/json': { schema: data } } } } },
              },
            },
          },
        ],
      },
    })
  })
})
test('all models, compare schemas, saved list, search and mobile layout', async ({ page }) => {
  await page.goto('/#explore')
  await page.locator('#all').click()
  const root = page.locator('#models')
  await expect(root.locator('article')).toHaveCount(24)
  await root.getByText('+ Compare').first().click()
  await root.getByText('+ Compare').first().click()
  await root.getByText('Compare (2/4)').click()
  await expect(root.locator('dialog section')).toHaveCount(2)
  await expect(root.locator('dialog section').first()).toContainText('image_urls')
  await page.keyboard.press('Escape')
  await root.locator('input').fill('fal-ai/codeformer')
  await expect(root.locator('article')).toHaveCount(1)
  await root.locator('.model-save').click()
  await root.getByRole('button', { name: 'Reset', exact: true }).click()
  await root.locator('.directory-search button').first().click()
  await page.reload()
  await expect(root.locator('article')).toHaveCount(1)
  await expect(root.locator('article')).toContainText('fal-ai/codeformer')
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})
test('file input and arrays, JSON and tabs preserve the draft, result edits locally and recovers without resubmission', async ({
  page,
}) => {
  const calls = []
  await page.route('http://127.0.0.1:8789/**', (route) => {
    if (route.request().url().endsWith('/status'))
      return route.fulfill({ json: { providers: ['fal'], models: [] } })
    const data = route.request().postDataJSON()
    calls.push(data)
    return route.fulfill({
      json: {
        submit: { request_id: 'mock-job' },
        status: { status: 'COMPLETED' },
        result: { data: { images: [{ url: 'https://example.com/test.png' }] } },
      }[data.action],
    })
  })
  await page.route('https://example.com/test.png', (route) =>
    route.fulfill({
      contentType: 'image/png',
      body: Buffer.from(image, 'base64'),
      headers: { 'Access-Control-Allow-Origin': '*' },
    }),
  )
  await page.goto('/#detail/demo%2Fmodel')
  const file = { name: 'portrait.png', mimeType: 'image/png', buffer: Buffer.from(image, 'base64') }
  await page.locator('#fields textarea').first().fill('Sunlit')
  await page.getByLabel('Upload image_url', { exact: true }).setInputFiles(file)
  await page.locator('#fields summary').click()
  await page.getByLabel('Upload image_urls', { exact: true }).setInputFiles([file, file])
  await expect(page.locator('.attachment-previews img')).toHaveCount(3)
  await page.locator('#mode').selectOption('JSON')
  await expect(page.getByLabel('Model input JSON')).toHaveValue(/data:image\/png/)
  await page.locator('#detail .tabs a').nth(1).click()
  await expect(page.locator('.reference')).toBeVisible()
  await page.locator('#detail .tabs a').first().click()
  await expect(page.locator('.attachment-previews img')).toHaveCount(3)
  await page.locator('#connect').click()
  await page.locator('[data-route="advanced"]').click()
  if (!(await page.locator('#manual').evaluate((el) => el.open)))
    await page.locator('#manual summary').click()
  await page.locator('#token').fill('temporary-test-pairing-token')
  await page.locator('#pair button').click()
  await expect(page.locator('#hardware')).toBeVisible()
  await page.locator('#close').click()
  page.once('dialog', (d) => d.dismiss())
  await page.locator('.remoteForm .primary').click()
  expect(calls).toHaveLength(0)
  page.once('dialog', (d) => d.accept())
  await page.locator('.remoteForm .primary').click()
  await page.locator('#remoteOutput').getByText('Edit', { exact: true }).click()
  await expect(page).toHaveURL(/#editor\//)
  expect(calls[0].input.image_urls).toHaveLength(2)
  await page.goto('/#jobs')
  await page.reload()
  await expect(page.locator('#priorRequests')).toContainText('demo/model')
  await page.locator('#connect').click()
  await page.locator('[data-route="advanced"]').click()
  if (!(await page.locator('#manual').evaluate((el) => el.open)))
    await page.locator('#manual summary').click()
  await page.locator('#token').fill('temporary-test-pairing-token')
  await page.locator('#pair button').click()
  await expect(page.locator('#hardware')).toBeVisible()
  await page.locator('#close').click()
  await page.locator('#priorRequests button').first().click()
  await expect(page.locator('#records img')).toBeVisible()
  expect(calls.map((c) => c.action)).toEqual(['submit', 'status', 'result', 'status', 'result'])
})
test('Explore per-section controls, provider listings and view modes', async ({ page }) => {
  await page.goto('/#explore')
  await expect(page.locator('#collections .model-block')).toHaveCount(32)
  await page.getByLabel('Models per section').selectOption('4')
  await expect(page.locator('#collections .model-block').first().locator('.modelcard')).toHaveCount(4)
  await page.locator('#collections a[href="#models/team=google"]').click()
  await expect(page.locator('#models article').first()).toContainText('google/')
  await page.getByRole('button', { name: 'List', exact: true }).click()
  await expect(page.locator('.result-grid')).toHaveAttribute('data-view', 'list')
  await page.getByLabel('Per page', { exact: true }).selectOption('12')
  await expect(page.locator('.result-grid article')).toHaveCount(12)
  await page.locator('[data-cap="Image"]').click()
  await expect(page.locator('[data-cap="Image"]')).toHaveAttribute('aria-pressed', 'true')
  await page.goBack()
  await page.locator('#collections a[href="#models/shelf=flux-3-max-by-fal"]').click()
  await expect(page.locator('#models article')).toHaveCount(3)
})

test('focus, model metadata, and related models retain the draft without generating', async ({ page }) => {
  await page.goto('/#detail/fal-ai%2Fflux-pro%2Fkontext')
  const box = page.locator('#detail')
  await box.locator('#fields textarea').first().fill('Blue house near the sea')
  await box.getByText('Focus result', { exact: true }).click()
  await expect(box.locator('.remoteForm')).toBeHidden()
  await box.getByText('Show input', { exact: true }).click()
  await box.getByText('Inputs', { exact: true }).click()
  await expect(box.locator('dt').first()).toContainText('prompt')
  await box.getByText('Overview', { exact: true }).click()
  const choice = box.locator('.pg-related button').first()
  const id = await choice.getAttribute('title')
  await choice.click()
  await expect(box.locator('h1')).toHaveText(id)
  await expect(box.locator('#fields textarea').first()).toHaveValue('Blue house near the sea')
})
