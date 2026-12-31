import { test, expect } from '@playwright/test'
test('local resizing, extension, resampling and saving a PNG', async ({ page }) => {
  await page.route('https://**', (route) => route.abort())
  await page.goto('/#tools')
  await expect(page.locator('.ft-cards a')).toHaveCount(16)
  await page.locator('a[href="#tools/resize-image"]').first().click()
  await page.getByLabel('Upload image').setInputFiles('docs/real-runs/subjects/portrait.jpg')
  await expect(page.locator('.ft-work [role=status]')).toContainText('portrait.jpg')
  await page.locator('.ft-work [name=width]').fill('650')
  await page.locator('.ft-work [name=height]').fill('480')
  for (const [op, w, h] of [
    ['resize-image', 650, 480],
    ['image-extender', 1080, 1080],
    ['image-upscaler', 0, 0],
  ]) {
    if (op !== 'resize-image') await page.goto('/#tools/' + op)
    await page.locator('.ft-go').click()
    await expect(page.locator('.ft-work [role=status]')).toContainText('Ready')
    const size = await page.locator('.ft-photo img').evaluateAll(async (imgs) => {
      await Promise.all(imgs.map((img) => img.decode()))
      return imgs.map((img) => [img.naturalWidth, img.naturalHeight])
    })
    expect(size[1]).toEqual(w ? [w, h] : size[0].map((x) => x * 2))
  }
  const pending = page.waitForEvent('download')
  await page.locator('.ft-work a[download]').click()
  expect((await pending).suggestedFilename()).toBe('openfal.png')
  await page.locator('.ft-save').click()
  await expect(page).toHaveURL(/#assets\//)
})
test('video tools hand the prompt to the schema form without submitting', async ({ page }) => {
  test.setTimeout(60000)
  await page.route('https://**', (route) => route.abort())
  await page.route('https://api.fal.ai/v1/models?**', (route) => {
    const id = new URL(route.request().url()).searchParams.get('endpoint_id')
    return route.fulfill({
      json: {
        models: [
          {
            endpoint_id: id,
            metadata: {},
            openapi: {
              paths: {
                ['/' + id]: {
                  post: {
                    requestBody: {
                      content: {
                        'application/json': { schema: { properties: { prompt: { type: 'string' } } } },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    })
  })
  for (const slug of ['ugc', 'ai-video-generator', 'text-to-video']) {
    await page.goto('/#tools/' + slug)
    await page.getByLabel('Video prompt').fill('Golden skies')
    await page.getByLabel('Video model', { exact: true }).selectOption({ index: 1 })
    await page.locator('.ft-go').click()
    await expect(page.locator('#fields textarea')).toHaveValue('Golden skies')
    // ImagineArt is the first choice and opens its own page with the same prompt.
    await page.goto('/#tools/' + slug)
    await page.getByLabel('Video prompt').fill('Silver rain')
    await expect(page.getByLabel('Video model', { exact: true })).toHaveValue('imagineart')
    await page.getByRole('button', { name: 'Review ImagineArt settings' }).click()
    await expect(page).toHaveURL(/#imagineart\/video$/)
    const imagine = page.locator('#imagineart')
    await expect(imagine.getByLabel('Prompt', { exact: true })).toHaveValue('Silver rain', { timeout: 15000 })
    await expect(imagine.getByText('Value required')).toBeHidden()
  }
})

test('Browser AI runs tiled ONNX upscaling with no provider, preserves alpha and supports saving', async ({
  page,
}) => {
  const requests = []
  await page.route('https://**', (r) => r.abort())
  await page.route('http://127.0.0.1:8789/**', (r) => {
    requests.push(r.request().url())
    return r.abort()
  })
  await page.goto('/#tools/image-upscaler')
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 229
    c.height = 37
    const ctx = c.getContext('2d')
    ctx.fillStyle = '#308066'
    ctx.fillRect(0, 0, 225, 37)
    ctx.fillStyle = '#ee8249'
    ctx.fillRect(90, 2, 7, 32)
    return c.toDataURL().split(',')[1]
  })
  await page
    .getByLabel('Upload image')
    .setInputFiles({ name: 'tile.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await expect(page.locator('.ft-work [role=status]')).toContainText('tile.png')
  await page.locator('.ft-work [name=factor]').selectOption('AI 3×')
  await page.locator('.ft-go').click()
  await expect(page.locator('.ft-work [role=status]')).toContainText('Ready', { timeout: 20000 })
  const result = await page
    .locator('.ft-photo img')
    .nth(1)
    .evaluate(async (img) => {
      await img.decode()
      const c = document.createElement('canvas')
      c.width = img.naturalWidth
      c.height = img.naturalHeight
      const ctx = c.getContext('2d')
      ctx.drawImage(img, 0, 0)
      const pixel = (x) => Array.from(ctx.getImageData(x, 64, 1, 1).data)
      return [c.width, c.height, pixel(622), pixel(625), pixel(686)[3]]
    })
  expect(result.slice(0, 2)).toEqual([687, 111])
  expect(result[2]).toEqual(result[3])
  expect(result[4]).toBe(0)
  expect(requests).toEqual([])
  await page.locator('.ft-save').click()
  await expect(page).toHaveURL(/#assets\//)
})

test('browser AI keeps the rim of a cutout the same color as the cutout', async ({ page }) => {
  await page.route('https://**', (r) => r.abort())
  await page.goto('/#tools/image-upscaler')
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 120
    const ctx = c.getContext('2d')
    ctx.fillStyle = '#e6b450'
    ctx.arc(60, 60, 40, 0, 2 * Math.PI)
    ctx.fill()
    return c.toDataURL().split(',')[1]
  })
  await page
    .getByLabel('Upload image')
    .setInputFiles({ name: 'disc.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await expect(page.locator('.ft-work [role=status]')).toContainText('disc.png')
  await page.locator('.ft-work [name=factor]').selectOption('AI 3×')
  await page.locator('.ft-go').click()
  await expect(page.locator('.ft-work [role=status]')).toContainText('Ready', { timeout: 20000 })
  const { corner, darkest, lightest } = await page
    .locator('.ft-photo img')
    .nth(1)
    .evaluate(async (img) => {
      await img.decode()
      const c = document.createElement('canvas')
      c.width = img.naturalWidth
      c.height = img.naturalHeight
      const ctx = c.getContext('2d')
      ctx.drawImage(img, 0, 0)
      const { data } = ctx.getImageData(0, 0, c.width, c.height)
      const greens = []
      for (let i = 0; i < data.length; i += 4) if (data[i + 3] >= 64) greens.push(data[i + 1])
      return {
        corner: data[3],
        darkest: greens.reduce((a, b) => Math.min(a, b)),
        lightest: greens.reduce((a, b) => Math.max(a, b)),
      }
    })
  // The disc has a green value of 180 everywhere.
  expect(corner).toBe(0)
  expect(darkest).toBeGreaterThan(165)
  expect(lightest).toBeLessThan(195)
})

test('Changelog filters entries and deep links to a workflow', async ({ page }) => {
  await page.goto('/#release-notes')
  const guide = page.locator('.pg-library')
  await guide.getByRole('button', { name: 'Tools', exact: true }).click()
  await guide.getByRole('searchbox').fill('sizes')
  await expect(guide.locator('article')).toHaveCount(1)
  await guide.getByText('Open Workflows ↗').click()
  await expect(page.locator('#workflows')).toBeVisible()
  await page.goto('/#release-notes')
  await guide.getByRole('button', { name: 'Compute' }).click()
  await expect(guide.locator('article')).toHaveCount(2)
})

test('video tool sends the prompt and starting-frame choice to Colab without uploading the file', async ({
  page,
}) => {
  await page.route('https://**', (r) => r.abort())
  await page.route('http://127.0.0.1:8789/**', (r) => r.abort())
  await page.goto('/#tools/ai-video-generator')
  await page.getByLabel('Video prompt').fill('Follow the road')
  await page.locator('.ft-local-video summary').click()
  await page.locator('.ft-local-video').getByLabel('Start frame').setInputFiles('docs/real-runs/subjects/portrait.jpg')
  await page.getByText('Prepare Google Colab notebook').click()
  await expect(page.locator('#colab textarea')).toHaveValue('Follow the road')
  await expect(page.locator('#colab input[type=checkbox]')).toBeChecked()
  await page.goto('/#tools/ugc')
  await page.getByLabel('Video prompt').fill('Open the box')
  await page.getByText('Prepare Google Colab notebook').click()
  await expect(page.locator('#colab textarea')).toHaveValue('Open the box')
  await expect(page.locator('#colab input[type=checkbox]')).not.toBeChecked()
})

test('video tools check installed weights before confirmation, post only local settings and show a download', async ({
  page,
}) => {
  await page.route('https://**', (r) => r.abort())
  const calls = []
  let ready = false
  await page.route('http://127.0.0.1:8789/**', (route) => {
    const req = route.request()
    if (req.url().endsWith('/status'))
      return route.fulfill({ json: { providers: ['comfyui'], models: [], comfy: true } })
    const body = req.postDataJSON()
    calls.push(body)
    const json = {
      inspect: {
        ready,
        nodes: [],
        files: [{ file: 'video.safetensors', folder: 'diffusion_models', installed: ready }],
      },
      submit: { id: 'video-1' },
      status: { state: 'completed', video: 'data:video/mp4;base64,AA==' },
    }[body.action]
    return route.fulfill({ json })
  })
  await page.goto('/#tools/text-to-video')
  await page.getByLabel('Video prompt').fill('Steam above the coffee')
  const root = page.locator('.ft-local-video')
  await root.locator('summary').click()
  await root.getByText('Check ComfyUI files').click()
  if (!(await page.locator('#manual').evaluate((el) => el.open)))
    await page.locator('#manual summary').click()
  await page.locator('#token').fill('temporary-test-pairing-token')
  await page.locator('#pair button').click()
  await expect(page.locator('#hardware')).toBeVisible()
  await page.locator('#close').click()
  await root.getByLabel('Start frame').setInputFiles('docs/real-runs/subjects/portrait.jpg')
  await root.getByLabel('Aspect ratio').selectOption('3:4')
  await root.getByLabel('Duration').selectOption('8')
  await root.getByText('Generate locally').click()
  await expect(root).toContainText('Missing · models/diffusion_models/video.safetensors')
  expect(calls).toEqual([{ action: 'inspect', count: 1 }])
  ready = true
  page.once('dialog', (d) => d.accept())
  await root.getByText('Generate locally').click()
  await expect(root.getByText('Download MP4')).toHaveAttribute('download', 'openfal-ltx.mp4')
  expect(calls.map((c) => c.action)).toEqual(['inspect', 'inspect', 'submit', 'status'])
  expect(calls[2]).toMatchObject({
    prompt: 'Steam above the coffee',
    ratio: '3:4',
    seconds: 8,
    seed: 42,
    images: [expect.stringMatching(/^data:image\/jpeg/)],
  })
})

test('browser exports caption scenes as playable MP4 and WebM without uploads or pairing', async ({
  page,
}) => {
  const requests = []
  await page.route('https://**', (r) => r.abort())
  await page.route('http://127.0.0.1:8789/**', (r) => {
    requests.push(r.request().url())
    return r.abort()
  })
  await page.goto('/#tools/ugc')
  const clip = page.locator('.ft-clip')
  await clip.locator('summary').click()
  await clip.getByText('Create clip').click()
  await expect(clip.getByRole('status')).toContainText('Write one')
  const text = page.getByLabel('Video prompt')
  for (const format of ['mp4', 'webm']) {
    const portrait = format === 'webm'
    await text.fill(portrait ? 'Portrait' : 'First scene\nSecond scene')
    await clip.locator('[name=format]').selectOption(format)
    if (portrait) {
      await clip.getByLabel('Frame shape').selectOption('9:16')
      await clip.getByLabel('Scene photos').setInputFiles('docs/real-runs/subjects/portrait.jpg')
    }
    await clip.getByText('Create clip').click()
    await expect(clip.getByRole('status')).toContainText('Ready', { timeout: 25000 })
    await expect(clip.locator('a')).toHaveAttribute('download', 'openfal-clip.' + format)
    await expect
      .poll(() =>
        clip.locator('video').evaluate((v) => [v.videoWidth, v.videoHeight, Math.round(v.duration)]),
      )
      .toEqual(portrait ? [720, 1280, 2] : [1280, 720, 4])
    const pending = page.waitForEvent('download')
    await clip.locator('a').click()
    expect((await pending).suggestedFilename()).toBe('openfal-clip.' + format)
  }
  expect(requests).toEqual([])
})

test('upscaler sample compares real ONNX output, resets and keeps uploads separate', async ({ page }) => {
  await page.route('https://**', (r) => r.abort())
  await page.goto('/#tools/image-upscaler')
  const sample = page.locator('.ft-photo.ft-sample')
  await expect(sample).toBeVisible({ timeout: 15000 })
  const slider = page.getByLabel('Compare with original')
  await slider.focus()
  await slider.press('ArrowRight')
  await expect(slider).toHaveAttribute('aria-valuetext', '51% original')
  const sizes = await sample.locator('img').evaluateAll(async (imgs) => {
    await Promise.all(imgs.map((i) => i.decode()))
    return imgs.map((i) => [i.naturalWidth, i.naturalHeight])
  })
  expect(sizes).toEqual([
    [160, 200],
    [480, 600],
  ])
  await expect(page.locator('.ft-work a[download]')).toBeHidden()
  await page.getByLabel('Upload image').setInputFiles('docs/real-runs/subjects/portrait.jpg')
  await expect(sample).toHaveCount(0)
  await expect(slider).toBeHidden()
  await page.locator('.ft-work [type=reset]').click()
  await expect(sample).toBeVisible()
  await expect(slider).toHaveValue('50')
})
