import { exampleQueue, javascriptValue } from './request-examples.js'
import { mediaFields } from '../media/hosted.js'
import bundled from './bundled-fields.json' with { type: 'json' }
import { promptsFor } from './starter-scenes.js'
import { artwork } from './art.js'
import featured from './slides.json' with { type: 'json' }
import snapshot from '../catalog.json' with { type: 'json' }
import { readOperation } from './schema.js'

const api = 'https://api.fal.ai/v1/models?'
function valid(id) {
  return typeof id === 'string' && /^[a-z0-9_-]+(?:\/[a-z0-9_-][a-z0-9_.-]*)+$/i.test(id)
}
async function read(fetcher, url) {
  const response = await fetcher(url)
  if (!response.ok)
    throw Object.assign(Error('Catalog returned HTTP ' + response.status), { status: response.status })
  const data = await response.json()
  if (!Array.isArray(data.models)) throw Error('Missing model list')
  return data
}

export function falCatalog(fetcher = fetch) {
  return {
    contract: 1,
    version: '1.0.0',
    name: 'fal',
    initialCursor: 'Mg',
    initial: snapshot.map(([id, category, title, image]) => ({ id, category, title, image })),
    slides: featured,
    async index() {
      const res = await fetcher('./model-index.json')
      if (!res.ok) throw Error('HTTP ' + res.status)
      const rows = await res.json()
      return rows.map(([id, category, title, image, license, date, tags, kind]) => ({
        id,
        category,
        title,
        image,
        license,
        date,
        tags,
        kind,
      }))
    },
    async page({ query, cursor }) {
      const url =
        api + new URLSearchParams({ limit: 100, ...(cursor && { cursor }), ...(query && { q: query }) })
      const data = await read(fetcher, url)
      const items = data.models
        .filter(
          ({ endpoint_id, metadata: m }) =>
            valid(endpoint_id) && m?.status === 'active' && m.kind === 'inference',
        )
        .map(({ endpoint_id: id, metadata: m }) => ({
          id,
          category: m.category,
          title: m.display_name,
          image: artwork(id),
        }))
      return { items, nextCursor: data.has_more ? data.next_cursor : null }
    },
    variants(id, items) {
      const parent = id.split('/').slice(0, -1).join('/')
      return items.filter(
        (item) =>
          item.id !== id &&
          (item.id === parent ||
            item.id.startsWith(id + '/') ||
            (parent.includes('/') && item.id.split('/').slice(0, -1).join('/') === parent)),
      )
    },
  }
}
// Public aliases such as minimax/h3-image/text-to-image can expose a deployment name
// in their schema. Use that name only to read types. Submission uses the requested id.
export function schemaPath(openapi, id) {
  const direct = '/' + id
  if (openapi?.paths?.[direct]?.post) return direct
  const internal = openapi?.info?.['x-fal-metadata']?.endpointId
  if (valid(internal) && openapi?.paths?.['/' + internal]?.post) return '/' + internal
  const posts = Object.keys(openapi?.paths || {}).filter(
    (p) => p.startsWith('/') && valid(p.slice(1)) && openapi.paths[p]?.post?.requestBody,
  )
  if (posts.length === 1) return posts[0]
  return direct
}
export function falSchema(fetcher = fetch) {
  const cache = new Map()
  const pending = new Map()
  async function loadFresh(id) {
    const url = api + new URLSearchParams({ endpoint_id: id, expand: 'openapi-3.0' })
    const preset = bundled[id] ?? mediaFields[id]
    let data
    try {
      data = await read(fetcher, url)
    } catch (error) {
      // Do not revive a removed or forbidden endpoint.
      if (!preset || !(error instanceof TypeError || error.status === 429 || error.status >= 500)) throw error
      return { ...preset, url, image: artwork(id), bundled: true, examples: [] }
    }
    const model = data.models.find((m) => m.endpoint_id === id)
    if (!model) throw Error('Unknown endpoint ' + id)
    const { metadata: m = {}, openapi } = model
    if (m?.status && m.status !== 'active') throw Object.assign(Error('Inactive endpoint ' + id), { status: 410 })
    const { input, output } = readOperation(openapi, schemaPath(openapi, id))
    return {
      url,
      image: artwork(id),
      description: preset?.description || m.description,
      category: m.category,
      license: m.license_type,
      kind: m.kind,
      input,
      output,
    }
  }
  return {
    contract: 1,
    version: '1.1.0',
    async load(id) {
      if (!valid(id)) throw Error('Invalid endpoint')
      const cached = cache.get(id)
      if (cached && cached.expires > Date.now()) return cached.model
      if (!pending.has(id)) {
        const request = loadFresh(id)
          .then((model) => {
            model.examples = promptsFor(model).map(({ prompt }) => ({ prompt }))
            if (cache.size >= 32) cache.delete(cache.keys().next().value)
            cache.set(id, { model, expires: Date.now() + (model.bundled ? 30000 : 300000) })
            return model
          })
          .finally(() => pending.delete(id))
        pending.set(id, request)
      }
      return pending.get(id)
    },
  }
}
export function openProviderSetup(runner) {
  if (!runner?.open) {
    location.hash = 'keys'
    return
  }
  runner.open(true)
  const setup = globalThis.document?.querySelector('#chooseProvider')
  if (setup) {
    setup.open = true
    setup.querySelector('summary')?.focus()
  }
}

export function falOperations(runner) {
  const call = (action, endpoint, requestId) => runner.inference({ action, endpoint, requestId })
  return {
    contract: 1,
    version: '1.0.0',
    name: 'fal',
    ready: (endpoint) =>
      endpoint?.startsWith('local/') ? !!runner.status : !!runner.status?.providers?.includes('fal'),
    connect: (endpoint) => typeof endpoint === 'string' && endpoint.startsWith('local/')
      ? runner.open() : openProviderSetup(runner),
    run: (endpoint, input, signal) => runner.inference({ action: 'run', endpoint, input, confirmed: true }, signal),
    readLog: (endpoint, id) => call('stream', endpoint, id),
    async submit(endpoint, input) {
      const response = await runner.inference({ action: 'submit', endpoint, input })
      if (!response.request_id) throw Error('Missing request ID. Check your queue before retrying.')
      return response.request_id
    },
    async status(endpoint, id) {
      const data = await call('status', endpoint, id)
      return {
        label: data.status,
        complete: data.status === 'COMPLETED',
        pending: ['IN_QUEUE', 'IN_PROGRESS'].includes(data.status),
        data,
      }
    },
    result: async (endpoint, id) => (await call('result', endpoint, id)).data,
    cancel: (endpoint, id) => call('cancel', endpoint, id),
  }
}
export const falReference = {
  contract: 1,
  version: '1.1.0',
  languages: ['JavaScript', 'Python', 'cURL'],
  describe(id) {
    if (!valid(id)) throw Error('Invalid endpoint')
    return {
      method: 'POST  https://queue.fal.run/' + id,
      setup: 'Set FAL_KEY on a trusted server. SDK examples wait for a result. cURL submits a queue request.',
      examples: 'https://fal.ai/models/' + id + '/examples',
      mcp: 'https://fal.ai/docs/documentation/setting-up/mcp',
    }
  },
  snippet(id, body, lang) {
    if (!valid(id)) throw Error('Invalid endpoint')
    return snippets(id, body, lang)
  },
  queue(id, body, lang) {
    if (!valid(id)) throw Error('Invalid endpoint')
    return exampleQueue(id, lang, body, snippets(id, body, lang))
  },
}
function snippets(id, body, lang) {
  const json = JSON.stringify(body, null, 2)
  if (lang === 'JSON') return json
  // Make each side of a two-picture edit easy to replace independently.
  if (Array.isArray(body?.image_urls) && body.image_urls.length === 2 &&
      body.image_urls.every((value) => typeof value === 'string')) {
    const { image_urls, ...rest } = body
    const [first, second] = image_urls.map((url) => JSON.stringify(url))
    const options = JSON.stringify(rest, null, 2)
    if (lang === 'Python')
      return `import fal_client, json

FIRST_IMAGE_URL = ${first}
SECOND_IMAGE_URL = ${second}
inputs = json.loads(${JSON.stringify(options)})
inputs["image_urls"] = [FIRST_IMAGE_URL, SECOND_IMAGE_URL]
result = fal_client.subscribe(${JSON.stringify(id)}, arguments=inputs)
print(result)`
    if (lang === 'JavaScript')
      return `import { fal } from "@fal-ai/client";

const FIRST_IMAGE_URL = ${first};
const SECOND_IMAGE_URL = ${second};
const input = ${javascriptValue(options)};
input.image_urls = [FIRST_IMAGE_URL, SECOND_IMAGE_URL];
const { data } = await fal.subscribe(${JSON.stringify(id)}, {input});
console.log(data);`
  }
  if (lang === 'Python')
    return (
      'import fal_client, json\n\nresult = fal_client.subscribe(' +
      JSON.stringify(id) +
      ', arguments=json.loads(' +
      JSON.stringify(json) +
      '))\nprint(result)'
    )
  if (lang === 'cURL')
    return (
      'curl --fail-with-body https://queue.fal.run/' +
      id +
      ' -H "Authorization: Key $FAL_KEY" -H "Content-Type: application/json" --data-binary @- <<\'OPENFAL\'\n' +
      json +
      '\nOPENFAL'
    )
  if (lang !== 'JavaScript') throw Error('Unsupported language')
  return (
    'import { fal } from "@fal-ai/client";\n\nconst { data } = await fal.subscribe(' +
    JSON.stringify(id) +
    ', {input: ' +
    javascriptValue(json) +
    '});\nconsole.log(data);'
  )
}
