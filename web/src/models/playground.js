import { rate } from './rate.js'
import { openProviderSetup } from './fal.js'
import { isArtwork } from './art.js'
import { html, render, nothing } from 'lit-html'
import { validPrice } from '../sandbox/engine.js'
import { handOff } from '../media/bridge.js'
import './playground.css'

const route = (id) => '#detail/' + encodeURIComponent(id)
const image = (url) =>
  isArtwork(url)
    ? html`<img src=${url} loading="lazy" alt="" @error=${(e) => (e.target.hidden = true)} />`
    : nothing

function fieldsOf(schema) {
  if (!schema) return html`<p>The provider has not published these fields.</p>`
  const children = Object.entries(schema.properties || {})
  if (schema.items) children.push(['List item', schema.items])
  for (const branch of schema.oneOf || schema.anyOf || schema.allOf || [])
    children.push([branch.title || 'Alternative', branch])
  if (schema.additionalProperties && typeof schema.additionalProperties === 'object')
    children.push(['Other values', schema.additionalProperties])
  return html`${schema.enum ? html`<span>${schema.enum.join(' · ')}</span>` : nothing}
    ${schema.$ref || nothing}
    ${Object.hasOwn(schema, 'default') ? html`<small>Default · ${JSON.stringify(schema.default)}</small>` : nothing}
    ${children.length ? html`<dl>${children.map(([key, field]) => html`
      <dt>${key}${schema.required?.includes(key) ? ' *' : ''}　<small>${field.type || 'JSON'}</small></dt>
      <dd>${field.description || field.title || ''} ${fieldsOf(field)}</dd>`)}
    </dl>` : nothing}`
}
export function addOverview({ endpoint, model, all, right, fields, draft, open }) {
  const same = all.find((m) => m.id === endpoint)
  const task = model.category || same?.category
  const official = /avatar|talking-head|lip-sync/i.test(endpoint) ? 'avatar'
    : /upscal|enhanc/i.test(endpoint) ? (/video/i.test(task || endpoint) ? 'upscale' : 'enhance')
    : { 'text-to-image': 'image', 'image-to-image': 'edit', 'text-to-video': 'video',
        'image-to-video': 'video', 'video-to-video': 'video' }[task]
  if (official) {
    const link = document.createElement('a')
    link.href = '#imagineart/' + official
    link.textContent = 'ImagineArt · Official ↗'
    link.onclick = (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
      const input = draft()
      const picture = input?.image_url || input?.image_urls?.[0] || input?.reference_image_urls?.[0]
      event.preventDefault()
      handOff('imagineart/' + official, {
        prompt: input?.prompt, aspect_ratio: input?.aspect_ratio,
        image: /^data:image\/(png|webp|jpeg);base64,/.test(picture) ? picture : undefined,
      })
    }
    right.parentElement.querySelector('.pg-price')?.before(link)
  }
  const similar = all
    .filter((m) => m.category === model.category && m.id !== endpoint && m.kind !== 'training')
    .slice(0, 6)
  const overview = document.createElement('section')
  overview.className = 'pg-overview'
  const sample = right.querySelector('#remoteOutput')
  const cover = endpoint === 'fal-ai/flux/schnell' ? './studio-art/seamless.jpg' : model.image || same?.image
  if (isArtwork(cover)) {
    // Do not leave a Lit render root in the result node. Jobs replace its children.
    const box = document.createElement('figure')
    box.className = 'pg-sample'
    render(
      html`${image(cover)}
        <figcaption>Catalog preview · Studio illustration</figcaption>`,
      box,
    )
    sample.append(box)
  }
  const show = (tab = 'Overview') =>
    render(
      html`
        <div class="pg-row">
          ${['Overview', 'Inputs', 'Outputs'].map((label) => html`<button aria-pressed=${label === tab} @click=${() => show(label)}>${label}</button>`)}
          <a href=${route(endpoint) + '/examples'}>Browse example inputs ↗</a>
        </div>
        ${
          tab === 'Overview'
            ? html` ${
                  similar.length
                    ? html`<div class="pg-related">
                        ${similar.map(
                          (m) =>
                            html` <button title=${m.id} @click=${() => {
                              const input = draft()
                              if (input) open(m.id, input)
                            }}>
                              ${image(m.image)}<strong>${m.title || m.id}</strong>
                            </button>`,
                        )}
                      </div>`
                    : nothing
                }
                <h2>${same?.title || endpoint}</h2>
                <p>
                  ${model.description || 'Inspect the model parameters and result fields before running.'}
                </p>
                ${similar.length ? html`<p>Choose a related model above to transfer compatible settings. Check inputs before submitting.</p>` : nothing}
                <a href=${route(endpoint) + '/api'}>Read the API guide ↗</a>`
            : html`${fieldsOf(tab === 'Inputs' ? model.input : model.output)}
                <a href=${route(endpoint) + '/api'}>View complete schema ↗</a>`
        }
      `,
      overview,
    )
  show()
  right.after(overview)
}

export function addEstimate({ runner, endpoint, form, getInput }) {
  const box = document.createElement('div')
  box.className = 'pg-price'
  form.querySelector('.actions').before(box)
  let pending = false,
    message = '',
    version = 0
  const update = () =>
    render(
      html`<a href="#rates">Compare rates</a>
        <span aria-live="polite">${message || rate(endpoint) || 'Provider fees apply.'}
          ${!message ? 'Estimates require your fal key.' : nothing}</span>
        <button type="button" ?disabled=${pending} @click=${quote}>
          ${pending ? 'Checking…' : 'Estimate cost'}
        </button>`,
      box,
    )
  async function quote() {
    if (!runner?.status?.providers?.includes('fal')) return openProviderSetup(runner)
    const ticket = ++version
    try {
      const input = getInput()
      if (
        !confirm(
          'Send these inputs, including attached files, to fal for a cost estimate? This does not generate media.',
        )
      )
        return
      pending = true
      update()
      const price = validPrice(await runner.estimate({ endpoint, input }))
      if (ticket === version)
        message =
          price === null
            ? 'No complete USD quote available.'
            : 'Estimated ' +
              new Intl.NumberFormat('en-US', {
                style: 'currency',
                currency: 'USD',
                maximumFractionDigits: 6,
              }).format(price) + ' · fal · ' + new Date().toLocaleString()
    } catch (e) {
      if (ticket === version) message = e.message
    } finally {
      pending = false
      update()
    }
  }
  const clear = () => {
    version++
    message = ''
    update()
  }
  form.addEventListener('input', clear)
  form.addEventListener('reset', clear)
  update()
}
