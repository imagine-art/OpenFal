import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
const host = 'http://127.0.0.1:8789'
const data =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
test.beforeEach(async ({ page }) => {
  await page.route('https://**', (r) => r.abort())
})
test('browser comparisons persist their seeds, restore settings, export and remove without any provider', async ({
  page,
}) => {
  await page.goto('/#sandbox')
  const root = page.locator('#sandbox')
  await root.getByLabel('Shared prompt').fill('River over rocks')
  await root.getByLabel('Runs per model').selectOption('2')
  await root.getByLabel('Aspect ratio').selectOption('16:9')
  await root.locator('#composer button').click()
  await expect(root.getByRole('status')).toContainText('2 of 2')
  await expect(root.locator('.sb-tile img')).toHaveCount(2)
  await expect(root.locator('.sb-tile').last()).toContainText('Seed 43')
  await page.reload()
  await expect(root.locator('.sb-round')).toContainText('River over rocks')
  await root.getByText('Reuse', { exact: true }).click()
  await expect(root.getByLabel('Shared prompt')).toHaveValue('River over rocks')
  await root.locator('#meta').uncheck()
  await expect(root.locator('aside')).toBeHidden()
  await root.locator('#meta').check()
  const pending = page.waitForEvent('download')
  await root.getByText('Export JSON').click()
  const results = JSON.parse(await readFile(await (await pending).path()))
  expect(results.results).toHaveLength(2)
  expect(JSON.stringify(results)).not.toContain('base64')
  await root.getByText('Remove', { exact: true }).click()
  await expect(root.locator('.sb-round')).toContainText('Browser examples')
})
test('model route passes a live endpoint to Sandbox, pairing opens the correct dialog after directory, price and generation each require confirmation', async ({
  page,
}) => {
  const calls = []
  await page.route('https://api.fal.ai/v1/models?**', (r) => {
    const id = new URL(r.request().url()).searchParams.get('endpoint_id')
    const schema = {
      required: ['prompt'],
      properties: { prompt: { type: 'string' }, seed: { type: 'integer' } },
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
    const input = r.request().postDataJSON()
    calls.push(input)
    if (r.request().url().endsWith('/estimate'))
      return r.fulfill({ json: { currency: 'USD', status: 'complete', cost_total: '0.004' } })
    return r.fulfill({
      json: {
        submit: { request_id: 'queued-fake' },
        status: { status: 'COMPLETED' },
        result: { data: { images: [{ url: data }] } },
      }[input.action],
    })
  })
  await page.goto('/#models')
  await expect(page.locator('#models article').first()).toBeVisible()
  await page.goto('/#detail/fal-ai%2Fflux%2Fschnell')
  await page.locator('#fields textarea').fill('Pine forest')
  await page.getByText('Open in Sandbox', { exact: true }).click()
  await expect(page.locator('#sb-price')).toBeVisible()
  await page.locator('#composer button').click()
  await page.locator('[data-route="advanced"]').click()
  if (!(await page.locator('#manual').evaluate((el) => el.open)))
    await page.locator('#manual summary').click()
  await page.locator('#token').fill('temporary-test-pairing-token')
  await page.locator('#pair button').click()
  await expect(page.locator('#hardware')).toBeVisible()
  await page.locator('#close').click()
  page.once('dialog', (d) => d.accept())
  await page.locator('#sb-price').click()
  await expect(page.locator('#sandbox [role=status]')).toContainText('$0.004')
  page.once('dialog', (d) => d.dismiss())
  await page.locator('#composer button').click()
  expect(calls).toHaveLength(1)
  page.once('dialog', (d) => d.accept())
  await page.locator('#composer button').click()
  await expect(page.locator('#sandbox [role=status]')).toContainText('1 of 1')
  expect(calls.map((r) => r.action)).toEqual([undefined, 'submit', 'status', 'result'])
  expect(calls[1]).toMatchObject({ endpoint: 'fal-ai/flux/schnell', input: { prompt: 'Pine forest' } })
  await expect(page.locator('#comparison')).toContainText('Est. $0.004')
})
test('custom Colab notebook contains escaped prompt, selected model and empty outputs, image comes back to Assets', async ({
  page,
}) => {
  await page.goto('/#colab')
  const root = page.locator('#colab')
  await root.locator('select').selectOption('Wan 2.2 TI2V 5B')
  const input = 'Ocean with "snow"\nnew line and \\slashes'
  await root.locator('textarea').fill(input)
  await root.locator('input[type=checkbox]').check()
  const pending = page.waitForEvent('download')
  await root.getByText('Download notebook').click()
  const notebook = JSON.parse(await readFile(await (await pending).path()))
  expect(notebook.cells[1].source[1]).toContain('model = "Wan 2.2 TI2V 5B"')
  expect(notebook.cells[3].source[1]).toContain(JSON.stringify(input))
  expect(notebook.cells[3].source[2]).toContain('True')
  for (const cell of notebook.cells.filter((c) => c.cell_type === 'code')) expect(cell.outputs).toEqual([])
  await root.getByLabel('Import Colab result').setInputFiles('docs/real-runs/subjects/portrait.jpg')
  await expect(page).toHaveURL(/#assets\//)
})
test('compatible catalog comparisons open with both models already selected', async ({ page }) => {
  await page.goto('/#models/category=text-to-image')
  const root = page.locator('#models')
  await root.getByText('+ Compare').first().click()
  await root.getByText('+ Compare').first().click()
  await root.getByText('Compare (2/4)').click()
  await root.getByText('Compare in Sandbox →').click()
  await expect(page.locator('#sandbox summary')).toContainText('2 models')
  await page.locator('#sandbox summary').click()
  await expect(page.locator('#compareModels :checked')).toHaveCount(2)
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
})
test('returning to the notebook from Sandbox refreshes the prompt and video mode', async ({ page }) => {
  await page.goto('/#sandbox')
  const prompt = page.getByLabel('Shared prompt')
  await prompt.fill('Glacier in morning light')
  await page.locator('#sandbox a[href="#colab"]').click()
  const notebook = page.locator('#colab')
  await expect(notebook.locator('textarea')).toHaveValue('Glacier in morning light')
  await notebook.locator('a[href="#sandbox"]').click()
  await page.locator('#sb-mode').selectOption('image-to-video')
  await prompt.fill('Glacier moving')
  await page.locator('#sandbox a[href="#colab"]').click()
  await expect(notebook.locator('textarea')).toHaveValue('Glacier moving')
  await expect(notebook.locator('input[type=checkbox]')).toBeChecked()
  await expect(notebook.locator('select')).toHaveValue('Wan 2.2 TI2V 5B')
})
