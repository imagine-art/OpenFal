import { html, render, nothing } from 'lit-html'
import { db, exportJSON, saveAsset } from '../console/store.js'
import { workflowContract, bindRelease, releaseDefaults } from './release.js'
import { compareVersions } from './version-diff.js'
import { versionComparison } from './version-comparison.js'
import { kinds } from './graph.js'
import './versions.css'

function localSave(name, contract) {
  return db.transaction('rw', db.flowVersions, async () => {
    const previous = await db.flowVersions.where('name').equals(name).last()
    const record = { ...contract, name, revision: (previous?.revision || 0) + 1, created: Date.now() }
    await db.flowVersions.add(record)
    return record
  })
}
const address = ({ name, revision }) => ({ name, revision })
const path = ({ name, revision }) => '/' + name + '/' + revision
const key = ({ name, revision }) => name + ' · v' + revision
const slug = (label) =>
  label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^[^a-z]+/, '')
    .slice(0, 48)
    .replace(/-+$/, '') || 'project'

export function versions(root, { snapshot, runner, registry, load, start }) {
  const dialog = document.createElement('dialog')
  dialog.className = 'wf-versions'
  dialog.setAttribute('aria-label', 'Workflow versions')
  root.append(dialog)
  let job,
    remote = false,
    records = [],
    current,
    comparison,
    busy = false,
    message = '',
    results,
    name = slug(root.querySelector('input').value),
    generation = 0
  function close() {
    generation++
    dialog.close()
    dialog.remove()
  }
  dialog.onclose = () => {
    job?.abort()
    generation++
    dialog.remove()
  }
  function action(fn) {
    return async (e) => {
      e?.preventDefault()
      if (busy) return
      const fields =
        e?.currentTarget instanceof HTMLFormElement
          ? Object.fromEntries(new FormData(e.currentTarget))
          : undefined
      busy = true
      message = ''
      draw()
      try {
        await fn(e, fields)
      } catch (error) {
        message = error.message || 'Could not complete the action.'
      } finally {
        busy = false
        if (dialog.isConnected) draw()
      }
    }
  }
  async function list() {
    if (remote) records = (await runner.workflows('')).releases
    else records = (await db.flowVersions.orderBy('created').reverse().toArray()).filter((r) => !r.withdrawn)
  }
  function scope(useApi) {
    return action(async () => {
      current = results = comparison = null
      records = []
      remote = useApi
      if (remote && !runner.status) return
      await list()
    })
  }
  async function publish() {
    if (!/^[a-z][a-z0-9-]{0,47}$/.test(name))
      throw Error('Use a short name starting with a letter. Use lowercase letters, numbers or dashes.')
    const graph = snapshot()
    if (graph.nodes.some(node => kinds[node.type].provider === 'imagineart' && !node.model))
      throw Error('Select a model on each ImagineArt step before publishing.')
    const release = workflowContract(graph, registry)
    results = comparison = null
    current = remote
      ? await runner.workflows('', { action: 'publish', name, graph })
      : await localSave(name, release)
    await list()
    message = 'Published ' + key(current) + ' on this device.'
  }
  async function invoke(event, input) {
    const release = current
    const tick = generation
    if (remote) {
      const steps = release.approvals.filter(item => item.provider === 'imagineart')
      const nodes = steps.map(item => release.graph.nodes.find(node => node.id === item.step))
      const review = steps.length ? await (await import('./imagineart.js')).review(runner, nodes) : undefined
      if (tick !== generation || !dialog.open) return
      const approve = release.approvals.map(item => {
        if (item.provider !== 'imagineart') return item
        const { model, credits, usd } = review.approvals.get(item.step)
        return { ...item, model, credits, usd }
      })
      if (
        release.approvals.length &&
        !confirm(
          'Send prompts and any connected images to ' +
            release.approvals.map((p) => p.endpoint).join(', ') +
            '? This starts ' +
            release.approvals.length +
            ' paid requests.' + (review?.summary || ''),
        )
      )
        return
      results = null
      job = new AbortController()
      message = 'Running ' + key(release) + '…'
      draw()
      let response
      try {
        response = await runner.workflows(path(release), { input, approve }, job.signal)
      } catch (error) {
        if (job.signal.aborted)
          throw Error(
            'Stopped. A job already sent to a provider may finish. Check the queue before retrying.',
          )
        throw error
      } finally {
        job = undefined
      }
      if (tick !== generation) return
      results = response.output
      message = response.errors.length
        ? response.errors.map((e) => 'Step ' + e.step + ' · ' + e.error).join(' · ')
        : 'Completed · ' + Object.keys(results).length + ' outputs'
    } else {
      const stored = await db.flowVersions.get([release.name, release.revision])
      if (!stored || stored.withdrawn) throw Error('This version was withdrawn.')
      if (tick !== generation) return
      const graph = bindRelease(stored, registry, input)
      close()
      load(graph)
      history.replaceState(null, '', '#workflows')
      await start(false)
    }
  }
  async function withdraw() {
    if (
      !confirm('Withdraw ' + key(current) + '? Existing downloads will stay on the devices that saved them.')
    )
      return
    if (remote) await runner.workflows('', { action: 'revoke', ...address(current) })
    else await db.flowVersions.put({ ...address(current), created: current.created, withdrawn: true })
    current = results = comparison = null
    await list()
    message = 'Version withdrawn.'
  }
  function draw() {
    render(
      html`
        <header>
          <h2>Workflow versions</h2>
          <button aria-label="Close versions" @click=${close}>×</button>
        </header>
        <fieldset ?disabled=${busy}>
          <div class="wfv-choice">
            <button aria-pressed=${String(!remote)} @click=${scope(false)}>This browser</button>
            <button aria-pressed=${String(remote)} @click=${scope(true)}>Local API</button>
          </div>
          <p>
            ${remote ? 'Publish an image workflow on the connected computer. Only clients with your pairing token can call it.' : 'Save a fixed version with its own input form. It stays in this browser. Use Save ZIP for a copy with pictures.'}
          </p>
          ${
            remote && !runner.status
              ? html`<button
                  @click=${() => {
                    close()
                    runner.open()
                  }}
                >
                  Connect this computer
                </button>`
              : html` <form class="wfv-save" @submit=${action(publish)}>
                    <label
                      >Version name<input
                        required
                        maxlength="48"
                        .value=${name}
                        @input=${(e) => {
                          name = e.target.value
                        }}
                    /></label>
                    <button class="primary">Publish version</button>
                  </form>
                  <select
                    aria-label="Published versions"
                    @change=${action(async (e) => {
                      const row = records.find((r) => key(r) === e.target.value)
                      current = results = comparison = null
                      if (row) current = remote ? await runner.workflows(path(row)) : row
                    })}
                  >
                    <option value="">Open a version</option>
                    ${records.map((r) => html`<option .selected=${!!current && key(current) === key(r)} value=${key(r)}>${key(r)}</option>`)}
                  </select>
                  ${
                    current
                      ? html` <section class="wfv-version">
                          <h3>${key(current)}</h3>
                          <small
                            >${current.graph.nodes.length} steps ·
                            ${Object.keys(current.output.properties).length} outputs ·
                            ${new Date(current.created).toLocaleString()}</small
                          >
                          ${remote ? html`<code>POST /workflows${path(current)}</code>` : nothing}
                          ${versionComparison({current,records,comparison,choose:event=>{
                            const revision = Number(event.target.value)
                            return action(async ()=>{
                            comparison = null
                            if (!revision) return
                            const row = records.find(record=>record.name===current.name && record.revision===revision)
                            if (!row) return
                            const original = remote ? await runner.workflows(path(row)) : row
                            comparison = compareVersions(original,current)
                            })()
                          }, download:report=>exportJSON(report,current.name+'-comparison-v'+report.before.revision+'-v'+report.after.revision)})}
                          <form @submit=${action(invoke)}>
                            ${Object.entries(current.input.properties).map(
                              ([id, field], i) =>
                                html`<label
                                  >Prompt ${i + 1}
                                  <textarea
                                    required
                                    name=${id}
                                    rows="2"
                                    maxlength="2000"
                                    .value=${field.default}
                                  ></textarea>
                                </label>`,
                            )}
                            ${current.approvals.length ? html`<p>Paid steps · ${current.approvals.map((p) => p.endpoint).join(', ')}
                              · <a href="#rates" @click=${close}>Compare rates</a></p>` : nothing}
                            ${current.approvals.some(item => item.provider === 'imagineart')
                              ? runner.localApp
                                ? html`<button class="primary">Review price and run</button>`
                                : html`<a href="https://github.com/imagine-art/OpenFal/releases/latest">Open the app to use your key</a>`
                              : html`<button class="primary">Run this version</button>`}
                            <button
                              type="button"
                              @click=${() => {
                                load(current.graph)
                                history.replaceState(null, '', '#workflows')
                                close()
                              }}
                            >
                              Edit a copy
                            </button>
                          </form>
                          <details>
                            <summary>Schema and pinned modules</summary>
                            <pre>
${JSON.stringify({ input: current.input, output: current.output, pins: current.pins, approvals: current.approvals }, null, 2)}</pre>
                            <button
                              @click=${() => exportJSON({ ...current, example: { input: releaseDefaults(current) } }, current.name + '-v' + current.revision)}
                            >
                              Download schema
                            </button>
                          </details>
                          <button @click=${action(withdraw)}>Withdraw version</button>
                        </section>`
                      : nothing
                  }`
          }
        </fieldset>
        ${job ? html`<button @click=${() => job.abort()}>Stop workflow</button>` : nothing}
        <p role="status">${message}</p>
        ${
          results &&
          Object.entries(results).map(
            ([id, image]) =>
              html`<div class="wfv-output">
                <img src=${image} alt=${id} />
                <a href=${image} download=${current.name + '-' + id + '.' + image.split(';')[0].split('/')[1]}
                  >Download image</a
                >
                <button
                  @click=${action(async () => {
                    await saveAsset(image, current.name + ' ' + id, 'Workflows', { workflow: key(current) })
                    message = 'Saved to Assets.'
                  })}
                >
                  Keep in Assets
                </button>
              </div>`,
          )
        }
      `,
      dialog,
    )
  }
  draw()
  dialog.showModal()
  action(list)()
}
