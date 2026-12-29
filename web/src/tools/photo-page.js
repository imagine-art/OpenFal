import { html } from 'lit-html'
import 'img-comparison-slider'
import 'img-comparison-slider/dist/styles.css'
import { guides } from './photo-guides.js'
import { block, orderedTools } from './directory.js'

const base = (id) => './studio-art/' + id + '.jpg'

function example(slug, [key, tag, title, detail, backdrop], open) {
  const resize = slug === 'resize-image'
  const before = slug === 'image-upscaler' ? './edits/' + key + '.webp' : base(key)
  const after =
    slug === 'background-remover' ? './example-cuts/' + key + '.png' : './edits/' + slug + '-' + key + '.webp'
  return html`<article class="ft-example">
    <div class="ft-compare">
      ${
        resize
          ? html`<img loading="lazy" src=${before} alt="" class="ft-framing" /><img
                loading="lazy"
                src=${after}
                alt=${title}
                class="ft-crop"
              />`
          : html`<img-comparison-slider aria-label=${title} value="50">
              <img loading="lazy" slot="first" style=${backdrop ? 'background:#fdd2ab' : ''} src=${backdrop ? after : before} alt=${'Before · ' + tag} />
              <img loading="lazy" slot="second" style=${backdrop ? 'background:#d3e8fa' : ''} src=${after} alt=${'After · ' + title} />
              <span slot="handle">‹　›</span>
            </img-comparison-slider>`
      }
      <button @click=${() => open(before)}>Use this photo ↗</button>
    </div>
    <div class="ft-example-copy">
      <span>${tag}</span>
      <h3>${title}</h3>
      <p>${detail}</p>
    </div>
  </article>`
}

export function relatedTools(slug, tools) {
  const items = orderedTools(tools)
  return html`<section class="ft-related">
    <span>More tools</span>
    <h2>
      Choose the next step<br />
      for your project.
    </h2>
    <p>
      Take an image into another editor, use it as a reference or turn it into a video. Download your result
      first so you can use the same file again.
    </p>
    ${block(
      'Browser tools and quick starts',
      'Work in this tab or review a model and its requirements before running.',
      items.slice(0, 8).filter((t) => t.slug !== slug),
    )}
    ${block(
      'Model and video tools',
      'Choose a connected provider or use your own hardware when the tool supports it. Provider charges can apply.',
      items.slice(8).filter((t) => t.slug !== slug),
    )}
    <a class="ft-all-link" href="#tools">All tools ↗</a>
  </section>`
}

// Only Apply sends a photo to the connected computer.
function useAdjustment(button, choice, open) {
  const work = button.closest('.ft-picture').querySelector('.ft-work')
  const form = work.querySelector('form')
  const feedback = button.nextElementSibling
  feedback.textContent = ''
  if (form.inert || form.querySelector('.ft-go').disabled) {
    feedback.textContent = 'Finish the current action or cancel it before changing settings.'
    return
  }
  if (choice === 'bottle') return open(base('product-shot'))
  if (choice === 'file') {
    form.querySelector('.ft-pick').click()
    work.scrollIntoView({ block: 'center' })
    return
  }
  if (choice === 'projects') {
    const projects = work.querySelector('.ft-projects')
    if (projects.hidden) form.querySelector('[data-projects]').click()
    projects.querySelector('input').focus()
    projects.scrollIntoView({ block: 'center' })
    return
  }
  // Dispatch one change for the group so one Undo restores the previous settings.
  const first = form.elements.namedItem(Object.keys(choice)[0])
  const changes = Object.entries(choice).filter(([key, value]) => form.elements.namedItem(key).value !== value)
  if (changes.length || form.querySelector('.ft-settings').hidden) {
    for (const [key, value] of changes) form.elements.namedItem(key).value = value
    first.dispatchEvent(new Event('input', { bubbles: true }))
    first.dispatchEvent(new Event('change', { bubbles: true }))
  } else {
    feedback.textContent = 'These settings are already selected.'
  }
  const focus = choice.fill === 'Color' ? 'color' : choice.fill === 'Generate' ? 'prompt' :
    choice.preset === 'Custom' ? 'width' : null
  const target = focus ? form.elements.namedItem(focus) : first.disabled ? form.querySelector('.ft-go') : first
  target.focus({ preventScroll: true })
  target.scrollIntoView({ block: 'center' })
}

export function photoPage(tool, tools, open) {
  const guide = guides[tool.slug],
    resize = tool.slug === 'resize-image'
  const shortcuts = [
    ['Start from your own file', 'Choose one PNG, JPEG or WebP up to 30 MB and 24 megapixels. Some edits require a smaller source. Your original file stays unchanged.', 'Choose a photo', 'file'],
    ...guide.adjustments,
    ['Keep an editable version', 'Save edit keeps one quick copy for this tool. Use Projects to name several versions and reopen their settings and undo history in this browser.', 'Show saved projects', 'projects'],
  ]
  const instructions = [
    'Choose a PNG, JPEG or WebP from your device. Drop it on the upload area or try one of the four pictures above. The original file stays unchanged.',
    guide.action,
    'Choose Apply, then move the divider to compare both versions. Download the result or choose Save to Assets to keep a copy in this browser.',
  ]
  return html`<div class="ft-directory ft-photo-guide" data-edit=${tool.slug}>
    <section class="ft-examples">
      <span>${guide.label}</span>
      <h2>${guide.heading}</h2>
      ${guide.examples.map((e) => example(tool.slug, e, open))}
    </section>
    <section class="ft-steps">
      <span>How to use it</span>
      <h2>Three quick steps.</h2>
      <p>
        Start with a picture. Choose the settings that fit your project, compare both versions and save a new
        file.
      </p>
      <div>
        ${guide.steps.map(
          (title, i) =>
            html`<article>
              <span>Step 0${i + 1}</span>
              <h3>${title}</h3>
              <p>${instructions[i]}</p>
            </article>`,
        )}
      </div>
    </section>
    <section class="ft-tips">
      <span>Practical tips</span>
      <h2>${guide.tipsTitle}</h2>
      <p>
        Take a moment to inspect the version you plan to use. A small change can help keep important details
        visible.
      </p>
      <div>
        ${guide.tips.map(
          ([title, body], i) =>
            html`<article>
              <span>Tip 0${i + 1}</span>
              <h3>${title}</h3>
              <p>${body}</p>
            </article>`,
        )}
      </div>
    </section>
    <section class="ft-development">
      <div>
        <span>Workflows</span>
        <h2>${resize ? 'Reuse a crop.' : 'Repeat an edit.'}</h2>
        <p>
          In Workflows, choose
          ${({ 'resize-image': 'Crop', 'image-extender': 'Extend', 'image-upscaler': 'Upscale', 'background-remover': 'Subject cutout' })[tool.slug]}
          and connect a saved picture to that step. Choose your settings and save the workflow to reuse it.
        </p>
        <div class="ft-links">
          <a href="#workflows">Open workflows ↗</a
          ><a href=${tool.model ? '#detail/' + encodeURIComponent(tool.model) : '#models'}
            >${tool.model ? 'Paid API ↗' : 'API catalog ↗'}</a
          >
        </div>
      </div>
    </section>
    <section class="ft-faq">
      <span>Editing guide</span>
      <h2>Tools and settings</h2>
      ${shortcuts.map(
        ([title, hint, label, choice]) =>
          html`<details>
            <summary>${title}</summary>
            <p>${hint}</p>
            <button type="button" @click=${(event) => useAdjustment(event.currentTarget, choice, open)}>${label}</button>
            <span aria-live="polite"></span>
          </details>`,
      )}
    </section>
    ${relatedTools(tool.slug, tools)}
  </div>`
}
