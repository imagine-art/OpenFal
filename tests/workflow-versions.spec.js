import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

for (const width of [390, 1440])
  test(
    'publish in browser, run a pinned copy, then withdraw without reusing its address at ' + width,
    async ({ page }) => {
      await page.route('https://**', (r) => r.abort())
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/#workflows')
      const root = page.locator('#workflows')
      const modal = root.getByRole('dialog')
      const open = () => root.getByRole('button', { name: 'Versions', exact: true }).click()
      await root.getByLabel('Workflow name').fill('Rain study')
      await root.getByLabel('Prompt', { exact: true }).fill('first afternoon')
      await open()
      await expect(modal.getByLabel('Version name')).toHaveValue('rain-study')
      await modal.getByText('Publish version').click()
      await expect(modal.getByRole('status')).toContainText('Published rain-study · v1')
      await modal.locator('summary').click()
      const pending = page.waitForEvent('download')
      await modal.getByText('Download schema').click()
      const release = JSON.parse(await readFile(await (await pending).path()))
      expect(release.pins.browser).toEqual({ contract: 1, version: '1.0.0' })
      expect(release.example.input).toEqual({ prompt_1: 'first afternoon' })
      await modal.getByLabel('Close versions').click()
      await root.getByLabel('Prompt', { exact: true }).fill('second afternoon')
      await open()
      await modal.getByText('Publish version').click()
      await expect(modal.getByRole('status')).toContainText('Published rain-study · v2')
      await page.reload()
      await open()
      await modal.getByLabel('Published versions').selectOption({ label: 'rain-study · v1' })
      await expect(modal.getByLabel('Prompt 1')).toHaveValue('first afternoon')
      await modal.getByLabel('Prompt 1').fill('new morning')
      expect(await modal.evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(true)
      await modal.getByText('Run this version').click()
      await expect(root.getByRole('status')).toContainText('Completed · 1 output')
      await expect(root.getByLabel('Prompt', { exact: true })).toHaveValue('new morning')
      await open()
      await modal.getByLabel('Published versions').selectOption({ label: 'rain-study · v2' })
      await expect(modal.getByLabel('Prompt 1')).toHaveValue('second afternoon')
      page.once('dialog', (d) => d.accept())
      await modal.getByText('Withdraw version').click()
      await expect(modal.getByRole('status')).toContainText('Version withdrawn')
      await modal.getByText('Publish version').click()
      await expect(modal.getByRole('status')).toContainText('Published rain-study · v3')
      await expect(modal.getByLabel('Published versions').locator('option')).toHaveCount(3)
    },
  )

test('publish from the canvas, run an actual local endpoint, download and revoke it', async ({ page }) => {
  const { runner } = await import('../runtime/server.mjs')
  const app = runner('version-fixture', {
    env: {},
    inventory: async () => ({ comfy: false, models: [] }),
    checkpointDir: async () => null,
  })
  await new Promise((r) => app.listen(0, '127.0.0.1', r))
  const origin = 'http://127.0.0.1:' + app.address().port
  try {
    await page.route('https://**', (r) => r.abort())
    await page.route('http://127.0.0.1:8789/**', async (r) => {
      const response = await fetch(origin + new URL(r.request().url()).pathname, {
        method: r.request().method(),
        headers: { authorization: r.request().headers().authorization, 'content-type': 'application/json' },
        body: r.request().postData() || undefined,
      })
      await r.fulfill({
        status: response.status,
        contentType: 'application/json',
        body: await response.text(),
      })
    })
    await page.goto('/#workflows')
    const root = page.locator('#workflows')
    const modal = root.getByRole('dialog')
    await root.getByLabel('Open workflow').selectOption('variants')
    await root.getByText('Versions', { exact: true }).click()
    await modal.getByText('Local API', { exact: true }).click()
    await modal.getByText('Connect this computer').click()
    await page.locator('[data-route="advanced"]').click()
    if (!(await page.locator('#manual').evaluate((e) => e.open)))
      await page.locator('#manual summary').click()
    await page.locator('#token').fill('version-fixture')
    await page.locator('#pair button').click()
    await expect(page.locator('#hardware')).toBeVisible()
    await page.locator('#close').click()
    await root.getByText('Versions', { exact: true }).click()
    await modal.getByText('Local API', { exact: true }).click()
    await modal.getByText('Publish version').click()
    await expect(modal).toContainText('POST /workflows/campaign-sizes/1')
    await modal.getByLabel('Prompt 1').fill('Clouds in March')
    await modal.getByText('Run this version').click()
    await expect(modal.getByRole('status')).toContainText('Completed · 2 outputs')
    await expect(modal.locator('img')).toHaveCount(2)
    const pending = page.waitForEvent('download')
    await modal.getByText('Download image').first().click()
    const data = await readFile(await (await pending).path())
    expect(data.readUInt32BE(16)).toBe(1024)
    expect(data.readUInt32BE(20)).toBe(1024)
    await modal.getByText('Keep in Assets').first().click()
    await expect(modal.getByRole('status')).toContainText('Saved to Assets')
    page.once('dialog', (d) => d.accept())
    await modal.getByText('Withdraw version').click()
    await expect(modal.getByRole('status')).toContainText('Version withdrawn')
    expect(
      (
        await fetch(origin + '/workflows/campaign-sizes/1', {
          headers: { authorization: 'Bearer version-fixture' },
        })
      ).status,
    ).toBe(400)
  } finally {
    app.close()
  }
})
