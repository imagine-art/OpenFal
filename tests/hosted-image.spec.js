import { test, expect } from '@playwright/test'

const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
async function pair(page, provider, respond, capabilities = {}) {
  await page.route('https://**', route => route.abort())
  await page.route('http://127.0.0.1:8789/**', route => {
    const req = route.request()
    if (req.headers().authorization !== 'Bearer test-pair') return route.fulfill({ status: 401, json: {} })
    if (req.url().endsWith('/status'))
      return route.fulfill({ json: { providers: ['fal', 'replicate', 'imagineart'], hostedImages: 1, models: [], ...capabilities } })
    if (!req.url().endsWith('/hosted-image')) return route.abort()
    return route.fulfill({ json: respond(req.postDataJSON()) })
  })
  await page.goto('/#playground/' + provider)
  await page.locator('#run').click()
  await page.locator('[data-route="advanced"]').click()
  if (!(await page.locator('#manual').evaluate(el => el.open))) await page.locator('#manual summary').click()
  await page.locator('#token').fill('test-pair')
  await page.locator('#pair button').click()
  await expect(page.locator('#hardware')).toBeVisible()
  await page.locator('#close').click()
}

test('review hosted costs before uploading, recover by ID, save, download and isolate references', async ({ page }) => {
  const calls = []
  let lost = true
  await pair(page, 'replicate', body => {
    calls.push(body)
    if (body.action === 'price') return { model: 'black-forest-labs/flux-kontext-pro', rate: 'USD 0.04 per image' }
    if (body.action === 'submit') return { request_id: 'image-01' }
    if (lost) {
      lost = false
      return { error: 'Connection interrupted' }
    }
    return { state: 'completed', image }
  })
  const panel = page.locator('#pg-fields .hosted-controls')
  await panel.locator('input[type=file]').setInputFiles({
    name: 'source.png', mimeType: 'image/png', buffer: Buffer.from(image.split(',')[1], 'base64'),
  })
  await expect(panel.locator('img')).toHaveAttribute('src', image)
  let review
  page.once('dialog', async d => { review = d.message(); await d.dismiss() })
  await page.locator('#run').click()
  await expect(page.locator('#status')).toContainText('Stopped')
  expect(review).toContain('USD 0.04 per image')
  expect(calls).toEqual([{ provider: 'replicate', edit: true, action: 'price' }])
  page.once('dialog', d => d.accept())
  await page.locator('#run').click()
  await expect(page.locator('#error')).toContainText('image-01')
  expect(calls[2]).toMatchObject({ image, confirmed: true, action: 'submit' })
  await panel.locator('summary').click()
  await panel.getByRole('button', { name: /image-01/ }).click()
  await expect(page.locator('#download')).toHaveAttribute('href', image)
  expect(calls.map(c => c.action)).toEqual(['price', 'price', 'submit', 'status', 'status'])
  expect(calls.at(-1)).toEqual({ provider: 'replicate', requestId: 'image-01', edit: true, action: 'status' })
  await page.evaluate(() => { location.hash = 'history' })
  await expect(page.locator('#saved-runs img')).toHaveAttribute('src', image)
  await page.evaluate(() => { location.hash = 'playground/fal' })
  await expect(page.locator('#title')).toContainText('fal.ai')
  await expect(panel.locator('img')).toHaveCount(0)
})

test('check an existing ID by pressing Enter and confirm queue cancellation', async ({ page }) => {
  const calls = []
  await pair(page, 'fal', body => {
    calls.push(body)
    return { state: body.action === 'cancel' ? 'cancelled' : 'running' }
  })
  const panel = page.locator('#pg-fields .hosted-controls')
  await panel.locator('summary').click()
  await panel.getByLabel('Provider request ID').fill('job-1')
  await panel.getByLabel('Provider request ID').press('Enter')
  page.once('dialog', d => d.accept())
  await page.getByRole('button', { name: 'Cancel request', exact: true }).click()
  await expect(page.locator('#status')).toContainText('Stopped', { timeout: 8000 })
  expect(calls.map(c => c.action)).toEqual(['status', 'cancel'])
})

test('saved image inputs stay with their provider and restore without a paid submit', async ({ page }) => {
  const submitted = []
  await pair(page, 'fal', body => { submitted.push(body); return {} })
  const fields = page.locator('#pg-fields')
  const panel = fields.locator('.hosted-controls')
  await panel.locator('input[type=file]').setInputFiles({
    name: 'source.png', mimeType: 'image/png', buffer: Buffer.from(image.split(',')[1], 'base64'),
  })
  await expect(panel.locator('img[alt="Edit reference"]')).toHaveAttribute('src', image)
  await fields.locator('[data-save]').click()
  await expect(fields.locator('[data-open]')).toBeEnabled()
  await panel.getByRole('button', { name: 'Remove image' }).click()
  await fields.locator('[data-undo]').click()
  await expect(panel.locator('img[alt="Edit reference"]')).toHaveAttribute('src', image)
  await fields.locator('[data-redo]').click()
  await expect(panel.locator('img[alt="Edit reference"]')).toHaveCount(0)
  await page.goto('/#playground/replicate')
  await expect(fields.locator('[data-open]')).toBeDisabled()
  await page.goto('/#playground/fal')
  await fields.locator('[data-open]').click()
  await expect(panel.locator('img[alt="Edit reference"]')).toHaveAttribute('src', image)
  expect(submitted.filter(b => b.action === 'submit')).toEqual([])
})

test('inspect an account model and saved edit without submitting or sharing the image', async ({ page }) => {
  const calls = []
  await pair(page, 'fal', body => {
    calls.push(body)
    return { model: body.edit ? 'fal-ai/flux-pro/kontext' : 'fal-ai/flux/schnell', min: 3, max: 178, cancel: false }
  }, { imageCatalog: 1, imageConnection: 'connected' })
  const panel = page.locator('#pg-fields .hosted-controls')
  await panel.getByRole('button', { name: 'Check text model access' }).click()
  await expect(panel).toContainText('fal-ai/flux/schnell · 3–178')
  await page.evaluate(async data => {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open('openfal-console-v1')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const tx = database.transaction('assets', 'readwrite')
    tx.objectStore('assets').put({ id: 'sun', at: Date.now(), data, name: 'Sunrise', folder: 'Photos' })
    await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error) })
    database.close()
  }, image)
  await panel.getByRole('button', { name: 'Use a saved image' }).click()
  await panel.getByRole('button', { name: 'Sunrise · Photos' }).click()
  await expect(panel.locator('img')).toHaveAttribute('src', image)
  await panel.getByRole('button', { name: 'Check image edit access' }).click()
  await expect(panel).toContainText('fal-ai/flux-pro/kontext · 3–178')
  await expect(panel).toContainText('may still incur charges')
  expect(calls).toEqual([false, true].map(edit => ({ action: 'catalog', provider: 'fal', edit })))
  // ImagineArt has a page of its own with every model and its price.
  await page.goto('/#playground/imagineart')
  await expect(page).toHaveURL(/#imagineart$/)
  await expect(page.locator('#imagineart').getByRole('heading', { name: 'ImagineArt Official' })).toBeVisible()
})

test('a model removed after pricing does not block a later retry as an uncertain charge', async ({ page }) => {
  const calls = []
  await pair(page, 'fal', body => {
    calls.push(body)
    if (body.action === 'price') return { model: 'fal-ai/flux/schnell', rate: 'USD 0.003 per image' }
    return { error: 'Model unavailable. No generation was sent.', notSubmitted: true }
  }, { imageCatalog: 1, imageConnection: 'connected' })
  page.on('dialog', d => d.accept())
  for (let attempt = 1; attempt <= 2; attempt++) {
    await page.locator('#run').click()
    await expect.poll(() => calls.length).toBe(2 * attempt)
    await expect(page.locator('#error')).toContainText('No generation was sent')
    await expect(page.locator('#error')).not.toContainText('may still charge')
    expect(calls.at(-1).model).toBe('fal-ai/flux/schnell')
  }
})
