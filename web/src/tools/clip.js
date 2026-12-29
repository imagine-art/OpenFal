import { linesFor } from './caption-lines.js'
export const dimensions = { '16:9': [1280, 720], '9:16': [720, 1280], '1:1': [960, 960] }
export function draw(ctx, caption, image, t, theme) {
  const { width: w, height: h } = ctx.canvas
  const color = theme === 'Blue' ? '#134fff' : theme === 'Lime' ? '#cdf567' : '#131313'
  const ink = theme === 'Lime' && !image ? '#121311' : '#ffffff'
  ctx.save()
  ctx.fillStyle = color
  ctx.fillRect(0, 0, w, h)
  if (image) {
    const scale = Math.max(w / image.width, h / image.height) * (1 + t * 0.07)
    const [iw, ih] = [image.width * scale, image.height * scale]
    ctx.drawImage(image, (w - iw) / 2, (h - ih) / 2, iw, ih)
    const shade = ctx.createLinearGradient(0, h * 0.1, 0, h)
    shade.addColorStop(0, 'rgba(0,0,0,0)')
    shade.addColorStop(1, 'rgba(0,0,0,.84)')
    ctx.fillStyle = shade
    ctx.fillRect(0, 0, w, h)
  } else {
    ctx.fillStyle = theme === 'Lime' ? '#14291819' : '#ffffff1c'
    ctx.translate(w * 0.78, h * 0.24)
    ctx.rotate((t - 0.5) * 0.45)
    const v = Math.min(w, h) * 0.08
    for (let i = -3; i <= 3; i++)
      for (let j = -3; j <= 3; j++) {
        ctx.beginPath()
        ctx.arc(v * i, v * j, v * (0.22 + 0.09 * Math.cos(t * 3 + i + j)), 0, Math.PI * 2)
        ctx.fill()
      }
    ctx.restore()
    ctx.save()
  }
  ctx.fillStyle = ink
  ctx.globalAlpha = Math.max(0.12, Math.min(t * 10, (1 - t) * 10, 1))
  let size = Math.round(Math.min(w * 0.074, h * 0.113)),
    lines
  do {
    ctx.font = '650 ' + size + 'px "Inter Variable", sans-serif'
    lines = linesFor(caption, ctx, w * 0.84)
    if (lines.length * size * 1.13 <= h * 0.6) break
    size -= 2
  } while (size > 18)
  const baseline = h * 0.84 + Math.max(0, 1 - t * 7) * h * 0.04
  lines.forEach((line, i) =>
    ctx.fillText(line, w * 0.08, baseline - (lines.length - 1 - i) * size * 1.13, w * 0.84),
  )
  ctx.restore()
}
export function sceneLines(script) {
  const scenes = script
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
  if (!scenes.length || scenes.length > 12 || scenes.some((s) => s.length > 160))
    throw Error('Write one to twelve lines, up to 160 characters each.')
  return scenes
}

export async function openPhoto(file) {
  if (!file) return null
  if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 8388608)
    throw Error('Use a JPEG, PNG or WebP photo up to 8 MiB.')
  const image = await createImageBitmap(file).catch(() => {
    throw Error('This picture could not be opened. Choose another photo.')
  })
  if (image.width * image.height > 24e6) {
    image.close()
    throw Error('Choose images no larger than 24 megapixels.')
  }
  return image
}

export async function encode({ script, files, voice, seconds, ratio, theme, format, signal, onFrame }) {
  const scenes = sceneLines(script)
  if (
    files.length > scenes.length ||
    files.some((f) => !/^image\/(png|jpeg|webp)$/.test(f.type) || f.size > 8388608)
  )
    throw Error('Use at most one JPEG, PNG or WebP per line, up to 8 MiB each.')
  const [{ encodeFrames }, { narration }] = await Promise.all([
    import('./media-export.js'),
    import('./narration.js'),
  ])
  const [width, height] = dimensions[ratio]
  const canvas = Object.assign(document.createElement('canvas'), { width, height })
  const ctx = canvas.getContext('2d', { alpha: false })
  const audio = await narration(voice, signal)
  const total = Math.max(scenes.length * seconds, audio?.duration || 0)
  const perScene = total / scenes.length
  await document.fonts.ready
  let image,
    current = -1
  try {
    return await encodeFrames({
      canvas,
      audio,
      signal,
      format,
      progress: onFrame,
      total,
      async draw(time) {
        const index = Math.min(scenes.length - 1, Math.floor(time / perScene))
        if (index !== current) {
          current = index
          image?.close()
          image = files.length ? await openPhoto(files[index % files.length]) : null
        }
        draw(ctx, scenes[index], image, (time - index * perScene) / perScene, theme)
      },
    })
  } finally {
    image?.close()
  }
}
