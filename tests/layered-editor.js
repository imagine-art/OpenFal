import { expect } from '@playwright/test'

// Image tools (#editor) keeps files and saving on the page. The drawing tools,
// menus and layers run in a frame of their own.
export function layeredEditor(page) {
  const root = page.locator('.oe-editor')
  const box = page.locator('iframe[title="Layered image editor"]')
  const frame = box.contentFrame()
  const size = frame.locator('#status_size')
  const ready = () => expect(root.getByRole('button', { name: 'Save a copy' })).toBeEnabled({ timeout: 15000 })
  async function dialog(menu, item) {
    await frame.getByRole('menuitem', { name: menu, exact: true }).click()
    await frame.getByRole('menuitem', { name: item }).click()
    await expect(frame.locator('.popup')).toBeVisible()
    // On a phone the page scrolls to the whole dialog, which is fixed inside the frame.
    await box.evaluate((el) => el.scrollIntoView({ block: 'end' }))
  }
  async function submit() {
    await frame.locator('.popup').getByRole('button', { name: 'Ok', exact: true }).click()
    await expect(frame.locator('.popup')).toHaveCount(0)
  }
  return {
    root,
    frame,
    size,
    ready,
    async open(input) {
      await ready()
      await root.getByLabel('Upload a picture').setInputFiles(input)
      await expect(page).toHaveURL(/#editor\/.+/)
      await ready()
    },
    // Scale the whole picture and keep its shape.
    async resize(width) {
      await dialog('Image', /^Resize/)
      await frame.locator('#pop_data_width').fill(String(width))
      await submit()
      await expect(size).toHaveText(new RegExp('^' + width + ' × '))
    },
    // Trim the canvas without scaling the layers.
    async crop(width, height) {
      await dialog('Image', /^Canvas Size/)
      await frame.locator('#pop_data_in_proportion').uncheck()
      await frame.locator('#pop_data_w').fill(String(width))
      await frame.locator('#pop_data_h').fill(String(height))
      await submit()
      await expect(size).toHaveText(width + ' × ' + height + ' px')
    },
    async layers() {
      return frame.locator('#layers_base .layers_list .layer_name').allInnerTexts()
    },
    async saveCopy() {
      await root.getByRole('button', { name: 'Save a copy' }).click()
      await expect(page.locator('.oc-message')).toContainText('Saved in Assets')
    },
  }
}

// Compare two pictures as decoded pixels. Returns the largest and the average
// channel difference, or the two sizes when they do not match.
export const difference = (page, one, two) => page.evaluate(async (sources) => {
  const [a, b] = await Promise.all(sources.map(async (src) => {
    const image = new Image()
    image.src = src
    await image.decode()
    const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height })
    const ctx = canvas.getContext('2d')
    ctx.drawImage(image, 0, 0)
    return ctx.getImageData(0, 0, image.width, image.height)
  }))
  if (a.width !== b.width || a.height !== b.height)
    return { sizes: a.width + ' × ' + a.height + ' and ' + b.width + ' × ' + b.height }
  let most = 0, sum = 0
  for (let i = 0; i < a.data.length; i++) {
    const change = Math.abs(a.data[i] - b.data[i])
    most = Math.max(most, change)
    sum += change
  }
  return { most, average: sum / a.data.length }
}, [one, two])
