import { html, nothing } from 'lit-html'
import { download, saveAsset, when } from './store.js'
import { validateDataset } from './training-data.js'

const base = 'z-image'
const active = (job) => ['training', 'generating', 'stopping'].includes(job?.state)
const setup = html`<details>
  <summary>Advanced · Set up Z-Image on Apple Silicon</summary>
  <p>Use a separate Python 3.13 environment with mflux 0.25.0 and the full
    <a href="https://huggingface.co/Tongyi-MAI/Z-Image" target="_blank" rel="noreferrer">Z-Image base</a>
    (Apache-2.0). These steps require the free uv package manager and about 20.6 GB for model weights,
    plus space for packages and checkpoints. The smaller Turbo installation is incompatible.</p>
  <pre>uv venv --python 3.13 ~/.openfal/trainer
uv pip install --python ~/.openfal/trainer/bin/python3 mflux==0.25.0
~/.openfal/trainer/bin/hf download Tongyi-MAI/Z-Image --revision 04cc4abb7c5069926f75c9bfde9ef43d49423021 --local-dir ~/.openfal/models/z-image --exclude '*.jpg'</pre>
  <p>After installing, choose Check this Mac. Training reads the installed files offline.</p>
</details>`

export function localTraining({ runner, signal, note, handle, root, show, selected, edit, engine }) {
  const toolkit = engine === 'ai-toolkit'
  let inventory, job, timer, chart, pending = false, visible = true, revision = 0
  const call = (data) => runner.localTrain(toolkit ? { ...data, engine } : data, signal)
  const clear = () => {
    visible = false
    revision++
    clearTimeout(timer)
    chart?.destroy()
    chart = undefined
  }
  signal.addEventListener('abort', clear)
  async function task(fn) {
    if (pending || signal.aborted) return
    if (!runner.status) return runner.open(true)
    pending = true
    revision++
    clearTimeout(timer)
    show()
    try {
      await fn()
    } finally {
      pending = false
      if (visible) show()
    }
  }
  async function refresh(id) {
    if (!visible || signal.aborted) return
    const ticket = ++revision
    const info = await call({ action: 'inspect' })
    if (revision !== ticket) return
    const key = info.jobs.find((r) => r.id === id)?.id || info.jobs.find(active)?.id || info.jobs[0]?.id
    const status = key ? await call({ action: 'status', id: key }) : undefined
    if (revision !== ticket) return
    inventory = info
    job = status
    if (info.installing || active(job) || info.jobs.some(active)) timer = setTimeout(() => {
      refresh(key).then(() => { if (visible) show() }).catch((e) => {
        if (visible) note(e.message + ' Choose Refresh to reconnect.')
      })
    }, 3000)
  }
  const inspect = handle(() => task(() => refresh(job?.id)))
  function action(type, label, args = {}) {
    return html`<button type="button" ?disabled=${pending} @click=${handle(() => task(async () => {
      if (type === 'delete' && !confirm('Delete this local job, all its pictures, saved progress and trained style?')) return
      if (type === 'deleteDataset' && !confirm('Remove training pictures, captions and their cache from this job? You won’t be able to resume it. Assets stay in your library.')) return
      if (type === 'render' && !args.prompt.trim()) throw Error('Describe a sample picture.')
      try {
        const value = await call({ action: type, id: job.id, ...args })
        if (type === 'weights' || type === 'checkpoint') {
          if (!(value instanceof Blob) || !value.size) throw Error('Could not read the saved file. Refresh this job.')
          download(value, job.trigger + (type === 'weights' ? '.safetensors' : '-checkpoint.zip'))
        }
      } finally {
        await refresh(type === 'delete' ? null : job.id)
      }
    }))}>${label}</button>`
  }
  function installer() {
    if (!inventory) return nothing
    if (!inventory.supported) return html`<p>Open the runner on a 64-bit Linux PC with an NVIDIA graphics card.
      On Apple Silicon, choose This Mac above.</p>`
    if (inventory.installing) return html`<div class="oc-actions">
      <span role="status">${inventory.setupStage || 'Setting up AI Toolkit…'}</span>
      <button type="button" ?disabled=${pending || inventory.setupStage === 'Stopping'}
        @click=${handle(() => task(async () => {
          await call({ action:'stopSetup' })
          await refresh(job?.id)
        }))}>Stop setup</button>
    </div>`
    if (inventory.installed) return html`<p>AI Toolkit and Z-Image are installed. Training works offline.</p>`
    return html`${inventory.setupProblem ? html`<p role="alert">Setup stopped. Check the requirements and free space, then retry.</p>
      <details><summary>Advanced · Setup error</summary><pre>${inventory.setupProblem}</pre></details>` : nothing}
      <button type="button" class="oc-main" ?disabled=${pending}
        @click=${handle(() => task(async () => {
          await call({ action:'setup', confirmed:true })
          await refresh(job?.id)
        }))}>Install AI Toolkit and Z-Image</button>`
  }
  function controls(draft) {
    visible = true
    const running = active(job) || inventory?.jobs.some(active)
    const ready = inventory?.installed && !inventory.installing
    const run = handle(async (event) => {
      if (!ready || running) return
      const permitted = event.target.elements.rights.checked
      await task(async () => {
        const items = selected().map(({ data, caption }) => ({ data, caption }))
        const trigger = draft.trigger.trim()
        validateDataset(items, trigger, permitted)
        if (!draft.prompt.trim()) throw Error('Describe a sample picture.')
        if (toolkit && draft.prompt.includes('--')) throw Error('Remove double dashes from the sample description.')
        const settings = toolkit ? { steps:draft.toolkitSteps } : { epochs:draft.epochs }
        const run = await call({ action:'submit', base, trigger, prompt:draft.prompt, rights:permitted, items, ...settings })
        await refresh(run.id)
      })
    })
    return html`<form class="oc-panel oc-form" @submit=${run}>
      <h3>Z-Image · ${toolkit ? 'Train with AI Toolkit' : 'Train on this Mac'}</h3>
      <p>Use 3–30 pictures up to 10 MB total. No provider fees. Keep the app running while it learns your style.</p>
      ${toolkit ? html`<p>Your pictures and captions stay on the connected computer.
        Setup downloads the full 20.6 GB model and training software. Allow 50 GB of free space.
        We recommend 24 GB of graphics memory and 32 GB of system memory.</p>
        <details><summary>Advanced · Requirements</summary>
          <p>Linux x86-64, NVIDIA GPU with bfloat16 support, CUDA 13 driver, Python 3.11 with venv and Git.
            Setup creates a separate environment. The trainer uses the full Z-Image base, 512 px images and a rank 16 LoRA.</p>
        </details>` : nothing}
      <div class="oc-actions">
        <button type="button" @click=${inspect} ?disabled=${pending}>${inventory ? 'Refresh' : toolkit
          ? runner.status ? 'Check this computer' : 'Connect a Linux runner' : 'Check this Mac'}</button>
        ${!toolkit && inventory && !inventory.installed ? 'Open Advanced for local training setup.' : nothing}
      </div>
      ${toolkit ? installer() : setup}
      ${ready ? html`<div class="oc-actions">
        ${toolkit ? html`<label>Training steps<select @change=${(e) => edit({toolkitSteps:Number(e.target.value)})}>
          ${[10,100,500,1000,1500,2000,3000,4000].map((n) => html`<option ?selected=${draft.toolkitSteps === n}>${n}</option>`)}
        </select></label>` : html`<label>Passes over each picture<select @change=${(e) => edit({epochs:Number(e.target.value)})}>
          ${[1,5,10,20,50].map((n) => html`<option ?selected=${draft.epochs === n}>${n}</option>`)}
        </select></label>`}
        <label>Sample description<input .value=${draft.prompt} maxlength="900" @input=${(e) => edit({prompt:e.target.value})}></label>
        <label><input type="checkbox" name="rights">I have permission to train on these pictures.</label>
        <button type="submit" ?disabled=${pending || running} class="oc-main">Train locally</button>
      </div>` : nothing}
      ${inventory?.jobs.length ? html`<label>Saved local jobs<select ?disabled=${pending}
        @change=${handle((e) => task(() => refresh(e.target.value)))}>
        ${inventory.jobs.map((r) => html`<option value=${r.id} ?selected=${r.id===job?.id}>${r.trigger} · ${when(r.at)} · ${r.state}</option>`)}
      </select></label>` : nothing}
      ${job ? html`<div>
        <h3>${job.trigger} · Z-Image</h3>
        <p role="status">${job.state} ${active(job) || job.state === 'failed' ? job.stage : nothing}
          ${job.step ? html`· Step ${job.step} of ${job.total}` : nothing}</p>
        ${job.step ? html`<progress max=${job.total} value=${job.step}></progress>` : nothing}
        ${job.problem ? html`<p role="alert">The job stopped. Check your installation and free memory, then resume or train again.</p>
          <details><summary>Advanced · Error</summary><pre>${job.problem}</pre></details>` : nothing}
        ${job.loss?.length ? html`<details open><summary>Training loss · ${job.loss.at(-1)[1].toPrecision(4)}</summary>
          <div style="position:relative;height:160px"><canvas class="training-loss" aria-label="Loss by training step"></canvas></div>
        </details>` : nothing}
        ${job.sample ? html`<img src=${job.sample} alt="Last saved sample for this style">
          <button type="button" @click=${handle(async () => {
            await saveAsset(job.sample, job.trigger + ' sample', 'Training')
            note('Sample saved to Assets.')
          })}>Save sample to Assets</button>` : nothing}
        <div class="oc-actions">
          ${active(job) ? job.state === 'stopping' ? nothing : action('cancel','Stop job') : html`
            ${job.weights ? action('weights','Download adapter') : nothing}
            ${job.checkpoint ? action('checkpoint','Download checkpoint') : nothing}
            ${ready && !running && !job.weights && job.checkpoint && job.dataset ? action('resume','Resume training',{base}) : nothing}
            ${job.dataset ? action('deleteDataset','Delete training pictures') : nothing}
            ${action('delete','Delete job')}`}
        </div>
        ${ready && job.weights && !running ? html`<div class="oc-actions">
          <label>Style strength<input type="number" min="0.1" max="2" step="0.1" .value=${String(draft.scale)}
            @change=${(e) => edit({scale:Number(e.target.value)})}></label>
          <label>Seed<input type="number" min="0" max="2147483647" .value=${String(draft.seed)}
            @change=${(e) => edit({seed:Number(e.target.value)})}></label>
          ${action('render','Generate with this style',{base, prompt:draft.prompt, seed:draft.seed, scale:draft.scale})}
        </div>` : nothing}
      </div>` : nothing}
    </form>`
  }
  async function plot() {
    if (!job?.loss?.length) return
    const target = root.querySelector('.training-loss')
    if (!target) return
    const { default: Chart } = await import('chart.js/auto')
    if (signal.aborted || !target.isConnected || !job?.loss?.length) return
    if (chart?.canvas !== target) {
      chart?.destroy()
      chart = new Chart(target, {
        type: 'line', data: { datasets: [{ label: 'Loss', borderColor:'#ae8aff', data:[] }] },
        options: { animation:false, maintainAspectRatio:false, scales:{x:{type:'linear'}} },
      })
    }
    chart.data.datasets[0].data = job.loss.map(([x,y]) => ({x,y}))
    chart.update('none')
  }
  return { controls, inspect, clear, plot }
}
