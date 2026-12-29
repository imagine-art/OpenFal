import { html, render, nothing } from 'lit-html'
import EmblaCarousel from 'embla-carousel'
import { storyPreview } from './generator-tour.js'
import { exampleCode } from './generator-guide.js'
import { publicArtwork } from '../models/api-examples.js'
import { videoGuide, videoOptions, bottomHelp, videoAnswers, prepareClip, scenes } from './generator-video.js'
import { encode } from './clip.js'
import { mountCaptionTool } from './caption-tool.js'
import { editFilm } from './film-editor.js'
import { mountVideo } from './video.js'
import { mountWan } from './wan-panel.js'
import { readReference } from './image-reference.js'
import { handOff } from '../media/bridge.js'

const titles = new Map([
  ['fal-ai/veo3.1', 'Veo 3.1'],
  ['minimax/h3-max/text-to-video', 'H3 Max'],
  ['meta/muse-video-2/text-to-video', 'Muse Video 2'],
  ['blackforestlabs/flux-3-max/text-to-video', 'FLUX 3 Max'],
  ['minimax/h3-max/image-to-video', 'H3 Max · image'],
  ['meta/muse-video-2/image-to-video', 'Muse Video 2 · image'],
  ['meta/muse-video-2/reference-to-video', 'Muse Video 2'],
  ['bytedance/seedance-2.5/us/reference-to-video', 'Seedance 2.5'],
  ['fal-ai/wan/v2.7/text-to-video', 'Wan 2.7'],
  ['bytedance/seedance-2.5/us/text-to-video', 'Seedance 2.5'],
])

const briefs = [
  [
    'ugc',
    'A morning routine',
    'Show the pink bottle beside a bathroom mirror. The presenter turns it toward the window and reads the label. Finish with a close-up of the cap.',
  ],
  [
    'sticker',
    'Tiny desk companion',
    'Unbox a lime-green toy robot on a white desk. The presenter puts it next to a pencil to show its size.',
  ],
  [
    'relight',
    'A new pair of shades',
    'Start outside in hard sunlight. The presenter puts on round sunglasses and points out the tint from two angles.',
  ],
  [
    'packshots',
    'What fits in my bag',
    'Take a small amber bottle from a canvas bag. Show the cap, the bottle and the label in three quick shots.',
  ],
  [
    'interior',
    'Reading corner',
    'Start with a bare corner and move a dark chair into a patch of sunlight. Finish on a quiet shot of the room.',
  ],
  [
    'product-spin',
    'Design details',
    'Show a ceramic sculpture from the side. Follow the curve of the piece with a slow camera movement.',
  ],
  [
    'figurine',
    'Clay character',
    'Show a small orange figure on the workbench. Rotate it gently and describe the finish in one short sentence.',
  ],
  [
    'poster',
    'Behind the stage',
    'Follow a singer from a dim corridor to the stage. Cut to a red spotlight and the sound of the crowd.',
  ],
  [
    'product-shot',
    'Scent review',
    'Describe an amber perfume bottle in a single line while turning it against a teal background. Hold the final frame for a beat.',
  ],
  [
    'headshot',
    'Portrait setup',
    'Show the difference a warm side light makes on a portrait. Let the subject turn slightly as the light comes on.',
  ],
]
const art = (id) => './studio-art/' + id + '.jpg'
const referenceField = (id) => (id.startsWith('meta/') ? 'reference_image_urls' : 'image_urls')

function reel() {
  return html`<div
    class="fm-reel"
    role="region"
    aria-roledescription="carousel"
    aria-label="Product video ideas"
  >
    <div class="fm-track">
      ${briefs.map(
        ([id, title], i) =>
          html`<div class="fm-slot">
            <button type="button" aria-label=${'Show ' + title} aria-pressed=${String(i === 0)}>
              <img src=${art(id)} alt="" draggable="false" /><span>${title}</span>
            </button>
          </div>`,
      )}
    </div>
    <button class="fm-preview" type="button" aria-label="Preview selected caption clip">▶</button>
    <dialog class="fm-player" aria-label="Caption clip preview">
      <button type="button">Close preview</button>
      <output aria-live="polite"></output>
      <video hidden controls playsinline loop muted></video>
      <a hidden>Download preview</a>
    </dialog>
  </div>`
}

function setupPreview(area, selected, signal) {
  const dialog = area.querySelector('.fm-player')
  const status = dialog.querySelector('output')
  const player = dialog.querySelector('video')
  const save = dialog.querySelector('a')
  let active, url
  function clear() {
    active?.abort()
    active = undefined
    player.pause()
    if (url) URL.revokeObjectURL(url)
    url = undefined
    player.removeAttribute('src')
    save.removeAttribute('href')
    player.hidden = save.hidden = true
  }
  signal.addEventListener('abort', clear, { once: true })
  dialog.onclose = clear
  dialog.querySelector('button').onclick = () => dialog.close()
  area.querySelector('.fm-preview').onclick = async () => {
    clear()
    const job = new AbortController()
    active = job
    const [id, title] = briefs[selected()]
    status.textContent = 'Preparing your captioned preview…'
    dialog.showModal()
    try {
      const response = await fetch(art(id), { signal: job.signal })
      if (!response.ok) throw Error('Could not load this illustration.')
      const file = new File([await response.blob()], id + '.jpg', { type: 'image/jpeg' })
      const blob = await encode({
        script: title,
        files: [file],
        seconds: 3,
        ratio: '9:16',
        theme: 'Ink',
        format: 'auto',
        signal: job.signal,
        onFrame: (n) => {
          if (active === job) status.textContent = 'Building frames locally · ' + n + '%'
        },
      })
      if (job.signal.aborted) return
      url = URL.createObjectURL(blob)
      player.src = save.href = url
      save.download = 'preview.' + (blob.type === 'video/webm' ? 'webm' : 'mp4')
      player.hidden = save.hidden = false
      status.textContent = 'Caption preview · 3 seconds · Silent'
      await player.play().catch(() => {
        if (active === job) status.textContent = 'Press play to watch this silent caption preview.'
      })
    } catch (error) {
      if (!job.signal.aborted) status.textContent = error.message
    }
  }
}

function setupReel(root, signal, usePrompt) {
  const area = root.querySelector('.fm-reel')
  const editor = root.querySelector('[name=prompt]')
  const carousel = EmblaCarousel(area, { loop: true, align: 'center' })
  const cards = Array.from(area.querySelectorAll('.fm-track button'))
  setupPreview(area, () => carousel.selectedScrollSnap(), signal)
  const select = () => {
    const chosen = carousel.selectedScrollSnap()
    cards.forEach((card, i) => {
      card.setAttribute('aria-pressed', String(i === chosen))
      const position = Math.abs(i - chosen)
      card.dataset.distance = String(Math.min(position, cards.length - position))
    })
    editor.placeholder = briefs[chosen][2]
  }
  carousel.on('select', select).on('reInit', select)
  const load = () => usePrompt(briefs[carousel.selectedScrollSnap()][2])
  cards.forEach(
    (card, i) =>
      (card.onclick = () => {
        if (i === carousel.selectedScrollSnap()) load()
        else carousel.scrollTo(i, matchMedia('(prefers-reduced-motion: reduce)').matches)
      }),
  )
  area.onkeydown = (e) => {
    if (!e.target.closest('.fm-track') || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return
    e.preventDefault()
    const direction = e.key === 'ArrowRight' ? 1 : -1
    const index = (carousel.selectedScrollSnap() + direction + cards.length) % cards.length
    carousel.scrollTo(index, true)
    cards[index].focus({ preventScroll: true })
  }
  editor.onkeydown = (e) => {
    if (e.key === 'Tab' && !e.shiftKey && !editor.value) {
      e.preventDefault()
      load()
    }
  }
  root.querySelector('.fm-use').onclick = load
  signal.addEventListener('abort', () => carousel.destroy(), { once: true })
  select()
}

function creatorGuide(tool, usePrompt) {
  const ops = tool.models.map((id, i) => [
    tool.labels[i],
    id,
    { prompt: briefs[0][2], [referenceField(id)]: [publicArtwork(briefs[0][0])] },
  ])
  return html`<div class="ft-directory ft-photo-guide fg-guide fv-guide fm-content">
    <section class="fm-summary">
      <strong>Prepare a draft</strong><span>Bring your own picture</span
      ><span>Record your voice separately</span><span>Export a captioned clip</span>
    </section>
    <section class="fm-create">
      <h2>Turn a short product brief into a video</h2>
      <div class="fm-directions">
        <article>
          <h3>Plan the opening</h3>
          <p>
            Start with one detail people can see. Pick a short example above or write the first shot yourself.
          </p>
        </article>
        <article>
          <h3>Bring a reference</h3>
          <p>
            Add a picture in Playground for a provider, or keep the pictures on your device and make a
            captioned clip below.
          </p>
        </article>
        <article>
          <h3>Save your take</h3>
          <p>Preview the result and download the file. For a custom voice, add a WAV before exporting.</p>
        </article>
      </div>
      ${videoOptions()}
    </section>
    <section class="fm-grid">
      <h2>Start with a product idea</h2>
      <p>
        Select the description for an editable draft, or prepare a captioned clip with the illustrated
        product.
      </p>
      <div>
        ${briefs.slice(0, 8).map(
          (scene) =>
            html`<article>
              <img loading="lazy" src=${art(scene[0])} alt=${scene[1]} />
              <button @click=${() => usePrompt(scene[2])}>${scene[1]} ↑</button>
              <button @click=${(e) => prepareClip(e, scene, usePrompt)}>Prepare clip</button>
              <small aria-live="polite"></small>
            </article>`,
        )}
      </div>
    </section>
    ${exampleCode(tool, ops)}
    <section class="fm-routes">
      <div>
        <h3>Make a product clip</h3>
        <p>
          Open a provider model to inspect the accepted references. Check any charges before running and save
          the result before you leave.
        </p>
        <a href=${'#detail/' + encodeURIComponent(tool.endpoint)}>Review model ↗</a>
      </div>
      <div>
        <h3>Reuse a sequence</h3>
        <p>
          Combine an image and narration in the local story template. Review the nodes and model sizes before
          you start.
        </p>
        <a href="#workflows/story">Story workflow ↗</a>
      </div>
    </section>
    ${videoAnswers(tool, 6)} ${bottomHelp()}
  </div>`
}

export function moviePage(root, item, tools, openModel, runner, signal) {
  const ugc = item.slug === 'ugc'
  const text = item.slug === 'text-to-video'
  const models = text
    ? [...item.models, 'bytedance/seedance-2.5/us/text-to-video', 'fal-ai/wan/v2.7/text-to-video']
    : item.models
  const tool = {
    ...item,
    video: true,
    models,
    labels: models.map((id) => titles.get(id) || id),
    endpoint: models[0],
  }
  const input = () => root.querySelector('[name=prompt]')
  function usePrompt(value) {
    if (signal.aborted) return false
    const field = input()
    field.value = value
    field.dispatchEvent(new Event('input', { bubbles: true }))
    field.dispatchEvent(new Event('change', { bubbles: true }))
    field.focus({ preventScroll: true })
    field.scrollIntoView({ block: 'center' })
  }
  async function transfer(e) {
    e.preventDefault()
    const form = e.currentTarget
    const controls = form.elements
    const prompt = controls.prompt.value.trim()
    if (!prompt) {
      controls.prompt.focus()
      return
    }
    const id = controls.model.value
    const file = controls.reference?.files[0]
    if (id === 'imagineart') return handOff('imagineart/video', { prompt, image: file })
    const draft = { prompt }
    if (file) {
      const button = form.querySelector('.ft-go')
      const status = form.querySelector('output')
      button.disabled = true
      status.textContent = 'Checking your picture…'
      try {
        const image = await readReference(file)
        if (signal.aborted || file !== controls.reference.files[0]) return
        draft[referenceField(id)] = [image]
        status.textContent = ''
      } catch (error) {
        status.textContent = error.message
        return
      } finally {
        button.disabled = false
      }
    }
    openModel(id, draft)
  }
  function notebook(e) {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
    document.getElementById('colab').job = {
      prompt: input().value,
      kind: 'video',
      start: !!root.querySelector('.ft-local-video input[type=file]')?.files.length,
    }
  }
  document.title = tool.name + ' · OpenFal'
  render(
    html`<div class="ft-wrap ft-movie" data-tool=${tool.slug}>
      ${
        ugc
          ? nothing
          : html`<div class="ft-crumb">
              <a href="#home">Home</a> / <a href="#tools">Tools</a> /
              ${text ? html`<a href="#tools/ai-video-generator">Video generator</a> /` : nothing} ${tool.name}
            </div>`
      }
      <div class="fm-first">
        <div class="fm-title">
          <span>${ugc ? 'OpenFal · UGC' : text ? 'Video from text' : 'Video studio'}</span>
          <h1>${ugc ? 'UGC Video Generator' : text ? 'Text to Video Generator' : 'AI Video Generator'}</h1>
          <p>
            ${ugc ? 'Plan a product story. Choose an example or write your own script, then add references in Playground.' : text ? 'Write a description and choose a model to review the video settings. For a captioned movie in your browser, use one line per scene.' : 'Start with a description or a picture. Choose a model to review the available video settings.'}
          </p>
        </div>
        ${ugc ? reel() : nothing}
        <form class="ft-video" @submit=${transfer}>
          <textarea
            name="prompt"
            required
            rows="1"
            placeholder="What moves in this shot?"
            aria-label="Video prompt"
          ></textarea>
          <select name="model" aria-label="Video model" @change=${event => {
            event.target.form.querySelector('.ft-go').setAttribute('aria-label',
              event.target.value === 'imagineart' ? 'Review ImagineArt settings' : 'Review in Playground')
          }}>
            <option value="imagineart">ImagineArt · Official</option>
            ${models.map((id, i) => html`<option value=${id}>${tool.labels[i]}</option>`)}
          </select>
          ${ugc ? html`<button type="button" class="fm-use">Use this idea · Tab</button>` : nothing}
          ${
            ugc
              ? html`<div class="fm-reference">
                    <label>
                      <input
                        type="file"
                        name="reference"
                        accept="image/png,image/webp,image/jpeg"
                        aria-label="Product photo"
                        @change=${(e) => {
                          const control = e.currentTarget
                          control.nextElementSibling.textContent = control.files[0]?.name || 'Attach a photo'
                          control.closest('.fm-reference').querySelector('button').hidden =
                            !control.files.length
                          control.form.querySelector('output').textContent = ''
                        }}
                      />
                      <span>Attach a photo</span>
                    </label>
                    <button
                      type="button"
                      hidden
                      @click=${(e) => {
                        const input = e.currentTarget.form.elements.reference
                        input.value = ''
                        input.dispatchEvent(new Event('change'))
                      }}
                    >
                      Remove photo
                    </button>
                  </div>
                  <output aria-live="polite"></output>`
              : nothing
          }
          <button type="submit" class="ft-go" aria-label="Review ImagineArt settings">
            ${ugc ? '↑' : 'Review ↗'}
          </button>
        </form>
        <div class="fm-links">
          <span>Provider runs need your key and may cost money.</span>
          ${ugc ? nothing : html`<button type="button" @click=${() => usePrompt(scenes[0][2])}>Try a coastal drive</button>`}
          <button type="button" @click=${() => {
            const wan = root.querySelector('.ft-wan')
            wan.scrollIntoView({ block: 'center' })
            wan.querySelector('select')?.focus({ preventScroll: true })
          }}>Make locally with Wan</button>
          <button type="button" @click=${() => editFilm(signal)}>Open video timeline</button>
          <button type="button" @click=${() => {
            const panel = root.querySelector('.ft-clip details')
            panel.open = true
            panel.querySelector('summary').focus({ preventScroll: true })
            panel.scrollIntoView({ block: 'start' })
          }}>Edit a clip here for free</button>
          <a href="#colab" @click=${notebook}>Prepare Google Colab notebook ↗</a>
          <a href="#rates">Compare rates</a>
          <a href="#imagineart/avatar">Talking avatar</a>
          <a href="#imagineart/upscale">Upscale video</a>
        </div>
        ${ugc ? nothing : storyPreview()}
      </div>
      ${ugc ? creatorGuide(tool, usePrompt) : videoGuide(tool, tools, usePrompt)}
    </div>`,
    root,
  )
  mountCaptionTool(root, signal, editFilm)
  mountVideo(root, runner, signal)
  mountWan(root, runner, signal)
  if (ugc) setupReel(root, signal, usePrompt)
}
