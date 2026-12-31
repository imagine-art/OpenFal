// 224px inputs, 3x luminance output. Context around each tile keeps the convolution
// from introducing seams at tile edges. The browser supplies interpolated chroma and alpha.
const side = 224,
  pad = 8,
  step = side - pad * 2,
  factor = 3
let startup
async function initialize() {
  const [ort, binary, loader] = await Promise.all([
    import('onnxruntime-web/wasm'),
    import('onnxruntime-web/ort-wasm-simd-threaded.wasm?url'),
    import('onnxruntime-web/ort-wasm-simd-threaded.mjs?url'),
  ])
  ort.env.logLevel = 'error'
  ort.env.wasm.numThreads = 1
  ort.env.wasm.wasmPaths = {
    wasm: new URL(binary.default, location.href).href,
    mjs: new URL(loader.default, location.href).href,
  }
  const model = await ort.InferenceSession.create(
    new URL('./models/super-resolution-10.onnx', location.href).href,
    // This older export lists its weights as inputs. Report errors, not that notice.
    { executionProviders: ['wasm'], logSeverityLevel: 3 },
  )
  return { model, Tensor: ort.Tensor }
}
function plane(w, h) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return canvas.getContext('2d', { willReadFrequently: true })
}
const luma = (c, i) => 0.299 * c[i] + 0.587 * c[i + 1] + 0.114 * c[i + 2]
// Transparent pixels are stored as black. Continue the visible brightness into them,
// otherwise the model draws a jagged outline into the rim of a cutout. Only nearby
// pixels affect the rim, so fill the same margin that surrounds each tile.
export function brightness(pixels, w, h) {
  const values = new Float32Array(w * h)
  const known = new Uint8Array(w * h)
  let hidden = []
  for (let i = 0; i < values.length; i++) {
    // Colors of nearly transparent pixels are rounded too coarsely to use.
    known[i] = pixels[i * 4 + 3] >= 32 ? 1 : 0
    if (known[i]) values[i] = luma(pixels, i * 4) / 255
    else hidden.push(i)
  }
  if (hidden.length === values.length) return values
  for (let pass = 0; pass < pad && hidden.length; pass++) {
    const filled = []
    const rest = []
    for (const i of hidden) {
      const x = i % w,
        y = (i - x) / w
      let total = 0,
        n = 0
      for (let row = Math.max(0, y - 1); row <= Math.min(h - 1, y + 1); row++)
        for (let col = Math.max(0, x - 1); col <= Math.min(w - 1, x + 1); col++)
          if (known[row * w + col]) {
            total += values[row * w + col]
            n++
          }
      if (n) {
        values[i] = total / n
        filled.push(i)
      } else rest.push(i)
    }
    for (const i of filled) known[i] = 1
    hidden = rest
  }
  return values
}
export async function enhance(source, { progress = () => {}, cancelled = () => false } = {}) {
  const w = source.naturalWidth,
    h = source.naturalHeight
  if (!w || !h || w * h * 9 > 20000000 || Math.max(w, h) * 3 > 8192)
    throw Error('For AI 3×, use a source under 2.2 MP and 2730 pixels per side.')
  const { model, Tensor } = await (startup ??= initialize().catch((e) => {
    startup = undefined
    throw e
  }))
  const base = plane(w, h),
    dest = plane(w * 3, h * 3)
  base.drawImage(source, 0, 0)
  const light = brightness(base.getImageData(0, 0, w, h).data, w, h)
  dest.imageSmoothingQuality = 'high'
  dest.drawImage(source, 0, 0, w * 3, h * 3)
  const count = Math.ceil(w / step) * Math.ceil(h / step)
  let n = 0
  for (let y = 0; y < h; y += step)
    for (let x = 0; x < w; x += step) {
      if (cancelled()) throw Error('Processing stopped.')
      const planeY = new Float32Array(side * side)
      for (let row = 0; row < side; row++) {
        const start = Math.max(0, Math.min(h - 1, row + y - pad)) * w
        for (let col = 0; col < side; col++) {
          planeY[row * side + col] = light[start + Math.max(0, Math.min(w - 1, col + x - pad))]
        }
      }
      const result = await model.run({
        [model.inputNames[0]]: new Tensor('float32', planeY, [1, 1, side, side]),
      })
      const output = result[model.outputNames[0]]
      if (output.data.length !== side * side * 9) throw Error('Unexpected resolution from the model.')
      const cw = Math.min(step, w - x) * factor,
        ch = Math.min(step, h - y) * factor
      const tile = dest.getImageData(x * 3, y * 3, cw, ch),
        rgb = tile.data
      for (let row = 0; row < ch; row++)
        for (let col = 0; col < cw; col++) {
          const i = (row * cw + col) * 4
          const diff = output.data[(row + pad * 3) * side * 3 + col + pad * 3] * 255 - luma(rgb, i)
          rgb[i] += diff
          rgb[i + 1] += diff
          rgb[i + 2] += diff
        }
      output.dispose()
      dest.putImageData(tile, x * 3, y * 3)
      progress(++n, count)
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
  return dest.canvas.toDataURL('image/png')
}
export default { contract: 1, version: '1.0.0', enhance }
