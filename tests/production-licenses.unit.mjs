// Adapted from OpenKrea tests/browser-licenses.mjs (Apache-2.0).
import { bundledPackages } from '../vendor/supersplat/vite.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'

const permitted = new Set([
  'MIT',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'ISC',
  'Unlicense',
  'CC0-1.0',
  'OFL-1.1',
  'Zlib',
  'BlueOak-1.0.0', // permissive, on the Open Source Initiative's list
])
const text = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8')
const manifest = async (prefix) =>
  Object.entries(JSON.parse(await text(prefix + 'package-lock.json')).packages).filter(
    ([path, data]) => path && !data.dev,
  )
for (const root of ['', 'runtime/'])
  test('Review production package licenses in ' + (root || 'browser'), async () => {
    const packages = await manifest(root)
    assert(packages.length)
    for (const [path, pkg] of packages)
      // MPL-2.0 is fine for a package we ship unmodified with a link to its source.
      assert(permitted.has(pkg.license) || (pkg.license === 'MPL-2.0' && path === 'node_modules/mediabunny'), 'Review ' + path + ' ' + pkg.version + ' (' + pkg.license + ')')
  })

test('Retain Web and Common notices for the exact ONNX release', async () => {
  const packages = Object.fromEntries(await manifest(''))
  for (const name of ['onnxruntime-web', 'onnxruntime-common'])
    assert.equal(
      packages['node_modules/' + name].version,
      '1.31.1',
      'Check the ONNX third-party file when upgrading ' + name,
    )
  const file = 'models/NOTICE-ONNX-Runtime.txt'
  const notices = await text('web/public/third-party-notices.txt')
  assert(notices.includes(file))
  // microsoft/onnxruntime, v1.31.1, commit 6af1a932e2286d5c58166085d24c68783033edee
  assert.equal(
    createHash('sha256')
      .update((await text('web/public/' + file)).replaceAll('\r\n', '\n'))
      .digest('hex'),
    '143764b952fdb1a7c69ce653bfba74a7744d6a8a573bfb73e235fba356c83de3',
  )
  assert.match(await text('web/public/models/LICENSE-ONNX-Runtime.txt'), /Microsoft Corporation/)
})

test('Retain license and notice texts shipped with browser dependencies', async () => {
  const flat = (value) => value.replace(/\s+/g, ' ').trim()
  const credits = flat(
    (
      await Promise.all(
        [
          'third-party-notices.txt',
          ...(await readdir('web/public')).filter((file) => /license/i.test(file)),
        ].map((file) => text('web/public/' + file)),
      )
    ).join('\n'),
  )
  const separate = new Map([
    ['@cfworker/json-schema', '2020 Jeremy Danyow'],
    ['embla-carousel', 'David Jerleke'],
    ['guid-typescript', 'guid-typescript'],
    ['img-comparison-slider', 'Dmytro Snisarenko'],
    ['@lit-labs/ssr-dom-shim', '@lit-labs/ssr-dom-shim 1.6.0 (BSD-3-Clause)'],
    ['agent-base', 'agent-base 6.0.2 (MIT)'],
    ['http-proxy-agent', 'http-proxy-agent 5.0.0 (MIT)'],
    ['https-proxy-agent', 'https-proxy-agent 5.0.2 (MIT)'],
    ['tr46', 'tr46 0.0.3 (MIT)'],
    ['saxes', 'saxes 6.0.0 (ISC)'],
    ['canvas', 'canvas 2.11.2 (MIT)'],
    ['onnxruntime-common', 'models/LICENSE-ONNX-Runtime.txt'],
    ['onnxruntime-web', 'models/LICENSE-ONNX-Runtime.txt'],
  ])
  for (const [path] of await manifest('')) {
    if (bundledPackages.includes(path.slice('node_modules/'.length))) continue // splat/LICENSE.txt, checked by the build
    const licenses = (await readdir(path)).filter((name) => /^(license|licence|notice)/i.test(name))
    if (!licenses.length) {
      const label = separate.get(path.split('node_modules/').pop())
      assert(label && credits.includes(label), 'Missing credits for ' + path)
    }
    for (const file of licenses)
      assert(credits.includes(flat(await text(path + '/' + file))), 'Missing notice for ' + path + '/' + file)
  }
})
