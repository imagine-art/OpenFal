import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { posix } from 'node:path'
import { parseAst } from 'rolldown/parseAst'

// Read screen sources only. Do not evaluate workers or initialize a renderer, device or service.
const root = new URL('../web/', import.meta.url)
const scripts = readdirSync(new URL('src/', root), { recursive: true })
  .filter(file => /\.[jt]s$/.test(file) && !file.endsWith('.d.ts') && !file.includes('vendor/'))
  .map(file => 'src/' + file)
const screens = new Map([...scripts, 'index.html'].map(file => [file, readFileSync(new URL(file, root), 'utf8')]))

test('screens have no empty controls, excluded links or silent error handlers', () => {
  const findings = []
  const rules = [
    /coming soon|under construction|demo only|simulated (?:result|progress)|fake progress/i,
    /href\s*=\s*["'](?:#?["']|javascript:)/i,
    /#(?:infrastructure|pricing|enterprise-hub|catalog-guide)\b|#models\/(?:lab|collection)=/,
    /(?:@click|onclick)\s*=\s*(?:\$\{)?\s*\([^)]*\)\s*=>\s*(?:\{\s*\}|null\b)/,
    /\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}|\.catch\(\s*\(\)\s*=>\s*\{\s*\}\s*\)/,
    /(?:progress|percent)\s*(?:\+\+|\+=|=.{0,45}Math\.random)/i,
  ]
  for (const [file, code] of screens)
    for (const rule of rules) {
      const hit = rule.exec(code)
      if (hit) findings.push(file + ':' + code.slice(0, hit.index).split('\n').length + ' ' + hit[0])
    }
  assert.deepEqual(findings, [])
  assert.match(screens.get('src/public-router.js'), /rates: 'Models and rates'/)
  assert.match(screens.get('src/rates/index.js'), /export function mountRates\b/)
  assert.match(screens.get('index.html'), /href="#rates"/)
  const js = scripts.map(file => screens.get(file)).join('\n')
  for (const [, id] of screens.get('index.html').matchAll(/<button\b[^>]*\bid="([^"]+)"/g))
    assert.ok(js.includes('#' + id), 'Unreferenced button #' + id)
})

test('examples are identified and drawing progress comes from the transfer or actual step', () => {
  assert.match(screens.get('src/app.js'), /showResult\(\{ image: firstPicture, info: 'Example/)
  assert.match(screens.get('src/sandbox/index.js'), /round\.demo \? 'Browser examples'/)
  const worker = screens.get('src/pixel/worker.js')
  assert.match(worker, /100 \* fraction/)
  assert.match(worker, /'Drawing · ' \+ \(step \+ 1\)/)
  assert.doesNotMatch(worker, /update\(\d+\s*[+*]/)
})

test('all local screen imports resolve to existing files and named exports', () => {
  const imports = [], symbols = new Map()
  for (const file of scripts) {
    const names = new Set()
    symbols.set(file, names)
    for (const part of parseAst(screens.get(file), { lang: file.endsWith('.ts') ? 'ts' : 'js' }, file).body) {
      if (part.type === 'ExportDefaultDeclaration') names.add('default')
      if (part.type === 'ExportNamedDeclaration') {
        if (part.declaration?.id) names.add(part.declaration.id.name)
        for (const item of part.declaration?.declarations || []) names.add(item.id.name)
        for (const item of part.specifiers) names.add(item.exported.name)
      }
      const path = part.source?.value
      if (path?.startsWith('.') && !path.includes('vendor/')) {
        const target = posix.join(posix.dirname(file), path.split('?')[0])
        // Type-only imports disappear in the build; the type check covers them.
        if (part.importKind === 'type') continue
        if (!posix.extname(target) || /\.[jt]s$/.test(target)) imports.push({ file, target, part })
      }
    }
  }
  for (const { file, target, part } of imports) {
    const names = symbols.get(target) || symbols.get(target + '.js') || symbols.get(target + '.ts')
    assert.ok(names, file + ' cannot load ' + target)
    for (const item of part.specifiers || []) {
      if (item.type === 'ImportNamespaceSpecifier') continue
      const name = item.type === 'ImportDefaultSpecifier' ? 'default' : (item.imported || item.local).name
      assert.ok(names.has(name), file + ' expects ' + name + ' from ' + target)
    }
  }
})
