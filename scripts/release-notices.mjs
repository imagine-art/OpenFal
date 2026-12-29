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
const paint = 'vendor/minipaint/browser/'
const webp = 'node_modules/@playcanvas/splat-transform/lib/webp.wasm'
const permitted = new Set([
  'MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', 'Unlicense', 'CC0-1.0', 'OFL-1.1', 'Zlib',
])
// These reviews apply only to the locked npm archives. The unmodified MPL
// source and license ship by reference and in splat/LICENSE.txt respectively.
const reviewedPackages = new Map([
  ['node_modules/mediabunny', ['1.66.5', 'MPL-2.0', 'sha512-g2H+TdA0cKszM4ZKae9JszxWKLUpmte1Je/F9TY5Et0uO9a6k82V7HGrI3X9RT6ILFOK3Vi2nB9SjifWn5yyPw==']],
  ['node_modules/tar', ['8.2.3', 'BlueOak-1.0.0', 'sha512-we+Kl9CewW7UKfWyucbG0RaTM19pAroyV7nb1+/nW39rv04rj3Re08IAdsSACxGDbQLWbwTDuToWT0nWVJHBeQ==']],
  ['node_modules/@playcanvas/splat-transform', ['3.13.1', 'MIT', 'sha512-jnFLBzm8qA4EHPc7H/uQl1FSIGZQJc6xpcFzrhq6y7BnImQzvwKeuMTy1vWaxAnhbnqck8MwYqH2dn2CKVyQ/g==']],
])
const copies = [
  { path: 'vendor/cog', license: 'Apache-2.0', repo: 'replicate/cog', commit: '97710e12d81ad2db86fd570cdd1736f4a99a9764' },
  { path: 'runtime/control/training/vendor/ai-toolkit', license: 'MIT', repo: 'ostris/ai-toolkit', commit: '0f955ad8f92bad6edab81dc33e7e7cdd942aaa4e' },
  { path: 'vendor/minipaint', license: 'MIT', repo: 'viliusle/miniPaint', commit: 'e5aa8781fd2f9cb043ab9541ca60b6dfdea48eab' },
  { path: 'vendor/omniclip', license: 'MIT', repo: 'omni-media/omniclip', commit: 'a595e91d568887450f36789c15e99276222afda1' },
  { path: 'vendor/supersplat', license: 'MIT', repo: 'playcanvas/supersplat', commit: 'ad944eb8aca6eb0eff8c8e9f0e1848b269761b13' },
]

const filmLicenses = [
  'LICENSE', 's/context/controllers/compositor/lib/license.md',
  ...['carbon-icons', 'gravity-ui', 'material-design-icons', 'remix-icon'].map(name => 's/icons/' + name + '/LICENSE.md'),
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
  // The WebP encoder is copied verbatim from the reviewed splat-transform archive.
  record(webp, sha256(read(webp)))
  // Inter's other alphabets come from the same locked OFL-1.1 package as the Latin file.
  const inter = 'node_modules/@fontsource-variable/inter/files/'
  for (const name of readdirSync(join(root, inter)).filter(name => /^inter-[a-z-]+-(?:wght|opsz|full|standard)-(?:normal|italic)\.woff2$/.test(name)))
    if (!files.has(inter + name)) record(inter + name, sha256(read(inter + name)))
  // The package looks files up by name, so Vite copies the encoder's whole folder.
  for (const name of ['BUILD.md', 'webp.c', 'webp.mjs']) {
    const path = webp.replace('webp.wasm', name)
    record(path, sha256(read(path)))
  }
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
      const pin = reviewedPackages.get(dir + path)
      const approved = pin ? name === alias && version === pin[0] && license === pin[1] && integrity === pin[2] : permitted.has(license)
      if (!approved || !integrity || !version || /espeak|^@ffmpeg\//i.test(name))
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
    'web/editor-assets.js', 'web/src/console/editor.js', 'web/src/tools/omniclip.js',
    'web/src/media/splat.js', 'web/src/media/model-viewer.js', 'vendor/model-viewer/UPSTREAM.md',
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
      if (file.startsWith(paint)) {
        if (!files.has(file)) throw Error('Review the new image editor file ' + file)
        continue
      }
      const editorSource = /^vendor\/omniclip\/s\/.+\.ts$/.test(file) ||
        /^vendor\/supersplat\/(?:[^/]+\.js|src\/.+\.(?:ts|scss|svg))$/.test(file) ||
        /^vendor\/supersplat\/LICENSE\.(?:emscripten|libwebp|zlib|zstd)$/.test(file) ||
        /^vendor\/(?:minipaint|supersplat)\/\.gitignore$/.test(file)
      if (!editorSource && !/\.(?:py|patch|ya?ml|txt|md|json)$|\/(?:LICENSE|NOTICE)$/.test(file))
        throw Error('Review new vendored content before packaging ' + file)
      include(file)
    }
  }
}

function bundledFiles(bundle, files) {
  // The frame uses fixed, relative URLs. Match each file by path as well as
  // bytes, including the workers, license texts and duplicate Inter font.
  const editor = new Map()
  const sources = new Map()
  for (const [path, hash] of files) {
    if (path.startsWith(paint)) editor.set('image-studio/' + path.slice(paint.length), path)
    else sources.set(hash, path)
  }
  const assets = {}
  for (const item of Object.values(bundle)) {
    const { fileName } = item
    if (fileName.startsWith('image-studio/')) {
      const path = editor.get(fileName)
      if (!path || item.type !== 'asset' || sha256(item.source) !== files.get(path))
        throw Error('Unexpected image editor asset ' + fileName)
      assets[fileName] = path
      editor.delete(fileName)
    }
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
    if (Object.hasOwn(assets, fileName)) continue
    const digest = sha256(item.source)
    const path = sources.get(digest)
    if (!path) throw Error('Record the source and license for bundled asset ' + fileName)
    assets[fileName] = path
  }
  if (editor.size) throw Error('Missing image editor asset ' + editor.keys().next().value)
  if (assets['splat/static/lib/webp/webp.wasm'] !== webp) throw Error('Missing SuperSplat WebP encoder')
  const splat = bundle['splat/LICENSE.txt']
  if (splat?.type !== 'asset' || !Buffer.from(splat.source).toString().includes('mediabunny 1.66.5'))
    throw Error('Missing SuperSplat and Mediabunny notices')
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
          'LICENSE-sandbox.txt', 'licenses/Fuobe-MIT.txt', 'bundled-licenses.json', 'LICENSE-model-viewer.txt',
          'licenses/Omniclip-MIT.txt', 'image-studio/LICENSE', 'image-studio/notices/credits.txt', 'splat/LICENSE.txt'],
      }
      this.emitFile({ type: 'asset', fileName: 'release-inventory.json', source: JSON.stringify(inventory, null, 2) })
      this.emitFile({ type: 'asset', fileName: 'licenses/Fuobe-MIT.txt', source: read('runtime/workflows/LICENSE-Fuobe.txt') })
      const film = filmLicenses.map(file => 'Omniclip / ' + file + '\n\n' + read('vendor/omniclip/' + file)).join('\n\n')
      this.emitFile({ type: 'asset', fileName: 'licenses/Omniclip-MIT.txt', source: film })
    },
  },
}
