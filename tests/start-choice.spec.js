import { test, expect } from '@playwright/test'
for (const width of [1440, 390])
  test(
    'two plain choices give direct access to the browser, all provider models and Colab at ' + width,
    async ({ page }) => {
      await page.route('https://**', (r) => r.abort())
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 })
      if (width === 390)
        await page.addInitScript(() => {
          Object.defineProperty(navigator, 'userAgentData', { value: undefined })
          Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (iPhone) Mobile' })
          Object.defineProperty(navigator, 'platform', { value: 'iPhone' })
        })
      await page.goto('/#setup')
      if (width === 390) await expect(page.locator('#getApp a')).toHaveText('See desktop downloads')
      const dialog = page.locator('body>dialog')
      await expect(dialog).toBeVisible()
      await expect(dialog.locator('#modelChoices button')).toHaveCount(2)
      const capture = async (name) => {
        expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
        await expect(
          dialog.getByText(/node runtime|127.0.0.1|pairing token|\.safetensors/i).filter({ visible: true }),
        ).toHaveCount(0)
        if (process.env.SETUP_CAPTURE)
          await page.screenshot({ path: 'docs/start/' + name + '-' + width + '.jpg', quality: 85 })
      }
      await capture('automatic')
      await dialog.getByText('Try a landscape').click()
      await expect(page).toHaveURL(/#playground\/browser/)
      await expect(dialog).toBeHidden()
      for (const id of ['fal', 'replicate']) {
        await page.goto('/#setup/manual')
        await expect(dialog.locator('#manualChoice')).toHaveAttribute('aria-pressed', 'true')
        if (id === 'fal') await capture('manual')
        if (!(await dialog.locator('#chooseProvider').evaluate((el) => el.open)))
          await dialog.locator('#chooseProvider summary').click()
        await expect(dialog.locator('#providerList a')).toHaveCount(3)
        await expect(dialog.locator('#providerGuide')).toContainText('Start with provider')
        const guide = dialog.locator('#providerGuide a')
        await expect(guide).toBeVisible()
        await expect(guide).toContainText('older downloads or source builds')
        await expect(guide).toHaveAttribute('href', 'https://github.com/imagine-art/OpenFal#provider-keys')
        if (id === 'fal') await capture('provider')
        await dialog.locator('[href="#playground/' + id + '"]').click()
        await expect(dialog).toBeHidden()
        await expect(page).toHaveURL(new RegExp('#playground/' + id + '$'))
        await expect(page.locator('#run')).toContainText('Choose model')
        await expect(page.locator('#cost')).toContainText('Use my provider')
      }
      await page.goto('/#setup/manual')
      if (!(await dialog.locator('#chooseProvider').evaluate((el) => el.open)))
        await dialog.locator('#chooseProvider summary').click()
      const official = dialog.locator('#providerList a').first()
      await expect(official).toContainText('ImagineArt · Official')
      await expect(official).toContainText(/from \$/i)
      await official.click()
      await expect(page).toHaveURL(/#imagineart$/)
      await page.goto('/#setup/manual')
      await dialog.locator('a[href="#colab"]').click()
      await expect(page.locator('#colab')).toBeVisible()
    },
  )
test('an explicitly selected launcher provider opens first with no automatic submission', async ({
  page,
}) => {
  const calls = []
  const origin = 'http://127.0.0.1:59419'
  await page.addInitScript((origin) => {
    window.__OPEN_STUDIO__ = { origin, token: 'session-test' }
  }, origin)
  await page.route('https://**', (r) => r.abort())
  await page.route(origin + '/**', (r) => {
    calls.push(new URL(r.request().url()).pathname)
    return r.fulfill({
      json: {
        providers: ['fal', 'replicate'],
        preferredProvider: 'replicate',
        models: [],
        comfy: false,
        memoryGB: 24,
      },
    })
  })
  await page.goto('/')
  // ImagineArt stays first. The service chosen in the launcher is the highlighted one.
  await expect(page.locator('#providerList a').first()).toHaveAttribute('href', '#imagineart')
  const chosen = page.locator('#providerList a[aria-current]')
  await expect(chosen).toHaveAttribute('href', '#playground/replicate')
  await expect(chosen).toContainText('Key added')
  await expect(page.locator('#providerGuide a')).toHaveCount(0)
  await chosen.click()
  await expect(page.locator('#run')).toContainText('Run with provider key')
  expect(calls).toEqual(['/status'])
  await expect(page.locator('#token')).toHaveValue('')
})
