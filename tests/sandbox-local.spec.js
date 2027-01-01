import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { unzipSync, strFromU8 } from 'fflate'
import { runner } from '../runtime/server.mjs'

for (const width of [1440, 390]) {
  test(
    'compare a real local endpoint to a browser image and reuse the results at ' + width,
    async ({ page }) => {
      const app = runner('compare-fixture', {
        env: {},
        inventory: async () => ({ comfy: false, models: [] }),
        checkpointDir: async () => null,
      })
      await new Promise((r) => app.listen(0, '127.0.0.1', r))
      const origin = 'http://127.0.0.1:' + app.address().port
      const control = async (body) => {
        const r = await fetch(origin + '/control', {
          method: 'POST',
          headers: { authorization: 'Bearer compare-fixture', 'content-type': 'application/json' },
          body: JSON.stringify(body),
        })
        expect(r.ok).toBe(true)
        return r.json()
      }
      try {
        const errors = []
        page.on('pageerror', (e) => errors.push(e.message))
        await control({
          action: 'deploy',
          name: 'lake-study',
          config: { engine: 'landscape', size: 'square', prefix: 'Desert ' },
        })
        await page.route('https://**', (r) => r.abort())
        await page.route('http://127.0.0.1:8789/**', async (r) => {
          const response = await fetch(origin + new URL(r.request().url()).pathname, {
            method: r.request().method(),
            headers: {
              authorization: r.request().headers().authorization,
              'content-type': 'application/json',
            },
            body: r.request().postData() || undefined,
          })
          await r.fulfill({
            status: response.status,
            contentType: 'application/json',
            body: await response.text(),
          })
        })
        await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
        await page.goto('/#sandbox')
        const root = page.locator('#sandbox')
        await page.locator('#connect').click()
        await page.locator('[data-route="advanced"]').click()
        if (!(await page.locator('#manual').evaluate((el) => el.open)))
          await page.locator('#manual summary').click()
        await page.locator('#token').fill('compare-fixture')
        await page.locator('#pair button').click()
        await expect(page.locator('#hardware')).toBeVisible()
        await page.locator('#close').click()
        await root.locator('summary').click()
        await root.getByLabel('Find model').fill('lake-study')
        await root.locator('[value="deployment:lake-study"]').check()
        await root.locator('summary').click()
        await expect(root.locator('summary')).toContainText('2 models')
        await root.getByLabel('Shared prompt').fill('Lake after rain <b>studio</b>')
        await root.locator('#composer button').click()
        await expect(root.getByRole('status')).toContainText('2 of 2', { timeout: 15000 })
        await expect(root.locator('.sb-tile img')).toHaveCount(2)
        const job = (await control({ action: 'summary' })).jobs[0]
        expect(job.name).toBe('lake-study')
        expect(job.status).toBe('completed')
        const { image } = await control({ action: 'result', id: job.id })
        expect(await root.locator('.sb-tile img').last().getAttribute('src')).toBe(image)
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
        if (process.env.SANDBOX_CAPTURE)
          await page.screenshot({
            path: 'docs/sandbox/compare-' + width + '.jpg',
            fullPage: true,
            quality: 83,
          })
        page.once('dialog', (d) => d.accept())
        const got = page.waitForEvent('download')
        await root.getByText('Save gallery').click()
        const archive = unzipSync(await readFile(await (await got).path()))
        expect(Object.keys(archive).sort()).toEqual([
          'index.html',
          'output-1.png',
          'output-2.png',
          'settings.json',
        ])
        const manifest = strFromU8(archive['settings.json'])
        expect(JSON.parse(manifest).results).toHaveLength(2)
        expect(manifest).not.toMatch(/compare-fixture|data:image|https?:|Bearer /)
        expect(strFromU8(archive['index.html'])).toContain('&lt;b&gt;studio&lt;/b&gt;')
        expect(Buffer.from(archive['output-2.png']).equals(Buffer.from(image.split(',')[1], 'base64'))).toBe(
          true,
        )
        await page.reload()
        await root.getByText('Reuse', { exact: true }).click()
        await expect(root.locator('summary')).toContainText('2 models')
        await expect(root.locator('#charges')).toContainText('Reconnect')
        await expect(root.locator('#composer button')).toBeDisabled()
        await page.locator('#connect').click()
        await page.locator('[data-route="advanced"]').click()
        if (!(await page.locator('#manual').evaluate((el) => el.open)))
          await page.locator('#manual summary').click()
        await page.locator('#token').fill('compare-fixture')
        await page.locator('#pair button').click()
        await expect(page.locator('#hardware')).toBeVisible()
        await page.locator('#close').click()
        await expect(root.locator('#charges')).toContainText('Local processing')
        await expect(root.locator('#composer button')).toBeEnabled()
        await root.locator('.sb-tile').last().hover()
        await root.getByRole('button', { name: 'Use as input' }).last().click()
        await expect(root.getByAltText('Input 1')).toHaveAttribute('src', image)
        await expect(root.getByLabel('Task')).toHaveValue('image-to-image')
        await expect(root.locator('#composer button')).toBeDisabled()
        expect((await control({ action: 'summary' })).jobs).toHaveLength(1)
        expect(errors).toEqual([])
      } finally {
        await new Promise((r) => app.close(r))
      }
    },
  )
}
