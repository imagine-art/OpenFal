import { test, expect } from '@playwright/test'
import { unzipSync } from 'fflate'
import { readFile } from 'node:fs/promises'
import { layeredEditor } from './layered-editor.js'

const original = 'docs/real-runs/workflow.png'
const alt = 'docs/real-runs/sprite.png'
for (const width of [1440, 390])
  test('atomic uploads and moves, tag search, ZIP bytes and related edits at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.route('https://**', (r) => r.abort())
    await page.goto('/#assets')
    const lib = page.locator('.oa-library')
    const select = lib.getByLabel('Upload assets')
    const rows = lib.locator('.oc-grid button')
    const details = lib.locator('.oc-detail')
    const bytes = await readFile(original)
    await select.setInputFiles([
      { name: 'valid.png', mimeType: 'image/png', buffer: bytes },
      { name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('invalid') },
    ])
    await expect(page.locator('.oc-message')).toBeVisible()
    await expect(rows).toHaveCount(0)
    await select.setInputFiles([original, alt])
    await expect(rows).toHaveCount(2)
    await expect(lib.getByText('Today', { exact: false })).toBeVisible()
    await lib.getByText('Select', { exact: true }).click()
    await lib.getByText('Select visible').click()
    await expect(lib.getByText('2 selected')).toBeVisible()
    await lib.getByLabel('Move to folder').fill('../invalid')
    await lib.getByText('Move', { exact: true }).click()
    await expect(page.locator('.oc-message')).toContainText('without slashes')
    await lib.getByLabel('Move to folder').fill('Field studies')
    await lib.getByText('Move', { exact: true }).click()
    await expect(lib.getByLabel('Folder', { exact: true })).toHaveValue('Field studies')
    await expect(rows).toHaveCount(2)
    if (process.env.SCREEN_ASSETS)
      await page.screenshot({ path: process.env.SCREEN_ASSETS + '/grid-' + width + '.jpg', quality: 90 })
    await rows.filter({ hasText: 'workflow.png' }).click()
    await details.locator('[name=name]').fill('Green crown')
    await details.locator('[name=tags]').fill('green, headwear')
    await details.getByText('Save changes').click()
    await expect(details.getByText('Green crown')).toBeVisible()
    if (process.env.SCREEN_ASSETS)
      await page.screenshot({ path: process.env.SCREEN_ASSETS + '/details-' + width + '.jpg', quality: 90 })
    await details.getByText('Close').click()
    await lib.locator('summary').click()
    await lib.getByLabel('Filter by tags').fill('headwear, green')
    await lib.getByText('Match all tags').click()
    await expect(rows).toHaveCount(1)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    const pending = page.waitForEvent('download')
    await lib.getByText('Download ZIP').click()
    const zip = unzipSync(await readFile(await (await pending).path()))
    expect(Object.keys(zip)).toHaveLength(2)
    expect(JSON.parse(Buffer.from(zip['assets.json']).toString())).toEqual({
      version: 1,
      assets: [{ file: 'assets/Green crown.png', name: 'Green crown', folder: 'Field studies', tags: 'green, headwear' }],
    })
    expect(Buffer.from(zip['assets/Green crown.png'])).toEqual(bytes)
    await rows.click()
    const image = page.waitForEvent('download')
    await details.getByText('Download', { exact: true }).click()
    const file = await image
    expect(file.suggestedFilename()).toBe('Green crown.png')
    expect(await readFile(await file.path())).toEqual(bytes)
    await details.getByText('Edit', { exact: true }).click()
    const editor = layeredEditor(page)
    await editor.ready()
    await editor.resize(320)
    await editor.saveCopy()
    await editor.root.getByText('View saved copy →').click()
    await expect(details.getByText('Originals', { exact: true })).toBeVisible()
    await details.getByRole('button', { name: 'Green crown', exact: true }).click()
    await expect(details.getByText('Derived images')).toBeVisible()
    await page.reload()
    await expect(details.getByText('Derived images')).toBeVisible()
  })

test('real local preview URL, reload in another tab, revoke, exact run lineage and settings reuse', async ({
  page,
}) => {
  const { runner } = await import('../runtime/server.mjs')
  const app = runner('preview-fixture', {
    env: {},
    inventory: async () => ({ comfy: false, models: [] }),
    checkpointDir: async () => null,
  })
  await new Promise((resolve) => app.listen(0, '127.0.0.1', resolve))
  try {
    await page.route('https://**', (r) => r.abort())
    await page.route('http://127.0.0.1:8789/**', async (r) => {
      const req = r.request()
      const response = await fetch('http://127.0.0.1:' + app.address().port + new URL(req.url()).pathname, {
        method: req.method(),
        headers: { authorization: req.headers().authorization, 'content-type': 'application/json' },
        body: req.postData() || undefined,
      })
      return r.fulfill({
        status: response.status,
        contentType: 'application/json',
        body: await response.text(),
      })
    })
    await page.goto('/#playground/browser')
    await page.locator('#connect').click()
    if (!(await page.locator('#manual').evaluate((e) => e.open)))
      await page.locator('#manual summary').click()
    await page.locator('#token').fill('preview-fixture')
    await page.locator('#pair button').click()
    await expect(page.locator('#hardware')).toBeVisible()
    await page.locator('#close').click()
    await page.locator('#prompt').fill('River in evening sun')
    await page.locator('#seed').fill('167')
    await page.locator('#input [value="tall"]').check()
    await page.locator('#run').click()
    await expect(page.locator('#status')).toContainText('Completed')
    await page.goto('/#assets')
    await page.locator('.oc-grid button').click()
    const details = page.locator('.oc-detail')
    await details.getByText('Create local link').click()
    const preview = details.getByText('Open preview')
    await expect(preview).toBeVisible()
    const url = await preview.getAttribute('href')
    const saved = Buffer.from((await details.locator('img').getAttribute('src')).split(',')[1], 'base64')
    const view = await page.context().newPage()
    const response = await view.goto(url)
    expect(response.status()).toBe(200)
    expect(await response.body()).toEqual(saved)
    await view.close()
    await details.getByText('Revoke link').click()
    await expect(preview).toHaveCount(0)
    expect((await fetch(url)).status).toBe(404)
    await details.getByText(/View request/).click()
    await expect(page.locator('.oc-detail pre')).toContainText('River in evening sun')
    await page.getByText('View asset →').click()
    await details.getByText('Reuse settings').click()
    await expect(page.locator('#prompt')).toHaveValue('River in evening sun')
    await expect(page.locator('#seed')).toHaveValue('167')
    await expect(page.locator('#input [value="tall"]')).toBeChecked()
    await page.goto('/#assets')
    await expect(page.locator('.oc-grid button')).toHaveCount(1)
    await page.getByLabel('Upload assets').setInputFiles(original)
    await expect(page.locator('.oc-grid button')).toHaveCount(2)
    await page.getByRole('button', { name: 'Select', exact: true }).click()
    await page.getByText('Select visible').click()
    await page.getByText('Share selection').click()
    const collection = page.getByText('Open collection · 2 pictures')
    await expect(collection).toBeVisible()
    const shared = await collection.getAttribute('href')
    const album = await page.context().newPage()
    await album.goto(shared)
    await expect(album.locator('img')).toHaveCount(2)
    await album.locator('img').evaluateAll((images) => Promise.all(images.map((img) => img.decode())))
    await album.close()
    await page.getByText('Done selecting').click()
    await page.locator('.oc-grid button').first().click()
    page.once('dialog', (d) => d.accept())
    await details.getByRole('button', { name: 'Delete' }).click()
    await expect(collection).toHaveCount(0)
    expect((await fetch(shared + '/0')).status).toBe(404)
    expect((await fetch(shared + '/1')).status).toBe(404)
  } finally {
    app.close()
  }
})

test('portable archive keeps names, folders and tags when imported', async ({ page }) => {
  await page.goto('/#assets')
  const lib = page.locator('.oa-library')
  const rows = lib.locator('.oc-grid button')
  const details = lib.locator('.oc-detail')
  await lib.getByLabel('Upload assets').setInputFiles([original, alt])
  await expect(rows).toHaveCount(2)
  await rows.filter({ hasText: 'workflow.png' }).click()
  await details.locator('[name=name]').fill('Green crown')
  await details.locator('[name=folder]').fill('Keep')
  await details.locator('[name=tags]').fill('marked, green')
  await details.getByText('Save changes').click()
  await expect(page.locator('.oc-message')).toContainText('Changes saved')
  await details.getByText('Close').click()
  const pending = page.waitForEvent('download')
  await lib.getByText('Download ZIP').click()
  const archivePath = await (await pending).path()
  const zip = unzipSync(await readFile(archivePath))
  expect(JSON.parse(Buffer.from(zip['assets.json']).toString()).assets).toContainEqual({
    file: 'assets/Green crown.png',
    name: 'Green crown',
    folder: 'Keep',
    tags: 'marked, green',
  })
  await lib.getByLabel('Import assets archive').setInputFiles(archivePath)
  await expect(page.locator('.oc-message')).toContainText('Imported 2 pictures')
  await expect(rows).toHaveCount(4)
  await lib.locator('summary').click()
  await lib.getByLabel('Filter by tags').fill('marked, green')
  await lib.getByText('Match all tags').click()
  await expect(rows).toHaveCount(2)
  await expect(rows.filter({ hasText: 'Green crown' })).toHaveCount(2)
  await expect(lib.getByLabel('Folder', { exact: true }).locator('option', { hasText: 'Keep' })).toHaveCount(1)
  await lib.getByLabel('Import assets archive').setInputFiles({
    name: 'bad.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from('not a zip'),
  })
  await expect(page.locator('.oc-message')).toContainText('Assets archive')
  await expect(rows).toHaveCount(2)
})

test('unsaved details stay off the next picture', async ({ page }) => {
  await page.goto('/#assets')
  const lib = page.locator('.oa-library')
  const tile = (name) => lib.locator('.oc-grid button').filter({ hasText: name })
  const field = (name) => lib.locator('.oa-detail [name=' + name + ']')
  await lib.getByLabel('Upload assets').setInputFiles([original, alt])
  await tile('workflow.png').click()
  await field('folder').fill('Client work')
  await field('tags').fill('private')
  await tile('sprite.png').click()
  await expect(field('name')).toHaveValue('sprite.png')
  await expect(field('folder')).toHaveValue('Uploads')
  await expect(field('tags')).toHaveValue('')
  await field('tags').fill('crown')
  await lib.getByText('Save changes').click()
  await expect(page.locator('.oc-message')).toContainText('Changes saved')
  await tile('workflow.png').click()
  await expect(field('folder')).toHaveValue('Uploads')
  await expect(field('tags')).toHaveValue('')
})
