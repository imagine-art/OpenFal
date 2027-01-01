import { test, expect } from '@playwright/test'
for (const width of [390, 1440])
  test('Wan download choice, progress and controls at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.route('https://**', (r) => r.abort())
    const calls = []
    let step = 0
    await page.route('http://127.0.0.1:8789/**', (r) => {
      if (r.request().url().endsWith('/status')) {
        const downloading = step === 1
        if (downloading) step = 2
        return r.fulfill({
          json: {
            providers: ['comfyui'],
            models: [],
            comfy: true,
            installing: downloading,
            progress: 37,
            installingModel: 'wan-t2v',
          },
        })
      }
      const data = r.request().postDataJSON()
      calls.push(data)
      expect(data.model).toBe('wan-t2v')
      if (data.action === 'install') step = 1
      return r.fulfill({
        json: {
          inspect: step === 2 ? { ready: true } : { canInstall: true, license: 'Apache-2.0', gb: 11.3 },
          install: { installing: true },
          submit: { id: 'ours' },
          status: { state: 'pending' },
          cancel: { state: 'cancelled' },
        }[data.action],
      })
    })
    await page.goto('/#tools/ai-video-generator')
    const panel = page.locator('.ft-wan')
    await page.getByLabel('Video prompt').fill('Gulls on the wind')
    await panel.getByText('Make video').click()
    await page.locator('[data-route="advanced"]').click()
    if (!(await page.locator('#manual').evaluate((e) => e.open)))
      await page.locator('#manual summary').click()
    await page.locator('#token').fill('temporary-test-pairing-token')
    await page.locator('#pair button').click()
    await expect(page.locator('#hardware')).toBeVisible()
    await page.locator('#close').click()
    expect(calls).toEqual([])
    page.once('dialog', (d) => d.dismiss())
    await panel.getByText('Make video').click()
    await expect(panel).toContainText('skipped')
    expect(calls.map((c) => c.action)).toEqual(['inspect'])
    await panel.getByLabel('Shape').selectOption('9:16')
    page.once('dialog', (d) => d.accept())
    await panel.getByText('Make video').click()
    await expect(panel.getByRole('progressbar')).toHaveJSProperty('value', 37)
    await expect(panel).toContainText('Making your clip')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await panel.getByText('Stop', { exact: true }).click()
    await expect(panel).toContainText('Clip stopped')
    expect(calls.at(-1)).toEqual({ model: 'wan-t2v', action: 'cancel', id: 'ours' })
    expect(calls.find((c) => c.action === 'submit')).toMatchObject({
      prompt: 'Gulls on the wind',
      ratio: '9:16',
      images: [],
    })
  })

for (const width of [390, 1440])
  test(
    'check installed, compact and unsupported configurations without sending a prompt at ' + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.route('https://**', (r) => r.abort())
      const calls = []
      const offers = [
        { gb: 4.5, canInstall: true, variant: 'compact', license: 'Apache-2.0' },
        { ready: true, installed: true },
        { ready: false, reason: 'Free 6 GB and check again.' },
      ]
      await page.route('http://127.0.0.1:8789/**', (r) => {
        if (r.request().url().endsWith('/status'))
          return r.fulfill({ json: { comfy: true, providers: ['comfyui'], models: [] } })
        calls.push(r.request().postDataJSON())
        return r.fulfill({ json: offers.shift() })
      })
      await page.goto('/#tools/ai-video-generator')
      const panel = page.locator('.ft-wan')
      const button = panel.getByRole('button', { name: 'Check this computer' })
      await page.getByLabel('Video prompt').fill('Keep this prompt private')
      await button.click()
      await page.locator('[data-route="advanced"]').click()
      if (!(await page.locator('#manual').evaluate((e) => e.open)))
        await page.locator('#manual summary').click()
      await page.locator('#token').fill('temporary-test-pairing-token')
      await page.locator('#pair button').click()
      await expect(page.locator('#hardware')).toBeVisible()
      await page.locator('#close').click()
      for (const summary of ['4.5 GB', 'is ready', 'Free 6 GB']) {
        await button.click()
        await expect(panel.getByRole('status')).toContainText(summary)
        await expect(button).toBeEnabled()
      }
      expect(calls).toEqual(Array(3).fill({ model: 'wan-t2v', action: 'inspect' }))
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    },
  )

async function pairLocal(page) {
  await page.locator('[data-route="advanced"]').click()
  if (!(await page.locator('#manual').evaluate((el) => el.open)))
    await page.locator('#manual summary').click()
  await page.locator('#token').fill('temporary-test-pairing-token')
  await page.locator('#pair button').click()
  await expect(page.locator('#hardware')).toBeVisible()
  await page.locator('#close').click()
}

for (const width of [390, 1440]) {
  test('validate, resume after reload and cancel the same Wan clip at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.route('https://**', (route) => route.abort())
    const calls = []
    await page.route('http://127.0.0.1:8789/**', (route) => {
      if (route.request().url().endsWith('/status'))
        return route.fulfill({ json: { comfy: true, providers: ['comfyui'], models: [] } })
      const body = route.request().postDataJSON()
      calls.push(body)
      return route.fulfill({ json: {
        inspect: { ready: true, supportsReference: true, referenceMode: 'first-frame' },
        submit: { id: 'saved-clip' },
        status: { state: 'pending', phase: 'queued' },
        cancel: { state: 'cancelled' },
      }[body.action] })
    })
    await page.goto('/#tools/text-to-video')
    const panel = page.locator('.ft-wan')
    const make = panel.getByRole('button', { name: 'Make video', exact: true })
    await make.click()
    await expect(panel).toContainText('Describe the scene above')
    await panel.getByText('Use an example prompt').click()
    await expect(page.getByLabel('Video prompt')).toHaveValue(/canoe/)
    await make.click()
    await pairLocal(page)
    await panel.locator('[name=picture]').setInputFiles({
      name: 'invalid.png', mimeType: 'image/png', buffer: Buffer.from('invalid'),
    })
    await make.click()
    await expect(panel).toContainText('readable PNG')
    expect(calls).toEqual([])
    await panel.getByText('Remove picture').click()
    await panel.getByText('Advanced', { exact: true }).click()
    await panel.locator('[name=seed]').fill('123')
    await make.click()
    await expect(panel).toContainText('Waiting in queue')
    expect(calls.find(({ action }) => action === 'submit')).toMatchObject({ images: [], seed: 123 })
    await page.reload()
    const resume = panel.getByRole('button', { name: 'Resume clip' })
    await resume.click()
    await pairLocal(page)
    await resume.click()
    await expect(panel).toContainText('Waiting in queue')
    await panel.getByRole('button', { name: 'Stop', exact: true }).click()
    await expect(panel).toContainText('Clip stopped.')
    expect(calls.filter(({ action }) => action === 'submit')).toHaveLength(1)
    expect(calls.at(-1)).toEqual({ model: 'wan-t2v', action: 'cancel', id: 'saved-clip' })
    await expect(make).toBeEnabled()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  })

  test('carry an attached product photo and settings to the paid review without sending them at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    const posts = []
    await page.route('https://**', (route) => route.abort())
    page.on('request', (request) => {
      if (request.method() === 'POST') posts.push(request.url())
    })
    await page.goto('/#tools/ugc')
    const panel = page.locator('.ft-wan')
    await page.getByLabel('Video prompt').fill('Follow the wheels')
    await page.getByLabel('Product photo').setInputFiles('web/public/studio-art/after-hours.jpg')
    await expect(panel).toContainText('Using the product photo')
    await panel.getByLabel('Shape').selectOption('9:16')
    await panel.getByLabel('Length').selectOption('4')
    await panel.getByText('Use my fal key instead').click()
    await panel.getByRole('button', { name: 'Review paid video' }).click()
    const root = page.locator('#detail')
    await expect(root.locator('h1')).toHaveText('fal-ai/wan/v2.2-5b/image-to-video')
    // A draft to review opens with its inputs already showing on a phone.
    if (width === 390)
      await expect(root.getByRole('button', { name: 'Show result' })).toHaveAttribute('aria-expanded', 'true')
    await root.locator('#mode').selectOption('JSON')
    const draft = JSON.parse(await root.getByLabel('Model input JSON').inputValue())
    expect(draft).toMatchObject({
      prompt: 'Follow the wheels', image_url: expect.stringMatching(/^data:image\/jpeg;base64,/),
      aspect_ratio: '9:16', num_frames: 65, frames_per_second: 16,
    })
    expect(posts).toEqual([])
  })
}
