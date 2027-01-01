import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequire } from 'node:module'
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { apiExamples } from '../web/src/models/api-examples.js'
import { falReference } from '../web/src/models/fal.js'
import { validateInput } from '../web/src/models/schema.js'
import fields from '../web/src/models/bundled-fields.json' with { type: 'json' }

const id = 'demo/photo/v2/edit'
const input = {
  prompt: 'Rain near "home"\nOPENFAL\n$HOME `anything` 🐢 \\',
  seed: 0,
  options: { sync: false, picks: [null, 1, 'é'] },
}
const queue = (lang) => falReference.queue(id, input, lang)
const first = (lang) => falReference.snippet(id, input, lang)
const edit = { ...input, image_urls: ['https://example.org/one.jpg', 'https://example.org/two.jpg'] }

test('public examples use our files, typed settings and original prompts across all bundled forms', () => {
  for (const model of Object.values(fields)) {
    const examples = apiExamples(model)
    for (const { data, missing } of examples) {
      assert.deepEqual(missing, [])
      validateInput(model.input, data)
      assert.ok(data.prompt)
      if (model.input.required.includes('image_url')) {
        const path = new URL(data.image_url).pathname.replace('/OpenFal/', '../web/public/')
        assert.ok(existsSync(new URL(path, import.meta.url)))
      }
    }
  }
  const [sample] = apiExamples({
    input: {
      required: ['file_url', 'voice', 'text'],
      properties: {
        file_url: { type: 'string', default: 'https://example.org/example.png' },
        api_key: { type: 'string', default: 'private' },
        voice: { type: 'string', enum: ['one', 'two'] },
        text: { type: 'string', default: 'borrowed' },
        steps: { type: 'integer', default: 0 },
        sync: { type: 'boolean', default: false },
      },
    },
  })
  assert.deepEqual(sample.missing, ['file_url'])
  assert.ok(sample.prompt && sample.prompt !== 'borrowed')
  assert.deepEqual(sample.data, { text: sample.prompt, voice: 'one', steps: 0, sync: false })
  for (const key of ['script', 'description']) {
    const [voice] = apiExamples({ input: { required: [key], properties: { [key]: { type: 'string' } } } })
    assert.ok(voice.prompt)
    assert.deepEqual(voice.missing, [])
    assert.deepEqual(voice.data, { [key]: voice.prompt })
  }
})

test('JavaScript snippets use the installed SDK with an isolated transport and correct nested queue paths', async () => {
  const require = createRequire(new URL('../runtime/package.json', import.meta.url))
  const { createFalClient } = require('@fal-ai/client')
  const sent = []
  const fal = createFalClient({
    credentials: () => undefined,
    fetch: async (url, options) => {
      const { pathname } = new URL(url)
      sent.push([options.method, pathname, options.body ? JSON.parse(options.body) : null])
      return Response.json({ request_id: 'abc123', status: 'COMPLETED' })
    },
  })
  const run = async (code) => {
    assert.match(code, /^import \{ fal \} from "@fal-ai\/client"/)
    const body = code.replace(/^import [^\n]+/, '')
    const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
    await new AsyncFunction('fal', 'console', body)(fal, { log() {} })
  }
  const paths = [
    ['POST', '/' + id, input],
    ['GET', '/demo/photo/requests/abc123/status', null],
    ['GET', '/demo/photo/requests/abc123', null],
  ]
  await run(first('JavaScript'))
  assert.deepEqual(sent.splice(0), paths)
  await run(falReference.snippet(id, edit, 'JavaScript'))
  assert.deepEqual(sent.splice(0), [['POST', '/' + id, edit], ...paths.slice(1)])
  const { submit, status, result, cancel } = queue('JavaScript')
  await run([submit, status, result].join('\n'))
  assert.deepEqual(sent.splice(0), paths)
  await run([submit, cancel].join('\n'))
  assert.deepEqual(sent, [paths[0], ['PUT', '/demo/photo/requests/abc123/cancel', null]])
})

test('Python examples parse, preserve input and use one submitted job for status and result or cancellation', () => {
  const { submit, status, result, cancel } = queue('Python')
  const source = `import json, sys, types
calls = []
class Job:
    request_id = "abc123"
    def status(self, *, with_logs): calls.append(["status", with_logs])
    def get(self): calls.append("get")
    def cancel(self): calls.append("cancel")
def subscribe(endpoint, *, arguments): calls.append(["subscribe", endpoint, arguments])
def send(endpoint, *, arguments):
    calls.append(["submit", endpoint, arguments])
    return Job()
sys.modules["fal_client"] = types.SimpleNamespace(subscribe=subscribe, submit=send)
print = lambda *args: None
${first('Python')}
${falReference.snippet(id, edit, 'Python')}
${submit}
${status}
${result}
${submit}
${cancel}
sys.stdout.write(json.dumps(calls))
`
  const output = spawnSync('python3', ['-I', '-'], { input: source, encoding: 'utf8', env: { PATH: process.env.PATH } })
  assert.equal(output.status, 0, output.stderr)
  assert.deepEqual(JSON.parse(output.stdout), [
    ['subscribe', id, input], ['subscribe', id, edit],
    ['submit', id, input], ['status', true], 'get', ['submit', id, input], 'cancel',
  ])
})

test('Bash cURL examples quote inputs literally, follow returned URLs and reject unrelated hosts', () => {
  const { submit, status, result, cancel } = queue('cURL')
  assert.equal(submit, first('cURL'))
  const run = (script, input = '') => {
    const stub = 'curl() { printf "%s\\n" "$@"; while IFS= read -r line; do printf "%s\\n" "$line"; done; }\n'
    const out = spawnSync('/bin/bash', ['--noprofile', '--norc', '-c', stub + script], {
      input, encoding: 'utf8', env: { PATH: '', FAL_KEY: 'unused' },
    })
    assert.equal(out.status, 0, out.stderr)
    return out.stdout.trim().split('\n')
  }
  const request = run(submit)
  assert.deepEqual(request.slice(0, 2), ['--fail-with-body', 'https://queue.fal.run/' + id])
  assert.ok(request.includes('Authorization: Key unused'))
  assert.deepEqual(JSON.parse(request.slice(request.indexOf('@-') + 1).join('\n')), input)
  for (const [script, suffix] of [[status, '/status'], [result, ''], [cancel, '/cancel']]) {
    const url = 'https://queue.fal.run/demo/photo/requests/abc123' + suffix
    const lines = run(script, url + '\n')
    assert.ok(lines.includes(url))
    assert.equal(lines.includes('PUT'), script === cancel)
    assert.deepEqual(run(script, 'https://queue.fal.run.example.com/job\n'), [''])
  }
})

test('queue prompts read the pasted address in zsh, the macOS default shell', (t) => {
  const { status, result, cancel, error } = queue('cURL')
  // zsh gives `read -p` another meaning, so no snippet may use it.
  for (const script of [status, result, cancel, error]) assert.doesNotMatch(script, /\bread -[a-z]*p/)
  if (!existsSync('/bin/zsh')) return t.skip('zsh is not installed')
  const url = 'https://queue.fal.run/demo/photo/requests/abc123'
  for (const shell of ['/bin/zsh', '/bin/bash']) {
    for (const script of [status, result, cancel, error]) {
      const out = spawnSync(shell, ['-c', 'curl() { printf "%s\\n" "$@"; }\n' + script], {
        input: url + '\n', encoding: 'utf8', env: { PATH: '', FAL_KEY: 'unused' },
      })
      assert.equal(out.status, 0, out.stderr)
      assert.ok(out.stdout.split('\n').includes(url), out.stdout)
    }
  }
})

test('JSON is lossless and unknown languages or malformed endpoint IDs fail before copy', () => {
  assert.deepEqual(JSON.parse(first('JSON')), input)
  assert.throws(() => first('Ruby'), /Unsupported/)
  assert.throws(() => queue('Ruby'), /Unsupported/)
  assert.throws(() => falReference.snippet('demo/bad id', {}, 'JavaScript'), /Invalid endpoint/)
  assert.throws(() => falReference.queue('demo/bad\nid', {}, 'cURL'), /Invalid endpoint/)
})
