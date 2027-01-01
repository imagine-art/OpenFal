import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { runner } from '../runtime/server.mjs'
import { localClient } from '../runtime/local-client.mjs'
import { once } from 'node:events'
const host = 'http://127.0.0.1:8789'
async function pair(page) {
  await page.locator('[data-route="advanced"]').click()
  if (!(await page.locator('#manual').evaluate((el) => el.open)))
    await page.locator('#manual summary').click()
  await page.locator('#token').fill('queue-test-pairing-only')
  await page.locator('#pair button').click()
  await expect(page.locator('#hardware')).toBeVisible()
  await page.locator('#close').click()
}
async function recover(page, endpoint, requestId) {
  const advanced = page.locator('.q-advanced')
  if (!(await advanced.evaluate((el) => el.open))) await advanced.locator('summary').click()
  await advanced.getByLabel('Model endpoint').fill(endpoint)
  await advanced.getByLabel('Request ID').fill(requestId)
  await advanced.getByRole('button').click()
}
for (const width of [1440, 390])
  test('recover, download, and revisit a real local SDK render from Queue at ' + width, async ({ page }) => {
    const app = runner('queue-test-pairing-only', {
      env: {},
      inventory: async () => ({ comfy: false, models: [] }),
      checkpointDir: async () => null,
    })
    app.listen(0, '127.0.0.1')
    await once(app, 'listening')
    try {
      const port = app.address().port
      const url = 'http://127.0.0.1:' + port
      const headers = { authorization: 'Bearer queue-test-pairing-only', 'content-type': 'application/json' }
      const control = async (body) => {
        const response = await fetch(url + '/control', {
          method: 'POST',
          headers,
          body: JSON.stringify(body),
        })
        expect(response.ok).toBe(true)
        return response.json()
      }
      await control({ action: 'deploy', name: 'study', config: { engine: 'landscape', size: 'square' } })
      const client = localClient('queue-test-pairing-only', port)
      const result = await client.subscribe('local/study', {
        input: { prompt: 'Peach valley at low tide' },
        pollInterval: 50,
      })
      const actions = []
      const failures = []
      page.on('pageerror', (e) => failures.push(e.message))
      await page.route('https://**', (r) => r.abort())
      await page.route(host + '/**', async (r) => {
        const req = r.request()
        if (req.url().endsWith('/inference')) actions.push(req.postDataJSON().action)
        const response = await fetch(url + new URL(req.url()).pathname, {
          method: req.method(),
          headers: { ...headers, authorization: req.headers().authorization },
          body: req.postData() || undefined,
        })
        await r.fulfill({
          status: response.status,
          contentType: 'application/json',
          body: await response.text(),
        })
      })
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
      await page.goto('/#jobs')
      await recover(page, 'local/study', result.requestId)
      await pair(page)
      const records = page.locator('#records')
      await expect(records.locator('img')).toHaveAttribute('src', result.data.images[0].url)
      await page.locator('.q-advanced summary').click()
      await records.getByText('Progress', { exact: true }).click()
      await expect(records.locator('li').last()).toContainText('completed')
      await expect(records.locator('li')).toHaveCount(1)
      await expect(records.locator('pre')).not.toContainText('base64')
      const download = page.waitForEvent('download')
      await records.getByText('Download', { exact: true }).click()
      const bytes = await readFile(await (await download).path())
      expect(bytes.equals(Buffer.from(result.data.images[0].url.split(',')[1], 'base64'))).toBe(true)
      const exported = page.waitForEvent('download')
      await records.getByText('Save log', { exact: true }).click()
      const log = await readFile(await (await exported).path(), 'utf8')
      expect(JSON.parse(log).requestId).toBe(result.requestId)
      expect(log).not.toMatch(/Bearer|queue-test-pairing-only|data:image|response_url|input/)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      if (process.env.HISTORY_CAPTURE)
        await page.screenshot({ path: 'docs/history/queue-' + width + '.jpg', fullPage: true, quality: 87 })
      await page.reload()
      await expect(page.locator('#priorRequests')).toContainText(result.requestId)
      expect(actions).toEqual(['status', 'result'])
      await page.getByLabel('Queue status').selectOption('failed')
      await expect(page.locator('#priorRequests')).toContainText('No matching')
      await page.getByLabel('Queue status').selectOption('completed')
      await page.getByLabel('Search saved requests').fill('study')
      await page.locator('#priorRequests button').first().click()
      await pair(page)
      await expect(records.locator('img')).toHaveAttribute('src', result.data.images[0].url)
      expect(actions).toEqual(['status', 'result', 'status', 'result'])
      expect((await control({ action: 'summary' })).jobs).toHaveLength(1)
      expect(failures).toEqual([])
    } finally {
      app.closeAllConnections()
      await new Promise((resolve) => app.close(resolve))
    }
  })

test('pausing, retrying a read, cancellation and expired results never send a submission', async ({
  page,
}) => {
  const calls = []
  let stage = 0
  await page.route('https://**', (r) => r.abort())
  await page.route(host + '/**', (r) => {
    if (r.request().url().endsWith('/status')) return r.fulfill({ json: { providers: ['fal'], models: [] } })
    const input = r.request().postDataJSON()
    calls.push(input.action)
    if (input.action === 'cancel') return r.fulfill({ json: { status: 'Cancellation requested' } })
    if (stage === 1) return r.fulfill({ status: 410, json: { error: 'Result expired' } })
    if (stage === 2) return r.fulfill({ status: 500, json: { error: 'Lost network' } })
    return r.fulfill({ json: { status: 'IN_QUEUE', queue_position: 3 } })
  })
  await page.goto('/#jobs')
  await recover(page, 'demo/paint', 'recover-this')
  await pair(page)
  const records = page.locator('#records')
  await expect(records).toContainText('Position 3')
  await records.getByText('Pause checks').click()
  page.once('dialog', (d) => d.dismiss())
  await records.getByText('Cancel request').click()
  expect(calls).toEqual(['status'])
  page.once('dialog', (d) => d.accept())
  await records.getByText('Cancel request').click()
  await expect(records).toContainText('Cancellation requested')
  expect(calls).toEqual(['status', 'cancel'])
  stage = 2
  await records.getByText('Resume checks').click()
  await expect(records).toContainText('Reconnect')
  stage = 1
  await records.getByText('Resume checks').click()
  await expect(records).toContainText('may have expired')
  await records.getByText('Close', { exact: true }).click()
  await expect(page.locator('#priorRequests')).toContainText('unavailable')
  await page.reload()
  await page.locator('#priorRequests summary').click()
  await expect(page.locator('#priorRequests ol')).toContainText('cancel requested')
  expect(calls).toEqual(['status', 'cancel', 'status', 'status'])
})
