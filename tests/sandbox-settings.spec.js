import { test, expect } from '@playwright/test'
const host = 'http://127.0.0.1:8789'
const data =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
test('each selection has independent validated controls, used in price checks and restored without resubmitting', async ({
  page,
}) => {
  const calls = []
  await page.route('https://**', (r) => r.abort())
  await page.route('https://api.fal.ai/v1/models?**', (r) => {
    const id = new URL(r.request().url()).searchParams.get('endpoint_id')
    const schema = {
      required: ['prompt'],
      properties: {
        prompt: { type: 'string' },
        seed: { type: 'integer' },
        guidance: { type: 'number', minimum: 1, maximum: 9 },
        frame_style: { type: 'string', enum: ['natural', 'line art'] },
        raw: { type: 'boolean' },
        webhook_url: { type: 'string' },
        api_key: { type: 'string' },
        private_file: { type: 'string' },
        ignored: { type: 'integer', readOnly: true },
      },
    }
    return r.fulfill({
      json: {
        models: [
          {
            endpoint_id: id,
            metadata: { category: 'text-to-image' },
            openapi: {
              paths: {
                ['/' + id]: { post: { requestBody: { content: { 'application/json': { schema } } } } },
              },
            },
          },
        ],
      },
    })
  })
  await page.route(host + '/**', (r) => {
    if (r.request().url().endsWith('/status')) return r.fulfill({ json: { providers: ['fal'], models: [] } })
    const req = r.request().postDataJSON()
    calls.push(req)
    return r.fulfill({
      json: r.request().url().endsWith('/estimate')
        ? { currency: 'USD', status: 'complete', cost_total: '0.005' }
        : {
            submit: { request_id: 'queued-' + calls.length },
            status: { status: 'COMPLETED' },
            result: { data: { images: [{ url: data }] } },
          }[req.action],
    })
  })
  await page.goto('/#models/category=text-to-image')
  const catalog = page.locator('#models')
  for (let i = 0; i < 2; i++) await catalog.getByText('+ Compare').first().click()
  await catalog.getByText('Compare (2/4)').click()
  await catalog.getByText('Compare in Sandbox →').click()
  const root = page.locator('#sandbox'),
    dialog = root.getByRole('dialog'),
    blocks = dialog.locator('fieldset')
  await expect(root.locator('summary')).toContainText('2 models')
  await root.getByLabel('Shared prompt').fill('Kingfisher')
  await root.locator('#sb-options').click()
  await expect(blocks).toHaveCount(2)
  await expect(dialog.locator('[data-key]')).toHaveCount(6)
  await blocks.first().getByLabel('Guidance').fill('12')
  await dialog.getByText('Apply settings').click()
  await expect(dialog).toBeVisible()
  expect(calls).toEqual([])
  await blocks.first().getByLabel('Guidance').fill('1.5')
  await blocks.first().getByLabel('Frame style').selectOption('line art')
  await blocks.last().getByLabel('Guidance').fill('5')
  await blocks.last().getByLabel('Raw').selectOption('false')
  await dialog.getByText('Apply settings').click()
  await root.locator('#sb-price').click()
  await page.locator('[data-route="advanced"]').click()
  if (!(await page.locator('#manual').evaluate((el) => el.open)))
    await page.locator('#manual summary').click()
  await page.locator('#token').fill('temporary-model-settings-token')
  await page.locator('#pair button').click()
  await expect(page.locator('#hardware')).toBeVisible()
  await page.locator('#close').click()
  expect(calls).toEqual([])
  page.once('dialog', (d) => d.accept())
  await root.locator('#sb-price').click()
  await expect(root.getByRole('status')).toContainText('$0.01')
  expect(calls).toHaveLength(2)
  expect(calls[0].input).toEqual({ prompt: 'Kingfisher', seed: 42, guidance: 1.5, frame_style: 'line art' })
  expect(calls[1].input).toEqual({ prompt: 'Kingfisher', seed: 42, guidance: 5, raw: false })
  page.once('dialog', (d) => d.dismiss())
  await root.locator('#composer button').click()
  expect(calls).toHaveLength(2)
  page.once('dialog', (d) => d.accept())
  await root.locator('#composer button').click()
  await expect(root.getByRole('status')).toContainText('2 of 2')
  expect(calls.filter((c) => c.action === 'submit').map((c) => c.input)).toEqual(
    calls.slice(0, 2).map((c) => c.input),
  )
  await page.reload()
  await root.getByText('Reuse', { exact: true }).click()
  await root.locator('#sb-options').click()
  await expect(blocks.first().getByLabel('Guidance')).toHaveValue('1.5')
  await expect(blocks.first().getByLabel('Frame style')).toHaveValue('line art')
  await expect(blocks.last().getByLabel('Raw')).toHaveValue('false')
  await dialog.getByText('Reset all').click()
  await root.locator('#sb-options').click()
  await expect(blocks.first().getByLabel('Guidance')).toHaveValue('')
  expect(calls).toHaveLength(8)
})
