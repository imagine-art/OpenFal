import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { checkGlb } from '../web/src/media/geometry.js'
const errors = new WeakMap()
test.beforeEach(async ({ page }) => {
  errors.set(page, [])
  page.on('pageerror', (e) => errors.get(page).push(e.message))
  await page.route('https://**', (r) => r.abort())
  await page.route('https://api.fal.ai/v1/models?**', (r) => {
    const id = new URL(r.request().url()).searchParams.get('endpoint_id')
    const speech = id.includes('kokoro')
    const properties = speech
      ? { prompt: { type: 'string' }, voice: { type: 'string' }, speed: { type: 'number' } }
      : id.endsWith('whisper') || id.endsWith('wizper')
        ? { audio_url: { type: 'string' } }
        : { image_url: { type: 'string' } }
    const schema = { type: 'object', properties, required: Object.keys(properties) }
    const openapi = {
      paths: { ['/' + id]: { post: { requestBody: { content: { 'application/json': { schema } } } } } },
    }
    return r.fulfill({
      json: {
        models: [
          {
            endpoint_id: id,
            metadata: {
              category: speech ? 'text-to-audio' : id.endsWith('whisper') || id.endsWith('wizper') ? 'speech-to-text' : 'image-to-3d',
            },
            openapi,
          },
        ],
      },
    })
  })
})
test.afterEach(({ page }) => expect(errors.get(page)).toEqual([]))
async function save(page, selector) {
  const downloaded = page.waitForEvent('download')
  await page.locator(selector).click()
  return readFile(await (await downloaded).path())
}
test('audio selection survives a failed import, fades, exports PCM and transfers just the selection to Whisper', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#audio')
  const el = page.locator('.mf')
  await expect(el.locator('[data-export]')).toBeEnabled()
  const left = el.getByLabel('Start (s)'),
    right = el.getByLabel('End (s)')
  await left.fill('0.25')
  await left.press('Tab')
  await right.fill('1.25')
  await right.press('Tab')
  await expect(el.locator('output')).toHaveText('1.00 s')
  await el.locator('[data-fade]').check()
  await el
    .locator('[type=file]')
    .setInputFiles({ name: 'bad.wav', mimeType: 'audio/wav', buffer: Buffer.from('bad') })
  await expect(el.locator('[role=alert]')).not.toBeEmpty()
  const bytes = await save(page, '.mf [data-export]')
  expect(bytes.length).toBe(44 + bytes.readUInt32LE(24) * 2)
  expect(bytes.readInt16LE(44)).toBe(0)
  expect(bytes.readInt16LE(bytes.length - 2)).toBe(0)
  expect(bytes.subarray(3000, 19000).some((x) => x > 0)).toBe(true)
  await el.locator('[data-hosted]').click()
  await page.locator('#mode').selectOption('JSON')
  await expect(page).toHaveURL(/fal-ai%2Fwizper/i)
  const { audio_url } = JSON.parse(await page.getByLabel('Model input JSON').inputValue())
  expect(Buffer.from(audio_url.split(',')[1], 'base64').equals(bytes)).toBe(true)
})
test('phone speech voice and draft survive accent and hosted round trip, cancellation recovers', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#speech')
  const el = page.locator('.mf')
  await el.locator('textarea').fill('Morning light.')
  await el.getByLabel('Accent').selectOption('british')
  await expect(page).toHaveURL(/speech\/british/)
  await el.locator('summary').click()
  await el.getByLabel('Voice').selectOption('bf_lily')
  await el.locator('[data-hosted]').click()
  await page.locator('#mode').selectOption('JSON')
  expect(JSON.parse(await page.getByLabel('Model input JSON').inputValue())).toMatchObject({
    voice: 'bf_lily',
    prompt: 'Morning light.',
  })
  await page.getByText('Run in browser', { exact: true }).click()
  await expect(el.locator('textarea')).toHaveValue('Morning light.')
  await expect(el.getByLabel('Voice')).toHaveValue('bf_lily')
  await el.locator('[data-run]').click()
  await el.locator('[data-stop]').click()
  await expect(el.locator('.mf-note')).toContainText('Stopped')
  await el.locator('textarea').fill('')
  await el.locator('[data-run]').click()
  await expect(el.locator('[role=alert]')).toContainText('350')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
})
test('3D image to GLB to interactive viewer, snapshot, rejected input and reset', async ({ page }) => {
  await page.goto('/#mesh')
  const el = page.locator('.mf')
  await expect(el.locator('.mf-note')).toContainText('triangles', { timeout: 14000 })
  await el.locator('[data-wire]').check()
  await el.locator('[data-wire]').uncheck()
  const bytes = await save(page, '[data-glb]')
  const doc = checkGlb(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))
  expect(doc.meshes).toHaveLength(1)
  expect(doc.images).toHaveLength(1)
  const file = el.locator('[type=file]')
  await file.setInputFiles({ name: 'relief.glb', mimeType: 'model/gltf-binary', buffer: bytes })
  await expect(el.locator('pre')).toContainText('Binary glTF')
  await expect(el.locator('[data-depth]')).toBeDisabled()
  await file.setInputFiles({ name: 'bad.glb', mimeType: 'model/gltf-binary', buffer: Buffer.from('invalid') })
  await expect(el.locator('[role=alert]')).toContainText('glTF')
  const png = await save(page, '[data-shot]')
  expect(png.toString('ascii', 1, 4)).toBe('PNG')
  await el.locator('[data-reset]').click()
  await expect(el.locator('[data-depth]')).toBeEnabled()
  await el.locator('[data-depth]').click()
  await el.locator('[data-stop]').click()
  await expect(el.locator('.mf-note')).toHaveText('Stopped.')
  await el.locator('[data-hosted]').click()
  await expect(page.locator('.attachment-previews img')).toBeVisible()
})

test('setup starts with a model choice and keeps technical setup optional', async ({ page }) => {
  await page.goto('/#setup')
  await expect(page.locator('#automaticChoice')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('#token')).toBeHidden()
  await expect(page.locator('#getApp a')).toHaveAttribute(
    'href',
    /^https:\/\/github.com\/imagine-art\/OpenFal\/releases\/latest/,
  )
  await page.locator('#manualChoice').click()
  await expect(page.locator('#ownModels')).toBeVisible()
  await page.locator('#ownModels a[href="#models"]').click()
  await expect(page.locator('#models .result-grid article').first()).toBeVisible()
  await expect(page.locator('body > dialog')).toBeHidden()
})

test('a fresh profile plays and trims the saved Kokoro take and reopens the exported PCM', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.goto('/#audio')
  const el = page.locator('.mf')
  await expect(el.locator('[data-export]')).toBeEnabled()
  await el.locator('[type=file]').setInputFiles('docs/real-runs/speech.wav')
  await expect(el.locator('output')).toHaveText(/4\.5[89] s/)
  await expect(el.locator('.mf-wave canvas').first()).toBeVisible()
  const play = el.locator('[data-play]')
  await play.click()
  await expect(play).toHaveText('Pause')
  await play.click()
  await expect(play).toHaveText('Play selection')
  for (const [side, at] of [['Start', '0.875'], ['End', '2.125']]) {
    const field = el.getByLabel(side + ' (s)')
    await field.fill(at)
    await field.press('Tab')
  }
  await expect(el.locator('output')).toHaveText('1.25 s')
  await play.click()
  await expect(play).toHaveText('Pause')
  await expect(play).toHaveText('Play selection', { timeout: 4000 })
  await el.getByLabel('Export dB').fill('-6')
  const pcm = await save(page, '.mf [data-export]')
  expect(pcm.toString('ascii', 0, 4)).toBe('RIFF')
  expect(pcm.readUInt16LE(22)).toBe(1)
  expect(pcm.readUInt16LE(34)).toBe(16)
  expect(pcm.length).toBe(44 + 1.25 * pcm.readUInt32LE(24) * 2)
  let peak = 0
  for (let i = 44; i < pcm.length; i += 2) peak = Math.max(peak, Math.abs(pcm.readInt16LE(i)))
  expect(peak).toBeGreaterThan(100)
  expect(peak).toBeLessThan(16500)
  await el.locator('[data-reset]').click()
  await expect(el.locator('[data-export]')).toHaveCount(0)
  await el.locator('[type=file]').setInputFiles({ name: 'take.wav', mimeType: 'audio/wav', buffer: pcm })
  await expect(el.locator('output')).toHaveText('1.25 s')
  await expect(el.locator('[data-play]')).toBeEnabled()
})

test('English voice, speed extremes and long drafts transfer without silently losing input', async ({ page }) => {
  await page.goto('/#speech')
  const el = page.locator('.mf')
  await el.locator('summary').click()
  await expect(el.getByLabel('Voice').locator('option')).toHaveCount(20)
  await el.getByLabel('Voice').selectOption('am_michael')
  await el.locator('[data-speed="1.5"]').click()
  await expect(el.getByLabel('Speed')).toHaveValue('1.5')
  await el.getByLabel('Speed').press('End')
  await expect(el.getByLabel('Speed')).toHaveValue('5')
  const prompt = 'The river turned towards the sea. '.repeat(12).trim()
  await el.locator('textarea').fill(prompt)
  await el.locator('[data-run]').click()
  await expect(el.locator('[role=alert]')).toContainText('350')
  await el.locator('[data-hosted]').click()
  await page.locator('#mode').selectOption('JSON')
  expect(JSON.parse(await page.getByLabel('Model input JSON').inputValue())).toMatchObject({
    voice: 'am_michael', speed: 5, prompt,
  })
  await page.getByText('Run in browser', { exact: true }).click()
  await expect(el.locator('textarea')).toHaveValue(prompt)
  await expect(el.getByLabel('Speed')).toHaveValue('5')
  await el.getByLabel('Accent').selectOption('british')
  await el.locator('summary').click()
  await expect(el.getByLabel('Voice').locator('option')).toHaveCount(8)
  await el.getByLabel('Speed').press('Home')
  await expect(el.getByLabel('Speed')).toHaveValue('0.1')
  await el.locator('[data-reset]').click()
  await expect(el.getByLabel('Speed')).toHaveValue('1')
})

test('audio edits undo, branch and reopen from a saved project with byte-identical WAV', async ({ page }) => {
  await page.goto('/#audio')
  const root = page.locator('.mf')
  await expect(root.locator('[data-export]')).toBeEnabled()
  await root.locator('[type=file]').setInputFiles('docs/real-runs/speech.wav')
  await expect(root.locator('[data-format]')).toContainText('24000 Hz')
  const start = root.getByLabel('Start (s)')
  await start.fill('1')
  await start.press('Tab')
  await root.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(start).toHaveValue('0')
  await root.getByRole('button', { name: 'Redo', exact: true }).click()
  await expect(start).toHaveValue('1')
  await root.locator('[data-fade]').check()
  await root.getByLabel('Project name').fill('Tea')
  await root.locator('[data-store]').click()
  await expect(root.locator('.mf-note')).toContainText('Saved on this device')
  const take = await save(page, '.mf [data-export]')
  await page.reload()
  await root.getByLabel('Saved projects').selectOption({ index: 1 })
  await root.locator('[data-open]').click()
  await expect(start).toHaveValue('1')
  await expect(root.locator('[data-fade]')).toBeChecked()
  expect(await save(page, '.mf [data-export]')).toEqual(take)
  await root.locator('[data-all]').click()
  await root.getByRole('button', { name: 'Undo', exact: true }).click()
  await root.locator('[data-fade]').uncheck()
  await expect(root.getByRole('button', { name: 'Redo', exact: true })).toBeDisabled()
})

test('SRT import is undoable and a bad file leaves the edited captions intact', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 })
  await page.goto('/#audio')
  const root = page.locator('.mf')
  await root.getByLabel('End (s)').fill('2.5')
  await root.getByLabel('End (s)').press('Tab')
  const panel = root.locator('.mf-captions')
  await panel.locator('summary').click()
  await panel.locator('[data-add]').click()
  const line = panel.getByLabel('Caption 1')
  await line.fill('Original')
  await line.press('Tab')
  const source = '1\r\n00:00:00,125 --> 00:00:01,250\r\nOne\r\n\r\n2\r\n00:00:01,250 --> 00:00:02,500\r\nTwo\r\n'
  const upload = async (text) => {
    const pending = page.waitForEvent('filechooser')
    await panel.getByRole('button', { name: 'Import SRT' }).click()
    await (await pending).setFiles({
      name: 'sample.srt', mimeType: 'application/x-subrip', buffer: Buffer.from(text),
    })
  }
  await upload(source)
  await expect(panel.getByLabel('Caption 2')).toHaveValue('Two')
  await panel.locator('[data-undo-caption]').click()
  await expect(line).toHaveValue('Original')
  await panel.locator('[data-redo-caption]').click()
  await line.fill('Edited')
  await line.press('Tab')
  await upload(source.replace('02,500', '02,501'))
  await expect(root.locator('.mf-note')).toContainText('cue 2')
  await expect(line).toHaveValue('Edited')
  await panel.screenshot({ path: test.info().outputPath('srt-captions.png') })
  expect(String(await save(page, '.mf [data-srt]'))).toBe(source.replace('One', 'Edited'))
  expect(String(await save(page, '.mf [data-vtt]'))).toContain('00:00:00.125 --> 00:00:01.250\nEdited')
})

test('timed captions keep real selection timing through save, reopen, subtitle export and movie encoding', async ({ page }) => {
  await page.goto('/#audio')
  const root = page.locator('.mf')
  // Pin the selection being tested, independent of the bundled recording's length.
  await root.getByLabel('End (s)').fill('2.5')
  await root.getByLabel('End (s)').press('Tab')
  await expect(root.locator('output')).toHaveText('2.50 s')
  await root.locator('.mf-captions summary').click()
  await root.locator('[data-add]').click()
  const line = root.getByLabel('Caption 1')
  await line.fill('First line')
  await line.press('Tab')
  await root.getByLabel('To (s)').fill('1.375')
  await root.getByLabel('To (s)').press('Tab')
  await root.getByRole('button', { name: 'Undo caption' }).click()
  await expect(root.getByLabel('To (s)')).toHaveValue('2')
  await root.getByRole('button', { name: 'Redo caption' }).click()
  await root.locator('[data-store]').click()
  await expect(root.locator('.mf-note')).toContainText('Saved on this device')
  await page.reload()
  await root.getByLabel('Saved projects').selectOption({ index: 1 })
  await root.locator('[data-open]').click()
  await expect(line).toHaveValue('First line')
  const vtt = await save(page, '.mf [data-vtt]')
  expect(vtt.toString()).toContain('00:00:00.000 --> 00:00:01.375\nFirst line')
  const movie = await save(page, '.mf [data-movie]')
  const meta = await page.evaluate(async (bytes) => {
    const video = document.createElement('video')
    const data = Uint8Array.from(atob(bytes), (v) => v.charCodeAt(0))
    video.src = URL.createObjectURL(new Blob([data]))
    await new Promise((ok, fail) => { video.onloadedmetadata = ok; video.onerror = fail })
    const result = [video.videoWidth, video.videoHeight, video.duration]
    URL.revokeObjectURL(video.src)
    return result
  }, movie.toString('base64'))
  expect(meta.slice(0, 2)).toEqual([1280, 720])
  expect(meta[2]).toBeGreaterThan(2)
  expect(meta[2]).toBeLessThan(3)
})

test('burned captions without spaces wrap inside the picture instead of being squeezed', async ({ page }) => {
  await page.addInitScript(() => {
    window.drawn = []
    const { fillText } = CanvasRenderingContext2D.prototype
    CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) {
      window.drawn.push({ text, width: this.measureText(text).width, picture: this.canvas.width })
      return fillText.call(this, text, ...rest)
    }
  })
  await page.goto('/#audio')
  const root = page.locator('.mf')
  await root.getByLabel('End (s)').fill('0.5')
  await root.getByLabel('End (s)').press('Tab')
  await root.locator('.mf-captions summary').click()
  await root.locator('[data-add]').click()
  for (const text of [
    '清晨的湖面上薄雾缓缓升起，第一缕阳光照亮了远处的群山，小船静静地停在岸边。',
    'See https://example.com/' + 'a'.repeat(50) + ' for more',
  ]) {
    await root.getByLabel('Caption 1').fill(text)
    await root.getByLabel('Caption 1').press('Tab')
    await page.evaluate(() => { window.drawn = [] })
    await save(page, '.mf [data-movie]')
    const drawn = await page.evaluate(() => window.drawn.filter(({ picture }) => picture === 1280))
    const lines = [...new Set(drawn.map((line) => line.text))]
    expect(lines.length).toBeGreaterThan(1)
    expect(lines.join('').replaceAll(' ', '')).toBe(text.replaceAll(' ', ''))
    for (const { width, picture } of drawn) expect(width).toBeLessThanOrEqual(picture * 0.88)
  }
})

test('3D projects restore the measured view, export the texture and make model requirements clear', async ({ page }) => {
  await page.goto('/#mesh')
  const root = page.locator('.mf')
  await expect(root.locator('[data-kind]')).toContainText('Single-view relief')
  const view = root.locator('[data-fov]')
  await view.press('End')
  await expect(view).toHaveValue('90')
  await root.locator('[data-undo]').click()
  await expect(view).toHaveValue('40')
  await root.locator('[data-redo]').click()
  await root.locator('[data-wire]').check()
  await root.locator('[data-store]').click()
  await expect(root.locator('.mf-note')).toContainText('Saved on this device')
  await page.reload()
  await root.getByLabel('Saved projects').selectOption({ index: 1 })
  await root.locator('[data-open]').click()
  await expect(view).toHaveValue('90')
  await expect(root.locator('[data-wire]')).toBeChecked()
  const png = await save(page, '.mf [data-texture]')
  expect(png.toString('ascii', 1, 4)).toBe('PNG')
  const bytes = await save(page, '.mf [data-glb]')
  const model = checkGlb(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))
  expect(model.cameras).toHaveLength(1)
  expect(model.cameras[0].perspective.yfov).toBeCloseTo(Math.PI / 2)
  expect(model.meshes[0].primitives[0].mode ?? 4).toBe(4)
  await root.locator('[data-object]').click()
  await expect(page.locator('body > dialog')).toBeVisible()
})

test('Trellis submits a real photo only after approval and opens the returned GLB for texture export', async ({ page }) => {
  await page.goto('/#mesh')
  const root = page.locator('.mf')
  await expect(root.locator('[data-kind]')).toContainText('Single-view relief')
  // Exercise the signed download and parser using a valid locally exported binary.
  const glb = await save(page, '.mf [data-glb]')
  const requests = []
  await page.route('http://127.0.0.1:8789/**', (route) => {
    const request = route.request()
    if (request.url().endsWith('/status')) return route.fulfill({ json: { providers: ['fal'], models: [] } })
    const data = request.postDataJSON()
    requests.push(data)
    return route.fulfill({
      json: {
        submit: { request_id: 'mesh-take' },
        status: { status: 'COMPLETED' },
        result: { data: { model_mesh: { url: 'https://example.org/view.glb' } } },
      }[data.action],
    })
  })
  await page.route('https://example.org/view.glb', (route) => route.fulfill({
    body: glb, contentType: 'model/gltf-binary', headers: { 'Access-Control-Allow-Origin': '*' },
  }))
  await root.locator('[type=file]').setInputFiles('web/public/studio-art/figurine.jpg')
  await root.locator('[data-size]').selectOption('512')
  await root.locator('[data-object]').click()
  await expect(page.locator('body > dialog')).toBeVisible()
  if (!(await page.locator('#manual').evaluate((el) => el.open))) await page.locator('#manual summary').click()
  await page.locator('#token').fill('local-mesh-test-token')
  await page.locator('#pair button').click()
  await expect(page.locator('#hardware')).toBeVisible()
  await page.locator('#close').click()
  page.once('dialog', (d) => d.dismiss())
  await root.locator('[data-object]').click()
  await expect(root.locator('[data-stop]')).toBeHidden()
  expect(requests).toHaveLength(0)
  page.once('dialog', (d) => d.accept())
  await root.locator('[data-object]').click()
  await expect(root.locator('[data-kind]')).toContainText('Trellis object')
  expect(requests.map((q) => q.action)).toEqual(['submit', 'status', 'result'])
  expect(requests[0]).toMatchObject({ endpoint: 'fal-ai/trellis', input: { texture_size: 512, image_url: expect.stringMatching(/^data:image\/jpeg/) } })
  expect(await save(page, '.mf [data-original]')).toEqual(glb)
  await expect(root.locator('[data-texture]')).toBeVisible()
})

test('a paid transcript with missing times is kept and can be corrected before export', async ({ page }) => {
  const actions = []
  await page.route('http://127.0.0.1:8789/**', (r) => {
    if (r.request().url().endsWith('/status')) return r.fulfill({ json: { providers: ['fal'], models: [] } })
    const { action } = r.request().postDataJSON()
    actions.push(action)
    if (action === 'submit') return r.fulfill({ json: { request_id: 'paid-transcript' } })
    if (action === 'status') return r.fulfill({ json: { status: 'COMPLETED' } })
    return r.fulfill({ json: { data: { text: 'One two three', languages: ['en'], chunks: [
      { timestamp: [0, 0.5], text: 'One' },
      { timestamp: [null, 1], text: 'two' },
      { timestamp: [1, 1.5], text: 'three' },
    ] } } })
  })
  await page.goto('/#audio')
  await page.locator('#connect').click()
  if (!(await page.locator('#manual').evaluate((el) => el.open))) await page.locator('#manual summary').click()
  await page.locator('#token').fill('fixture')
  await page.locator('#pair button').click()
  await expect(page.locator('#hardware')).toBeVisible()
  await page.locator('#close').click()
  const root = page.locator('.mf')
  await expect(root.locator('[data-export]')).toBeEnabled()
  await root.locator('.mf-captions summary').click()
  page.on('dialog', (d) => d.accept())
  await root.locator('[data-transcribe]').click()
  await expect(root.locator('.mf-captions textarea')).toHaveCount(3)
  await expect(root.locator('.mf-note')).toContainText('Set the times the provider could not give for 1')
  const from = root.getByLabel('From (s)')
  await expect(from.nth(1)).toHaveValue('')
  await root.locator('[data-vtt]').click()
  await expect(root.locator('[role=alert]')).toContainText('caption 2')
  await from.nth(1).fill('0.5')
  await from.nth(1).press('Tab')
  const vtt = String(await save(page, '.mf [data-vtt]'))
  expect(vtt).toContain('00:00:00.500 --> 00:00:01.000\ntwo')
  expect(actions).toEqual(['submit', 'status', 'result'])
})
