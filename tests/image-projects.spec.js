import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { difference, layeredEditor } from './layered-editor.js'

async function compareDownload(page, link, result) {
  const [download] = await Promise.all([page.waitForEvent('download'), link.click()])
  const bytes = await readFile(await download.path())
  expect(bytes.toString('base64') === result.split(',')[1]).toBe(true)
  return bytes
}

for (const width of [1440, 390]) {
  test('Image tools reopen a project from before layers with every saved version at ' + width, async ({ page }) => {
    test.setTimeout(60000)
    await page.setViewportSize({ width, height: 900 })
    await page.route('https://**', (route) => route.abort())
    await page.goto('/#editor')
    const editor = layeredEditor(page)
    const { root, size } = editor
    await editor.open('web/public/portrait.jpg')
    const original = page.url()
    const full = await size.innerText()
    // Earlier releases kept one picture with a list of settings and results.
    const edited = await page.evaluate(async (id) => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 320, height: 400 })
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#b02050'
      ctx.fillRect(0, 0, 320, 400)
      const image = canvas.toDataURL()
      const state = { width: '1024', crop: '', contrast: '100', cutout: false, original: true, source: -1, result: -1 }
      const editProject = { at: Date.now(), index: 1, images: [image], states: [
        state,
        { ...state, width: '320', crop: '4:5', contrast: '140', original: false, result: 0 },
        { ...state, width: '200', crop: '1:1' },
      ] }
      const database = await new Promise((resolve, reject) => {
        const request = indexedDB.open('openfal-console-v1')
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      const tx = database.transaction('assets', 'readwrite')
      const store = tx.objectStore('assets')
      const found = store.get(id)
      found.onsuccess = () => store.put({ ...found.result, editProject })
      await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error) })
      database.close()
      return image
    }, original.split('/').pop())
    await page.goto('/#editor')
    await page.reload()
    await editor.ready()
    await expect(page.locator('.oc-message')).toContainText('earlier edits are available under Saved versions')
    const versions = root.getByLabel('Saved versions')
    await expect(versions.locator('option')).toHaveText([
      'Original', '1 · 320 px · 4:5 · contrast 140%', '2 · 200 px · 1:1 · contrast 100% · apply settings',
    ])
    await expect(versions).toHaveValue('1')
    await expect(size).toHaveText('320 × 400 px')
    const exported = async () => {
      const [file] = await Promise.all([
        page.waitForEvent('download'), root.getByRole('button', { name: 'Download' }).click(),
      ])
      return 'data:image/png;base64,' + (await readFile(await file.path())).toString('base64')
    }
    expect(await difference(page, await exported(), edited)).toEqual({ most: 0, average: 0 })
    const dialogs = []
    page.on('dialog', (dialog) => {
      dialogs.push(dialog.message())
      return dialog.accept()
    })
    const choose = async (index) => {
      await versions.selectOption(index)
      await root.getByRole('button', { name: 'Open version' }).click()
      await expect(page.locator('.oc-message')).toContainText('Opened a previous version')
    }
    await choose('0')
    await expect(size).toHaveText(full)
    const portrait = 'data:image/jpeg;base64,' + (await readFile('web/public/portrait.jpg')).toString('base64')
    expect(await difference(page, await exported(), portrait)).toEqual({ most: 0, average: 0 })
    await choose('2')
    await expect(size).toHaveText('200 × 200 px')
    expect(dialogs).toEqual(Array(2).fill(
      'Open this version as a new document? Download or save any current changes first.'))
    await editor.saveCopy()
    await page.reload()
    await editor.ready()
    await expect(size).toHaveText('200 × 200 px')
    await expect(versions).toHaveCount(0)
    // The copy leaves the older project and its versions in place.
    await page.goto(original)
    await editor.ready()
    await expect(versions.locator('option')).toHaveCount(3)
    await expect(size).toHaveText('320 × 400 px')
  })
}

async function bands(page) {
  const data = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 160, height: 80 })
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#ff0000'
    ctx.fillRect(0, 0, 80, 80)
    ctx.fillStyle = '#00ff00'
    ctx.fillRect(80, 0, 80, 80)
    return canvas.toDataURL().split(',')[1]
  })
  return { name: 'bands.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') }
}

async function checkPixels(work, dimensions, left, right) {
  const values = await work.locator('img[alt=Processed]').evaluate(async (image) => {
    await image.decode()
    const width = image.naturalWidth, height = image.naturalHeight
    const canvas = Object.assign(document.createElement('canvas'), { width, height })
    const ctx = canvas.getContext('2d')
    ctx.drawImage(image, 0, 0)
    const pixel = (x, y) => Array.from(ctx.getImageData(x, y, 1, 1).data)
    return [[width, height], pixel(5, 5), pixel(width - 5, height / 2)]
  })
  expect(values).toEqual([dimensions, left, right])
}

async function saveAndReopen(page, work, name) {
  const original = await work.locator('img[alt=Original]').getAttribute('src')
  const result = await work.locator('img[alt=Processed]').getAttribute('src')
  expect(result === original).toBe(false)
  const divider = work.getByLabel('Compare with original')
  await divider.fill('35')
  await work.getByText('Back to editing').click()
  await expect(work.locator('a[download]')).toBeHidden()
  await work.getByRole('button', { name: 'Undo' }).click()
  await expect(divider).toHaveValue('35')
  const projects = work.getByRole('button', { name: 'Projects', exact: true })
  await projects.click()
  await work.getByLabel('Project name').fill(name)
  await work.getByRole('button', { name: 'Save project' }).click()
  await expect(work.getByRole('status')).toContainText('Saved')
  await page.reload()
  await projects.click()
  const select = work.getByLabel('Saved projects')
  await select.selectOption(name)
  await work.getByRole('button', { name: 'Open project' }).click()
  await expect(work.getByRole('status')).toContainText('Opened')
  await work.getByRole('button', { name: 'Redo' }).click()
  await expect(work.locator('a[download]')).toBeHidden()
  await work.getByRole('button', { name: 'Undo' }).click()
  await expect(divider).toHaveValue('35')
  expect((await work.locator('img[alt=Original]').getAttribute('src')) === original).toBe(true)
  expect((await work.locator('img[alt=Processed]').getAttribute('src')) === result).toBe(true)
  const bytes = await compareDownload(page, work.locator('a[download]'), result)
  expect(bytes.toString('ascii', 1, 4)).toBe('PNG')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize().width)
}

for (const tool of ['resize-image', 'image-extender', 'image-upscaler']) {
  test(tool + ' saves an editable project, reopens the undo point and exports changed pixels', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.route('https://**', (route) => route.abort())
    await page.goto('/#tools/' + tool)
    const work = page.locator('.ft-work')
    await work.getByLabel('Upload image').setInputFiles(await bands(page))
    await expect(work.getByRole('status')).toContainText('bands.png')
    const green = [0, 255, 0, 255], red = [255, 0, 0, 255]
    let dimensions, first
    if (tool === 'resize-image') {
      await work.getByLabel('Width').fill('80')
      await work.getByLabel('Height').fill('80')
      await work.getByLabel('Zoom').fill('200')
      await work.getByLabel('Horizontal position').fill('100')
      await work.getByLabel('Vertical position').fill('25')
      dimensions = [80, 80]
      first = green
    } else if (tool === 'image-extender') {
      await work.getByLabel('Width').fill('160')
      await work.getByLabel('Height').fill('160')
      await work.getByLabel('Fill').selectOption('Color')
      await work.getByLabel('Background').fill('#355fea')
      await work.getByLabel('Vertical position').fill('75')
      dimensions = [160, 160]
      first = [53, 95, 234, 255]
    } else {
      await work.getByLabel('Scale and engine').selectOption('3')
      dimensions = [480, 240]
      first = red
    }
    await work.getByRole('button', { name: 'Apply' }).click()
    await expect(work.getByRole('status')).toContainText('Ready')
    await saveAndReopen(page, work, 'Two colors')
    await checkPixels(work, dimensions, first, green)
    if (tool === 'resize-image') {
      await expect(work.getByLabel('Zoom')).toHaveValue('200')
      await expect(work.getByLabel('Horizontal position')).toHaveValue('100')
      await expect(work.getByLabel('Vertical position')).toHaveValue('25')
    } else if (tool === 'image-extender') {
      await expect(work.getByLabel('Fill')).toHaveValue('Color')
      await expect(work.getByLabel('Background')).toHaveValue('#355fea')
      await expect(work.getByLabel('Vertical position')).toHaveValue('75')
    } else {
      await expect(work.getByLabel('Scale and engine')).toHaveValue('3')
    }
    page.once('dialog', (dialog) => dialog.accept())
    await work.getByRole('button', { name: 'Delete saved copy' }).click()
    await expect(work.getByRole('status')).toContainText('Deleted')
    await checkPixels(work, dimensions, first, green)
  })
}

test('background removal saves actual transparent pixels and reopens offline without another inference', async ({ page }) => {
  test.setTimeout(90000)
  if (process.env.OPENFAL_U2NET)
    await page.context().route('**/__models/u2net/u2netp.onnx', (route) => route.fulfill({ path: process.env.OPENFAL_U2NET }))
  await page.goto('/#tools/background-remover')
  const work = page.locator('.ft-work')
  await work.getByLabel('Upload image').setInputFiles('web/public/studio-art/product-shot.jpg')
  await expect(work.getByRole('status')).toContainText('product-shot.jpg')
  await work.getByLabel('Edge trim').fill('10')
  await work.getByRole('button', { name: 'Apply' }).click()
  await expect(work.getByRole('status')).toContainText('Ready', { timeout: 60000 })
  await page.context().route('**/u2netp.onnx', (route) => route.abort())
  await page.context().route('https://**', (route) => route.abort())
  await saveAndReopen(page, work, 'Product cutout')
  await expect(work.getByLabel('Edge trim')).toHaveValue('10')
  const hasMask = await work.locator('img[alt=Processed]').evaluate(async (image) => {
    await image.decode()
    const canvas = Object.assign(document.createElement('canvas'), { width: 256, height: 256 })
    const ctx = canvas.getContext('2d')
    ctx.drawImage(image, 0, 0, 256, 256)
    const channels = ctx.getImageData(0, 0, 256, 256).data
    const alpha = channels.filter((_, i) => i % 4 === 3)
    return alpha.some((v) => v < 8) && alpha.some((v) => v > 247)
  })
  expect(hasMask).toBe(true)
})
