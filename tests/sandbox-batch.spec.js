import { test, expect } from '@playwright/test'

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const base = 'http://127.0.0.1:8789'
test('compare six individual requests, inspect a failure and recover it without another paid submission', async ({ page }) => {
  const submits = [], estimates = [], checks = []
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('https://**', (r) => r.abort())
  await page.route('https://api.fal.ai/v1/models?**', (route) => {
    const id = new URL(route.request().url()).searchParams.get('endpoint_id')
    const schema = { required: ['prompt'], properties: { prompt: { type: 'string' }, seed: { type: 'integer' } } }
    const requestBody = { content: { 'application/json': { schema } } }
    const openapi = { paths: { ['/' + id]: { post: { requestBody } } } }
    return route.fulfill({ json: { models: [{ endpoint_id: id, metadata: { category: 'text-to-image' }, openapi }] } })
  })
  await page.route(base + '/**', (route) => {
    if (route.request().url().endsWith('/status'))
      return route.fulfill({ json: { providers: ['fal'], models: [] } })
    const body = route.request().postDataJSON()
    if (route.request().url().endsWith('/estimate')) {
      estimates.push(body)
      return route.fulfill({ json: { currency: 'USD', status: 'complete', cost_total: body.input.seed === 42 ? 0.01 : 0.03 } })
    }
    if (body.action === 'submit') {
      submits.push(body)
      return route.fulfill({ json: { request_id: 'batch-' + submits.length } })
    }
    if (body.action === 'status') {
      const fail = body.requestId === 'batch-2' && !checks.includes(body.requestId)
      checks.push(body.requestId)
      return route.fulfill({ json: { status: fail ? 'REJECTED' : 'COMPLETED' } })
    }
    if (body.action === 'result') return route.fulfill({ json: { data: { images: [{ url: png }] } } })
    return route.abort()
  })
  await page.goto('/#models/category=text-to-image&kind=inference')
  const catalog = page.locator('#models')
  for (let i = 0; i < 3; i++) await catalog.getByText('+ Compare').first().click()
  await catalog.getByText('Compare (3/4)').click()
  await catalog.getByText('Compare in Sandbox →').click()
  const root = page.locator('#sandbox')
  await expect(root.locator('summary')).toContainText('3 models')
  await root.getByLabel('Shared prompt').fill('Sunset from a canoe')
  await root.getByLabel('Runs per model').selectOption('2')
  await root.locator('#sb-price').click()
  await page.locator('[data-route="advanced"]').click()
  if (!(await page.locator('#manual').evaluate((el) => el.open))) await page.locator('#manual summary').click()
  await page.locator('#token').fill('sandbox-batch-test')
  await page.locator('#pair button').click()
  await expect(page.locator('#hardware')).toBeVisible()
  await page.locator('#close').click()
  page.once('dialog', (d) => d.accept())
  await root.locator('#sb-price').click()
  await expect(root.getByRole('status')).toContainText('$0.12')
  await expect(root.locator('.sb-quote li')).toHaveCount(6)
  expect(estimates).toHaveLength(6)
  expect(submits).toHaveLength(0)
  page.once('dialog', (d) => d.accept())
  await root.locator('#composer button').click()
  await expect(root.getByRole('status')).toContainText('5 of 6')
  expect(new Set(submits.map((r) => r.endpoint + r.input.seed)).size).toBe(6)
  await expect(root.locator('.sb-inspect')).toHaveCount(6)
  await expect(root.locator('.sb-tile img')).toHaveCount(5)
  await root.getByLabel('Search comparisons').fill('batch-2')
  await expect(root.locator('.sb-tile')).toHaveCount(1)
  await root.getByText('Inspect', { exact: true }).click()
  await expect(root.getByRole('dialog')).toContainText('REJECTED')
  await root.getByText('Check original request').click()
  await expect(root.getByRole('status')).toContainText('Completed')
  await root.getByText('Clear search').click()
  await expect(root.locator('.sb-tile img')).toHaveCount(6)
  await page.reload()
  await expect(root.locator('.sb-tile img')).toHaveCount(6)
  expect(submits).toHaveLength(6)
  expect(checks).toHaveLength(7)
  expect(errors).toEqual([])
})

test('match real local outputs by color and reference without sending the comparison image', async ({ page }) => {
  const posts = []
  page.on('request', (req) => { if (req.method() === 'POST') posts.push(req.url()) })
  await page.route('https://**', (r) => r.abort())
  await page.goto('/#sandbox')
  const root = page.locator('#sandbox')
  await root.getByLabel('Runs per model').selectOption('2')
  await root.locator('#composer button').click()
  await expect(root.getByRole('status')).toContainText('2 of 2')
  const last = await root.locator('.sb-tile img').last().getAttribute('src')
  await root.getByText('Find closest colors').click()
  await expect(root.locator('.sb-find span')).toContainText('2 of 2 pictures')
  await root.getByText('Clear search').click()
  await root.locator('#sb-match').setInputFiles({ name: 'query.png', mimeType: 'image/png', buffer: Buffer.from(last.split(',')[1], 'base64') })
  await expect(root.locator('.sb-find span')).toContainText('2 of 2 pictures')
  expect(await root.locator('.sb-tile img').first().getAttribute('src')).toBe(last)
  expect(posts).toEqual([])
})
