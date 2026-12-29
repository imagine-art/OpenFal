import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { generators } from '../web/src/tools/generator-catalog.js'

const editors = {
  'ai-image-generator': {
    desktop: [57, 842, 558],
    phone: [33, 634, 324],
    examples: 10,
    endpoints: 2,
    faq: 14,
  },
  'minimax-h3-image': { desktop: [127, 631, 496], phone: [37, 551, 316], examples: 6, endpoints: 4, faq: 13 },
  'kling-image-4': { desktop: [127, 656, 496], phone: [37, 571, 316], examples: 8, endpoints: 2, faq: 13 },
  'mai-image-2.7': { desktop: [127, 656, 496], phone: [37, 571, 316], examples: 8, endpoints: 4, faq: 11 },
}
const screens = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]
const guideTops = {
  'minimax-h3-image': [
    [2041, 3806, 5080, 6837, 9563, 10598, 11894, 13143, 13666],
    [2079, 3544, 4488, 6843, 10290, 11777, 12580, 13580, 13939],
  ],
  'kling-image-4': [
    [2066, 5263, 6335, 10160, 11442, 12605, 13854, 14377],
    [2098, 4870, 6477, 11939, 12761, 14013, 15013, 15371],
  ],
  'mai-image-2.7': [
    [2066, 5243, 6279, 9904, 11113, 12726, 13865, 14388],
    [2098, 4805, 6292, 11362, 12165, 14374, 15257, 15616],
  ],
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('https://**', (route) => route.abort())
  await page.route('http://127.0.0.1:8789/**', (route) => route.abort())
})

for (const tool of generators.filter((item) => !item.video)) {
  const { slug } = tool
  for (const screen of screens)
    test(slug + ' · image editor and guide · ' + screen.width, async ({ page }) => {
      await page.setViewportSize(screen)
      await page.goto('/#tools/' + slug)
      const root = page.locator('[data-generator="' + slug + '"]')
      await expect(root.locator('h1')).toHaveText(tool.title)
      await page.evaluate(() => document.fonts.ready)
      const phone = screen.width === 390
      const spec = editors[slug]
      const [x, y, width] = phone ? spec.phone : spec.desktop
      const prompt = root.getByLabel('Image prompt')
      // The general image maker starts with ImagineArt, which shows a price first.
      const button = root.getByRole('button', {
        name: slug === 'ai-image-generator' ? 'Review price ↗' : 'Generate image', exact: true,
      })
      const input = await prompt.boundingBox(),
        submit = await button.boundingBox()
      expect(Math.abs(input.x - x)).toBeLessThan(3)
      expect(Math.abs(input.y - y)).toBeLessThan(12)
      expect(Math.abs(input.width - width)).toBeLessThan(3)
      expect(input.height).toBe(130)
      expect(Math.abs(submit.y - y - 434)).toBeLessThan(12)
      expect(submit.width).toBeCloseTo(input.width)
      expect(submit.height).toBe(52)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(screen.width)
      const output = await root.locator('.fg-gallery,.fg-output:not([hidden])').boundingBox()
      if (phone) expect(output.y).toBeGreaterThan(submit.y + 52)
      else expect(output.x).toBeGreaterThan(input.x + input.width)
      await expect(root.locator('.fg-ratios input')).toHaveCount(3)
      await root.locator('.fg-ratios label').nth(2).click()
      await expect(root.locator('.fg-ratios input:checked')).toHaveValue('3:4')
      await expect(root.locator('.fg-examples button')).toHaveCount(3)
      await root.locator('.fg-examples button').first().click()
      await expect(prompt).not.toHaveValue('')
      const ref = root.getByLabel('Reference image', { exact: true })
      await ref.setInputFiles('docs/real-runs/subjects/portrait.jpg')
      await expect(root.locator('.fg-doc')).toHaveAttribute(
        'href',
        '#detail/' + encodeURIComponent(tool.reference) + '/api',
      )
      await root.getByRole('button', { name: 'Remove image' }).click()
      if (slug === 'ai-image-generator') {
        await expect(root.locator('.fg-model a')).toHaveAttribute('href', '#imagineart/image')
        await root.getByLabel('Generation engine').selectOption('fal')
        await expect(root.getByRole('button', { name: 'Generate image', exact: true })).toBeVisible()
      }
      await expect(root.locator('.fg-model a')).toHaveAttribute(
        'href',
        '#detail/' + encodeURIComponent(tool.endpoint),
      )
      if (slug === 'ai-image-generator') {
        const starts = phone
          ? [1787, 4378, 5315, 11078, 12066, 13661, 14443, 15761, 16692, 17051, 20758]
          : [1538, 4645, 5521, 9890, 11219, 12303, 13512, 14715, 15950, 16473, 18893]
        const positions = await root
          .locator('.fg-guide > section')
          .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top + scrollY))
        expect(positions).toHaveLength(starts.length)
        positions.forEach((position, i) => {
          expect(Math.abs(position - starts[i]), JSON.stringify(positions)).toBeLessThan(phone ? 95 : 60)
        })
        const gallery = root.locator('.fg-gallery')
        await expect(gallery.locator('img')).toHaveCount(10)
        await gallery.getByLabel('Next idea').click()
        await expect(gallery.locator('.fg-index')).toHaveText('2 / 10')
        await gallery.getByText('Use this prompt').click()
        await expect(prompt).toHaveValue(/amber perfume/)
        await gallery.getByLabel('Previous idea').click()
        await gallery.getByLabel('Previous idea').press('ArrowLeft')
        await expect(gallery.locator('.fg-index')).toHaveText('10 / 10')
        if (!phone) {
          await gallery.getByLabel('Show Orbital crossing').click()
          await expect(gallery.locator('.fg-index')).toHaveText('6 / 10')
        }
        await expect(root.locator('.fg-table tbody tr')).toHaveCount(11)
        await expect(root.locator('.ft-related .ft-cards a')).toHaveCount(15)
      } else {
        const expected = guideTops[slug][Number(phone)]
        const actual = await root
          .locator('.fg-guide > section')
          .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top + scrollY))
        expect(actual).toHaveLength(expected.length)
        actual.forEach((y, i) => expect(Math.abs(y - expected[i]), JSON.stringify(actual)).toBeLessThan(i < 3 ? 48 : 125))
        const film = root.locator('.fg-tour video')
        await expect(film).toHaveJSProperty('muted', true)
        await root.getByLabel('Unmute example').click()
        await expect(film).toHaveJSProperty('muted', false)
        await root.getByLabel('Mute example', { exact: true }).click()
        await film.evaluate(async (el) => {
          await el.play()
          el.pause()
        })
        await expect(film).toHaveJSProperty('videoWidth', 1280)
        await expect(root.locator('.fg-launch a')).toHaveCount(3)
        await expect(root.locator('.fg-launch a').nth(1)).toHaveAttribute(
          'href',
          '#detail/' + encodeURIComponent(tool.reference),
        )
        await expect(root.locator('.fg-techniques article')).toHaveCount(slug === 'minimax-h3-image' ? 3 : 6)
        await expect(root.locator('.fg-advice article')).toHaveCount(6)
        if (slug === 'minimax-h3-image') await expect(root.locator('.fg-specs tr')).toHaveCount(11)
      }
      await expect(root.locator('.fg-ideas article')).toHaveCount(spec.examples)
      await expect(root.locator('.fg-endpoints .fg-grid a')).toHaveCount(spec.endpoints)
      await expect(root.locator('.fg-other a')).toHaveCount(16)
      await expect(root.locator('.ft-faq details')).toHaveCount(spec.faq)
      const card = root.locator('.fg-ideas article').first()
      await card.getByText('Try this idea', { exact: false }).click()
      await expect(prompt).toBeFocused()
      await expect(prompt).toHaveValue(await card.locator('p').innerText())
      const api = root.locator('.fg-api')
      await expect(api.locator('pre')).toContainText('fal.subscribe')
      await api.getByText('Python', { exact: true }).click()
      await api.getByText('From a picture', { exact: true }).click()
      await expect(api.locator('pre')).toContainText('fal_client.subscribe')
      await expect(api.locator('pre')).toContainText(tool.reference)
      await expect(api.locator('pre')).toContainText('image_urls')
      if (['kling-image-4', 'mai-image-2.7'].includes(slug))
        await expect(api.locator('pre')).toContainText('SECOND_IMAGE_URL')
      await api.getByText('From text', { exact: true }).click()
      await expect(api.locator('pre')).toContainText(tool.endpoint)
      if (slug === 'kling-image-4') await expect(api.locator('pre')).toContainText('series')
      await root.locator('.ft-faq summary').first().click()
      await expect(root.locator('.ft-faq details').first().locator('p')).toBeVisible()
      await root.locator('.ft-crumb a[href="#tools"]').click()
      await expect(page.locator('.ft-intro')).toBeVisible()
    })
}

test('ai-image-generator · private project brief and copy actions', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const sent = []
  page.on('request', (request) => {
    if (request.method() === 'POST') sent.push(request.url())
  })
  await page.goto('/#tools/ai-image-generator')
  const root = page.locator('.fg-guide')
  await root.locator('.fg-code .fg-copy').click()
  await expect(root.locator('.fg-code .fg-copy')).toHaveText('Copied')
  await root.locator('.fg-brief [name=Project]').fill('Catalog still life')
  const pending = page.waitForEvent('download')
  await root.getByText('Download brief').click()
  const download = await pending
  expect(download.suggestedFilename()).toBe('image-project.txt')
  expect(await readFile(await download.path(), 'utf8')).toContain('Catalog still life')
  expect(sent).toEqual([])
})

// Positions are measured from the public page, including the tool navigation strip.
const moviePages = {
  'flux-video': [[269, 281, 902, 364], [25, 382, 340, 501], 3, 9],
  'minimax-h3-max': [[269, 281, 902, 364], [25, 382, 340, 501], 2, 13],
  'grok-imagine-free': [[345, 281, 826, 393], [93, 346, 272, 512], 1, 10],
  'seedance-2.0-free': [[269, 348, 902, 431], [25, 394, 340, 513], 2, 8],
  'seedance-2.5-free': [[269, 348, 902, 431], [25, 370, 340, 489], 2, 8],
  'ai-video-generator': [[401, 602, 401, 596], [25, 392, 340, 436], 6, 7],
  'text-to-video': [[401, 627, 401, 621], [25, 450, 340, 494], 6, 8],
  ugc: [[337, 995, 718, 995], [33, 821, 276, 821], 0, 6],
}

const guides = {
  'flux-video': [1122, 994],
  'grok-imagine-free': [1115, 870],
  'minimax-h3-max': [1122, 994],
  'seedance-2.0-free': [1153, 906],
  'seedance-2.5-free': [1153, 882],
  ugc: [1172, 1029],
  'text-to-video': [1424, 888],
  'ai-video-generator': [1399, 830],
}
for (const [slug, spec] of Object.entries(moviePages))
  for (const screen of screens) {
    test(slug + ' · video controls and draft · ' + screen.width, async ({ page }) => {
      const phone = screen.width === 390
      const [x, y, width, submitTop] = spec[Number(phone)]
      const named = generators.find((t) => t.slug === slug)
      const failures = []
      page.on('pageerror', (error) => failures.push(error.message))
      await page.setViewportSize(screen)
      await page.goto('/#tools/' + slug)
      const root = page.locator('#free-tools')
      const prompt = root.getByLabel('Video prompt', { exact: true })
      await expect(prompt).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      const box = await prompt.boundingBox()
      const button = await root.locator(named ? '.fg-generate' : '.ft-video .ft-go').boundingBox()
      expect(Math.abs(box.x - x), 'prompt left').toBeLessThan(6)
      expect(Math.abs(box.y - y), 'prompt top').toBeLessThan(15)
      expect(Math.abs(box.width - width), 'prompt width').toBeLessThan(9)
      expect(Math.abs(button.y - submitTop), 'review button top').toBeLessThan(15)
      const guide = await root.locator('.fv-guide > section').first().boundingBox()
      expect(Math.abs(guide.y - guides[slug][Number(phone)]), 'guide top').toBeLessThan(phone ? 55 : 40)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(screen.width)
      await expect(root.locator('.fg-endpoints .fg-grid a')).toHaveCount(spec[2])
      await expect(root.locator('.ft-faq details')).toHaveCount(spec[3])
      await expect(root.locator('.ft-wan').getByText('Make video', { exact: true })).toBeVisible()
      await expect(root.locator('.ft-clip summary')).toBeVisible()
      await expect(root.locator('.ft-local-video summary')).toBeVisible()
      if (named) {
        const form = root.locator('.fg-compose')
        await form.getByText('Model options and cost estimate').click()
        await expect(form.getByLabel('Generation engine')).toBeVisible()
        await form.getByLabel('Generation engine').selectOption('wan')
        await expect(form.getByText('Estimate cost')).toBeHidden()
        await form.getByLabel('Generation engine').selectOption('fal')
        await expect(form.getByText('Estimate cost')).toBeVisible()
        if (!named.needsImage) {
          await form.locator('.fg-ratios label').nth(1).click()
          await expect(form.locator('input[name=ratio]:checked')).toHaveValue('9:16')
        }
        if (slug === 'flux-video' || slug === 'minimax-h3-max') {
          await form.locator('.fg-examples button').first().click()
          await expect(prompt).toHaveValue(/paper boat/)
          await root.getByLabel('First take').setInputFiles('docs/real-runs/story.mp4')
          await expect(root.locator('.fv-pair output').first()).toContainText('1280 × 720')
          await root.locator('.fv-elapsed input[name=first]').fill('20')
          await root.locator('.fv-elapsed input[name=second]').fill('15')
          await expect(root.locator('.fv-elapsed output')).toContainText('25.0%')
        }
        if (slug !== 'grok-imagine-free') {
          const panel = root.locator('.fg-rate')
          await panel.locator('[name=price]').fill('0.05')
          await panel.locator('[name=count]').fill('4')
          await expect(panel.locator('output')).toHaveText('$0.20')
        }
        if (!named.needsImage) await form.getByText('Optional first frame').click()
        await form.getByLabel('Reference image').setInputFiles('docs/real-runs/subjects/portrait.jpg')
        await expect(root.locator('.fg-doc')).toHaveAttribute(
          'href',
          '#detail/' + encodeURIComponent(named.reference) + '/api',
        )
        await form.getByText('Remove image', { exact: true }).click()
        await expect(root.locator('.fg-doc')).toHaveAttribute(
          'href',
          '#detail/' + encodeURIComponent(named.needsImage ? named.reference : named.endpoint) + '/api',
        )
      } else {
        const selector = root.getByLabel('Video model', { exact: true })
        await expect(selector.locator('option')).toHaveCount(slug === 'ugc' ? 3 : 7)
        await expect(selector.locator('option').first()).toHaveText('ImagineArt · Official')
        await selector.selectOption({ index: 1 })
        if (slug === 'ugc') {
          const reel = root.locator('.fm-reel')
          await expect(reel.locator('.fm-track button')).toHaveCount(10)
          const active = await reel.locator('[aria-pressed=true]').boundingBox()
          const left = await reel.getByLabel('Show Portrait setup').boundingBox()
          const right = await reel.getByLabel('Show Tiny desk companion').boundingBox()
          expect(left.x + left.width).toBeGreaterThan(0)
          expect(left.x + left.width).toBeLessThanOrEqual(active.x)
          expect(right.x).toBeGreaterThanOrEqual(active.x + active.width)
          expect(right.x).toBeLessThan(screen.width)
          await reel.getByLabel('Show Tiny desk companion').click()
          await prompt.focus()
          await prompt.press('Tab')
          await expect(prompt).toHaveValue(/toy robot/)
          await root.getByLabel('Product photo', { exact: true }).setInputFiles('docs/real-runs/subjects/portrait.jpg')
          await expect(root.locator('.fm-reference')).toContainText('portrait.jpg')
          await root.getByText('Remove photo', { exact: true }).click()
          await expect(root.locator('.fm-reference')).toContainText('Attach a photo')
        } else await expect(root.locator('.ft-related .ft-cards a')).toHaveCount(15)
      }
      if (slug !== 'ugc') {
        await expect(root.locator('.fg-film video')).toHaveJSProperty('muted', true)
        await root.locator('.fg-scenes article').first().getByText('Use prompt', { exact: false }).click()
        await expect(prompt).toHaveValue(/orange coupe/)
      }
      const source = root.locator(slug === 'ugc' ? '.fm-grid article' : '.fg-scenes article').first()
      await source.getByText('Prepare clip', { exact: true }).click()
      await expect(root.locator('.ft-clip details')).toHaveAttribute('open', '')
      await expect(prompt).toHaveValue(slug === 'ugc' ? 'A morning routine' : 'Dusk drive')
      expect(await root.locator('.ft-clip input[name=photos]').evaluate((el) => el.files[0].name)).toBe(
        slug === 'ugc' ? 'ugc.jpg' : 'after-hours.jpg',
      )
      const api = root.locator('.fg-api')
      await api.getByText('Python', { exact: true }).click()
      await expect(api.locator('pre')).toContainText('fal_client.subscribe')
      if (slug === 'ugc') {
        await expect(api.locator('pre')).toContainText('reference_image_urls')
        await api.locator('[data-mode]').nth(1).click()
        await expect(api.locator('pre')).toContainText('seedance-2.5')
      }
      const faq = root.locator('.ft-faq details').first()
      await faq.locator('summary').click()
      await expect(faq.locator('p')).toBeVisible()
      expect(failures).toEqual([])
    })
  }

test('ugc · a selected local caption clip plays, downloads and releases its URL', async ({ page }) => {
  await page.goto('/#tools/ugc')
  const root = page.locator('.fm-reel')
  await root.getByRole('button', { name: 'Preview selected caption clip' }).click()
  const player = root.getByRole('dialog')
  await expect(player).toBeVisible()
  await expect(player.locator('video')).toHaveJSProperty('videoHeight', 1280, { timeout: 25000 })
  await expect(player.locator('video')).toHaveJSProperty('videoWidth', 720)
  const pending = page.waitForEvent('download')
  await player.getByText('Download preview').click()
  const file = await pending
  expect(file.suggestedFilename()).toMatch(/^preview\.(mp4|webm)$/)
  expect((await readFile(await file.path())).byteLength).toBeGreaterThan(10000)
  await player.getByText('Close preview').click()
  await expect(player).toBeHidden()
  await expect(root.locator('.fm-player video')).not.toHaveAttribute('src', /^blob:/)
})

test('ugc · review preserves the reference in a local draft for either provider', async ({ page }) => {
  const sent = []
  page.on('request', (request) => {
    if (request.method() === 'POST') sent.push(request.url())
  })
  await page.route('https://api.fal.ai/v1/models?**', async (route) => {
    const id = new URL(route.request().url()).searchParams.get('endpoint_id')
    const key = id.startsWith('meta/') ? 'reference_image_urls' : 'image_urls'
    const schema = {
      type: 'object',
      required: ['prompt', key],
      properties: { prompt: { type: 'string' }, [key]: { type: 'array', items: { type: 'string' } } },
    }
    const openapi = {
      paths: { ['/' + id]: { post: { requestBody: { content: { 'application/json': { schema } } } } } },
    }
    await route.fulfill({ json: { models: [{ endpoint_id: id, metadata: {}, openapi }] } })
  })
  for (const [index, key] of ['reference_image_urls', 'image_urls'].entries()) {
    await page.goto('/#tools/ugc')
    await page.getByLabel('Video model', { exact: true }).selectOption({ index: index + 1 })
    await page.getByLabel('Product photo', { exact: true }).setInputFiles('docs/real-runs/subjects/portrait.jpg')
    await page.getByLabel('Video prompt', { exact: true }).fill('Turn the bottle toward the window.')
    await page.getByRole('button', { name: 'Review in Playground' }).click()
    await expect(page.locator('#fields [data-field=prompt] textarea')).toHaveValue(
      'Turn the bottle toward the window.',
    )
    const value = page.locator('#fields [data-field="' + key + '"] .attachment-value')
    await expect(value).toHaveValue(/^\["data:image\/jpeg;base64,/)
  }
  expect(sent).toEqual([])
})
