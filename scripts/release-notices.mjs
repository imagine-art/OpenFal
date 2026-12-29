// Vite emits bundled-licenses.json for JS imports. Keep a separate inventory for
// workers, public files, source copies and the desktop install's production tree.
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const read = path => readFileSync(join(root, path))
const json = path => JSON.parse(read(path))
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const digest = (path, bytes) => sha256(/^web\/.*\.(?:js|svg)$/.test(path) ? bytes.toString().replaceAll('\r\n', '\n') : bytes)
const prefix = 'web/public/'
const permitted = new Set([
  'MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', 'Unlicense', 'CC0-1.0', 'OFL-1.1', 'Zlib',
])
const copies = [
  { path: 'vendor/cog', license: 'Apache-2.0', repo: 'replicate/cog', commit: '97710e12d81ad2db86fd570cdd1736f4a99a9764' },
  { path: 'runtime/control/training/vendor/ai-toolkit', license: 'MIT', repo: 'ostris/ai-toolkit', commit: '0f955ad8f92bad6edab81dc33e7e7cdd942aaa4e' },
]

function* paths(dir) {
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    const path = dir + entry.name
    if (entry.isDirectory()) yield* paths(path + '/')
    else if (entry.isFile()) yield path
    else throw Error('Release files must be regular files: ' + path)
  }
}

function reviewedFiles() {
  const files = new Map()
  function record(path, digest) {
    if (!/^[a-zA-Z0-9@_./-]+$/.test(path) || path.includes('..') || path.startsWith('/') ||
        !/^[a-f0-9]{64}$/.test(digest) || files.has(path))
      throw Error('Invalid or duplicate release record for ' + path)
    files.set(path, digest)
  }
  for (const line of read('scripts/release-assets.sha256').toString().trim().split(/\r?\n/)) {
    const [digest, path] = line.split('  ')
    record(path, digest)
  }
  const art = new Set()
  for (const { path, sha256 } of json('docs/studio-art.json')) {
    if (!/^\.\/studio-art\/[a-z0-9-]+\.jpg$/.test(path)) throw Error('Unexpected illustration path ' + path)
    art.add(path)
    record(prefix + path.slice(2), sha256)
  }
  for (const path of [prefix + 'model-index.json', 'web/src/catalog.json', 'web/src/models/slides.json']) {
    for (const item of json(path)) {
      const image = Array.isArray(item) ? item[3] : item.image
      if (!art.has(image)) throw Error('Unreviewed cover in ' + path + ': ' + image)
    }
  }
  for (const { source, sha256 } of json('docs/real-runs/subjects/verified.json').records) {
    if (source.startsWith(prefix + 'studio-art/') && files.has(source))
      record(source.replace('/studio-art/', '/example-cuts/').replace(/\.jpg$/, '.png'), sha256)
  }
  record(prefix + 'examples/openfal-voice.wav', json('docs/real-runs/speech.json').sha256)
  record('docs/real-runs/story.mp4', json('docs/real-runs/story.json').sha256)
  for (const [path, expected] of files)
    if (digest(path, read(path)) !== expected) throw Error('Review the changed source and license for ' + path)
  return files
}

function dependencies(dir) {
  const { packages } = json(dir + 'package-lock.json')
  return Object.entries(packages)
    .filter(([path, entry]) => path && !entry.dev)
    .map(([path, entry]) => {
      const { version, license, integrity, resolved } = entry
      const alias = path.split('node_modules/').at(-1)
      const name = entry.name || alias
      const direct = path === 'node_modules/' + alias && Object.hasOwn(packages[''].dependencies, alias)
      if (!permitted.has(license) || !integrity || !version || /espeak|^@ffmpeg\//i.test(name))
        throw Error('Review ' + dir + path + ' (' + license + ') before distributing it')
      return { path: dir + path, name, version, direct, license, integrity, resolved, optional: !!entry.optional }
    })
}

// These files must travel with their sources, including when the browser and
// portable ZIPs are prepared on different machines.
function includeSources(files) {
  function include(path) {
    const bytes = read(path)
    if (!bytes.length && !path.endsWith('/__init__.py')) throw Error('Empty release file ' + path)
    files.set(path, digest(path, bytes))
  }
  for (const path of [
    'LICENSE', 'package-lock.json', 'runtime/package-lock.json', 'runtime/Studio-Colab.ipynb',
    'runtime/NOTICE-packages.txt', 'runtime/workflows/LICENSE-Fuobe.txt', 'runtime/control/training/ai_toolkit.py',
    'runtime/control/ltx/NOTICE.md', 'runtime/control/ltx/cheapsfield.txt', 'runtime/control/ltx/freefield-neuregex.txt',
    'web/src/pixel/LICENSE.txt', 'web/src/pixel/LICENSE-massless.txt', 'web/src/pixel/NOTICE.txt',
    'web/src/pixel/sample.js', 'web/src/pixel/worker.js', 'web/src/media/speech-worker.js', 'web/src/media/depth-worker.js',
    'web/src/on-device/english.ts', 'web/src/on-device/kokoro.ts', 'web/src/on-device/model-runtime.js',
    'web/src/on-device/files.ts', 'web/src/tools/subject-worker.js', 'web/src/tools/media-export.js',
    'web/src/catalog.json', 'web/src/models/slides.json',
  ]) include(path)
  for (const dir of ['', 'adapters/', 'control/', 'control/hooks/', 'control/training/', 'sdk/', 'workflows/']) {
    for (const name of readdirSync(join(root, 'runtime', dir)))
      if (/^(?:LICENSE|NOTICE)-.*\.txt$/.test(name)) include('runtime/' + dir + name)
  }
  for (const dir of [prefix, 'web/src/sandbox/vendor/', 'web/src/media/vendor/']) {
    for (const path of paths(dir)) {
      if (files.has(path)) continue
      if (path === prefix + 'model-index.json' || /(?:license|notice)[^/]*\.txt$/i.test(path)) include(path)
      else throw Error('Record the source and license before distributing ' + path)
    }
  }
  for (const { path, repo, commit, license } of copies) {
    const upstream = read(path + '/UPSTREAM.md').toString()
    if (!upstream.includes('github.com/' + repo + '/tree/' + commit) || !upstream.includes(license))
      throw Error('Review the pinned source for ' + path)
    if (!read(path + '/LICENSE').length) throw Error('Missing license in ' + path)
    for (const file of paths(path + '/')) {
      if (!/\.(?:py|patch|ya?ml|txt|md|json)$|\/(?:LICENSE|NOTICE)$/.test(file))
        throw Error('Review new vendored content before packaging ' + file)
      include(file)
    }
  }
}

function bundledFiles(bundle, files) {
  const sources = new Map([...files].map(([path, hash]) => [hash, path]))
  const assets = {}
  for (const item of Object.values(bundle)) {
    const { fileName } = item
    if (item.type === 'chunk' || /\.[cm]?js$/i.test(fileName)) {
      // Workers can be assets. Check both forms for a reintroduced speech
      // engine or a precompiled codec embedded in otherwise ordinary JS.
      const text = item.type === 'chunk' ? item.code : Buffer.from(item.source).toString()
      if (/(?:^|[^a-z])espeak|libavcodec|ffmpeg[-.]core|libx26[45]/i.test(text))
        throw Error('Review embedded speech or video code in ' + fileName)
      // Vite also emits tiny JS chunks that just return the loader URL.
      if (item.type === 'chunk' || !/\/(?:vision_wasm_internal|ort-wasm-simd-threaded)-[^/]+\.[cm]?js$/.test(fileName))
        continue
    } else if (/\.(?:css|html|ipynb|json|txt)$/.test(fileName)) continue
    const digest = sha256(item.source)
    const path = sources.get(digest)
    if (!path) throw Error('Record the source and license for bundled asset ' + fileName)
    assets[fileName] = path
  }
  return assets
}

export const releaseNotices = {
  name: 'openfal-release-notices',
  apply: 'build',
  generateBundle: {
    order: 'post',
    handler(_, bundle) {
      const files = reviewedFiles()
      const bundledAssets = bundledFiles(bundle, files)
      includeSources(files)
      const inventory = {
        browserDependencies: dependencies(''),
        runtimeDependencies: dependencies('runtime/'),
        copies, bundledAssets, sourceSHA256: Object.fromEntries(files),
        notices: ['third-party-notices.txt', 'models/NOTICE-embedded-media.txt', 'models/NOTICE-ONNX-Runtime.txt',
          'LICENSE-sandbox.txt', 'licenses/Fuobe-MIT.txt', 'bundled-licenses.json'],
      }
      this.emitFile({ type: 'asset', fileName: 'release-inventory.json', source: JSON.stringify(inventory, null, 2) })
      this.emitFile({ type: 'asset', fileName: 'licenses/Fuobe-MIT.txt', source: read('runtime/workflows/LICENSE-Fuobe.txt') })
    },
  },
}
