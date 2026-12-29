import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'

const sampleSize = JSON.parse(readFileSync('web/src/catalog.json', 'utf8')).length
const readme = readFileSync('README.md', 'utf8')

const selectors = [
  '#home',
  '.fal-band',
  '.fal-open',
  '.fal-products',
  '.fal-discover',
  '.fal-reasons',
  '.fal-business',
  '.fal-stories',
  '.fal-directory',
]
const positions = {
  1440: [0, 800, 988, 1361, 2272, 3312, 4517, 5777, 7035],
  390: [0, 700, 870, 1623, 2438, 3460, 4985, 6145, 7642],
}
for (const width of [1440, 390])
  test('home section order, actions and keyboard at ' + width, async ({ page, context }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.route('https://**', (r) => r.abort())
    await page.goto('/#home')
    await page.locator('.fal-switch button').first().waitFor()
    await page.evaluate(() => document.fonts.ready)
    const actual = await page.evaluate(
      (list) =>
        list.map((q) => {
          const rect = document.querySelector(q).getBoundingClientRect()
          return [Math.round(rect.y), Math.round(rect.width)]
        }),
      selectors,
    )
    for (const [index, [y, w]] of actual.entries()) {
      expect(Math.abs(y - positions[width][index]), selectors[index] + ' of ' + JSON.stringify(actual)).toBeLessThanOrEqual(3)
      expect(w).toBe(width)
    }
    const title = await page.locator('#home h1').boundingBox()
    expect(Math.abs(title.y - (width === 390 ? 215 : 298))).toBeLessThan(3)
    await expect(page.locator('#home')).toHaveCSS('background-color', 'rgb(64, 55, 0)')
    await expect(page.locator('.fal-directory')).toHaveCSS('background-color', 'rgb(255, 196, 216)')
    await expect(page.locator('.fal-benefits article')).toHaveCount(4)
    await expect(page.locator('.fal-business > a')).toHaveCount(4)
    await expect(page.locator('.fal-cases > a')).toHaveCount(3)
    await expect(page.locator('.fal-directory > div')).toHaveCount(7)
    if (process.env.SCREEN_REVIEW) {
      await page.evaluate(async () => {
        await Promise.all(
          [...document.querySelectorAll('.fal-front img')].map((el) => {
            el.loading = 'eager'
            return el.decode()
          }),
        )
      })
      await page.screenshot({ path: 'docs/review/home-' + width + '.jpg', fullPage: true, quality: 80 })
    }
    await page.locator('.fal-switch button').first().focus()
    await page.keyboard.press('ArrowRight')
    await expect(page.locator('.fal-panel a')).toHaveAttribute('href', '#serverless')
    await page.keyboard.press('End')
    await expect(page.locator('.fal-panel a')).toHaveAttribute('href', '#playground/comfyui')
    await page.keyboard.press('Home')
    await expect(page.locator('.fal-panel a')).toHaveAttribute('href', '#explore')
    const selection = page.locator('.fal-pick p')
    await expect(selection).toContainText('a selection of ' + sampleSize)
    const sections = page.locator('.fal-groups button')
    await expect(sections).toHaveCount(6)
    for (const b of await sections.all()) {
      await b.click()
      await expect(b).toHaveAttribute('aria-pressed', 'true')
      await expect(page.locator('.fal-cards a').first()).toHaveAttribute('href', /^#detail\//)
      const img = page.locator('.fal-cards img').first()
      await expect(img).toHaveAttribute('src', /^\.\/studio-art\//)
      await img.evaluate((e) => {
        e.loading = 'eager'
        return e.decode()
      })
    }
    await expect(selection).toContainText('a selection of ' + sampleSize)
    const card = page.locator('.fal-cards a').first()
    await page.locator('.fal-window').scrollIntoViewIfNeeded()
    const x = (await card.boundingBox()).x
    await page.getByRole('button', { name: 'Next models' }).click()
    await expect.poll(async () => Math.abs((await card.boundingBox()).x - x)).toBeGreaterThan(60)
    await page.getByRole('button', { name: 'Previous models' }).click()
    const advanced = page.locator('.fal-benefits details')
    const request = advanced.locator('pre')
    await expect(request).toBeHidden()
    expect(await page.locator('body').innerText()).not.toMatch(/127\.0\.0\.1|STUDIO_TOKEN|npm ci/)
    await advanced.locator('summary').focus()
    await page.keyboard.press('Enter')
    await expect(request).toBeVisible()
    await expect(request).toContainText('curl http://127.0.0.1:8789/generate')
    await expect(request).toContainText('$STUDIO_TOKEN')
    await expect(advanced.locator('p')).toContainText('pairing token')
    expect(readme).toContain('Authorization: Bearer $STUDIO_TOKEN')
    expect(await request.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    await context.grantPermissions(['clipboard-write', 'clipboard-read'])
    await page.getByRole('button', { name: 'Copy request' }).click()
    await expect(page.locator('.fal-benefits pre')).toHaveText(
      await page.evaluate(() => navigator.clipboard.readText()),
    )
    await advanced.locator('summary').click()
    await expect(request).toBeHidden()
    await page.locator('.fal-directory a[href="#models/team=meta"]').click()
    await expect(page.locator('#models')).toBeVisible()
    await page.goBack()
    await expect(page.locator('#home')).toBeVisible()
  })

test('phone menu reopens model setup and restores focus when dismissed', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 }, hasTouch: true })
  try {
    await page.route('https://**', (route) => route.abort())
    await page.goto('/')
    const dialog = page.getByRole('dialog', { name: 'How do you want to create?' })
    const toggle = page.locator('.fal-menu')
    await expect(toggle).toHaveAttribute('aria-label', 'Toggle navigation')
    const menu = page.locator('#fal-links')
    const setup = menu.getByRole('button', { name: 'Choose model', exact: true })
    await page.locator('#close').tap()
    await expect(dialog).toBeHidden()
    for (const touch of [false, true]) {
      if (touch) {
        await toggle.tap()
        await setup.tap()
      } else {
        await toggle.focus()
        await page.keyboard.press('Enter')
        await page.keyboard.press('Tab')
        await expect(setup).toBeFocused()
        await page.keyboard.press('Enter')
      }
      await expect(dialog).toBeVisible()
      await expect(dialog.locator(':focus')).toHaveCount(1)
      await expect(dialog.locator('#automaticChoice')).toHaveAttribute('aria-pressed', 'true')
      await expect(toggle).toHaveAttribute('aria-expanded', 'false')
      await expect(menu).toBeHidden()
      if (touch) await page.locator('#close').tap()
      else await page.keyboard.press('Escape')
      await expect(dialog).toBeHidden()
      await expect(toggle).toBeFocused()
      await expect(menu).toBeHidden()
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
    }
  } finally {
    await page.close()
  }
})
