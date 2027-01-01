import { test, expect } from '@playwright/test'

for (const width of [1440, 390]) {
  test('Local keys are scoped, shown once and revocable at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    const secret = 'fixture-value-restricted-to-one-application'
    const apps = [], keys = [], changes = []
    let failRefresh = false
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          async writeText(value) {
            if (window.copyBlocked) throw Error('Permission denied')
            window.copied = value
          },
        },
      })
    })
    await page.route('http://127.0.0.1:8789/**', async route => {
      if (route.request().url().endsWith('/status'))
        return route.fulfill({ json: { gpu: 'CPU', providers: ['fal', 'comfyui'], models: [], memoryGB: 16 } })
      const body = route.request().postDataJSON()
      if (body.action === 'summary') {
        if (failRefresh) return route.fulfill({ status: 500, json: { error: 'Service unavailable' } })
        return route.fulfill({ json: { apps, keys } })
      }
      changes.push(body)
      if (body.action === 'issue') {
        keys.push({ id: 'fixture-id', label: body.label, name: body.name, created: Date.now() })
        return route.fulfill({ json: { secret } })
      }
      if (body.action === 'revoke') {
        keys.splice(0, 1)
        return route.fulfill({ json: { id: body.id } })
      }
      return route.abort()
    })

    await page.goto('/#keys')
    const consoleView = page.locator('.oc-body')
    const button = name => consoleView.getByRole('button', { name, exact: true })
    const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await expect(consoleView.getByRole('heading', { name: 'API keys' })).toBeVisible()
    await expect(consoleView.getByRole('link', { name: /provider keys/ })).toHaveAttribute('href', 'https://github.com/imagine-art/OpenFal#provider-keys')
    await expect(consoleView.locator('a[href="#teams"]')).toBeVisible()
    await expect(consoleView.locator('a[href="#platform/keys"]')).toBeVisible()
    await fits()
    await button('Connect this computer').click()
    await page.locator('[data-route="advanced"]').click()
    if (!await page.locator('#manual').evaluate(el => el.open)) await page.locator('#manual summary').click()
    await page.locator('#token').fill('local-fixture')
    await page.locator('#pair button').click()
    await expect(page.locator('#machine')).toBeVisible()
    await page.locator('#close').click()

    await expect(consoleView.getByText('Configured providers · fal', { exact: true })).toBeVisible()
    await expect(consoleView.locator('a[href="#deployments"]')).toBeVisible()
    await expect(button('Create key')).toBeDisabled()
    apps.push({ name: 'draft' }, { name: 'studio' })
    await button('Refresh keys').click()
    await consoleView.getByRole('combobox', { name: 'Deployment' }).selectOption('studio')
    await consoleView.getByLabel('Key label').fill('  ')
    await button('Create key').click()
    await expect(page.locator('.oc-message')).toContainText('Give the key a label')
    expect(changes).toHaveLength(0)

    await consoleView.getByLabel('Key label').fill('  Gallery  ')
    failRefresh = true
    await button('Create key').click()
    await expect(page.locator('.oc-message')).toContainText('Could not load keys')
    expect(changes).toEqual([{ action: 'issue', name: 'studio', label: 'Gallery' }])
    expect(await page.content()).not.toContain(secret)
    await page.evaluate(() => { window.copyBlocked = true })
    await button('Copy key').click()
    await expect(page.locator('.oc-message')).toContainText('Reveal the key')
    await page.evaluate(() => { window.copyBlocked = false })
    await button('Copy key').click()
    await expect(page.locator('.oc-message')).toHaveText('Key copied.')
    expect(await page.evaluate(() => window.copied)).toBe(secret)
    expect(await page.content()).not.toContain(secret)
    failRefresh = false
    await button('Refresh keys').click()
    await expect(button('Create key')).toBeDisabled()
    await expect(consoleView).toContainText('expires when this runner stops')
    await button('Reveal key').click()
    await expect(consoleView.getByText(secret)).toBeVisible()
    await fits()
    await button('Discard value').click()
    await expect(button('Reveal key')).toHaveCount(0)
    expect(await page.content()).not.toContain(secret)
    expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(secret)

    const entry = consoleView.locator('.oc-entry')
    await expect(entry).toContainText('Gallery')
    await expect(entry).toContainText('studio · Submit only')
    await expect(entry).toContainText(/Created \d/)
    await expect(entry).toContainText('Last used Never')
    keys[0].lastUsed = Date.now()
    await button('Refresh keys').click()
    await expect(entry).toContainText(/Last used \d/)
    page.once('dialog', dialog => dialog.dismiss())
    await button('Revoke').click()
    await expect(button('Revoke')).toBeEnabled()
    expect(changes).toHaveLength(1)
    page.once('dialog', dialog => dialog.accept())
    await button('Revoke').click()
    await expect(consoleView).toContainText('No active keys on this runner.')
    expect(changes[1]).toEqual({ action: 'revoke', id: 'fixture-id' })
    await fits()
  })
}
