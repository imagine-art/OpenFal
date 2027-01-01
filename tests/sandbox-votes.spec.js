import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

async function compareLooks(page) {
  const root = page.locator('#sandbox')
  await root.getByLabel('Task').selectOption({ label: 'Color and crop' })
  await root.getByLabel('Input images').setInputFiles('web/public/portrait.jpg')
  await expect(root.getByAltText('Input 1')).toBeVisible()
  await root.getByLabel('Comparison caption').fill('Portrait study')
  await root.locator('#composer summary').click()
  const looks = root.locator('#compareModels input')
  for (let i = 0; i < 3; i++) await looks.nth(i).check()
  await root.locator('#composer summary').click()
  await root.getByText('Apply edits').click()
  await expect(root.getByRole('status')).toContainText('3 of 3 completed')
}

for (const width of [390, 1280]) {
  test('vote on real pictures without names, then rank, export and delete the votes at ' + width, async ({ page }) => {
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.setViewportSize({ width, height: 800 })
    await page.route('https://**', (route) => route.abort())
    await page.goto('/#sandbox')
    const root = page.locator('#sandbox')
    const dialog = root.getByRole('dialog')
    await expect(root.getByText('Vote blind')).toHaveCount(0)
    await compareLooks(page)
    const labels = await root.locator('.sb-tile img').evaluateAll((images) => images.map((image) => image.alt))
    const [winner] = labels
    const favorite = await root.locator('.sb-tile img').first().getAttribute('src')

    // Voting stays available when metadata is hidden.
    await root.locator('#meta').uncheck()
    await root.getByRole('button', { name: 'Vote blind' }).click()
    for (let pair = 1; pair <= 3; pair++) {
      await expect(dialog.getByRole('status')).toContainText(`Pair ${pair} of 3`)
      const contents = await dialog.innerHTML()
      for (const name of labels) expect(contents.replaceAll(/src="[^"]*"/g, '')).not.toContain(name)
      const left = await dialog.getByAltText('Left').getAttribute('src')
      const right = await dialog.getByAltText('Right').getAttribute('src')
      const key = left === favorite ? 'ArrowLeft' : right === favorite ? 'ArrowRight' : 't'
      if (pair === 1) {
        // Going back takes the vote away, so the pair counts once.
        await page.keyboard.press(key)
        await dialog.getByRole('button', { name: 'Back' }).click()
        await expect(dialog.getByRole('status')).toContainText('Pair 1 of 3')
      }
      expect(await dialog.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(0)
      await page.keyboard.press(key)
    }
    await expect(dialog.getByRole('status')).toContainText('3 votes on 3 pairs')
    for (const loser of labels.slice(1)) await expect(dialog.getByText(`${winner} beat ${loser}`)).toBeVisible()
    await dialog.getByText('See your model ranking').click()

    const rows = dialog.locator('tbody tr')
    await expect(rows).toHaveCount(3)
    await expect(rows.first()).toContainText(winner)
    await expect(rows.first().locator('td')).toHaveText([/^[5-9]\d%$/, '2', '0', '0'])
    await dialog.getByRole('button', { name: 'Close' }).click()

    // Votes outlive their comparison.
    await root.locator('#meta').check()
    await root.getByText('Remove', { exact: true }).click()
    await expect(root.locator('.sb-round')).toContainText('Browser examples')
    await page.reload()
    await root.getByRole('button', { name: 'Model ranking' }).click()
    await expect(rows.first()).toContainText(winner)
    const pending = page.waitForEvent('download')
    await dialog.getByText('Export JSON').click()
    const saved = JSON.parse(await readFile(await (await pending).path()))
    expect(saved.task).toBe('image-to-crop')
    expect(saved.ranking[0]).toMatchObject({ label: winner, wins: 2, losses: 0, early: true })
    expect(saved.votes).toHaveLength(3)
    await dialog.getByText('Delete votes').click()
    await dialog.getByText('Keep votes').click()
    await expect(rows).toHaveCount(3)
    await dialog.getByText('Delete votes').click()
    await dialog.getByText('Delete all votes').click()
    await expect(dialog).toContainText('No votes yet')
    expect(errors).toEqual([])
  })
}

test('voting again replaces earlier votes, and Escape keeps the votes cast so far', async ({ page }) => {
  await page.route('https://**', (route) => route.abort())
  await page.goto('/#sandbox')
  const root = page.locator('#sandbox')
  const dialog = root.getByRole('dialog')
  await compareLooks(page)
  await root.getByRole('button', { name: 'Vote blind' }).click()
  await expect(dialog.getByRole('status')).toContainText('Pair 1 of 3')
  for (let i = 0; i < 3; i++) await page.keyboard.press('t')
  await expect(dialog.getByRole('status')).toContainText('3 votes on 3 pairs')
  await page.keyboard.press('Escape')
  await root.getByRole('button', { name: 'Vote again' }).click()
  await expect(dialog).toContainText('replace your earlier votes')
  await dialog.getByRole('button', { name: 'Tie' }).click()
  await page.keyboard.press('Escape')
  await expect(dialog.getByRole('status')).toContainText('1 vote on 3 pairs')
  await dialog.getByText('See your model ranking').click()
  await expect(dialog.getByRole('status')).toContainText('1 vote.')
  await dialog.getByRole('button', { name: 'Close' }).click()
  // Leaving without a vote changes nothing.
  await root.getByRole('button', { name: 'Vote again' }).click()
  await expect(dialog.getByRole('status')).toContainText('Pair 1 of 3')
  for (let i = 0; i < 3; i++) await page.keyboard.press('s')
  await expect(dialog).toHaveCount(0)
  await root.getByRole('button', { name: 'Model ranking' }).click()
  await expect(dialog.getByRole('status')).toContainText('1 vote.')
})
