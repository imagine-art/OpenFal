import { expect, test } from '@playwright/test'
import { once } from 'node:events'
import { runner } from '../runtime/server.mjs'

test('paired hosted API console validates, retries, downloads and confirms account changes', async ({ page }) => {
  const calls = []
  const collections = []
  const service = runner('test-platform-session', {
    env: { FAL_KEY: 'transport-only' },
    inventory: async () => ({ comfy: false, models: [] }),
    checkpointDir: async () => null,
    platformFetch: async request => {
      const url = new URL(request.url)
      calls.push(url.pathname)
      if (url.pathname === '/v1/models') {
        expect(request.headers.has('authorization')).toBe(false)
        expect(url.searchParams.get('q')).toBe('forest')
        return Response.json({ models: [{ endpoint_id: 'studio/forest' }] })
      }
      expect(request.headers.get('authorization')).toBe('Key transport-only')
      if (url.pathname === '/v1/assets/collections') {
        if (request.method === 'GET') return Response.json({ collections })
        collections.push(await request.json())
        return Response.json(collections[0], { status: 201 })
      }
      if (url.pathname === '/v1/account/focus') {
        expect(url.searchParams.get('source')).toBe('invoice')
        return new Response('month,cost\n2026-10,2.5\n')
      }
      if (url.pathname === '/v1/storage/settings') return Response.json({
        expiration_duration_seconds: 3600, initial_acl: { default: 'forbid', rules: [] },
      })
      if (url.pathname === '/v1/serverless/files/file/local/log.txt') return Response.json(false)
      return new Response('private error', { status: 403 })
    },
  })
  service.listen(0, '127.0.0.1')
  await once(service, 'listening')
  try {
    await page.addInitScript(origin => {
      window.__OPEN_STUDIO__ = { token: 'test-platform-session', origin }
    }, 'http://127.0.0.1:' + service.address().port)
    await page.goto('/#platform')
    const host = page.locator('#console')
    const response = host.locator('.pa-response')
    const choose = async action => {
      await page.evaluate(id => { location.hash = 'platform/' + id }, action)
      await expect(host.getByRole('combobox', { name: 'Action', exact: true })).toHaveValue(action)
    }
    const submit = host.locator('.pa-layout button[type=submit]')
    await expect(submit).toBeVisible()
    await host.locator('[name=q]').fill('forest')
    await submit.click()
    await expect(response).toContainText('studio/forest')
    await choose('listAssets')
    await submit.click()
    await expect(host.locator('.oc-message')).toContainText('permissions')
    await expect(host).not.toContainText('private error')
    await choose('createAssetCollection')
    const body = host.locator('[name=payload]')
    await body.fill('{')
    await submit.click()
    await expect(host.locator('.oc-message')).toContainText('JSON')
    await body.fill('{"name":"River"}')
    page.once('dialog', dialog => dialog.dismiss())
    await submit.click()
    expect(calls).toEqual(['/v1/models', '/v1/assets'])
    page.once('dialog', dialog => dialog.accept())
    await submit.click()
    await expect(response).toContainText('HTTP 201')
    await choose('listAssetCollections')
    await submit.click()
    await expect(response).toContainText('River')
    await choose('getFocusReport')
    await host.locator('[name=source]').selectOption('invoice')
    await submit.click()
    const pending = page.waitForEvent('download')
    await host.getByRole('button', { name: 'Save CSV' }).click()
    expect((await pending).suggestedFilename()).toBe('getFocusReport.csv')
    await choose('createApiKey')
    await expect(host.getByRole('link', { name: 'Open key dashboard' })).toHaveAttribute('href', 'https://fal.ai/dashboard/keys')
    await expect(submit).toHaveCount(0)
    expect(calls).not.toContain('/v1/keys')
    await expect(host).not.toContainText('transport-only')
    await choose('updateStorageSettings')
    await host.getByText('Load current settings').click()
    await expect(body).toHaveValue(/forbid/)
    await choose('serverlessUploadLocalFile')
    await host.locator('[name=target_path]').fill('log.txt')
    await host.locator('[name=upload]').setInputFiles({ name: 'log.txt', mimeType: 'text/plain', buffer: Buffer.from('text') })
    page.once('dialog', dialog => dialog.accept())
    await submit.click()
    await expect(host.locator('.oc-message')).toContainText('Upload failed')
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 })
      for (const id of ['serverlessUploadLocalFile', 'getOrganizationUsage', 'deleteComputeInstance', 'createWorkflow', 'updateStorageSettings', 'getMeta']) {
        await choose(id)
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      }
    }
    expect(collections).toEqual([{ name: 'River' }])
  } finally {
    service.close()
    service.closeAllConnections()
  }
})
