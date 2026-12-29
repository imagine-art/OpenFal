import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

test('chat media, user shots, a title and sound survive editing, reopening and a real WebM export', async ({ page }) => {
  test.setTimeout(90000)
  await page.route('https://**', route => route.abort())
  await page.goto('/#agent')
  const root = page.locator('.oc-agent')
  await root.getByLabel('Picture prompt').fill('A sunset over a forest')
  await root.getByText('Plan image ↑').click()
  await root.getByText('Approve & run').click()
  await expect(root.locator('.ag-media img')).toHaveCount(1)
  const open = root.getByText('Edit video sequence', { exact: true })
  await open.click()
  const dialog = page.getByRole('dialog', { name: 'Video timeline' })
  const status = dialog.locator('footer').getByRole('status')
  const film = dialog.frameLocator('iframe')
  const media = film.locator('omni-media .box')
  const clips = film.locator('omni-timeline .effect')
  const time = film.locator('#time')
  // Each clip as [start, length] in seconds. One second is 125 pixels wide.
  const cut = () => film.locator('omni-timeline').evaluate(el => {
    const find = (node, selector) => [...node.querySelectorAll('*')].flatMap(child => [
      ...(child.matches(selector) ? [child] : []), ...(child.shadowRoot ? find(child.shadowRoot, selector) : []),
    ])
    const root = el.shadowRoot
    const left = find(root, '.timeline-relative')[0].getBoundingClientRect().left
    return find(root, '.effect').map(clip => {
      const box = clip.getBoundingClientRect()
      return [box.left - left, box.width].map(value => Math.round(value / 12.5) / 10)
    })
  })
  async function drag(target, seconds) {
    const box = await target.boundingBox()
    const x = box.x + box.width / 2, y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + seconds * 125, y, { steps: 8 })
    await page.mouse.up()
  }
  async function trim(index, side, seconds) {
    await clips.nth(index).click({ position: { x: 30, y: 15 } })
    await expect(clips.nth(index)).toHaveAttribute('data-selected', '')
    await drag(film.locator('omni-timeline .trim-handle-' + side).nth(index), seconds)
  }

  await film.getByText('Add from chat').click()
  await expect(media).toHaveCount(1)
  await expect(media).toContainText('A sunset over a forest')
  await film.locator('#import').setInputFiles(['web/public/studio-art/amber-dunes.jpg', 'web/public/examples/openfal-voice.wav'])
  await expect(media).toHaveCount(3)
  for (let i = 0; i < 3; i++) {
    await media.nth(i).getByTitle('Add to timeline').click()
    await expect(clips).toHaveCount(i + 1)
  }
  await expect.poll(cut).toEqual([[0, 1], [0, 1], [0, 4.6]])
  await drag(clips.nth(1), 1)
  await expect.poll(cut).toEqual([[0, 1], [1, 1], [0, 4.6]])
  await film.getByTitle('Undo').click()
  await expect.poll(cut).toEqual([[0, 1], [0, 1], [0, 4.6]])
  await film.getByTitle('Redo').click()
  await expect.poll(cut).toEqual([[0, 1], [1, 1], [0, 4.6]])
  await trim(2, 'right', -3)
  await expect.poll(cut).toEqual([[0, 1], [1, 1], [0, 1.6]])
  await drag(clips.nth(2), 0.4)
  await expect.poll(cut).toEqual([[0, 1], [1, 1], [0.4, 1.6]])
  await film.getByTitle('Add a title').click()
  await expect(clips).toHaveCount(4)
  await trim(3, 'right', -4)
  await expect.poll(cut).toEqual([[0, 1], [1, 1], [0.4, 1.6], [0, 1]])
  await film.locator('.text-selector textarea').fill('Dunes')
  await film.getByLabel('Frame').selectOption('Square')
  await dialog.getByLabel('Video format').selectOption('webm')
  const edited = await cut()

  await dialog.getByLabel('Project name').fill('Desert short')
  await dialog.getByText('Save project').click()
  await expect(status).toContainText('Saved on this device')
  await dialog.getByText('Close', { exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await page.reload()
  await open.click()
  await expect(dialog.getByLabel('Saved projects').locator('option')).toHaveCount(2)
  await dialog.getByLabel('Saved projects').selectOption({ index: 1 })
  await dialog.getByText('Reopen').click()
  await expect(status).toContainText('Opened “Desert short”')
  await expect(media).toHaveCount(3)
  await expect.poll(cut).toEqual(edited)
  await expect(film.getByLabel('Frame')).toHaveValue('Square')
  await expect(dialog.getByLabel('Video format')).toHaveValue('webm')
  // The title is still selected, with its text open for editing.
  await expect(film.locator('.text-selector textarea')).toHaveValue('Dunes')

  async function exported() {
    await dialog.getByText('Export video').click()
    const link = dialog.getByRole('link', { name: 'Download WEBM' })
    await expect(link).toBeVisible({ timeout: 45000 })
    const download = page.waitForEvent('download')
    await link.click()
    const file = await download
    expect(file.suggestedFilename()).toBe('openfal-film.webm')
    const facts = await link.evaluate(async a => {
      const video = document.createElement('video')
      video.src = a.href
      await new Promise((resolve, reject) => { video.onloadeddata = resolve; video.onerror = reject })
      const audio = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await (await fetch(a.href)).arrayBuffer())
      const samples = audio.getChannelData(0)
      return { width: video.videoWidth, height: video.videoHeight, duration: video.duration,
        loud: samples.some(value => Math.abs(value) > 0.01) }
    })
    return { ...facts, bytes: await readFile(await file.path()) }
  }
  const first = await exported()
  expect([first.width, first.height]).toEqual([960, 960])
  expect(first.duration).toBeCloseTo(2, 1)
  expect(first.loud).toBe(true)

  await film.locator('#import').setInputFiles({ name: 'sequence.webm', mimeType: 'video/webm', buffer: first.bytes })
  await expect(media).toHaveCount(4)
  await media.nth(3).getByTitle('Add to timeline').click()
  await expect.poll(async () => (await cut())[4]).toEqual([1, 2])
  await trim(4, 'right', -0.4)
  await expect.poll(async () => (await cut())[4]).toEqual([1, 1.6])
  await expect(dialog.getByRole('link', { name: 'Download WEBM' })).toBeHidden()
  const second = await exported()
  expect([second.width, second.height]).toEqual([960, 960])
  expect(second.duration).toBeCloseTo(2.6, 1)
})
