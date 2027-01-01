import { test, expect } from '@playwright/test'
const engines = ['browser', 'comfyui', 'fal', 'replicate']
for (const width of [1440, 390]) {
  test('Playground layout, preview and handoffs on all engines at ' + width, async ({ page }) => {
    const errors = [],
      posts = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('request', (r) => {
      if (r.method() === 'POST') posts.push(r.url())
    })
    await page.route('https://**', (r) => r.abort())
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 })
    const root = page.locator('#playground')
    for (const id of engines) {
      await page.goto('/#playground/' + id)
      await expect(root).toHaveAttribute('data-engine', id)
      await expect(root).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      const result = await root.locator('.result').boundingBox()
      const input = await root.locator('#input').boundingBox()
      expect(Math.abs(result.x - (width === 1440 ? 484 : 16))).toBeLessThanOrEqual(2)
      if (width === 390) {
        expect(input.y).toBeGreaterThan(result.y)
        const actions = await root.locator('.result .foot').boundingBox()
        expect(actions.y + actions.height).toBeLessThanOrEqual(input.y)
        expect(input.height + input.y).toBeLessThanOrEqual(844)
        for (const href of ['#playground', '#history', '#explore'])
          await expect(page.locator('header nav>a[href="' + href + '"]')).toBeVisible()
        await expect(root.locator('#pg-expand')).toBeVisible()
      } else {
        expect(input.width).toBe(448)
        expect(input.y).toBe(193)
        expect(result.y).toBe(193)
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      if (process.env.PLAYGROUND_CAPTURE)
        await page.screenshot({ path: 'docs/playground/' + id + '-' + width + '.jpg', quality: 86 })
      if (width === 390) {
        await root.locator('#pg-expand').click()
        expect((await root.locator('#input').boundingBox()).height).toBeGreaterThan(input.height)
        await root.locator('#pg-expand').click()
      }
      await root.locator('#pg-focus').click()
      await expect(root.locator('#input')).toBeHidden()
      await root.locator('#pg-focus').click()
      await expect(root.locator('#input')).toBeVisible()
      await root.locator('#api').click()
      await expect(root.locator('#request pre')).toContainText('"provider": "' + id + '"')
      await root.locator('#preview').click()
      if (id === 'comfyui') {
        await root.locator('#pg-choose').click()
        await page.locator('[data-route="advanced"]').click()
        await expect(page.locator('#automaticChoice')).toBeVisible()
        await page.locator('#close').click()
      }
      if (id === 'browser') {
        if (width === 1440) await root.locator('#pg-gallery').click()
        await root.locator('#pg-examples button').nth(1).click()
        await expect(root.locator('#prompt')).toHaveValue(/forest of evergreens/)
      }
      await root.locator('#prompt').fill('Harbor lights')
      await root.locator('#pg-send').click()
      await expect(page.locator('#composer textarea')).toHaveValue('Harbor lights')
      await expect(page.locator('#sandbox summary')).toContainText('1 model')
      await page.locator('#sandbox summary').click()
      const choice = { fal: 'fal-ai/flux/schnell', comfyui: 'comfyui:' }[id] || id
      await expect(page.locator('#compareModels input[value="' + choice + '"]')).toBeChecked()
    }
    // ImagineArt has a page of its own. Older playground links lead there.
    await page.goto('/#playground/imagineart')
    await expect(page).toHaveURL(/#imagineart$/)
    await expect(page.locator('#imagineart')).toBeVisible()
    await expect(root).toBeHidden()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    expect(errors).toEqual([])
    expect(posts).toEqual([])
  })
}
test('a completed Playground image opens in the asset editor unchanged', async ({ page }) => {
  await page.goto('/#playground/browser')
  await page.locator('#run').click()
  await expect(page.locator('#status')).toContainText('Completed')
  const image = await page.locator('#output').getAttribute('src')
  await page.locator('#pg-edit').click()
  await expect(page).toHaveURL(/#editor\//)
  const data = await page.evaluate(async () => {
    const id = location.hash.split('/').pop()
    return new Promise((resolve, reject) => {
      const req = indexedDB.open('openfal-console-v1')
      req.onerror = () => reject(req.error)
      req.onsuccess = () => {
        const db = req.result
        const record = db.transaction('assets').objectStore('assets').get(id)
        record.onsuccess = () => {
          db.close()
          resolve(record.result?.data)
        }
      }
    })
  })
  expect(data === image).toBe(true)
})

test('running a picture from expanded mobile controls brings the progress and downloads into reach', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#playground/browser')
  await page.locator('#pg-expand').click()
  await page.locator('#run').click()
  await expect(page.locator('#status')).toContainText('Completed')
  await expect(page.locator('#pg-expand')).toHaveAttribute('aria-expanded', 'false')
  for (const id of ['pg-edit', 'download', 'status']) {
    const el = page.locator('#' + id)
    await expect(el).toBeInViewport()
    const box = await el.boundingBox()
    expect(box.y + box.height).toBeLessThanOrEqual((await page.locator('#input').boundingBox()).y)
    expect(
      await el.evaluate((e) => {
        const r = e.getBoundingClientRect()
        return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      }),
    ).toBe(true)
  }
})
