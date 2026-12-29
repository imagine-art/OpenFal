import { test, expect } from '@playwright/test'

// A stand-in for navigator.storage, so both answers can be checked.
function fakeStorage({ grant }) {
  let kept = sessionStorage.getItem('kept') === 'yes'
  Object.assign(navigator.storage, {
    persisted: async () => kept,
    persist: async () => {
      kept = grant
      if (grant) sessionStorage.setItem('kept', 'yes')
      return kept
    },
    estimate: async () => ({ usage: 5 * 1024 ** 2, quota: 2 * 1024 ** 3 }),
  })
}

for (const width of [1280, 390])
  test('asks the browser to keep the library, only when asked at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.route('https://**', (r) => r.abort())
    await page.addInitScript(fakeStorage, { grant: true })
    await page.goto('/#assets')
    const line = page.locator('.oc-storage')
    await expect(line).toContainText('This site uses 5 MB of about 2 GB available.')
    await expect(line).toContainText('may clear this library')
    await line.getByRole('button', { name: 'Protect my library' }).click()
    await expect(line).toContainText('will not clear this library')
    await expect(line.getByRole('button')).toHaveCount(0)
    await page.reload()
    await expect(line).toContainText('will not clear this library')
    await page.goto('/#usage')
    await expect(line).toBeEmpty()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })

test('says so when the browser declines', async ({ page }) => {
  await page.route('https://**', (r) => r.abort())
  await page.addInitScript(fakeStorage, { grant: false })
  await page.goto('/#assets')
  const line = page.locator('.oc-storage')
  await line.getByRole('button', { name: 'Protect my library' }).click()
  await expect(line).toContainText('did not allow protection')
  await expect(line.getByRole('button')).toHaveCount(0)
})
