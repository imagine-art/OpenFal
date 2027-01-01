import { test, expect } from '@playwright/test'
test('local workflow graph runs, saves, validates and round-trips JSON offline', async ({
  page,
  baseURL,
}) => {
  await page.route('**/*', (route) =>
    route.request().url().startsWith(baseURL) ? route.continue() : route.abort(),
  )
  await page.goto('/#workflows')
  const root = page.locator('#workflows')
  await expect(root.locator('.drawflow-node')).toHaveCount(3)
  await expect(root.locator('.main-path')).toHaveCount(2)
  await root.getByLabel('Prompt', { exact: true }).fill('Ocean at night')
  await root.locator('[data-run]').click()
  await expect(root.getByRole('status')).toContainText('Completed')
  await expect(root.locator('img')).toBeVisible()
  await root.locator('[data-save]').click()
  const downloading = page.waitForEvent('download')
  await root.locator('[data-export]').click()
  const file = await downloading
  await root.getByLabel('Remove Output').click()
  await root.locator('[data-run]').click()
  await expect(root.getByRole('status')).toContainText('Add an Output')
  await root.locator('[type=file]').setInputFiles(await file.path())
  await expect(root.locator('.drawflow-node')).toHaveCount(3)
  await page.reload()
  await root.getByLabel('Open workflow').selectOption('0')
  await expect(root.getByLabel('Prompt', { exact: true })).toHaveValue('Ocean at night')
  await root.getByLabel('Open workflow').selectOption('comfyui')
  await root.locator('[data-run]').click()
  await expect(page.locator('dialog')).toBeVisible()
})

test('drag a new wire to a second output and reject invalid imports without losing the graph', async ({
  page,
  baseURL,
}) => {
  await page.route('**/*', (route) =>
    route.request().url().startsWith(baseURL) ? route.continue() : route.abort(),
  )
  await page.goto('/#workflows')
  const root = page.locator('#workflows')
  await root.getByRole('button', { name: '+ Output', exact: true }).click()
  const source = root.locator('.browser .output')
  const destination = root.locator('.drawflow-node.output .input').last()
  await source.dragTo(destination)
  await expect(root.locator('.main-path')).toHaveCount(3)
  await root.locator('[data-run]').click()
  await expect(root.getByRole('status')).toContainText('2 outputs')
  await root.locator('[type=file]').setInputFiles({
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"version":2}'),
  })
  await expect(root.getByRole('status')).toContainText('Expected an OpenFal')
  await expect(root.locator('.drawflow-node')).toHaveCount(4)
})

test('branches create a square crop and a vertical canvas, then reuse unchanged nodes and open the editor', async ({
  page,
}) => {
  await page.goto('/#workflows')
  const root = page.locator('#workflows')
  await root.getByLabel('Open workflow').selectOption('variants')
  await root.locator('[data-run]').click()
  await expect(root.getByRole('status')).toContainText('2 outputs')
  const sizes = await root.locator('img').evaluateAll(async (imgs) => {
    await Promise.all(imgs.map((i) => i.decode()))
    return imgs.map((i) => [i.naturalWidth, i.naturalHeight])
  })
  expect(sizes).toEqual([
    [1024, 1024],
    [576, 1024],
  ])
  await root.getByLabel('Crop preset').selectOption('16:9')
  await root.locator('[data-replay]').click()
  await expect(root.getByRole('status')).toContainText('4 reused')
  await root.locator('[data-replay]').click()
  await expect(root.getByRole('status')).toContainText('6 reused')
  await root.getByText('Edit result').first().click()
  await expect(page).toHaveURL(/#editor\//)
  await page.goto('/#workflows')
  await root.getByLabel('Open workflow').selectOption('photo')
  await expect(root.getByLabel('Saved asset').locator('option')).toHaveCount(3)
  await root.getByLabel('Saved asset').selectOption({ index: 1 })
  await root.locator('[data-run]').click()
  await expect(root.getByRole('status')).toContainText('1 output')
})
test('paid step requires consent, a downstream change does not resubmit it', async ({ page }) => {
  const calls = []
  await page.route('http://127.0.0.1:8789/**', (r) => {
    if (r.request().url().endsWith('/status'))
      return r.fulfill({ json: { providers: ['replicate'], models: [] } })
    calls.push(r.request().postDataJSON())
    return r.fulfill({
      json: {
        image:
          'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      },
    })
  })
  await page.goto('/#workflows')
  await page.locator('#connect').click()
  await page.locator('[data-route="advanced"]').click()
  if (!(await page.locator('#manual').evaluate((el) => el.open)))
    await page.locator('#manual summary').click()
  await page.locator('#token').fill('temporary-test-pairing-token')
  await page.locator('#pair button').click()
  await expect(page.locator('#hardware')).toBeVisible()
  await page.locator('#close').click()
  const root = page.locator('#workflows')
  const graph = {
    name: 'photo',
    version: 1,
    nodes: ['prompt', 'replicate', 'filter', 'output'].map((type, i) => ({
      id: i + 1,
      type,
      x: i * 300,
      y: 100,
      prompt: 'pines',
      model: type === 'filter' ? 'Warm' : '',
    })),
    edges: [
      [1, 2],
      [2, 3],
      [3, 4],
    ],
  }
  await root.locator('[type=file]').setInputFiles({
    name: 'custom.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(graph)),
  })
  await expect(root.locator('.replicate')).toBeVisible()
  page.once('dialog', (d) => d.dismiss())
  await root.locator('[data-run]').click()
  expect(calls).toHaveLength(0)
  page.once('dialog', (d) => d.accept())
  await root.locator('[data-run]').click()
  await expect(root.getByRole('status')).toContainText('1 output')
  expect(calls).toHaveLength(1)
  await root.getByLabel('Color grade preset').selectOption('Cool')
  await root.locator('[data-replay]').click()
  await expect(root.getByRole('status')).toContainText('2 reused')
  expect(calls).toHaveLength(1)
})

test('saving a new workflow keeps another one with the same name', async ({ page }) => {
  await page.goto('/#workflows')
  const root = page.locator('#workflows')
  const prompt = root.getByLabel('Prompt', { exact: true })
  await prompt.fill('A red harbor')
  await root.locator('[data-save]').click()
  await expect(root.getByRole('status')).toContainText('Saved in this browser')
  // A saved workflow opens again after a reload. Start from the template instead.
  await page.goto('/#workflows')
  await page.reload()
  await expect(prompt).not.toHaveValue('A red harbor')
  await prompt.fill('A snowy forest')
  await root.locator('[data-save]').click()
  await expect(root.getByRole('status')).toContainText('Saved as Golden hour · Copy 1')
  await expect(root.getByLabel('Workflow name')).toHaveValue('Golden hour · Copy 1')
  // Undo changes the prompt and leaves the name of this copy alone.
  await root.locator('[data-undo]').click()
  await expect(prompt).not.toHaveValue('A snowy forest')
  await expect(root.getByLabel('Workflow name')).toHaveValue('Golden hour · Copy 1')
  await prompt.fill('A snowy forest at night')
  await root.locator('[data-save]').click()
  await expect(root.getByRole('status')).toContainText('Saved in this browser')
  await page.reload()
  await root.getByLabel('Open workflow').selectOption('0')
  await expect(prompt).toHaveValue('A snowy forest at night')
  await root.getByLabel('Open workflow').selectOption('1')
  await expect(prompt).toHaveValue('A red harbor')
})
