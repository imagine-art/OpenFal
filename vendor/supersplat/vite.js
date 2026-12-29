import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { normalizePath } from 'vite'
import { page, version } from './entry.js'
import { patch } from './openfal.patch.js'

const root = dirname(fileURLToPath(import.meta.url))
const src = normalizePath(join(root, 'src')) + '/'
const entry = join(root, 'frame.js')
const packages = join(root, '../../node_modules')

// A separate realm owns PlayCanvas, its global shortcuts and all GPU resources.
// Use the same relative paths on Pages and in the dev server.
const html = (script) => `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' blob: 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' data:; connect-src 'self' blob: data:; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>OpenFal · 3D scene editor</title>
</head><body><script type="module" src="${script}"></script></body></html>`

// Their notices ship in splat/LICENSE.txt, next to the editor that uses them.
export const bundledPackages = [
  'playcanvas', '@playcanvas/observer', '@playcanvas/pcui', '@playcanvas/splat-transform', '@adobe/spz',
  '@fontsource-variable/inter', 'i18next', 'i18next-http-backend', 'i18next-browser-languagedetector',
  '@babel/runtime', 'mediabunny',
]

// Collect the exact notices installed with the locked browser dependencies.
// Keep the source location alongside the unmodified MPL dependency.
function licenses() {
  const notices = [
    'SuperSplat ' + version + '\n' + readFileSync(join(root, 'LICENSE'), 'utf8'),
    ...['libwebp', 'emscripten', 'zstd', 'zlib'].map((name) =>
      name + '\n' + readFileSync(join(root, 'LICENSE.' + name), 'utf8')),
  ]
  for (const name of bundledPackages) {
    const folder = join(packages, name)
    const { version } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'))
    const files = readdirSync(folder).filter((file) => /^(licen[cs]e|copying|notice)(\..+)?$/i.test(file))
    if (!files.length) throw Error('Missing license notice for ' + name)
    const source = name === 'mediabunny' ? '\nUnmodified source at https://github.com/Vanilagy/mediabunny/tree/v' + version : ''
    notices.push([name + ' ' + version + source, ...files.map((file) => readFileSync(join(folder, file), 'utf8'))].join('\n'))
  }
  return notices.join('\n\n')
}

const assets = () => {
  const locales = join(root, 'static/locales')
  const files = new Map([
    ['splat/LICENSE.txt', { type: 'text/plain' }],
    ['splat/static/lib/webp/webp.wasm', {
      path: join(packages, '@playcanvas/splat-transform/lib/webp.wasm'),
      type: 'application/wasm',
    }],
  ])
  for (const name of readdirSync(locales).filter((name) => name.endsWith('.json'))) {
    files.set('splat/static/locales/' + name, { path: join(locales, name), type: 'application/json' })
  }
  return files
}

function contents({ path, type }) {
  if (type === 'text/plain') return licenses()
  if (type !== 'application/json') return readFileSync(path)
  const strings = JSON.parse(readFileSync(path, 'utf8'))
  for (const key of Object.keys(strings)) {
    if (/^(?:popup\.(?:publish|about|lod-upload)|menu\.file\.publish|menu\.help\.(?!shortcuts))/.test(key))
      delete strings[key]
    else strings[key] = strings[key].replaceAll('SuperSplat', 'OpenFal')
  }
  return JSON.stringify(strings)
}

// Vite reads one file at a time, so it cannot tell that a name in an import or
// export list is only a type. The upstream build uses the full compiler for that.
const typeOnly = (() => {
  const code = readdirSync(root + '/src', { recursive: true }).filter((file) => file.endsWith('.ts'))
    .map((file) => readFileSync(join(root, 'src', file), 'utf8')).join('\n')
  const names = (pattern) => new Set([...code.matchAll(pattern)].map((match) => match[1]))
  const values = names(/^\s*(?:export )?(?:default )?(?:abstract )?(?:async )?(?:class|const|let|function|enum)\s+(\w+)/gm)
  return new Set([...names(/^\s*(?:export )?(?:type|interface)\s+(\w+)/gm)].filter((name) => !values.has(name)))
})()
// Only the editor's own files: a package may export a class under the same name.
const markTypes = (code) => code.replace(/^((?:import|export)\s*\{)([^}]*)\}(?!\s*from\s*['"][^.])/gm, (all, start, list) =>
  start + list.replace(/(^|,)(\s*)(?!type\s)(\w+)/g, (item, comma, space, name) =>
    typeOnly.has(name) ? comma + space + 'type ' + name : item) + '}')

let entryRef
export const splatPlugins = [{
  name: 'openfal-splat-editor',
  enforce: 'pre',
  config() {
    return {
      css: { preprocessorOptions: { scss: { loadPaths: [join(packages, '@playcanvas/pcui/dist')] } } },
      optimizeDeps: { include: ['playcanvas', '@playcanvas/pcui', '@playcanvas/splat-transform',
        '@playcanvas/splat-transform/viewer-settings', 'mediabunny', 'i18next',
        'i18next-http-backend', 'i18next-browser-languagedetector'] },
    }
  },
  load(id) {
    if (!id.startsWith(src) || id.includes('?')) return
    // PCUI expects URI-encoded SVG markup, including for larger icons.
    if (id.endsWith('.svg')) {
      const icon = encodeURIComponent(readFileSync(id, 'utf8'))
      return 'export default ' + JSON.stringify('data:image/svg+xml,' + icon)
    }
    if (!id.endsWith('.ts')) return
    const read = () => readFileSync(id, 'utf8')
    return markTypes(patch(id.slice(src.length), read) ?? read())
  },
  configureServer(server) {
    const files = assets()
    server.middlewares.use((req, res, next) => {
      const path = req.url?.split('?')[0].slice(1)
      if (path === page) {
        res.setHeader('Content-Type', 'text/html; charset=utf-8')
        return res.end(html('/@fs/' + normalizePath(entry)))
      }
      const asset = files.get(path)
      if (!asset) return next()
      res.setHeader('Content-Type', asset.type)
      res.end(contents(asset))
    })
  },
}, {
  name: 'openfal-splat-entry',
  apply: 'build',
  buildStart() {
    entryRef = this.emitFile({ type: 'chunk', id: entry, name: 'splat-editor' })
  },
  generateBundle() {
    const script = normalizePath(relative(dirname(page), this.getFileName(entryRef)))
    this.emitFile({ type: 'asset', fileName: page, source: html(script) })
    for (const [fileName, asset] of assets())
      this.emitFile({ type: 'asset', fileName, source: contents(asset) })
  },
}]
