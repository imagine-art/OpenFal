import { html, nothing } from 'lit-html'
import { live } from 'lit-html/directives/live.js'
import { readyName, displayName } from '../model-choice.js'
import { db, list, exportJSON, saveAsset } from './store.js'
import { fileData } from './file-data.js'
import { archive } from './image-archive.js'
import { falOperations } from '../models/fal.js'
import { rate } from '../models/rate.js'
import { newChat, projectFrom, buildPlan, refinement, snapshot } from './agent-project.js'
import './agent.css'

const suggestions = [
  'Sunset over a mountain lake', 'A quiet forest at sunrise', 'Ocean and clouds in teal',
  'Night sky above pine trees', 'An autumn valley at sunset', 'A blue forest under moonlight',
]
const running = new Map()
const hosted = 'fal-ai/flux/schnell'

export async function agent(context) {
  const { paint, runner, handle, note, signal, samples } = context
  if (context.id === 'hosted') return (await import('./agent-hosted.js')).hosted(context)
  let projects = (await list('projects')).map(projectFrom)
  let project = projects[0] || projectFrom()
  let chat = project.chats.find((c) => c.id === project.active)
  let offset = 0, waiting = false, models = [], timer
  const selectedModel = () => chat.model || readyName(runner.status) || runner.status?.models?.[0] || ''
  let online = ''
  const writer = () => models.includes(chat.writer) ? chat.writer : models[0]
  const persist = async () => {
    clearTimeout(timer)
    timer = undefined
    if (!project.name) project.name = chat.draft.trim().slice(0, 36) || 'Untitled project'
    project.at = Date.now()
    projects = [project, ...projects.filter((p) => p.id !== project.id)]
    await db.projects.put(project)
  }
  const storeError = () => note('Browser storage is full or unavailable. Export this project before leaving.')
  const changed = () => {
    clearTimeout(timer)
    timer = setTimeout(() => persist().catch(storeError), 200)
  }
  const flush = () => { if (timer) persist().catch(storeError) }
  signal.addEventListener('abort', flush, { once: true })
  document.querySelector('body > dialog')?.addEventListener('close', show, { signal })
  window.addEventListener('pagehide', flush, { signal })
  const act = (fn) => handle(async (event) => {
    if (waiting || running.has(project.id)) return
    waiting = true
    try {
      await fn(event)
    } finally {
      waiting = false
      show()
    }
  })
  const choose = act(async (e) => {
    const target = e.target.value
    if (timer) await persist()
    project = projects.find((p) => p.id === target) || projectFrom()
    chat = project.chats.find((c) => c.id === project.active)
    if (target) await persist()
  })
  const changeChat = async (target) => {
    project.active = target.id
    chat = target
    await persist()
  }
  const edit = (field, value) => {
    chat[field] = value
    chat.plan = undefined
    changed()
    show()
  }
  const refine = act(async () => {
    if (!runner.status) return runner.open()
    show()
    if (online) {
      if (!confirm('Send your project preferences, recent prompts and draft to ' + online + ' for paid text refinement?')) return
      const result = await runner.agent({ writer: online, approved: true, messages: refinement(project, chat) })
      chat.plan = buildPlan({ ...chat, draft: result.text.trim().slice(0,1500) }, selectedModel())
      note('Review the refined prompt below before making a picture.')
    } else if (!models.length) {
      note('Looking for local writing models…')
      models = (await runner.agent({})).models
      if (!models.length) throw Error('Install a local chat model in Ollama, then connect again.')
      if (!models.includes(chat.writer)) chat.writer = models[0]
      note('Choose a writer and select Refine locally.')
    } else {
      note('Refining the prompt on this computer…')
      const response = await runner.agent({ model: writer(), messages: refinement(project, chat) })
      const draft = response.text?.trim().slice(0, 1500)
      if (!draft) throw Error('The writing model returned no text. Try another model or prompt.')
      chat.plan = buildPlan({ ...chat, draft }, selectedModel())
      note('Review the refined prompt below before making a picture.')
    }
    await persist()
  })
  const plan = act(async () => {
    const body = buildPlan(chat, selectedModel())
    if (body.provider === 'comfyui' && (!runner.status?.comfy || !runner.status.models?.includes(body.model))) {
      await persist()
      return runner.open()
    }
    chat.plan = body
    await persist()
  })
  const run = act(async () => {
    if (!chat.plan?.prompt.trim()) throw Error('Review the prompt first.')
    const body = { ...chat.plan, prompt: chat.plan.prompt.trim() }
    if (body.provider === 'comfyui' && (!runner.status?.comfy || !runner.status.models?.includes(body.model))) {
      note('Reconnect the original model, or choose a different model and make a fresh plan.')
      return runner.open()
    }
    const paid = body.provider === 'fal'
    if (paid && !runner.status?.providers?.includes('fal')) return runner.open(true)
    if (paid && !confirm('Send this prompt, seed and picture size to fal for one paid image?')) return
    const count = paid ? 1 : chat.count || 1
    const controller = new AbortController()
    running.set(project.id, controller)
    let turn
    try {
      for (let i = 0; i < count && !controller.stop && !controller.signal.aborted; i++) {
        turn = snapshot(chat, i ? { ...body, seed: crypto.getRandomValues(new Uint32Array(1))[0] >>> 1 } : body)
        controller.turnId = turn.id
        controller.progress = paid ? 'Sending to fal…' : 'Making picture ' + (i + 1) + ' of ' + count + '…'
        show()
        await persist()
        controller.signal.throwIfAborted()
        if (paid) {
          const { prompt, seed, width, height } = body
          turn.request = await falOperations(runner).submit(hosted, { prompt, seed, image_size: { width, height } })
          turn.state = 'queued'
        } else {
          const result = body.provider === 'browser'
            ? await runner.render(turn.body, { withAsset: true })
            : await runner.generate(turn.body, controller.signal)
          turn.image = result.image
          turn.asset = result.assetId
          turn.state = 'completed'
        }
      }
      if (controller.stop) note('Stopped after the current picture. Finished pictures stay in the project.')
      chat.draft = ''
      chat.reference = undefined
    } catch (error) {
      if (!turn) throw error
      turn.state = controller.signal.aborted ? 'stopped' : 'failed'
      turn.error = controller.signal.aborted ? 'Stopped. Check the queue before retrying.' : error.message
      note(turn.error)
    } finally {
      running.delete(project.id)
      await persist().catch(storeError)
      window.dispatchEvent(new CustomEvent('agent-project-updated', { detail: project.id }))
      if (turn?.request && !signal.aborted) context.recover(hosted, turn.request)
    }
  })
  window.addEventListener('agent-project-updated', async (event) => {
    if (waiting || project.id !== event.detail) return
    let saved
    try {
      saved = await db.projects.get(event.detail)
    } catch {
      note('The project could not be reloaded. Check browser storage and look in Assets for finished pictures.')
      show()
      return
    }
    if (!saved || signal.aborted || project.id !== event.detail || waiting) return
    project = projectFrom(saved)
    chat = project.chats.find((c) => c.id === project.active)
    show()
  }, { signal })

  function show() {
    if (signal.aborted) return
    const controller = running.get(project.id)
    const busy = waiting || !!controller
    const media = chat.turns.filter((turn) => turn.image)
    const disabled = chat.engine === 'comfyui' && (!runner.status?.comfy || !runner.status.models?.includes(selectedModel()))
    const paid = chat.engine === 'fal'
    const needsKey = paid && !runner.status?.providers?.includes('fal')
    const current = chat.plan
    paint(html`<div class="oc-agent">
      <div class="oc-title"><h1>Agent</h1>
        <a href="#agent/hosted">Hosted chat · paid key</a>
        <select aria-label="Project" ?disabled=${busy} @change=${choose}>
          <option value="">New project</option>
          ${projects.map((p) => html`<option value=${p.id} ?selected=${p.id === project.id}>${p.name}</option>`)}
        </select>
      </div>
      <p>Plan a picture, refine the prompt on your computer and choose which drafts to make.</p>
      <div class="ag-work">
        <aside class="oc-panel">
          <label>Project name<input maxlength="100" .value=${live(project.name)} ?disabled=${busy}
            @change=${act(async (e) => { project.name = e.target.value.trim(); await persist() })}></label>
          <div class="ag-chats">
            ${project.chats.map((item) => html`<button ?disabled=${busy} aria-pressed=${item === chat} @click=${act(() => changeChat(item))}>${item.name}</button>`)}
            <button ?disabled=${busy} @click=${act(async () => {
              const next = newChat()
              project.chats.push(next)
              await changeChat(next)
            })}>＋ New chat</button>
            <button ?disabled=${busy} @click=${act(async () => {
              const next = { ...structuredClone(chat), id: crypto.randomUUID(), name: 'Copy · ' + chat.name }
              project.chats.push(next)
              await changeChat(next)
            })}>Fork chat</button>
          </div>
          <label>Project memory<textarea rows="4" maxlength="4000" placeholder="Style and directions for the local writer"
            .value=${live(project.memory)} ?disabled=${busy} @input=${(e) => { project.memory = e.target.value; changed() }}></textarea></label>
          <button ?disabled=${busy} @click=${act(async () => { await persist(); note('Project saved on this device.') })}>Save project</button>
          <button @click=${() => exportJSON(project, 'agent-project')}>Export project</button>
          ${project.name ? html`<button ?disabled=${busy} @click=${act(async () => {
            if (!confirm('Delete this project and all of its chats? Saved assets stay in the library.')) return
            clearTimeout(timer)
            timer = undefined
            await db.projects.delete(project.id)
            projects = projects.filter((p) => p !== project)
            project = projectFrom()
            chat = project.chats[0]
          })}>Delete project</button>` : nothing}
        </aside>
        <div class="ag-chat">
          ${chat.turns.length ? chat.turns.map((turn) => html`<article class="oc-panel">
            <p>${turn.prompt}</p>
            ${turn.image ? html`<img alt="Generated image" src=${turn.image} />` :
              turn.request ? html`<button ?disabled=${busy} @click=${() => context.recover(hosted, turn.request)}>View in Queue</button>`
              : html`<p>${turn.error || (controller?.turnId === turn.id && controller?.progress) ||
                'Interrupted. Check Requests before trying again.'}</p>`}
            <small>${turn.engine === 'fal' ? 'FLUX Schnell' : turn.body?.model || turn.model ? displayName(turn.body?.model || turn.model) : 'Landscape Studio'} ${turn.body ? '· Seed ' + turn.body.seed : ''}</small>
            <div class="oc-actions">
              <button ?disabled=${busy} @click=${act(async () => {
                chat.draft = turn.prompt
                chat.engine = turn.engine || 'browser'
                chat.reference = turn.body?.image
                chat.model = turn.body?.model || turn.model
                chat.strength = turn.body?.strength ?? 0.65
                chat.ratio = !turn.body ? '3:2' : turn.body.width === turn.body.height ? '1:1' : turn.body.width < turn.body.height ? '2:3' : '3:2'
                chat.plan = turn.body && { ...turn.body }
                await persist()
              })}>${turn.image || turn.request ? 'Reuse prompt' : 'Review retry'}</button>
              ${turn.image ? html`<button ?disabled=${busy} @click=${act(async () => {
                chat.engine = 'comfyui'
                if (!chat.draft.trim()) chat.draft = turn.prompt
                edit('reference', turn.image)
                await persist()
              })}>Use as reference</button>
              ${turn.asset ? html`<button @click=${handle(async () => {
                if (!await db.assets.get(turn.asset)) throw Error('This image was removed from Assets. Choose Edit copy.')
                location.hash = 'editor/' + turn.asset
              })}>Edit image</button>` : nothing}
              <button @click=${handle(async () => {
                const asset = await saveAsset(turn.image, turn.prompt.slice(0, 64), 'Agent')
                location.hash = 'editor/' + asset
              })}>Edit copy</button>` : nothing}
            </div>
          </article>`) : html`<div class="oc-suggest">
            ${suggestions.slice(0, 3).map((_, i) => html`<button ?disabled=${busy} @click=${() => edit('draft', suggestions[(i + offset) % suggestions.length])}>
              ${samples?.length ? html`<img alt="" src=${samples[(i + offset) % samples.length]}>` : nothing}
              ${suggestions[(i + offset) % suggestions.length]}</button>`)}
            <button @click=${() => { offset = (offset + 3) % suggestions.length; show() }}>Shuffle</button>
          </div>`}
          ${current ? html`<div class="oc-panel"><h3>Review plan</h3>
            ${paid ? html`<p>One paid ${current.width} × ${current.height} image with FLUX Schnell. Track, cancel or download in Queue.</p>
              <p>Reference rate · ${rate(hosted)}. Check the current rate before running.</p>`
              : html`<p>Make ${current.width} × ${current.height} pictures with ${current.model ? displayName(current.model) : 'Landscape Studio'} and save to Assets. No provider fees.</p>
              <label>Pictures<select ?disabled=${busy} @change=${e => { chat.count = Number(e.target.value); changed(); show() }}>
                ${[1,2,3,4].map(n => html`<option ?selected=${n === (chat.count || 1)}>${n}</option>`)}
              </select></label>`}
            ${current.image ? html`<img class="ag-thumb" src=${current.image} alt="Plan reference">` : nothing}
            <textarea aria-label="Edit prompt" maxlength="1500" ?disabled=${busy} .value=${live(current.prompt)}
              @input=${(e) => { current.prompt = e.target.value; changed() }}></textarea>
            <button class="oc-main" ?disabled=${busy} @click=${run}>${disabled ? 'Set up model' : needsKey ? 'Connect your fal key' : paid ? 'Review paid request' : 'Approve & run'}</button>
            <button ?disabled=${busy} @click=${() => edit('draft', current.prompt)}>Revise plan</button>
            <button ?disabled=${busy} @click=${() => edit('plan', undefined)}>Discard plan</button>
          </div>` : nothing}
          ${controller && !paid ? html`
            ${chat.engine === 'comfyui' ? html`<button ?disabled=${controller.signal.aborted} @click=${() => { controller.abort(); show() }}>Stop generation</button>` : nothing}
            ${chat.count > 1 ? html`<button ?disabled=${controller.stop} @click=${() => { controller.stop = true; show() }}>Stop after this picture</button>` : nothing}` : nothing}
          <form class="oc-compose oc-panel" @submit=${plan}>
            <textarea aria-label="Picture prompt" required maxlength="1500" ?disabled=${busy} .value=${live(chat.draft)}
              placeholder="Describe what you want to create…" @input=${(e) => edit('draft', e.target.value)}></textarea>
            <div class="oc-actions">
              <select aria-label="Engine" ?disabled=${busy} @change=${(e) => {
                if (e.target.value !== 'comfyui') chat.reference = undefined
                edit('engine', e.target.value)
              }}><option value="browser" ?selected=${chat.engine === 'browser'}>Browser landscape</option>
                <option value="comfyui" ?selected=${chat.engine === 'comfyui'}>Local image model</option>
                <option value="fal" ?selected=${paid}>FLUX Schnell · paid</option>
              </select>
              <select aria-label="Picture shape" ?disabled=${busy} @change=${(e) => edit('ratio', e.target.value)}>
                ${['3:2','1:1','2:3'].map((r) => html`<option ?selected=${r === chat.ratio}>${r}</option>`)}
              </select>
              ${chat.engine === 'comfyui' ? html`
                ${runner.status?.models?.length ? html`<select aria-label="Local image model" ?disabled=${busy} @change=${(e) => edit('model', e.target.value)}>
                  ${runner.status.models.includes(selectedModel()) ? nothing : html`<option value="" selected disabled>Choose an installed model</option>`}
                  ${runner.status.models.map((m) => html`<option value=${m} ?selected=${m === selectedModel()}>${displayName(m)}</option>`)}
                </select>` : nothing}
                <label>Reference picture<input aria-label="Reference" ?disabled=${busy} type="file" accept="image/png,image/jpeg,image/webp"
                  @change=${act(async (e) => {
                    if (e.target.files[0]) edit('reference', await fileData(e.target.files[0]))
                    e.target.value = ''
                  })}></label>
                ${chat.reference ? html`<img class="ag-thumb" src=${chat.reference} alt="Reference picture">
                  <label>Redraw strength<input type="range" min=".05" max="1" step=".05" ?disabled=${busy} .value=${String(chat.strength)}
                    @input=${(e) => edit('strength', e.target.valueAsNumber)}></label>
                  <button type="button" ?disabled=${busy} @click=${() => edit('reference', undefined)}>Remove reference</button>` : nothing}
              ` : nothing}
              <select aria-label="Writing provider" ?disabled=${busy} @change=${e=>{online=e.target.value;show()}}>
                <option value="">Local · Ollama</option>
                ${(runner.status?.writers ?? []).map(id=>html`<option .value=${id} ?selected=${online===id}>${id==='openai'?'OpenAI':'OpenRouter'} · paid</option>`)}
              </select>
              ${!online && models.length ? html`<select aria-label="Ollama model" ?disabled=${busy} @change=${(e) => edit('writer', e.target.value)}>
                ${models.map((m) => html`<option ?selected=${m === writer()}>${m}</option>`)}
              </select>` : nothing}
              <button type="button" ?disabled=${busy} @click=${refine}>${online ? 'Refine with API' : models.length ? 'Refine locally' : 'Connect Ollama'}</button>
              ${disabled ? html`<button type="button" class="oc-main" ?disabled=${busy} @click=${() => runner.open()}>Set up image model</button>`
                : html`<button class="oc-main" ?disabled=${busy}>Plan image ↑</button>`}
            </div>
            ${paid ? html`<small>Requires your own <a href="https://github.com/imagine-art/OpenFal#provider-keys" target="_blank" rel="noreferrer">fal key ↗</a>. Only the approved prompt, seed and picture size go to fal.</small>
              ${needsKey ? html`<button type="button" @click=${() => runner.open(true)}>Set up fal</button>` : nothing}`
              : chat.engine === 'browser' ? html`<small>The browser draws a landscape using your words to choose the colors and terrain.</small>` : nothing}
          </form>
        </div>
        <aside class="oc-panel ag-media"><h3>Chat media</h3>
          <button @click=${handle(async () => {
            const { sequence } = await import('./agent-sequence.js')
            sequence(signal, media.map(turn => ({ url: turn.image, label: turn.prompt.slice(0, 50) })))
          })}>Edit video sequence</button>
          ${media.length ? html`<button @click=${handle(() => archive(media.map((turn) => ({ data: turn.image }))))}>Save pictures</button>
            ${media.map((turn, i) => html`<a download=${'picture-' + (i + 1) + '.' + turn.image.split(';')[0].split('/').at(-1)} href=${turn.image}><img src=${turn.image} alt=${turn.prompt}>Download picture</a>`)}
          ` : html`<p>Finished pictures appear here.</p>`}
        </aside>
      </div>
    </div>`)
  }
  show()
}
