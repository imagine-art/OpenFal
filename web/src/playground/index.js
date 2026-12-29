import { html, render } from 'lit-html'
import { saveAsset } from '../console/store.js'
import { handOff } from '../media/bridge.js'
import './playground.css'
export function mountPlayground(root, { choose, example, samples, spritePrompts, landscape, send }) {
  const $ = (s) => root.querySelector(s)
  const fold = (expanded) => {
    root.classList.toggle('pg-open', expanded)
    $('#pg-expand').setAttribute('aria-expanded', String(expanded))
    $('#pg-expand').setAttribute('aria-label', expanded ? 'Collapse inputs' : 'Show all inputs')
    if (!expanded) $('#pg-fields').scrollTop = 0
  }
  const focus = (state) => {
    root.classList.toggle('pg-wide', state)
    $('#pg-focus').setAttribute('aria-pressed', String(state))
    const title = state ? 'Return to inputs' : 'Focus on result'
    $('#pg-focus').title = title
    $('#pg-focus').setAttribute('aria-label', title)
  }
  $('#pg-expand').onclick = () => fold(!root.classList.contains('pg-open'))
  $('#pg-focus').onclick = () => focus(!root.classList.contains('pg-wide'))
  $('#pg-choose').onclick = choose
  $('#pg-send').onclick = send
  const providers = document.createElement('small')
  render(html`<a href="#imagineart/image" @click=${(event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    const image = root.dataset.engine === 'comfyui' && !$('#reference').hidden
      ? $('#thumb').src : $('.hosted-controls:not([hidden]) img')?.src
    const ratio = $('#input').elements.ratio.value
    handOff(image ? 'imagineart/edit' : 'imagineart/image', {
      image, prompt: $('#prompt').value.trim(),
      aspect_ratio: $('#ratios').hidden ? undefined : { wide: '3:2', tall: '2:3', square: '1:1' }[ratio],
    })
  }}>ImagineArt · Official ↗</a> · <a href="#rates">Compare rates</a>`, providers)
  $('#pg-fields').firstElementChild.after(providers)
  $('#pg-preview').onclick = () => {
    $('#preview').click()
    focus(false)
  }
  $('#pg-request').onclick = $('#pg-schema').onclick = () => {
    $('#api').click()
    fold(false)
  }
  $('#pg-copy').onclick = async (e) => {
    const link = new URL(location.href)
    link.search = ''
    link.hash = 'playground/' + root.dataset.engine + (root.hasAttribute('data-guided') ? '/first' : '')
    const button = e.currentTarget
    try {
      await navigator.clipboard.writeText(link.href)
      button.textContent = '✓'
      button.setAttribute('aria-label', 'Link copied')
    } catch {
      window.prompt('Copy this Playground link', link.href)
    }
    setTimeout(() => {
      button.textContent = '⧉'
      button.setAttribute('aria-label', 'Copy playground link')
    }, 1500)
  }
  $('#pg-edit').onclick = async () => {
    const src = $('#output').getAttribute('src')
    if (!src) return
    try {
      const id = await saveAsset(src, $('#title').textContent + ' image', 'Playground')
      location.hash = 'editor/' + id
    } catch {
      $('#status').textContent = 'Could not save a copy. Download this picture and free up browser storage.'
    }
  }
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      focus(false)
      fold(false)
    }
  })
  const views = new Map()
  let showAll = false
  const draw = () => {
    const provider = root.dataset.engine
    const prompts = provider === 'sprite' ? spritePrompts : samples
    $('#pg-more').textContent = showAll ? 'Fewer examples' : 'More examples ↗'
    $('#pg-more').hidden = prompts.length <= 3
    render(
      html`${prompts.slice(0, showAll ? prompts.length : 3).map((value, i) => {
        if (provider === 'browser' && !views.has(value))
          views.set(value, landscape({ width: 480, height: 300, prompt: value, seed: 42 }))
        return html`<button
          title=${value}
          @click=${() => {
            if ($('#pg-fields').inert) return
            example(value)
            $('#pg-preview').click()
            fold(false)
            if (root.hasAttribute('data-guided')) {
              $('#postcard-scene').focus({ preventScroll: true })
              $('.result').scrollIntoView({ block: 'start' })
            } else {
              $('#prompt').focus()
              $('#prompt').scrollIntoView({ block: 'nearest' })
            }
          }}
        >
          ${provider === 'browser' ? html`<img src=${views.get(value)} alt="" />` : html`<small>Example ${i + 1}</small>`}<span
            >${value}</span
          >
        </button>`
      })}`,
      $('#pg-examples'),
    )
  }
  $('#pg-gallery').onclick = () => {
    focus(false)
    fold(false)
    showAll = true
    draw()
    $('#pg-examples button')?.focus()
    $('.pg-overview').scrollIntoView({ block: 'start' })
  }
  $('#pg-more').onclick = () => {
    showAll = !showAll
    draw()
  }
  return {
    contract: 1,
    guide(active) {
      root.toggleAttribute('data-guided', active)
      $('#pg-leave-guide').hidden = !active
      if (active) {
        $('#pg-preview').click()
        fold(false)
        $('#postcard-scene').setAttribute('aria-describedby', 'postcard-guide')
        $('#postcard-scene').focus({ preventScroll: true })
      } else $('#postcard-scene')?.removeAttribute('aria-describedby')
    },
    revealProgress() {
      fold(false)
      if (window.matchMedia('(max-width: 730px)').matches)
        $('.result').scrollIntoView({ block: 'start', behavior: 'instant' })
    },
    select(id) {
      root.dataset.engine = id
      fold(false)
      focus(false)
      showAll = false
      draw()
    },
  }
}
