import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

async function seed(page) {
  await page.route('https://**', (route) => route.abort())
  await page.goto('/#requests')
  await expect(page.locator('.or-history')).toContainText('no requests in this browser')
  const picture = 'data:image/png;base64,' + (await readFile('docs/real-runs/zimage.png')).toString('base64')
  await page.evaluate(
    (picture) =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('openfal-console-v1')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const db = open.result
          const tx = db.transaction(['runs', 'assets'], 'readwrite')
          const at = Date.now() - 120000
          const records = [
            {
              id: 'local-oven-1',
              provider: 'comfyui',
              endpoint: 'comfyui',
              state: 'completed',
              asset: 'teapot',
              input: {
                prompt: 'Yellow teapot with garden leaves',
                width: 768,
                height: 768,
                seed: 17,
                model: 'Z-Image Turbo',
              },
            },
            {
              id: 'pending-local-id',
              provider: 'fal',
              endpoint: 'studio/demo',
              state: 'in_queue',
              external: 'queued-example',
              billable: true,
              estimate: 0.05,
            },
            {
              id: 'error-local-id',
              provider: 'fal',
              endpoint: 'studio/lighting',
              state: 'failed',
              external: 'lost-example',
              billable: true,
              error: 'Image file could not be read.',
            },
            {
              id: 'expired-local-id',
              provider: 'fal',
              endpoint: 'studio/demo',
              state: 'unavailable',
              external: 'expired-example',
              recovered: true,
            },
            {
              id: 'deleted-picture',
              provider: 'browser',
              endpoint: 'browser',
              state: 'completed',
              asset: 'missing',
              input: { prompt: 'A quiet blue valley', seed: 234, width: 768, height: 1024 },
            },
            ...Array.from({ length: 10 }, (_, i) => ({
              id: 'old-request-' + i,
              provider: 'browser',
              endpoint: 'browser',
              state: 'completed',
              input: { prompt: 'Evening landscape ' + i },
            })),
          ]
          records.forEach((row, i) => {
            const t = at - i * 1000 - (i > 4 ? 172800000 : 0)
            const events = [
              { at: t, state: 'running' },
              { at: t + 3000, state: row.state },
            ]
            if (!i) events.splice(1, 0, { at: t + 300, state: 'in_queue' }, { at: t + 850, state: 'running' })
            tx.objectStore('runs').put({ ...row, at: t, events, ended: i === 1 ? undefined : t + 3000 })
          })
          tx.objectStore('assets').put({
            id: 'teapot',
            at,
            data: picture,
            name: 'Ceramic teapot',
            folder: 'Generated',
            tags: '',
            request: 'local-oven-1',
          })
          tx.oncomplete = () => {
            db.close()
            resolve()
          }
          tx.onerror = () => reject(tx.error)
        }
      }),
    picture,
  )
  await page.reload()
  await expect(page.locator('.or-history tbody tr')).toHaveCount(12)
}

const capture = async (page, name, width) => {
  if (process.env.SCREEN_REQUESTS)
    await page.screenshot({
      path: process.env.SCREEN_REQUESTS + '/' + name + '-' + width + '.jpg',
      quality: 90,
    })
}
const file = async (page, button) => {
  const [download] = await Promise.all([page.waitForEvent('download'), button.click()])
  return JSON.parse(await readFile(await download.path(), 'utf8'))
}

for (const width of [1440, 390])
  test('request history, status filters, timeline, export and source at ' + width, async ({ page }) => {
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await seed(page)
    const root = page.locator('.or-history'),
      rows = root.locator('tbody tr')
    const search = root.getByLabel('Search requests'),
      period = root.getByLabel('Period'),
      state = root.getByLabel('State'),
      provider = root.getByLabel('Provider')
    const reset = root.getByText('Reset', { exact: true }),
      exportButton = root.getByText('Export JSON')
    await page.evaluate(() => document.fonts.ready)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    expect(await root.locator('.oc-table').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
    expect((await search.boundingBox()).width).toBeGreaterThan(width === 1440 ? 420 : 340)
    const first = await rows.first().boundingBox()
    expect(first.x).toBe(width === 390 ? 13 : 259)
    expect(first.height).toBeGreaterThan(width === 390 ? 85 : 40)
    await capture(page, 'history', width)
    await root.getByText('Next', { exact: true }).click()
    await expect(rows).toHaveCount(3)
    expect((await file(page, exportButton)).length).toBe(15)
    await period.selectOption('1')
    await expect(rows).toHaveCount(5)
    await provider.selectOption('fal')
    await expect(rows).toHaveCount(3)
    await state.selectOption('failed')
    await expect(rows).toHaveCount(1)
    const failure = await file(page, exportButton)
    expect(failure.map((item) => item.id)).toEqual(['error-local-id'])
    await rows.first().locator('button').click()
    const panel = root.getByRole('dialog')
    await expect(panel).toContainText('This run failed')
    await expect(panel).toContainText('Image file could not be read.')
    await page.keyboard.press('Escape')
    await expect(rows.first().locator('button')).toBeFocused()
    await expect(page).toHaveURL(/#requests$/)
    await reset.click()
    for (const field of [state, provider, period]) await expect(field).toHaveValue('')
    await expect(rows).toHaveCount(12)
    await search.fill('EXPIRED-example')
    await rows.first().locator('button').click()
    await expect(panel).toContainText('result is unavailable or has expired')
    await expect(panel).not.toContainText('This run failed')
    await panel.getByText('Close').click()
    await search.fill('missing-prompt')
    await expect(root).toContainText('No matching requests')
    await expect(exportButton).toBeDisabled()
    await search.fill('teapot')
    await expect(rows).toHaveCount(1)
    await search.fill('local-oven')
    await rows.locator('button').click()
    await expect(page).toHaveURL(/#requests\/local-oven-1$/)
    await page.reload()
    await expect(panel.getByText('Close')).toBeFocused()
    await expect(panel.locator('li')).toHaveCount(4)
    await expect(panel.locator('img')).toHaveAttribute('alt', 'Ceramic teapot')
    await panel.locator('img').evaluate((img) => img.decode())
    await expect(page.locator('.oc-detail pre')).toContainText('Yellow teapot')
    await expect(panel.locator('pre')).toBeHidden()
    const box = await panel.boundingBox()
    expect(box.x + box.width).toBeLessThanOrEqual(width)
    expect(box.x).toBe(width === 390 ? 0 : 934)
    expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
    await capture(page, 'details', width)
    await panel.locator('summary').click()
    await expect(panel.locator('pre')).toBeVisible()
    expect((await file(page, panel.getByText('Download log'))).id).toBe('local-oven-1')
    await panel.getByText('View asset →').click()
    await expect(page).toHaveURL(/#assets\/teapot$/)
    await page
      .locator('.oc-detail')
      .getByText(/View request/)
      .click()
    await expect(page.locator('.oc-detail pre')).toContainText('Yellow teapot')
    page.once('dialog', (dialog) => dialog.dismiss())
    await panel.getByText('Delete log').click()
    await expect(panel).toBeVisible()
    page.once('dialog', (dialog) => dialog.accept())
    await panel.getByText('Delete log').click()
    await expect(panel).toHaveCount(0)
    await page.goto('/#requests/local-oven-1')
    await expect(panel).toContainText('This log is unavailable')
    await expect(panel.locator('img')).toHaveCount(0)
    await page.goto('/#assets/teapot')
    await expect(page.locator('.oc-detail img').first()).toHaveAttribute('alt', /Ceramic teapot/)
    await page.goto('/#requests/deleted-picture')
    await expect(panel).toContainText('image is no longer in Assets')
    await panel.getByText('Open in Playground').click()
    await expect(page.locator('#prompt')).toHaveValue('A quiet blue valley')
    await expect(page.locator('#seed')).toHaveValue('234')
    await expect(page.locator('#count')).toHaveText('0')
    expect(errors).toEqual([])
  })

test('recover a pending ID and request cancellation without submitting', async ({ page }) => {
  const calls = []
  await page.route('http://127.0.0.1:8789/**', (route) => {
    if (route.request().url().endsWith('/status'))
      return route.fulfill({ json: { providers: ['fal'], models: [] } })
    const { action, requestId } = route.request().postDataJSON()
    calls.push([action, requestId])
    return route.fulfill({
      json:
        action === 'cancel'
          ? { status: 'Cancellation requested' }
          : { status: 'IN_QUEUE', queue_position: 2 },
    })
  })
  await seed(page)
  await page.goto('/#requests/pending-local-id')
  await page.getByRole('dialog').getByText('Recover in Queue').click()
  await expect(page).toHaveURL(/#jobs$/)
  await page.locator('[data-route="advanced"]').click()
  if (!(await page.locator('#manual').evaluate((el) => el.open)))
    await page.locator('#manual summary').click()
  await page.locator('#token').fill('request-history-fixture')
  await page.locator('#pair button').click()
  await expect(page.locator('#hardware')).toBeVisible()
  await page.locator('#close').click()
  const queue = page.locator('#records')
  await expect(queue).toContainText('Position 2')
  await queue.getByText('Pause checks').click()
  page.once('dialog', (dialog) => dialog.accept())
  await queue.getByText('Cancel request').click()
  await expect(queue).toContainText('Cancellation requested')
  await page.goto('/#requests/pending-local-id')
  await expect(page.getByRole('dialog').locator('li').last()).toContainText('cancel requested')
  expect(calls).toEqual([
    ['status', 'queued-example'],
    ['cancel', 'queued-example'],
  ])
})
