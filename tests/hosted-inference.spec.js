import { test, expect } from '@playwright/test'

test('model detail separates direct delivery from queue recovery and live logs', async ({ page }) => {
  const calls = []
  await page.route('https://**', route => route.abort())
  await page.route('http://127.0.0.1:8789/**', route => {
    if (route.request().url().endsWith('/status')) return route.fulfill({ json: { providers: ['fal'], models: [] } })
    const data = route.request().postDataJSON()
    calls.push(data)
    return route.fulfill({ json: {
      run: { requestId: 'direct-id', data: { text: 'One result' }, billableUnits: 1 },
      submit: { request_id: 'queued-id' },
      status: { status: 'COMPLETED', request_id: 'queued-id' },
      result: { data: { text: 'Queue result' } },
      stream: { events: [{ status: 'COMPLETED', logs: [{ message: 'Worker complete' }] }] },
    }[data.action] })
  })
  await page.goto('/#detail/fal-ai%2Fflux%2Fschnell')
  await page.locator('#connect').click()
  await page.locator('[data-route="advanced"]').click()
  if (!(await page.locator('#manual').evaluate(el => el.open))) await page.locator('#manual summary').click()
  await page.locator('#token').fill('test-session')
  await page.locator('#pair button').click()
  await expect(page.locator('#hardware')).toBeVisible()
  await page.locator('#close').click()
  await page.locator('[data-field=prompt] textarea').fill('Silver snow')
  const form = page.locator('.remoteForm')
  await form.getByLabel('Delivery').selectOption('direct')
  page.once('dialog', d => d.dismiss())
  await form.locator('.primary').click()
  expect(calls).toHaveLength(0)
  page.on('dialog', d => d.accept())
  await form.locator('.primary').click()
  await expect(page.locator('#remoteStatus')).toContainText('direct-id')
  await expect(page.locator('#remoteOutput')).toContainText('One result')
  expect(calls[0].confirmed).toBe(true)
  await form.getByLabel('Delivery').selectOption('queue')
  await form.locator('.primary').click()
  await expect(page.locator('#remoteOutput')).toContainText('Queue result')
  await page.evaluate(() => { location.hash = 'jobs' })
  await page.getByRole('button', { name: 'Read live log' }).click()
  await expect(page.locator('#records')).toContainText('Worker complete')
  expect(calls.map(c => c.action)).toEqual(['run', 'submit', 'status', 'result', 'stream'])
})
