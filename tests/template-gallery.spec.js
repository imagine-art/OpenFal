import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test.beforeEach(async ({ page }) => {
  await page.route('https://**', (r) => r.abort())
})
async function download(page, action) {
  const pending = page.waitForEvent('download')
  await action()
  return readFile(await (await pending).path())
}
for (const width of [390, 1440]) {
  test('filter, save, clone and restore templates ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await page.goto('/#templates')
    const root = page.locator('.tp')
    const cards = root.locator('.tp-card')
    await expect(cards).toHaveCount(17)
    await expect
      .poll(() => root.locator('.tp-card img').evaluateAll((all) => all.filter((n) => n.naturalWidth).length))
      .toBe(17)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toEqual(width)
    await root.getByRole('button', { name: 'More ›' }).click()
    await expect(root.locator('.tp-grid').first().locator('article')).toHaveCount(6)
    await root.getByRole('button', { name: 'Show fewer' }).click()
    await root.getByLabel('Filter by model').selectOption('Wan 2.1')
    await expect(cards).toHaveCount(3)
    await root.getByLabel('Filter by category').selectOption('Image')
    await expect(cards).toHaveCount(0)
    await root.getByText('Clear filters').click()
    await expect(root.getByLabel('Filter by model')).toHaveValue('')
    await root.getByLabel('Search templates').fill('two pictures')
    await expect(cards).toHaveCount(1)
    await cards.getByRole('link').first().click()
    await expect(page).toHaveURL(/#templates\/pair$/)
    await root.getByLabel('Save favorite').click()
    await page.reload()
    await expect(root.getByLabel('Save favorite')).toHaveAttribute('aria-pressed', 'true')
    await root.locator('a[href="#templates"]').first().click()
    await root.getByLabel('Filter by category').selectOption('Saved')
    await expect(cards).toHaveCount(1)
    await cards.getByRole('link').first().click()
    await root.locator('[data-clone]').click()
    await expect(page.locator('#workflows input[aria-label="Workflow name"]')).toHaveValue(
      'Two pictures in motion · Copy 1',
    )
    await expect(page.locator('.drawflow-node')).toHaveCount(7)
    await page.reload()
    await expect(page.locator('#workflows input[aria-label="Workflow name"]')).toHaveValue(
      'Two pictures in motion · Copy 1',
    )
    await page.goto('/#templates/pair')
    await root.locator('[data-clone]').click()
    await expect(page.locator('#workflows input[aria-label="Workflow name"]')).toHaveValue(
      'Two pictures in motion · Copy 2',
    )
    await page.locator('#workflows').getByLabel('Open workflow').selectOption('1')
    await expect(page.locator('#workflows input[aria-label="Workflow name"]')).toHaveValue(
      'Two pictures in motion · Copy 1',
    )
  })
  test('pair photos locally, export private input and open the exact edit ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    const requests = []
    page.on('request', (r) => {
      if (r.method() !== 'GET') requests.push(r.url())
    })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto('/#templates/pair')
    const root = page.locator('.tp')
    await root.getByLabel('Save favorite').click()
    await root
      .getByLabel('Left photo')
      .setInputFiles({ name: 'bad.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('bad') })
    await expect(root.getByRole('status')).toContainText('cannot be read')
    await root.getByLabel('Left photo').setInputFiles('docs/real-runs/subjects/portrait.jpg')
    await root.getByLabel('Right photo').setInputFiles('web/public/studio-art/relight.jpg')
    const still = root.getByAltText('Combined first frame')
    await expect(still).toBeVisible()
    const data = await still.getAttribute('src')
    const bytes = await download(page, () => root.getByText('Save frame').click())
    expect(bytes.equals(Buffer.from(data.split(',')[1], 'base64'))).toBe(true)
    expect(bytes.readUInt32BE(16)).toBe(1024)
    expect(bytes.readUInt32BE(20)).toBe(576)
    await root.getByLabel('Motion prompt').fill('A gentle breeze in the trees')
    await root.getByText('Queue', { exact: true }).click()
    for (const lang of ['JavaScript', 'Python (async)', 'cURL']) {
      await root.getByRole('button', { name: lang, exact: true }).click()
      await expect(root.locator('code')).toContainText('queue')
    }
    await root.getByText('Stream', { exact: true }).click()
    await expect(root.locator('code')).toContainText('stream')
    const payload = JSON.parse(await download(page, () => root.getByText('Save pair.json').click()))
    expect(Object.keys(payload).sort()).toEqual(['animate', 'images', 'prompt'])
    expect(payload.animate).toBe(false)
    expect(payload.images).toHaveLength(2)
    expect(payload.prompt).toBe('A gentle breeze in the trees')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    if (process.env.TEMPLATE_CAPTURE)
      await page.screenshot({
        path: 'docs/templates/composed-' + width + '.jpg',
        quality: 80,
        fullPage: true,
      })
    await root.getByText('Open with both photos').click()
    const editor = page.locator('#workflows')
    await expect(editor.getByLabel('Prompt', { exact: true })).toHaveValue(payload.prompt)
    await expect(editor.locator('.asset')).toHaveCount(2)
    const graph = JSON.parse(await download(page, () => editor.locator('[data-export]').click()))
    const files = graph.nodes.filter((n) => n.type === 'asset')
    expect(new Set(files.map((f) => f.model)).size).toBe(2)
    expect(files.every((f) => f.model)).toBe(true)
    await editor.getByLabel('Remove Video output').click()
    await editor.getByLabel('Remove Wan 2.1').click()
    await editor.getByLabel('Remove Prompt').click()
    await editor.locator('[data-run]').click()
    await expect(editor.getByRole('status')).toContainText('Completed')
    expect(await editor.locator('img').getAttribute('src')).toBe(data)
    expect(requests).toEqual([])
    expect(errors).toEqual([])
  })
}
