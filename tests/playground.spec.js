import { test, expect } from '@playwright/test'

const fakeImage =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const host = 'http://127.0.0.1:8789'
const fakeToken = 'temporary-test-pairing-token'

test.beforeEach(async ({ page, baseURL }) => {
  const origin = new URL(baseURL).origin
  await page.route('**/*', (route) => {
    if (route.request().url().startsWith(origin + '/')) return route.continue()
    return route.abort()
  })
})
test('procedural image, JSON, session history, repeatable download and mobile layout', async ({ page }) => {
  await page.goto('/#playground')
  await expect(page.locator('#output')).toBeVisible()
  const initial = await page.locator('#output').getAttribute('src')
  await page.locator('#run').click()
  await expect(page.locator('#status')).toContainText('Completed')
  expect((await page.locator('#output').getAttribute('src')) === initial).toBe(true)
  await page.locator('#seed').fill('7')
  await page.locator('input[value=tall]').check()
  await page.locator('#api').click()
  await expect(page.locator('#request pre')).toContainText('"width": 1024')
  await page.locator('#run').click()
  await expect(page.locator('#count')).toHaveText('2')
  expect((await page.locator('#output').getAttribute('src')) === initial).toBe(false)
  const download = page.waitForEvent('download')
  await page.locator('#download').click()
  expect((await download).suggestedFilename()).toBe('openfal.png')
  await page.locator('header nav > a[href="#history"]').click()
  await page.locator('#runs button').last().click()
  await expect(page.locator('#seed')).toHaveValue('42')
  await page.setViewportSize({ width: 390, height: 844 })
  for (const hash of ['playground', 'history', 'explore']) {
    await page.locator('header nav > a[href="#' + hash + '"]').click()
    await expect(page.locator('#' + hash)).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  await page.locator('#search').fill('schnell')
  await expect(page.locator('#catalog button')).toHaveCount(2)
  await page.reload()
  await expect(page.locator('#count')).toHaveText('0')
})

test('pair, consent, install, select checkpoint, attach image, submit and isolate cloud requests', async ({
  page,
}) => {
  const requests = []
  let installed = false,
    pending = false
  const name = 'verified-model.safetensors'
  await page.route(host + '/**', async (route) => {
    const req = route.request()
    if (req.headers().authorization !== 'Bearer ' + fakeToken)
      return route.fulfill({ status: 401, json: { error: 'Bad token' } })
    const path = new URL(req.url()).pathname
    if (path === '/status') {
      await route.fulfill({
        json: {
          gpu: 'Local CUDA',
          memoryGB: 16,
          vramGB: 8,
          diskGB: 40,
          comfy: true,
          providers: ['comfyui', 'fal', 'replicate', 'imagineart'],
          models: installed ? ['existing.safetensors', name] : [],
          recommendation: {
            id: 'sdxl',
            name,
            gb: 7,
            license: 'Model license',
            url: 'https://huggingface.co/example',
            installed,
          },
          reason: 'Suitable for your hardware',
          installing: pending,
          progress: pending ? 45 : 0,
        },
      })
      if (pending) {
        installed = true
        pending = false
      }
      return
    }
    const body = req.postDataJSON()
    requests.push(body)
    if (path === '/install') {
      pending = true
      return route.fulfill({ status: 202, json: {} })
    }
    if (body.provider === 'replicate')
      return route.fulfill({ status: 400, json: { error: 'Provider unavailable' } })
    return route.fulfill({ json: { image: fakeImage } })
  })
  await page.goto('/#playground/comfyui')
  await page.locator('#run').click()
  await page.locator('[data-route="advanced"]').click()
  if (!(await page.locator('#manual').evaluate((el) => el.open)))
    await page.locator('#manual summary').click()
  await page.locator('#token').fill('bad')
  await page.locator('#pair button').click()
  await expect(page.locator('#setupError')).toHaveText('Bad token')
  if (!(await page.locator('#manual').evaluate((el) => el.open)))
    await page.locator('#manual summary').click()
  await page.locator('#token').fill(fakeToken)
  await page.locator('#pair button').click()
  await expect(page.locator('#machine')).toContainText('Local CUDA')
  await expect(page.locator('#machine')).toContainText('Provider keys · fal, replicate, imagineart')
  await expect(page.locator('#reviewModel')).toBeHidden()
  await page.locator('#manualChoice').click()
  await page.getByRole('button', {name:/Restricted license/}).click()
  const install = page.getByRole('button', { name: 'Download model' })
  await expect(install).toBeDisabled()
  expect(requests).toHaveLength(0)
  await page.locator('#recommend input').check()
  await install.click()
  await expect(page.locator('#recommend')).toContainText('45%')
  await page.locator('#availableModels').getByText('verified-model', { exact: true }).click()
  await expect(page.locator('#checkpoint')).toHaveValue(name)
  await page.locator('#file').setInputFiles({
    name: 'reference.png',
    mimeType: 'image/png',
    buffer: Buffer.from(fakeImage.split(',')[1], 'base64'),
  })
  await expect(page.locator('#reference')).toBeVisible()
  await page.locator('#run').click()
  await expect(page.locator('#status')).toContainText('Completed')
  expect(requests[0]).toEqual({ id: 'sdxl', acceptLicense: true, manual: true })
  expect(requests[1]).toMatchObject({
    provider: 'comfyui',
    model: name,
    seed: 42,
    image: fakeImage,
    strength: 0.65,
  })
  for (const provider of ['fal', 'replicate']) {
    await page.locator('#change').click()
    await page.locator('#catalog button:has(.' + provider + ')').click()
    await expect(page.locator('#cost')).toContainText('fees apply')
    await page.locator('#run').click()
    if (provider === 'replicate') await expect(page.locator('#error')).toContainText('Provider unavailable')
    else await expect(page.locator('#status')).toContainText('Completed')
    expect(requests.at(-1)).toEqual({ provider, prompt: await page.locator('#prompt').inputValue() })
  }
  // ImagineArt shows its price and settings on a page of its own before anything is sent.
  const sent = requests.length
  await page.locator('#change').click()
  await page.locator('#catalog button:has(.imagineart)').click()
  await expect(page).toHaveURL(/#imagineart/)
  await expect(page.locator('#imagineart')).toBeVisible()
  expect(requests).toHaveLength(sent)
  await page.goto('/#playground/fal')
  await page.locator('#connect').click()
  await page.locator('[data-route="advanced"]').click()
  await page.locator('#disconnect').click()
  await page.locator('#close').click()
  await expect(page.locator('#run')).toContainText('Choose model')
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(fakeToken)
})

test('local HTTP runner accepts pairing and serves device metadata', async ({ page }) => {
  const { runner } = await import('../runtime/server.mjs')
  const local = runner(fakeToken)
  await new Promise((resolve, reject) => local.once('error', reject).listen(0, '127.0.0.1', resolve))
  try {
    const target = 'http://127.0.0.1:' + local.address().port
    // Reserve an ephemeral test port so we never contact a user's running instance.
    await page.addInitScript(
      ({ host, target }) => {
        const initial = window.fetch
        window.fetch = (url, opts) => initial(typeof url === 'string' ? url.replace(host, target) : url, opts)
      },
      { host, target },
    )
    await page.route(target + '/status', (route) => route.continue())
    await page.goto('/#playground')
    await page.locator('#connect').click()
    await page.locator('[data-route="advanced"]').click()
    if (!(await page.locator('#manual').evaluate((el) => el.open)))
      await page.locator('#manual summary').click()
    await page.locator('#token').fill(fakeToken)
    await page.locator('#pair button').click()
    await expect(page.locator('#machine')).toContainText('GB memory', { timeout: 15000 })
    await expect(page.locator('#token')).toHaveValue('')
    await expect(page.locator('#connection')).toHaveText('Connected')
  } finally {
    local.closeAllConnections()
    local.close()
  }
})

test('public gallery, model schema, API, hosted queue recovery and comparison sandbox', async ({ page }) => {
  const endpoint = 'fal-ai/flux/schnell'
  await page.route('https://api.fal.ai/v1/models**', (route) =>
    route.fulfill({
      json: {
        models: [
          {
            endpoint_id: endpoint,
            metadata: {
              category: 'text-to-image',
              description: 'Test endpoint',
              license_type: 'commercial',
            },
            openapi: {
              paths: {
                ['/' + endpoint]: {
                  post: {
                    requestBody: {
                      content: {
                        'application/json': {
                          schema: {
                            required: ['prompt'],
                            properties: {
                              prompt: { type: 'string', title: 'Prompt' },
                              steps: { type: 'integer', default: 4, title: 'Steps' },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
              components: { schemas: {} },
            },
          },
        ],
      },
    }),
  )
  const calls = []
  await page.route(host + '/**', (route) => {
    if (route.request().url().endsWith('/status'))
      return route.fulfill({ json: { providers: ['fal'], models: [], memoryGB: 8 } })
    const data = route.request().postDataJSON()
    calls.push(data)
    return route.fulfill({
      json: {
        submit: { request_id: 'abc123' },
        status: { status: 'COMPLETED' },
        result: { data: { caption: 'Success' } },
      }[data.action],
    })
  })
  await page.goto('/#explore')
  await expect(page.locator('#public .modelcard')).toHaveCount(98)
  await page.locator('#search').fill(endpoint)
  await page.locator('#public a').first().click()
  await expect(page.locator('#detail h1')).toHaveText(endpoint)
  await page.locator('#detail .tabs a').nth(1).click()
  await expect(page.locator('.reference pre').first()).toContainText('fal.subscribe')
  await page.locator('#detail .tabs a').first().click()
  await page.locator('#connect').click()
  await page.locator('[data-route="advanced"]').click()
  if (!(await page.locator('#manual').evaluate((el) => el.open)))
    await page.locator('#manual summary').click()
  await page.locator('#token').fill(fakeToken)
  await page.locator('#pair button').click()
  await expect(page.locator('#hardware')).toBeVisible()
  await page.locator('#close').click()
  await page.locator('#fields textarea').fill('Lake')
  page.once('dialog', (d) => d.accept())
  await page.locator('.remoteForm .primary').click()
  await expect(page.locator('#remoteOutput')).toContainText('Success')
  expect(calls.map((r) => r.action)).toEqual(['submit', 'status', 'result'])
  expect(calls[0].input).toEqual({ prompt: 'Lake', steps: 4 })
  await page.locator('header nav > a[href="#sandbox"]').last().click()
  await page.locator('#composer button').click()
  await expect(page.locator('#comparison img')).toBeVisible()
})

for (const width of [390, 1440]) {
  test('best model is a verified download and never the first arbitrary checkpoint at ' + width, async ({page}) => {
    await page.setViewportSize({width, height: 850})
    const requests = []
    const model = { id:'z-image', name:'Z-Image Turbo', gb:12.2, license:'Apache-2.0', installed:false }
    const options = {gpu:'Apple Silicon', memoryGB:24, unified:true, diskGB:85, comfy:true,
      providers:['comfyui'], models:['sd_xl_base_1.0.safetensors'], recommendation:model,
      manualOptions:[], installing:false, progress:0}
    await page.route(host + '/**', async route => {
      if (route.request().url() === host + '/status') {
        await route.fulfill({json:options})
        if (options.installing) {
          options.installing = false
          model.installed = true
          options.models.push(model.name)
        }
        return
      }
      expect(route.request().url()).toBe(host+'/install')
      requests.push(route.request().postDataJSON())
      options.installing = true
      options.progress = 58
      await route.fulfill({status:202,json:{}})
    })
    await page.goto('/#setup')
    await page.locator('[data-route="advanced"]').click()
    await page.locator('#manual summary').click()
    await page.locator('#token').fill(fakeToken)
    await page.locator('#pair button').click()
    await expect(page.locator('#reviewModel')).toHaveText('Download Z-Image Turbo · 12.2 GB')
    await expect(page.locator('#checkpoint')).toHaveValue('')
    await page.locator('#manual summary').click()
    await expect(page.locator('#recommend input')).toHaveCount(0)
    expect(requests).toEqual([])
    await page.locator('#reviewModel').click()
    await expect(page.locator('#recommend')).toContainText('58%')
    await expect(page.locator('#tryLocal')).toBeVisible()
    await page.locator('#tryLocal').click()
    await expect(page.locator('#checkpoint')).toHaveValue('Z-Image Turbo')
    await expect(page.locator('#playground')).toBeVisible()
    expect(requests).toEqual([{id:'z-image'}])
  })
}
