// Capture routes from the screen guide without overwriting published images.
import { createServer } from 'node:http'
import { readFileSync, realpathSync, mkdirSync, mkdtempSync, statSync, createReadStream } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { extname, join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const root = realpathSync(fileURLToPath(new URL('../dist', import.meta.url)))
const output = process.env.SCREEN_OUTPUT || mkdtempSync(join(tmpdir(), 'OpenFal-screens-'))
mkdirSync(output, { recursive: true })
const rows = readFileSync(new URL('screen-guide.md', import.meta.url), 'utf8')
// The guide retains historical captures. Exercise the newer screens as well.
const inventory = [...new Set([
  ...Array.from(rows.matchAll(/^\| `(#[^`]+|#)` \|/gm), (m) => m[1]),
  '#templates', '#runners', '#cluster', '#teams', '#platform', '#usage/fleet',
  '#mesh/splats', '#estimate', '#playground/sprite', '#playground/browser/first', '#rates',
  '#imagineart', '#imagineart/image', '#imagineart/edit', '#imagineart/video',
  '#imagineart/avatar', '#imagineart/enhance', '#imagineart/upscale',
])]
const destinations = new Set(inventory.map(route => route.split('/')[0]))
const detailIds = new Set(JSON.parse(readFileSync(join(root, 'model-index.json'))).map(row => row[0]))
const checked = new Set()
function checkLink(href, base) {
  const url = new URL(href, base)
  if (['blob:', 'data:', 'mailto:'].includes(url.protocol)) return
  if (!['http:', 'https:'].includes(url.protocol) || !href.trim() || href === '#') throw Error('Invalid link')
  if (url.origin !== new URL(base).origin) return
  if (url.pathname !== new URL(base).pathname) {
    if (!url.pathname.startsWith(prefix)) throw Error('Outside project path')
    const file = realpathSync(join(root, decodeURIComponent(url.pathname.slice(prefix.length))))
    if (!file.startsWith(root + sep) || !statSync(file).isFile()) throw Error('Missing file')
    return
  }
  const [route, id] = url.hash.split('/')
  if (!destinations.has(route)) throw Error('Unknown screen')
  if (['#tools', '#playground', '#setup', '#mesh', '#speech'].includes(route) && id &&
      !inventory.includes(url.hash)) throw Error('Unknown tool')
  if (route === '#detail' && !detailIds.has(decodeURIComponent(id))) throw Error('Unknown model')
}
const routes = process.argv.length > 2 ? process.argv.slice(2) : inventory
if (!routes.length || routes.some((route) => !inventory.includes(route)))
  throw Error('Use an exact route from the screen table including its # prefix.')
const types = {
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
  '.wav': 'audio/wav',
}
const prefix = '/OpenFal/'
const server = createServer((req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname)
    if (!path.startsWith(prefix)) throw Error()
    const file = realpathSync(join(root, path.slice(prefix.length) || 'index.html'))
    if (!file.startsWith(root + sep) || !statSync(file).isFile()) throw Error()
    res.setHeader('Content-Type', types[extname(file)] || 'application/octet-stream')
    createReadStream(file)
      .on('error', () => res.destroy())
      .pipe(res)
  } catch {
    res.writeHead(404)
    res.end()
  }
})

const ready = {
  '#home': '#home h1',
  '#setup': 'dialog[open] .ss-choice[data-route="api"]',
  '#setup/manual': '#modelChoices #manualChoice[aria-pressed=true]',
  '#audio': '.mf [data-export]',
  '#mesh': '.mf-board canvas.show',
  '#mesh/splats': '.mf [data-example]',
  '#templates': '#public-pages h1',
  '#colab': '#colab form',
  '#explore': '#explore #collections .catalog-card',
  '#models/lab=all': '#models .labs-index .lab-links a',
  '#models/view=list': '#models .result-grid[data-view=list] article',
  '#sandbox': '#sandbox #composer',
  '#history': '#history',
  '#jobs': '#jobs',
  '#catalog-guide': '#pg-library h1',
  '#release-notes': '#pg-library h1',
}
function selectorFor(route, width) {
  if (ready[route]) return ready[route]
  if (route.startsWith('#imagineart') || route === '#playground/imagineart') return '#imagineart [data-picker] select'
  if (route.startsWith('#speech')) return '.mf textarea'
  if (route.startsWith('#tools')) return '#free-tools h1'
  if (route.startsWith('#models/collection='))
    return '#models .collection-page[data-group="' + route.split('=')[1] + '"] .result-grid article'
  if (route.startsWith('#models')) return '#models .result-grid article'
  if (route.startsWith('#detail/'))
    return width === 1440 ? '#detail .tabs .current' : '#detail .model-more[aria-expanded=false]'
  if (route.startsWith('#workflows')) return '#workflows ' + (width === 1440 ? '.drawflow-node' : '.wf-steps')
  if (route.startsWith('#playground')) return '#playground #prompt'
  if (['#worlds', '#rates', '#infrastructure', '#enterprise-hub', '#connectors'].includes(route))
    return 'main > section:visible h1'
  return '#console .oc-body > *'
}
const nodes = {
  postcard: 'upscale',
  clip: 'clip',
  remix: 'falEdit',
  localEdit: 'localEdit',
  movie: 'falAnimate',
  ltx: 'ltx',
}

const browser = await chromium.launch({
  channel: process.env.SCREEN_BROWSER || 'chrome',
  headless: true,
  args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
})
try {
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
  const base = 'http://127.0.0.1:' + server.address().port + prefix
  const context = await browser.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce' })
  const issues = []
  // Exercise the bundled catalog without contacting any provider. Reject remote
  // fetches at the API boundary so intentional offline use generates no HTTP errors.
  await context.addInitScript(() => {
    const fetchLocal = window.fetch.bind(window)
    window.fetch = (input, options) => {
      const url = new URL(input instanceof Request ? input.url : input, document.baseURI)
      if (/^https?:$/.test(url.protocol) && url.origin !== location.origin)
        return Promise.reject(new TypeError('Offline screen scan'))
      return fetchLocal(input, options)
    }
  })
  let blocked = 0
  // Keep provider thumbnails and remote example prompts out of the distributed guide.
  // The three model pages in this inventory have local schema fallbacks.
  await context.route('**/*', (request) => {
    const req = request.request()
    if (req.url().startsWith(base) && ['GET', 'HEAD'].includes(req.method())) return request.continue()
    blocked++
    return request.abort()
  })
  for (const route of routes) {
    const page = await context.newPage()
    page.on('crash', () => issues.push([route, 'Browser tab crashed']))
    page.on('console', message => {
      if (message.type() === 'error') issues.push([route, message.text().slice(0, 350)])
    })
    page.on('pageerror', (e) => issues.push([route, e.message]))
    page.on('response', (r) => {
      if (r.status() >= 400 || !r.url().startsWith(base))
        issues.push([route, r.status(), r.url().slice(0, 120)])
    })
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 })
      if (width === 1440) await page.goto(base + route, { waitUntil: 'domcontentloaded' })
      await page.waitForTimeout(width === 1440 ? 360 : 160)
      const wait = async (selector, timeout = 14000) => {
        await page
          .locator(selector)
          .first()
          .waitFor({ timeout })
          .catch(() => issues.push([route, width, 'Missing ' + selector]))
      }
      await wait(selectorFor(route, width))
      if (width === 1440) {
        if (route.startsWith('#workflows/'))
          await wait('#workflows .drawflow-node.' + nodes[route.split('/')[1]], 5000)
        if (route === '#tools/image-upscaler') await wait('.ft-photo.ft-sample', 10000)
        if (route.endsWith('/api')) await wait('.am-container', 10000)
        if (route.startsWith('#tools/') && (await page.locator('.fg-film video').count())) {
          await page
            .waitForFunction(
              () => {
                const video = document.querySelector('.fg-film video')
                return video?.readyState >= 1 && video.videoWidth === 1280 && video.videoHeight === 720
              },
              null,
              { timeout: 10000 },
            )
            .catch(() => issues.push([route, 'Missing local example video']))
          // The browser fades its native loading indicator out after the metadata arrives.
          await page.waitForTimeout(900)
        }
        if (['#explore', '#models'].includes(route)) await page.waitForTimeout(2000)
      }
      if (route === '#models/lab=all' && (await page.locator(ready[route]).count()) !== 22)
        issues.push([route, width, 'Expected 22 model labs'])
      if (route.startsWith('#tools/') && (await page.locator('.ft-picture').count()))
        await wait('.ft-photo img[alt=Processed]')
      if (route.startsWith('#detail/')) {
        // Phones expose the selected tab through a collapsed menu.
        const selected = route.split('/')[2] || 'playground'
        await wait('#detail .field-status')
        await wait('#detail #remoteBody')
        if ((await page.locator('#detail .tabs .current[href$="/' + selected + '"]').count()) !== 1)
          issues.push([route, width, 'Unexpected model tab'])
      }
      if (route.endsWith('/examples')) await wait('#detail .ex-grid')
      if (route.endsWith('/mcp')) await wait('#detail .setup-guide')
      const result = await page.evaluate(async () => {
        window.scrollTo(0, 0)
        await document.fonts.ready
        const broken = []
        const images = Array.from(document.images).filter((img) => {
          const rect = img.getBoundingClientRect()
          return rect.width && rect.height && rect.top < innerHeight && rect.bottom > 0
        })
        await Promise.all(
          images.map(async (img) => {
            img.loading = 'eager'
            try {
              await img.decode()
            } catch {
              broken.push(img.src.slice(0, 120))
            }
          }),
        )
        return {
          text: document.querySelector('body > dialog[open], main > section:not([hidden])')?.innerText.trim(),
          links: [...document.querySelectorAll('a[href]')].map(a => a.getAttribute('href')),
          hash: location.hash,
          width: document.documentElement.scrollWidth,
          broken,
        }
      })
      for (const href of result.links) {
        if (checked.has(href)) continue
        checked.add(href)
        try {
          checkLink(href, base)
        } catch (error) {
          issues.push([route, width, error.message, href.slice(0, 150)])
        }
      }
      const expected = route === '#playground/imagineart' ? '#imagineart' : route
      if (result.hash !== expected) issues.push([route, width, 'Unexpected route', result.hash])
      if (
        !result.text ||
        /This page (stopped working|does not exist|could not load)|This screen could not load/i.test(result.text)
      )
        issues.push([route, width, 'Check rendering'])
      if (result.width > width + 1) issues.push([route, width, 'Horizontal overflow', result.width])
      if (result.broken.length) issues.push([route, width, 'Broken visible images', result.broken])
      const label =
        route
          .slice(1)
          .replace(/^\//, '')
          .replace(/[^a-z0-9-]/gi, '-') || 'landing'
      await page.screenshot({
        path: join(output, label + '-' + width + '.jpg'),
        quality: 76,
        animations: 'disabled',
      })
    }
    await page.close()
  }
  console.log('Blocked ' + blocked + ' requests outside the local read-only site.')
  console.log(routes.length + ' routes at 1440 and 390 pixels. Captures in ' + output)
  if (issues.length) {
    for (const issue of issues) console.error(...issue)
    process.exitCode = 1
  }
} finally {
  await browser.close()
  server.closeAllConnections()
  server.close()
}
