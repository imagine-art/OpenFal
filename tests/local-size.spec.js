import { test, expect } from '@playwright/test'
for (const width of [1440, 390]) {
  test('Choose full detail or draft without changing other checkpoints at ' + width, async ({ page }) => {
    const model = 'Z-Image Turbo'
    const requests = []
    await page.setViewportSize({ width, height: 844 })
    await page.route('https://**', (r) => r.abort())
    await page.route('http://127.0.0.1:8789/**', (r) => {
      if (r.request().url().endsWith('/status'))
        return r.fulfill({
          json: {
            gpu: 'Apple Silicon',
            memoryGB: 24,
            unified: true,
            comfy: true,
            diskGB: 90,
            models: [model, 'my-model.safetensors'],
            providers: ['comfyui'],
            recommendation: { id: 'z-image', name: model, license: 'Apache-2.0', installed: true },
          },
        })
      requests.push(r.request().postDataJSON())
      return r.fulfill({
        json: {
          image:
            'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
        },
      })
    })
    await page.goto('/#setup')
    await page.locator('[data-route="advanced"]').click()
    await page.locator('#manual summary').click()
    await page.locator('#token').fill('temporary-test-pairing-token')
    await page.locator('#pair button').click()
    await page.locator('#tryLocal').click()
    await page.locator('input[value="square"]').check()
    const choice = page.getByLabel('Picture size')
    await expect(choice).toHaveValue('full')
    await expect(choice.locator('option:checked')).toHaveText('Full detail · 768 × 768')
    await page.locator('#prompt').fill('Teapot')
    await page.locator('#run').click()
    await expect(page.locator('#error')).toContainText('smaller preview')
    expect(requests).toHaveLength(1)
    expect(requests[0]).toMatchObject({
      provider: 'comfyui',
      model,
      quality: 'full',
      width: 768,
      height: 768,
    })
    await choice.selectOption('draft')
    await page.locator('#run').click()
    await expect(page.locator('#count')).toHaveText('2')
    expect(requests[1]).toMatchObject({
      provider: 'comfyui',
      model,
      quality: 'draft',
      width: 512,
      height: 512,
    })
    await page.locator('#checkpoint').selectOption('my-model.safetensors')
    await expect(choice).toBeHidden()
    await page.goto('/#history')
    await page.locator('#runs button').last().click()
    await expect(choice).toHaveValue('full')
    await expect(page.locator('#checkpoint')).toHaveValue(model)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  })
}
