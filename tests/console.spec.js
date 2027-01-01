import { test, expect } from '@playwright/test'
import { layeredEditor } from './layered-editor.js'
const go = (page, id) => page.evaluate((id) => (location.hash = id), id)
test('assets, search, editing, dataset, guided run and analytics', async ({ page }) => {
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/#playground/browser')
  await page.locator('#run').click()
  await expect(page.locator('#status')).toContainText('Completed')
  await go(page, 'dashboard')
  await expect(page.locator('.oc-chart canvas')).toBeVisible()
  await page.getByRole('button', { name: 'browser', exact: true }).click()
  await page.getByText('View asset →').click()
  await page.getByRole('link', { name: 'Edit', exact: true }).click()
  const editor = layeredEditor(page)
  await editor.ready()
  await editor.resize(420)
  await editor.saveCopy()
  await editor.root.getByText('View saved copy →').click()
  await expect(page.locator('.oc-grid button')).toHaveCount(2)
  await go(page, 'training')
  await page.getByText('Include image').first().click()
  await page.getByLabel('Caption').fill('A bright sunset')
  const dl = page.waitForEvent('download')
  await page.getByText(/Export dataset/).click()
  expect((await dl).suggestedFilename()).toBe('training.zip')
  await go(page, 'agent')
  await page.locator('.oc-suggest button').first().click()
  await page.getByText('Plan image ↑').click()
  await page.getByText('Approve & run').click()
  await expect(page.getByText('Delete project')).toBeVisible()
  await page.reload()
  await expect(page.getByText('Delete project')).toBeVisible()
  expect(errors).toEqual([])
})
test('operator console pairs with test service and runs a real CPU endpoint', async ({ page }) => {
  const { runner } = await import('../runtime/server.mjs')
  const service = runner('local-fixture', {
    env: {},
    inventory: async () => ({ comfy: false, models: [] }),
    checkpointDir: async () => null,
  })
  await new Promise((r) => service.listen(0, '127.0.0.1', r))
  try {
    await page.route('http://127.0.0.1:8789/**', async (route) => {
      const url = new URL(route.request().url())
      const res = await fetch('http://127.0.0.1:' + service.address().port + url.pathname, {
        method: route.request().method(),
        headers: {
          authorization: route.request().headers().authorization,
          'content-type': 'application/json',
        },
        body: route.request().postData() || undefined,
      })
      await route.fulfill({ status: res.status, body: await res.text(), contentType: 'application/json' })
    })
    await page.goto('/#deployments')
    await page.locator('.oc-top button').click()
    await page.locator('[data-route="advanced"]').click()
    if (!(await page.locator('#manual').evaluate((el) => el.open)))
      await page.locator('#manual summary').click()
    await page.locator('#token').fill('local-fixture')
    await page.locator('#pair button').click()
    await expect(page.locator('#machine')).toBeVisible()
    await page.locator('#close').click()
    await page.getByText('Deploy locally').click()
    await page.getByPlaceholder('Test a prompt').fill('Pine forest')
    await page.getByText('Submit job').click()
    await page.getByText('Save to assets').click({ timeout: 10000 })
    await expect(page.locator('.oc-detail img')).toBeVisible()
  } finally {
    service.close()
  }
})
test('mobile console navigation, limits and desktop overflow', async ({ page }) => {
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/#spending')
  await page.getByText(/Add alert/).click()
  await page.locator('[name=limit]').fill('1.2')
  await page.locator('[name=reserve]').fill('2')
  await page.getByText(/Block requests/).click()
  await page.getByText('Save alert').click()
  await expect(page.getByText(/New submissions blocked/)).toBeVisible()
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 880 })
    for (const route of [
      'dashboard',
      'requests',
      'assets',
      'agent',
      'editor',
      'training',
      'serverless',
      'deployments',
      'local',
      'compute',
      'usage',
      'estimate',
      'spending',
      'keys',
      'hooks',
      'mcp',
    ]) {
      await go(page, route)
      await expect(page.locator('.oc-body :is(h1,h2)').first()).toBeVisible()
      await expect(page.locator('.oc-top select')).toHaveValue(route)
      expect(await page.evaluate(() => document.documentElement.scrollWidth), route).toBe(width)
    }
  }
  expect(errors).toEqual([])
})

test('trainer requires permission, queues one ZIP, retrieves the weights without resubmission', async ({
  page,
}) => {
  const calls = []
  await page.route('http://127.0.0.1:8789/**', async (route) => {
    if (route.request().url().endsWith('/status'))
      return route.fulfill({ json: { gpu: 'CPU', providers: ['fal'], models: [], memoryGB: 16, diskGB: 80 } })
    const body = route.request().postDataJSON()
    calls.push(body)
    return route.fulfill({
      json:
        body.action === 'submit'
          ? { requestId: 'training-request' }
          : { status: 'COMPLETED', url: 'https://fal.media/weights.safetensors' },
    })
  })
  await page.goto('/#playground/browser')
  for (let i = 0; i < 3; i++) {
    await page.locator('#run').click()
    await expect(page.locator('#status')).toContainText('Completed')
  }
  await go(page, 'training')
  await expect(page.getByText('Include image')).toHaveCount(3)
  for (const box of await page.getByText('Include image').all()) await box.click()
  await page.locator('.oc-top button').click()
  await page.locator('[data-route="advanced"]').click()
  if (!(await page.locator('#manual').evaluate((el) => el.open)))
    await page.locator('#manual summary').click()
  await page.locator('#token').fill('local-fixture')
  await page.locator('#pair button').click()
  await expect(page.locator('#machine')).toBeVisible()
  await page.locator('#close').click()
  await page.getByText('Review training').click()
  await expect(page.locator('.oc-message')).toContainText('rights')
  expect(calls).toHaveLength(0)
  await page.getByText(/I have permission to upload/).click()
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByText('Review training').click()
  await expect(page.getByLabel('Training request ID')).toHaveValue('training-request')
  await page.getByRole('button', { name: 'Check status', exact: true }).click()
  await expect(page.getByText(/Download weights/)).toHaveAttribute(
    'href',
    'https://fal.media/weights.safetensors',
  )
  expect(calls.map((c) => c.action)).toEqual(['submit', 'status'])
  expect(calls[0].source).toMatch(/^data:application\/zip;base64,UEs/)
  expect(calls[0].rights).toBe(true)
})
