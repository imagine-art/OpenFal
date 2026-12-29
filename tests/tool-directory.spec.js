import { test, expect } from '@playwright/test'
for (const width of [1440, 390])
  test('tool groups, quick starts, dismiss and developer handoff at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 })
    await page.route('https://**', (r) => r.abort())
    await page.goto('/#tools')
    const host = page.locator('.ft-directory')
    await expect(host.locator('.ft-cards a')).toHaveCount(16)
    await page.evaluate(() => document.fonts.ready)
    const checks =
      width === 1440
        ? [258, 905, 1095, 1641, 2596, 3630, 4358, 5233]
        : [208, 518, 830, 1069, 2804, 4546, 5239, 5806]
    const boxes = await page.evaluate(() =>
      [
        '.ft-intro h1',
        '.ft-intro button',
        '#ft-all',
        '.ft-set',
        '.ft-set + .ft-set',
        '.ft-development',
        '.ft-faq',
        '#public-pages .fal-directory',
      ].map((selector) => Math.round(document.querySelector(selector).getBoundingClientRect().y)),
    )
    for (const [i, y] of checks.entries())
      expect(Math.abs(boxes[i] - y), JSON.stringify(boxes)).toBeLessThanOrEqual(8)
    await expect(host.locator('.ft-development>div')).toHaveCSS('background-color', 'rgb(64, 55, 0)')
    const destinations = await host.locator('.ft-cards a').evaluateAll((items) => items.map((el) => el.hash))
    expect(new Set(destinations).size).toBe(16)
    expect(destinations.every((s) => s.startsWith('#tools/'))).toBeTruthy()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    if (process.env.SCREEN_REVIEW)
      await page.screenshot({ path: 'docs/review/tools-' + width + '.jpg', fullPage: true, quality: 77 })
    await page.getByLabel('Dismiss announcement').click()
    await expect(page.locator('.ft-news')).toHaveCount(0)
    await host.getByRole('button', { name: 'Browse the tools' }).click()
    await expect(host.locator('#ft-all h2')).toBeInViewport()
    await expect(host.locator('details')).toHaveCount(6)
    await expect(host.locator('details a')).toHaveCount(6)
    await expect(host.locator('details a').first()).toHaveAttribute('href', '#playground/browser/first')
    for (const question of await host.locator('summary').all()) {
      await question.click()
      await expect(question.locator('+p')).toBeVisible()
      await question.press('Enter')
      await expect(question.locator('+p')).toBeHidden()
    }
    await expect(host.locator('.ft-development a').first()).toHaveAttribute('href', '#imagineart/image')
    await host.getByRole('link', { name: 'View the catalog' }).click()
    await expect(page.locator('#models')).toBeVisible()
    await page.goBack()
    await expect(host).toBeVisible()
  })
