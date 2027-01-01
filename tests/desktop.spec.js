import { test, expect } from '@playwright/test'
for (const width of [390, 1440])
  test('only start the separate program after a click at ' + width, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.route('https://**', (r) => r.abort())
    const origin = 'http://127.0.0.1:59100'
    await page.addInitScript((value) => {
      window.__OPEN_STUDIO__ = { token: 'launch-test', origin: value }
    }, origin)
    let count = 0,
      authorized = false
    const calls = []
    await page.route(origin + '/**', (route) => {
      const req = route.request()
      const headers = { 'access-control-allow-origin': new URL(baseURL).origin }
      if (req.url().endsWith('/start-comfy')) {
        calls.push(req.postDataJSON())
        authorized = req.headers().authorization === 'Bearer launch-test'
        if (calls.length === 1)
          return route.fulfill({ status: 400, json: { error: 'Open ComfyUI and check again.' }, headers })
        return route.fulfill({ status: 202, json: { desktop: 'opening' }, headers })
      }
      const desktop = calls.length < 2 ? 'start' : count++ === 0 ? 'opening' : undefined
      return route.fulfill({
        json: {
          models: [],
          providers: [],
          comfy: !desktop,
          desktop,
          diskGB: 30,
          recommendation: { id: 'z-image', name: 'Z-Image Turbo', gb: 12.2, license: 'Apache-2.0' },
        },
        headers,
      })
    })
    await page.goto('/')
    await page.locator('#sfSetup').click()
    await page.locator('[data-route="advanced"]').click()
    const button = page.locator('#startComfy')
    await expect(button).toBeVisible()
    expect(calls.length).toBe(0)
    await button.click()
    await expect(page.locator('#setupError')).toContainText('check again')
    await button.click()
    await expect(page.locator('#modelSummary')).toContainText('Opening ComfyUI')
    await expect(page.locator('#reviewModel')).toHaveText('Download Z-Image Turbo · 12.2 GB')
    expect(calls).toEqual([{}, {}])
    expect(authorized).toBe(true)
    expect(await page.locator('body > dialog').evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true)
  })
