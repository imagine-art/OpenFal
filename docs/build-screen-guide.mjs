// Derive the offline gallery and the optional static build from the same checked table.
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile, copyFile, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const docs = dirname(fileURLToPath(import.meta.url))
const screens = join(docs, 'screens')
const md = await readFile(join(docs, 'screen-guide.md'), 'utf8')
const rows = []
const paths = new Set()
const photos = []
for (const line of md.split('\n')) {
  if (!line.startsWith('| `#')) continue
  const route = line.split('`')[1]
  const images = Array.from(line.matchAll(/\(screens\/preview\/([a-zA-Z0-9._-]+\.jpg)\)/g), (m) => m[1])
  if (
    !route ||
    paths.has(route) ||
    images.length !== 2 ||
    !images[0].endsWith('-1440.jpg') ||
    !images[1].endsWith('-390.jpg')
  )
    throw Error('Check the route and the desktop and phone screenshots in ' + line)
  paths.add(route)
  for (const name of images) {
    if (!(await stat(join(screens, 'preview', name))).isFile()) throw Error('Missing screenshot ' + name)
    photos.push(name)
  }
  rows.push(['OpenFal', route, ...images.map((n) => 'preview/' + n)])
}
if (!rows.length || new Set(photos).size !== rows.length * 2)
  throw Error('Expected a distinct pair of images for each route.')
const serialize = entries => 'globalThis.screenGuide = ' + JSON.stringify(entries, null, 2) + '\n'
const data = serialize(rows)
const manifest = join(screens, 'guide-data.js')
if (process.argv.includes('--site')) {
  if ((await readFile(manifest, 'utf8')) !== data)
    throw Error('Refresh the gallery with node docs/build-screen-guide.mjs')
  const dist = join(docs, '..', 'dist')
  await stat(join(dist, 'index.html'))
  const target = join(dist, 'screen-guide')
  const inventoryPath = join(dist, 'release-inventory.json')
  const inventory = JSON.parse(await readFile(inventoryPath, 'utf8'))
  // These historical captures include the archived third-party portrait.
  // Keep the complete capture table in the checkout for reproducibility.
  const archived = new Set(['#tools/background-remover', '#tools/image-upscaler', '#tools/image-extender', '#tools/resize-image'])
  const published = rows.filter(([, route]) => !archived.has(route))
  await mkdir(join(target, 'preview'), { recursive: true })
  for (const name of ['guide.html', 'guide.css', 'guide.js']) {
    await copyFile(join(screens, name), join(target, name === 'guide.html' ? 'index.html' : name))
  }
  await writeFile(join(target, 'guide-data.js'), serialize(published))
  for (const file of published.flatMap(row => row.slice(2))) {
    const bytes = await readFile(join(screens, file))
    const source = 'docs/screens/' + file
    inventory.sourceSHA256[source] = createHash('sha256').update(bytes).digest('hex')
    inventory.bundledAssets['screen-guide/' + file] = source
    await writeFile(join(target, file), bytes)
  }
  await writeFile(inventoryPath, JSON.stringify(inventory, null, 2))
  console.log('Prepared ' + published.length + ' screens for the release guide.')
} else await writeFile(manifest, data)
console.log('OpenFal screen guide · ' + rows.length + ' routes · ' + photos.length + ' pictures')
