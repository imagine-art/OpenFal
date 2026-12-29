import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { difference, layeredEditor } from './layered-editor.js'

const input = 'docs/real-runs/zimage.png'
const picture = (bytes) => 'data:image/png;base64,' + bytes.toString('base64')
const capture = async (page, state, width) => {
  if (process.env.SCREEN_EDITOR)
    await page.screenshot({
      path: process.env.SCREEN_EDITOR + '/' + state + '-' + width + '.jpg',
      quality: 90,
      fullPage: true,
    })
}
async function checkLayout(page, width) {
  await page.evaluate(() => document.fonts.ready)
  const { root, frame } = layeredEditor(page)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  const title = await root.locator('h1').boundingBox()
  const sidebar = page.locator('#console .oc-sidebar')
  const canvas = await root.locator('.oe-workspace').boundingBox()
  if (width === 1440) {
    expect((await sidebar.boundingBox()).width).toBe(226)
    expect(title.x).toBe(254)
    expect(canvas.width).toBeGreaterThan(1100)
  } else {
    await expect(sidebar).toBeHidden()
    expect(title.x).toBe(12)
    expect(canvas.width).toBe(width - 24)
  }
  expect(canvas.x).toBe(title.x)
  expect(canvas.height).toBeGreaterThan(500)
  const reachable = async (locator) => {
    for (const action of await locator.all()) {
      await action.scrollIntoViewIfNeeded()
      const ok = await action.evaluate((el) => {
        const { x, y, width, height } = el.getBoundingClientRect()
        return (
          height >= 18 &&
          x >= 0 &&
          x + width <= innerWidth &&
          el.contains(document.elementFromPoint(x + width / 2, y + height / 2))
        )
      })
      expect(ok, await action.evaluate((el) => el.id || el.textContent)).toBe(true)
    }
  }
  await reachable(root.locator('button:enabled:visible, a[href]:visible, select:visible'))
  // The phone toolbar must not cover the menu, and the menu must not cut its labels.
  await reachable(frame.locator('#main_menu .menu_bar a'))
  expect(await frame.locator('#main_menu .menu_bar li').evaluateAll((items) =>
    items.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent.trim()))).toEqual([])
  if (width === 390)
    await reachable(frame.locator('#left_mobile_menu_button, #undo_button, #mobile_menu_button'))
}
async function download(page, root, format) {
  await root.getByLabel('Download format').selectOption(format)
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    root.getByRole('button', { name: 'Download' }).click(),
  ])
  return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) }
}
for (const width of [1440, 390]) {
  test(
    'layered image editor imports, resizes, crops, exports and reopens the same copy at ' + width,
    async ({ page }) => {
      test.setTimeout(60000)
      const errors = [],
        dialogs = []
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('dialog', (d) => {
        dialogs.push(d.type() + ' ' + d.message())
        return d.accept()
      })
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
      await page.route('https://**', (route) => route.abort())
      await page.goto('/#editor')
      const editor = layeredEditor(page)
      const { root, size } = editor
      await editor.ready()
      await expect(root.getByLabel('Picture name')).toHaveValue('Untitled')
      await expect(root.getByLabel('Source').locator('option')).toHaveText(['Choose from Assets'])
      await checkLayout(page, width)
      await capture(page, 'empty', width)
      await root.getByLabel('Upload a picture').setInputFiles({
        name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('bad'),
      })
      await expect(page.locator('.oc-message')).toContainText('cannot be read')
      expect(page.url()).toMatch(/#editor$/)
      const [file] = await Promise.all([
        page.waitForEvent('filechooser'),
        root.getByRole('button', { name: 'Open file' }).click(),
      ])
      await file.setFiles(input)
      await expect(page).toHaveURL(/#editor\/.+/)
      await editor.ready()
      const original = page.url()
      const source = picture(await readFile(input))
      await expect(size).toHaveText('768 × 768 px')
      expect(await editor.layers()).toEqual(['zimage.png'])
      expect(await difference(page, picture((await download(page, root, 'PNG')).bytes), source)).toEqual({ most: 0, average: 0 })

      await editor.resize(600)
      await editor.crop(480, 600)
      const undo = width === 390
        ? () => editor.frame.locator('#undo_button').click()
        : () => editor.frame.locator('body').press('ControlOrMeta+z')
      await undo()
      await expect(size).toHaveText('600 × 600 px')
      await undo()
      await expect(size).toHaveText('768 × 768 px')
      await editor.frame.locator('body').press('ControlOrMeta+Shift+z')
      await editor.frame.locator('body').press('ControlOrMeta+Shift+z')
      await expect(size).toHaveText('480 × 600 px')
      const plain = await download(page, root, 'PNG')
      await root.getByRole('button', { name: 'Add example' }).click()
      await expect.poll(editor.layers).toEqual(['Mountain lake', 'zimage.png'])
      await page.evaluate(() => window.scrollTo(0, 0))
      await capture(page, 'edited', width)

      const png = await download(page, root, 'PNG')
      expect(png.name).toBe('Edit · zimage.png')
      expect(png.bytes.readUInt32BE(16)).toBe(480)
      expect(png.bytes.readUInt32BE(20)).toBe(600)
      expect((await difference(page, picture(png.bytes), picture(plain.bytes))).average).toBeGreaterThan(20)
      const psd = await download(page, root, 'PSD')
      expect(psd.name).toBe('Edit · zimage.psd')
      expect(psd.bytes.toString('latin1', 0, 4)).toBe('8BPS')
      const project = await download(page, root, 'JSON')
      expect(project.name).toBe('Edit · zimage.json')
      expect(JSON.parse(project.bytes).layers).toHaveLength(2)
      await editor.saveCopy()
      const copy = page.url()
      expect(copy).not.toBe(original)
      expect(dialogs).toEqual([])
      // Saving clears the browser's unsaved changes warning.
      await page.reload()
      await editor.ready()
      expect(dialogs).toEqual([])
      expect(page.url()).toBe(copy)
      await expect(size).toHaveText('480 × 600 px')
      expect(await editor.layers()).toEqual(['Mountain lake', 'zimage.png'])
      // Chrome may smooth the scaled example differently after a save. Its content stays the same.
      const same = async (one) => expect((await difference(page, one, picture(png.bytes))).average).toBeLessThan(4)
      await same(picture((await download(page, root, 'PNG')).bytes))

      await page.goto(copy.replace('#editor/', '#assets/'))
      const details = page.locator('.oc-detail')
      await expect(details.getByText('Originals', { exact: true })).toBeVisible()
      await expect(details.getByText('Editable layers saved')).toBeVisible()
      const saved = await details.locator('img').first().getAttribute('src')
      await same(saved)
      await details.getByText('Edit', { exact: true }).click()
      await editor.ready()
      expect(await editor.layers()).toEqual(['Mountain lake', 'zimage.png'])

      // The source stays as it was, and a project file brings its layers back.
      await page.goto(original)
      await editor.ready()
      await expect(size).toHaveText('768 × 768 px')
      expect(await editor.layers()).toEqual(['zimage.png'])
      await root.getByLabel('Upload a picture').setInputFiles({
        name: project.name, mimeType: 'application/json', buffer: project.bytes,
      })
      await expect(size).toHaveText('480 × 600 px')
      await expect.poll(editor.layers).toEqual(['Mountain lake', 'zimage.png'])
      expect(dialogs).toEqual(['confirm Replace the current document? Unsaved changes will be lost.'])

      await page.goto('/#editor/unavailable')
      await expect(root.getByRole('heading', { name: 'This picture is unavailable' })).toBeVisible()
      await editor.ready()
      expect(await editor.layers()).not.toContain('zimage.png')
      await root.getByText('Browse Assets', { exact: false }).click()
      await expect(page.locator('.oc-grid button')).toHaveCount(2)
      expect(errors).toEqual([])
    },
  )
}

test('dropping an image and deleting the source in another tab keeps the download but prevents orphaned copies', async ({
  page,
  context,
}) => {
  test.setTimeout(60000)
  await context.route('https://**', (route) => route.abort())
  // Hold the editor back so the drop arrives before it has loaded.
  let load
  const held = new Promise((resolve) => (load = resolve))
  await context.route('**/image-studio/engine/bundle.js', async (route) => {
    await held
    return route.continue()
  })
  // The held editor script also holds the page's load event.
  await page.goto('/#editor', { waitUntil: 'commit' })
  const editor = layeredEditor(page)
  const { root, size } = editor
  const drop = (count) => page.evaluateHandle(async ([src, count]) => {
    const blob = await (await fetch(src)).blob()
    const transfer = new DataTransfer()
    for (let i = 0; i < count; i++) transfer.items.add(new File([blob], 'dunes.jpg', { type: 'image/jpeg' }))
    return transfer
  }, ['./studio-art/amber-dunes.jpg', count])
  await root.dispatchEvent('drop', { dataTransfer: await drop(2) })
  await expect(page.locator('.oc-message')).toHaveText('Drop one picture at a time.')
  await root.dispatchEvent('drop', { dataTransfer: await drop(1) })
  await expect(page.locator('.oc-message')).toHaveText('Opening dunes.jpg…')
  load()
  await expect(page).toHaveURL(/#editor\/.+/)
  await editor.ready()
  expect(await editor.layers()).toEqual(['dunes.jpg'])
  await editor.resize(256)
  await editor.crop(144, 144)
  const other = await context.newPage()
  await other.goto(page.url().replace('#editor/', '#assets/'))
  other.once('dialog', (d) => d.accept())
  await other.locator('.oc-detail').getByText('Delete', { exact: true }).click()
  await expect(other.locator('.oc-detail')).toHaveCount(0)
  await root.getByText('Save a copy', { exact: true }).click()
  await expect(page.locator('.oc-message')).toContainText('removed from Assets')
  const png = await download(page, root, 'PNG')
  expect(png.name).toBe('Edit · dunes.png')
  expect(png.bytes.readUInt32BE(16)).toBe(144)
  await expect(size).toHaveText('144 × 144 px')
  page.once('dialog', (d) => d.accept())
  await page.reload()
  await expect(root.getByText('This picture is unavailable')).toBeVisible()
  await other.reload()
  await expect(other.locator('.oa-library')).toContainText('No images here yet')
})
