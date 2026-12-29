import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { wave } from '../web/src/media/wave.js'
import { checkGlb } from '../web/src/media/geometry.js'

test.beforeEach(async ({ page }) => {
  await page.route('https://**', (route) => route.abort())
})

async function exported(page, selector) {
  const download = page.waitForEvent('download')
  await page.locator('.mf ' + selector).click()
  return readFile(await (await download).path())
}

async function checkLayout(page, width) {
  const left = await page.locator('.mf-input').boundingBox()
  const preview = await page.locator('.mf-panel').boundingBox()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  if (width === 390) expect(left.y).toBeGreaterThan(preview.y + preview.height)
  else expect(preview.x).toBeGreaterThan(left.x + left.width)
}

for (const width of [390, 1440]) {
  test('audio edits reopen with undo history and the same exported PCM at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/#audio')
    const el = page.locator('.mf')
    await expect(el.locator('.mf-note')).toContainText('Example')
    await checkLayout(page, width)

    // Distinct stereo source makes it impossible for the bundled voice sample
    // to satisfy the channel, amplitude or sample-count checks below.
    const fixture = wave({
      numberOfChannels: 2,
      sampleRate: 48000,
      length: 96000,
      getChannelData: (i) => new Float32Array(96000).fill(i ? -0.25 : 0.5),
    }, 0, 2, 0, false)
    await el.locator('[type=file]').setInputFiles({
      name: 'own-track.wav', mimeType: 'audio/wav', buffer: Buffer.from(await fixture.arrayBuffer()),
    })
    await expect(el.locator('output')).toHaveText('2.00 s')
    for (const [label, value] of [['Start (s)', '0.25'], ['End (s)', '1.25'], ['Export dB', '-6']]) {
      await el.getByLabel(label).fill(value)
      await el.getByLabel(label).press('Tab')
    }
    await el.locator('[data-fade]').check()
    await el.locator('[data-undo]').click()
    await expect(el.locator('[data-fade]')).not.toBeChecked()
    await el.locator('[data-redo]').click()
    await expect(el.locator('[data-fade]')).toBeChecked()
    await el.locator('[data-play]').click()
    await expect(el.locator('[data-play]')).toHaveText('Pause')
    await el.locator('[data-play]').click()
    const bytes = await exported(page, '[data-export]')
    const rate = bytes.readUInt32LE(24)
    expect(bytes.readUInt16LE(22)).toBe(2)
    expect(bytes.length).toBe(44 + rate * 4)
    expect(bytes.readInt16LE(44)).toBe(0)
    expect(bytes.readInt16LE(bytes.length - 2)).toBe(0)
    expect(Math.abs(bytes.readInt16LE(44 + rate * 2) - 8211)).toBeLessThan(5)
    expect(Math.abs(bytes.readInt16LE(46 + rate * 2) + 4106)).toBeLessThan(5)

    await el.locator('[data-all]').click()
    await el.locator('[data-undo]').click()
    await el.getByLabel('Project name').fill('First cut')
    await el.locator('[data-save]').click()
    await expect(el.locator('.mf-note')).toContainText('Saved')
    await page.goto('/#speech')
    await expect(el.locator('[aria-label=Accent]')).toBeVisible()
    await page.reload()
    await page.goto('/#audio')
    await expect(el.locator('.mf-note')).toContainText('Example')
    await el.getByLabel('Saved projects').selectOption('First cut')
    await el.locator('[data-open]').click()
    await expect(el.locator('.mf-note')).toContainText('Opened')
    await expect(el.locator('[data-fade]')).toBeChecked()
    await expect(el.getByLabel('Export dB')).toHaveValue('-6')
    await expect(el.locator('output')).toHaveText('1.00 s')
    expect((await exported(page, '[data-export]')).equals(bytes)).toBe(true)
    await page.keyboard.press('Control+Shift+z')
    await expect(el.locator('output')).toHaveText('2.00 s')
    await page.keyboard.press('Control+z')
    await expect(el.locator('output')).toHaveText('1.00 s')
    await el.locator('[data-undo]').click()
    await expect(el.locator('[data-fade]')).not.toBeChecked()
    page.once('dialog', (dialog) => dialog.accept())
    await el.locator('[data-delete]').click()
    await expect(el.locator('.mf-note')).toContainText('Deleted')
    await expect(el.getByLabel('Saved projects').locator('option')).toHaveCount(1)
  })
}

for (const width of [390, 1440]) {
  for (const [route, voice, language] of [
    ['speech', 'af_bella', 'american'],
    ['speech/british', 'bm_daniel', 'british'],
  ]) {
    test(language + ' speech editor preserves the script, voice, view and hosted handoff at ' + width, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/#' + route)
      const el = page.locator('.mf')
      await expect(el.locator('textarea')).toBeVisible()
      await checkLayout(page, width)
      await expect(el.locator('audio')).toHaveAttribute('aria-label', 'Speech example')
      const endpoint = '#detail/' + encodeURIComponent('fal-ai/kokoro/' + language + '-english')
      await expect(el.locator('.mf-api')).toHaveAttribute('href', endpoint + '/api')
      await expect(el.getByRole('link', { name: 'MCP' })).toHaveAttribute('href', endpoint + '/mcp')
      const script = el.locator('textarea')
      const mode = el.getByLabel('Input format')
      await mode.selectOption('json')
      await script.fill('{bad input}')
      await el.locator('[data-run]').click()
      await expect(el.locator('[role=alert]')).toContainText('JSON')
      const draft = { prompt: 'The rain has stopped.', voice, speed: 1.12 }
      await script.fill(JSON.stringify(draft))
      await mode.selectOption('form')
      await expect(script).toHaveValue(draft.prompt)
      await el.locator('summary').click()
      await expect(el.getByLabel('Voice')).toHaveValue(voice)
      await expect(el.locator('[type=range]')).toHaveValue('1.12')
      await el.getByLabel('Project name').fill('Narrator')
      await el.locator('[data-save]').click()
      await expect(el.locator('.mf-note')).toContainText('Saved')
      await page.reload()
      await el.getByLabel('Saved projects').selectOption('Narrator')
      await el.locator('[data-open]').click()
      await expect(el.getByLabel('Voice')).toBeVisible()
      await expect(el.getByLabel('Voice')).toHaveValue(voice)
      await expect(script).toHaveValue(draft.prompt)
      await el.locator('[data-hosted]').click()
      await page.locator('#mode').selectOption('JSON')
      expect(JSON.parse(await page.getByLabel('Model input JSON').inputValue())).toMatchObject(draft)
    })
  }
}

for (const width of [390, 1440]) {
  test('3D relief restores its photo, camera and undo history at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/#mesh')
    const el = page.locator('.mf')
    await expect(el.locator('.mf-note')).toContainText('triangles', { timeout: 14000 })
    await checkLayout(page, width)
    await expect(el.locator('[data-origin]')).toContainText('Example')
    await el.locator('[type=file]').setInputFiles('web/public/studio-art/amber-dunes.jpg')
    await expect(el.locator('[data-origin]')).toHaveText('amber-dunes.jpg')
    const depth = el.locator('[data-relief] input')
    await depth.press('End')
    await expect(depth).toHaveValue('1.5')
    // The 3D viewer keeps two canvases and may swap them while off screen. Bring
    // the viewer into view, then drag on the canvas that shows the model.
    await el.locator('model-viewer').scrollIntoViewIfNeeded()
    const canvas = el.locator('canvas.show')
    await expect(canvas).toBeVisible()
    const rect = await canvas.boundingBox()
    await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2)
    await page.mouse.down()
    await page.mouse.move(rect.x + rect.width / 3, rect.y + rect.height / 2 + 30, { steps: 6 })
    await page.mouse.up()
    const info = async () => JSON.parse(await el.locator('pre').textContent())
    const view = (await info()).view
    await el.locator('[data-wire]').check()
    await el.locator('[data-undo]').click()
    await expect(el.locator('[data-wire]')).not.toBeChecked()
    await el.locator('[data-redo]').click()
    await expect(el.locator('[data-wire]')).toBeChecked()
    await el.getByLabel('Project name').fill('Dunes')
    await el.locator('[data-save]').click()
    await expect(el.locator('.mf-note')).toContainText('Saved')
    await page.reload()
    await expect(el.locator('[data-origin]')).toContainText('Example')
    await el.getByLabel('Saved projects').selectOption('Dunes')
    await el.locator('[data-open]').click()
    await expect(el.locator('.mf-note')).toContainText('Opened')
    await expect(el.locator('[data-origin]')).toHaveText('amber-dunes.jpg')
    await expect(depth).toHaveValue('1.5')
    await expect(el.locator('[data-wire]')).toBeChecked()
    const restored = (await info()).view
    for (const axis of ['x', 'y', 'z']) expect(restored[axis]).toBeCloseTo(view[axis], 5)
    const bytes = await exported(page, '[data-glb]')
    const model = checkGlb(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))
    expect(model.cameras).toHaveLength(1)
    expect(model.images).toHaveLength(1)
    const primitive = model.meshes[0].primitives[0]
    expect(primitive.mode ?? 4).toBe(4)
    const positions = model.accessors[primitive.attributes.POSITION]
    expect(positions.max[2] - positions.min[2]).toBeGreaterThan(0.55)
    await el.locator('[data-undo]').click()
    await expect(el.locator('[data-wire]')).not.toBeChecked()
    await el.locator('[data-hosted]').click()
    await expect(page.locator('.attachment-previews img')).toBeVisible()
  })
}
