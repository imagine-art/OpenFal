import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

async function openEditor(page, project) {
  await page.goto('/#tools/text-to-video')
  await page.getByRole('button', { name: 'Edit a clip here for free' }).click()
  const editor = page.locator('.ft-clip')
  await expect(editor.getByLabel('Saved projects')).toBeVisible()
  if (project) {
    await editor.getByLabel('Saved projects').selectOption({ value: project })
    await editor.getByText('Open project', { exact: true }).click()
    await expect(editor.getByRole('status')).toContainText('Opened')
  }
  return editor
}

async function save(editor, title) {
  await editor.getByLabel('Project name').fill(title)
  await editor.getByText('Save project', { exact: true }).click()
  await expect(editor.getByRole('status')).toContainText('Saved “' + title + '”')
}

async function exportFilm(page, editor, minDuration) {
  await editor.getByText('Create clip').click()
  await expect(editor.getByRole('status')).toContainText('Ready.', { timeout: 45000 })
  const video = editor.locator('video')
  await expect.poll(() => video.evaluate((v) => v.readyState)).toBeGreaterThanOrEqual(2)
  const data = await video.evaluate(async (v) => {
    const raw = await (await fetch(v.src)).arrayBuffer()
    const audio = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(raw.slice())
    const samples = audio.getChannelData(0)
    const rms = Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length)
    return { bytes: raw.byteLength, duration: v.duration, width: v.videoWidth, height: v.videoHeight, rms }
  })
  expect(data.duration).toBeGreaterThanOrEqual(minDuration - 0.08)
  expect(data.rms).toBeGreaterThan(0.001)
  const pending = page.waitForEvent('download')
  await editor.getByRole('link', { name: 'Download WebM' }).click()
  const download = await pending
  expect(download.suggestedFilename()).toBe('openfal-clip.webm')
  const bytes = await readFile(await download.path())
  expect(bytes.length).toBe(data.bytes)
  expect(bytes.subarray(0, 4).toString('hex')).toBe('1a45dfa3')
  return data
}

test('caption film keeps media, undo history and preview across reload, then exports each scene and voice', async ({ page }) => {
  test.setTimeout(100000)
  await page.route('https://**', (route) => route.abort())
  await page.setViewportSize({ width: 390, height: 844 })
  let editor = await openEditor(page)
  const colors = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    return ['#ef1515', '#1515ef'].map((color) => {
      ctx.fillStyle = color
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      return canvas.toDataURL().split(',')[1]
    })
  })
  await editor.getByLabel('Scene captions').fill('Scarlet\nBlue')
  await editor.getByLabel('Scene photos').setInputFiles(colors.map((image, i) => ({
    name: 'color-' + i + '.png',
    mimeType: 'image/png',
    buffer: Buffer.from(image, 'base64'),
  })))
  await editor.getByLabel('Optional narration').setInputFiles('docs/real-runs/speech.wav')
  await editor.getByLabel('Format').selectOption('webm')
  await editor.getByLabel('Seconds per line').selectOption('3')
  await editor.getByLabel('Frame shape').selectOption('1:1')
  await editor.getByText('Undo', { exact: true }).click()
  await expect(editor.getByLabel('Frame shape')).toHaveValue('16:9')
  await editor.getByText('Redo', { exact: true }).click()
  await editor.getByLabel('Preview scene').selectOption('1')
  await expect(editor.locator('canvas')).toBeVisible()
  await save(editor, 'Color reel')
  await page.reload()
  editor = await openEditor(page, 'Color reel')
  await expect(page.getByLabel('Video prompt')).toHaveValue('Scarlet\nBlue')
  await expect(editor.getByLabel('Preview scene')).toHaveValue('1')
  await expect(editor.getByLabel('Frame shape')).toHaveValue('1:1')
  await expect(editor.getByLabel('Format')).toHaveValue('webm')
  await editor.getByText('Undo', { exact: true }).click()
  await expect(editor.getByLabel('Frame shape')).toHaveValue('16:9')
  await editor.getByText('Redo', { exact: true }).click()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  const data = await exportFilm(page, editor, 6)
  expect([data.width, data.height]).toEqual([960, 960])
  // The narration is shorter than the film, so only the video sets this length.
  expect(data.duration).toBeCloseTo(6, 2)
  const frames = await editor.locator('video').evaluate(async (v) => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 320
    const ctx = canvas.getContext('2d')
    const result = []
    for (const time of [1.5, 4.5]) {
      await new Promise((resolve) => {
        v.onseeked = resolve
        v.currentTime = time
      })
      ctx.drawImage(v, 0, 0, 320, 320)
      const [r, , b] = ctx.getImageData(100, 10, 1, 1).data
      const pixels = ctx.getImageData(0, 170, 320, 150).data
      let white = 0
      for (let i = 0; i < pixels.length; i += 4)
        if (Math.min(pixels[i], pixels[i + 1], pixels[i + 2]) > 190) white++
      result.push({ r, b, white })
    }
    return result
  })
  expect(frames[0].r).toBeGreaterThan(frames[0].b + 100)
  expect(frames[1].b).toBeGreaterThan(frames[1].r + 100)
  for (const frame of frames) expect(frame.white).toBeGreaterThan(30)
  await save(editor, 'Color reel')
  await page.reload()
  editor = await openEditor(page, 'Color reel')
  await expect.poll(() => editor.locator('video').evaluate((v) => v.currentTime)).toBeCloseTo(4.5, 1)
  await editor.getByText('Remove photos').click()
  await expect(editor.getByLabel('Backdrop')).toBeVisible()
  await expect(editor.getByRole('link', { name: 'Download WebM' })).toBeHidden()
  await editor.getByText('Undo', { exact: true }).click()
  expect(await editor.getByLabel('Scene photos').evaluate((input) => input.files.length)).toBe(2)
})

test('soundtrack replacement restores the original video and edits before local export', async ({ page }) => {
  test.setTimeout(90000)
  await page.route('https://**', (route) => route.abort())
  let editor = await openEditor(page)
  await editor.locator('[name=mode]').selectOption('dub')
  await editor.getByLabel('Source video').setInputFiles('docs/real-runs/story.mp4')
  await editor.getByLabel('New soundtrack').setInputFiles('docs/real-runs/speech.wav')
  await editor.getByLabel('Format').selectOption('webm')
  await editor.getByText('Remove recording').click()
  await editor.getByText('Undo', { exact: true }).click()
  await save(editor, 'New voice')
  await page.reload()
  editor = await openEditor(page, 'New voice')
  await expect(editor.locator('[name=mode]')).toHaveValue('dub')
  await editor.getByText('Redo', { exact: true }).click()
  await expect(editor.getByText('Remove recording')).toBeHidden()
  await editor.getByText('Undo', { exact: true }).click()
  const data = await exportFilm(page, editor, 3)
  expect([data.width, data.height]).toEqual([1280, 720])
})

test('LTX quick save restores both frame files, prompt and undo history without requesting a render', async ({ page }) => {
  const calls = []
  await page.route('https://**', route => route.abort())
  await page.route('http://127.0.0.1:8789/**', route => {
    calls.push(route.request().url())
    return route.abort()
  })
  await page.goto('/#tools/text-to-video')
  const panel = page.locator('.ft-local-video')
  const button = name => panel.getByRole('button', { name, exact: true })
  const prompt = page.getByLabel('Video prompt')
  await panel.locator('summary').click()
  await prompt.fill('A slow pan across a valley')
  const sources = [
    ['Start frame', 'web/public/portrait.jpg'],
    ['End frame', 'web/public/studio-art/figurine.jpg'],
  ]
  for (const [label, source] of sources) await panel.getByLabel(label).setInputFiles(source)
  await panel.getByLabel('Seed').fill('419')
  await panel.getByLabel('Seed').press('Tab')
  await panel.getByLabel('Duration').selectOption('8')
  await panel.getByLabel('Aspect ratio').selectOption('9:16')
  await button('Save edit').click()
  await expect(panel.getByRole('status')).toContainText('Saved in this browser')
  await page.reload()
  await panel.locator('summary').click()
  await button('Reopen edit').click()
  await expect(panel.getByRole('status')).toContainText('reopened')
  await expect(prompt).toHaveValue('A slow pan across a valley')
  for (const [label, source] of sources) {
    const original = await readFile(source)
    const restored = await panel.getByLabel(label).evaluate(async input => {
      const file = input.files[0]
      return [file.name, file.size, [...new Uint8Array(await file.slice(0, 64).arrayBuffer())]]
    })
    expect(restored).toEqual([source.split('/').pop(), original.length, [...original.subarray(0, 64)]])
  }
  await expect(panel.getByLabel('Duration')).toHaveValue('8')
  await expect(panel.getByLabel('Seed')).toHaveValue('419')
  await button('Undo').click()
  await expect(panel.getByLabel('Aspect ratio')).toHaveValue('16:9')
  await button('Redo').click()
  await expect(panel.getByLabel('Aspect ratio')).toHaveValue('9:16')
  expect(calls).toEqual([])
})

for (const action of ['Stop tracking', 'Cancel request']) {
  test(action + ' on a pending hosted video sends only the requested operation', async ({ page }) => {
    const origin = 'http://127.0.0.1:59102'
    const calls = []
    const endpoint = 'blackforestlabs/flux-3-max/text-to-video'
    const requestId = 'clip-73'
    await page.addInitScript(origin => { window.__OPEN_STUDIO__ = { origin, token: 'test-local' } }, origin)
    await page.route('https://**', route => route.abort())
    await page.route('https://api.fal.ai/v1/models?**', route => {
      const schema = { type: 'object', properties: {
        prompt: { type: 'string' },
        duration: { type: 'integer' },
        resolution: { type: 'string' },
      } }
      const post = { requestBody: { content: { 'application/json': { schema } } } }
      const openapi = { paths: { ['/' + endpoint]: { post } } }
      return route.fulfill({ json: { models: [{ endpoint_id: endpoint, metadata: {}, openapi }] } })
    })
    await page.route(origin + '/**', route => {
      const request = route.request()
      if (request.url().endsWith('/status'))
        return route.fulfill({ json: { providers: ['fal'], models: [] } })
      const body = request.postDataJSON()
      calls.push(body)
      return route.fulfill({ json: {
        submit: { request_id: requestId },
        status: { status: 'IN_PROGRESS' },
        cancel: { status: 'CANCELLATION_REQUESTED' },
      }[body.action] })
    })
    await page.goto('/#tools/flux-video')
    await expect(page.locator('#connection')).toHaveText('Connected')
    const form = page.locator('.fg-compose')
    await form.getByLabel('Video prompt').fill('Move slowly over a grassy hill')
    page.once('dialog', dialog => dialog.accept())
    const generate = form.getByRole('button', { name: 'Generate video' })
    await generate.click()
    await expect(form.getByRole('status')).toHaveText('IN_PROGRESS')
    const cancel = action === 'Cancel request'
    if (cancel) page.once('dialog', dialog => dialog.accept())
    await form.getByRole('button', { name: action }).click()
    await expect(form.getByRole('status')).toContainText(cancel ? 'Cancellation requested' : 'Tracking stopped')
    // Wait for the pending poll loop to exit so a second automatic cancel cannot escape the check.
    await expect(generate).toBeEnabled()
    expect(calls.filter(body => body.action === 'submit')).toHaveLength(1)
    expect(calls.filter(body => body.action === 'cancel')).toEqual(
      cancel ? [{ action: 'cancel', endpoint, requestId }] : [],
    )
    expect(calls.some(body => body.action === 'result')).toBe(false)
  })
}
