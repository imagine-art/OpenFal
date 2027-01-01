import { test, expect } from '@playwright/test'
test('compare a quote to a reported charge and reopen the stored figure from usage', async ({ page }) => {
  const endpoint = 'fal-ai/flux/schnell'
  const calls = []
  await page.route('https://**', (r) => r.abort())
  await page.route('http://127.0.0.1:8789/**', (r) => {
    const url = r.request().url()
    if (url.endsWith('/status')) return r.fulfill({ json: { providers: ['fal'], models: [] } })
    const body = r.request().postDataJSON()
    calls.push(body.action || body.operation || 'estimate')
    if (url.endsWith('/estimate')) return r.fulfill({ json: { status: 'complete', currency: 'USD', cost_total: 0.10 } })
    if (url.endsWith('/platform')) {
      expect(body.params).toMatchObject({ request_id: 'r-checked', endpoint_id: endpoint, source: 'billed' })
      return r.fulfill({ json: { billing_events: [{ request_id: 'r-checked', endpoint_id: endpoint,
        timestamp: new Date().toISOString(), cost_total: 0.08, quantity: 4, unit: 'megapixel' }], has_more: false } })
    }
    const image = { url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=' }
    return r.fulfill({ json: {submit: {request_id:'r-checked'}, status: {status:'COMPLETED'},
      result: {data:{images:[image,image]}}}[body.action] })
  })
  await page.goto('/#detail/' + encodeURIComponent(endpoint))
  await page.locator('#connect').click()
  await page.locator('[data-route="advanced"]').click()
  if (!(await page.locator('#manual').evaluate((el) => el.open))) await page.locator('#manual summary').click()
  await page.locator('#token').fill('test-connection')
  await page.locator('#pair button').click()
  await expect(page.locator('#hardware')).toBeVisible()
  await page.locator('#close').click()
  page.on('dialog', (d) => d.accept())
  await page.locator('.pg-price button').click()
  await expect(page.locator('.pg-price')).toContainText('$0.10')
  await page.locator('.remoteForm .primary').click()
  await expect(page.locator('#remoteOutput img')).toHaveCount(2)
  await page.goto('/#usage')
  await page.locator('.oc-body tbody button').first().click()
  const billing = page.locator('.oc-body .or-billing')
  await expect(billing).toContainText('fal estimate')
  await billing.getByText('Check provider charge').click()
  await expect(billing).toContainText('$0.04 per output')
  await expect(billing).toContainText('$0.02 per megapixel')
  await page.getByText('View full request →').click()
  await page.reload()
  await expect(billing).toContainText('Difference from estimate · -$0.02')
  expect(calls).toEqual(['estimate','submit','status','result','getBillingEvents'])
})
