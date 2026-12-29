import { createNoise2D } from 'simplex-noise'

// Seed both the simplex permutation and fine print texture for repeatable exports.
function randomFor(text) {
  let state = 0x811c9dc5
  for (const ch of text) state = Math.imul(state ^ ch.codePointAt(0), 16777619)
  return () => ((state = Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296
}
const palettes = {
  sunset: [
    '#e5746d',
    '#ffc46d',
    '#ffe7aa',
    '#fff0b7',
    '#f19e67',
    '#d66b50',
    '#a44444',
    '#683040',
    '#312637',
    '#121e2c',
  ],
  forest: [
    '#5da9ab',
    '#c9ddb2',
    '#ffeab4',
    '#fff0b2',
    '#9fbe94',
    '#75a683',
    '#418477',
    '#215d58',
    '#114042',
    '#0b2a32',
  ],
  night: [
    '#11123e',
    '#514f9f',
    '#f490aa',
    '#ffe6ed',
    '#a079a2',
    '#785289',
    '#504377',
    '#34376c',
    '#172753',
    '#0b1133',
  ],
  ocean: [
    '#398ebd',
    '#9ed6cf',
    '#fae7bc',
    '#ffebbb',
    '#91bcca',
    '#659ab7',
    '#407ca0',
    '#275677',
    '#183652',
    '#10213a',
  ],
}
const browserCanvas = () => document.createElement('canvas')

function encodePostcard(canvas) {
  const image = canvas.toDataURL('image/png')
  if (!image.startsWith('data:image/png;base64,'))
    throw Error('Could not save this picture. Close other tabs and try again.')
  return image
}

// A photo slider can reuse the unmodified drawing. The full export and the
// preview still go through the same compositing and PNG encoder below.
export function drawLandscape({ prompt, seed, width, height }, createSurface = browserCanvas) {
  const rand = randomFor(prompt + seed)
  const noise = createNoise2D(rand)
  const mood = Object.keys(palettes).find((name) => prompt.toLowerCase().includes(name)) || 'sunset'
  const colors = palettes[mood]
  const canvas = createSurface(width, height)
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.scale(width / 900, height / 600)
  const sky = ctx.createLinearGradient(0, 0, 0, 420)
  sky.addColorStop(0, colors[0])
  sky.addColorStop(0.65, colors[1])
  sky.addColorStop(1, colors[2])
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, 900, 600)
  const sun = 420 + rand() * 190
  const circle = (x, y, r) => {
    ctx.beginPath()
    ctx.ellipse(x, y, ((r * height) / width) * 1.5, r, 0, 0, 2 * Math.PI)
    ctx.fill()
  }
  ctx.fillStyle = colors[3]
  circle(sun, 188, 95)
  if (mood === 'night') for (let i = 0; i < 220; i++) circle(rand() * 900, rand() * 240, rand() * 1.3)
  for (let i = 0; i < 55; i++) {
    ctx.fillStyle = colors[3] + '50'
    ctx.fillRect(rand() * 1000 - 120, 86 + rand() * 166, rand() * 180, 1 + rand() * 2)
  }
  for (let layer = 0; layer < 6; layer++) {
    const base = 241 + layer * 55
    const valley = sun + (rand() - 0.5) * 180
    const offset = rand() * 100
    const ridge = (x) =>
      base +
      noise(x / 155, offset) * 35 +
      noise(x / 53, offset) * 11 +
      noise(x / 11, offset) * 4 +
      noise(x / 3, offset) * 1.2 -
      Math.abs(x - valley) * (0.15 + randSlope)
    const randSlope = (layer > 2 ? 0.12 : 0) + rand() * 0.12
    ctx.fillStyle = colors[layer + 4]
    ctx.beginPath()
    ctx.moveTo(0, 600)
    for (let x = 0; x <= 900; x++) ctx.lineTo(x, ridge(x))
    ctx.lineTo(900, 600)
    ctx.fill()
    if (layer > 1) {
      for (let i = 0; i < 600; i++) {
        const x = rand() * 900,
          y = ridge(x) + 3,
          size = (layer - 1) ** 2 * rand() * 1.55
        ctx.beginPath()
        ctx.moveTo(x - size * 0.18, y)
        ctx.lineTo(x, y - size)
        ctx.lineTo(x + size * 0.18, y)
        ctx.fill()
      }
    }
  }
  // Mirror the shore into a rippling lake, then print highlights on the water.
  const shore = Math.round(height * 0.74)
  const reflection = ctx.getImageData(0, 0, width, shore)
  for (let y = 0; y < height - shore; y++) {
    const dx = Math.round((rand() - 0.5) * y * 0.4)
    const row = Math.round(shore - 1 - y * 0.91)
    ctx.putImageData(reflection, dx, shore + y - row, 0, row, width, 1)
  }
  for (let i = 0; i < 760; i++) {
    const y = 445 + rand() * 155,
      x = rand() * 900
    ctx.fillStyle = colors[3] + (Math.abs(x - sun) < 45 ? '88' : '28')
    ctx.fillRect(x, y, rand() * 42, rand() * 1.8)
  }
  for (let i = 0; i < 9; i++) {
    const x = 235 + rand() * 140,
      y = 102 + rand() * 60,
      s = rand() * 7 + 3
    ctx.strokeStyle = colors[9]
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(x - s, y - s * 0.3)
    ctx.quadraticCurveTo(x - s * 0.4, y - s * 0.3, x, y + s * 0.3)
    ctx.quadraticCurveTo(x + s * 0.4, y - s * 0.3, x + s, y - s * 0.4)
    ctx.stroke()
  }
  const print = ctx.getImageData(0, 0, width, height)
  for (let i = 0; i < print.data.length; i += 4) {
    const grain = (rand() - 0.5) * 26
    for (let j = 0; j < 3; j++) print.data[i + j] += grain
  }
  ctx.putImageData(print, 0, 0)
  ctx.resetTransform()
  return canvas
}

export function landscape(body, createSurface = browserCanvas, drawing) {
  const { width, height, layer, opacity = 40 } = body
  const base = drawing && drawing.width === width && drawing.height === height ? drawing : drawLandscape(body, createSurface)
  if (!layer || opacity === 0) return encodePostcard(base)
  const photoWidth = layer.naturalWidth || layer.width
  const photoHeight = layer.naturalHeight || layer.height
  if (!photoWidth || !photoHeight)
    throw Error('Could not open this photo. Choose another image or remove it and try again.')
  if (!Number.isFinite(opacity) || opacity < 0 || opacity > 100)
    throw Error('Set the photo strength from 0 to 100 percent.')
  const canvas = createSurface(width, height)
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(base, 0, 0)
  const scale = Math.max(width / photoWidth, height / photoHeight)
  const w = photoWidth * scale
  const h = photoHeight * scale
  ctx.globalAlpha = opacity / 100
  ctx.drawImage(layer, (width - w) / 2, (height - h) / 2, w, h)
  return encodePostcard(canvas)
}
