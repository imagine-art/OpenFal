import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, stat } from 'node:fs/promises'
import { modules } from '../runtime/modules.mjs'

const text = file => readFile(new URL('../' + file, import.meta.url), 'utf8')
const readme = await text('README.md')

test('release instructions link to local files, runner contracts, credits and the screen guide', async () => {
  const links = new Set()
  for (const [, target] of readme.matchAll(/(?:\]\(|(?:href|src|srcset)=")([^")\s]+)/g)) {
    if (/^(?:[\w+.-]+:|#|\/\/)/.test(target)) continue
    const file = target.split(/[?#]/)[0].replace(/^\.\//, '')
    const info = await stat(new URL('../' + file, import.meta.url))
    assert(info.isDirectory() || info.size > 0, 'Empty README target ' + file)
    links.add(file)
  }
  for (const file of ['docs/runner-modules.md', 'docs/operator.md', 'docs/screen-guide.md',
    'LICENSE', 'web/public/third-party-notices.txt']) {
    assert(links.has(file), 'Missing README link to ' + file)
  }
  assert(readme.includes('https://imagine-art.github.io/OpenFal/screen-guide/'))
  const catalog = JSON.parse(await text('web/public/model-index.json'))
  for (const [, count] of readme.matchAll(/([\d,]+) (?:model entries|active entries)/g))
    assert.equal(Number(count.replaceAll(',', '')), catalog.length, 'Refresh README catalog size.')
})

test('the runner guide identifies each registered adapter and its current contract', async () => {
  const guide = await text('docs/runner-modules.md')
  for (const { id, contract } of Object.values(modules)) {
    const row = guide.split('\n').find(line => line.startsWith('| [' + id + ']('))
    assert(row?.includes('`' + contract + '`'), 'Document ' + id + ' as ' + contract)
  }
})

test('the operator table covers every console destination and serving notices ship with the source', async () => {
  const operator = await text('docs/operator.md')
  const table = operator.split('## Screen map')[1].split('\n## ')[0]
  const listed = [...table.matchAll(/^\| \[?#([a-z-]+)/gm)].map(m => m[1])
  const router = await text('web/src/console/index.js')
  const mounted = [...router.matchAll(/^\s*\['([a-z-]+)', '/gm)].map(m => m[1])
  assert(mounted.includes('platform') && mounted.includes('teams'))
  assert.deepEqual(listed.sort(), mounted.sort())
  const guide = await text('docs/runner-modules.md')
  const notices = new Set()
  for (const [, file] of guide.matchAll(/\]\(\.\.\/((?:runtime|web)\/[^)]+)\)/g)) {
    assert((await stat(new URL('../' + file, import.meta.url))).size > 0, file)
    if (file.includes('/LICENSE-')) notices.add(file)
  }
  for (const file of ['control/LICENSE-platform.txt', 'control/LICENSE-lambda.txt', 'control/LICENSE-teams.txt',
    'control/hooks/LICENSE-standardwebhooks.txt', 'sdk/LICENSE-fal.txt', 'sdk/LICENSE-mcp.txt',
    'adapters/LICENSE-replicate.txt', 'adapters/LICENSE-imagine-js.txt'])
    assert(notices.has('runtime/' + file), 'Missing serving credit for ' + file)
})

test('the route table, offline guide and published screen counts agree', async () => {
  const table = await text('docs/screen-guide.md')
  const routes = Array.from(table.matchAll(/^\| `(#[^`]+)` \|/gm), m => m[1])
  const guide = JSON.parse((await text('docs/screens/guide-data.js')).replace(/^globalThis\.screenGuide = /, ''))
  assert(routes.includes('#home'))
  assert(routes.includes('#release-notes'))
  for (const route of routes)
    assert.doesNotMatch(route, /^#(?:(?:infrastructure|rates|enterprise-hub|pricing|catalog-guide)$|models\/(?:collection|lab)=)/)
  assert(table.includes('[console guide](operator.md)'))
  assert.equal(Number(table.match(/(\d+) images show/)?.[1]), routes.length * 2)
  const revision = table.match(/\[revision ([a-f0-9]+)\]/)?.[1]
  assert(revision && (await text('docs/screens/guide.js')).includes('revision ' + revision))
  assert.deepEqual(guide.map(row => row[1]), routes)
  for (const [, count] of (table + '\n' + readme).matchAll(/\b(\d+) (?:recorded routes|screens at desktop)/g))
    assert.equal(Number(count), routes.length, 'Refresh the advertised screen count.')
  for (const [name, route, large, small] of guide) {
    assert.equal(name, 'OpenFal')
    assert(large.endsWith('-1440.jpg') && small.endsWith('-390.jpg'), 'Missing desktop or phone for ' + route)
    const row = table.split('\n').find(line => line.startsWith('| `' + route + '` |'))
    for (const file of [large, small]) {
      assert(row.includes('(screens/' + file + ')'), file)
      assert((await stat(new URL('../docs/screens/' + file, import.meta.url))).size > 0, file)
    }
  }
})
