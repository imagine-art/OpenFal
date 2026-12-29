import { kinds } from './graph.js'
import { schedule } from './execute.js'

// Reuse the executor's scheduler, rather than maintaining a second graph traversal.
// The estimates are about operations, not dollar prices or guaranteed provider billing.
export function runPreview(graph, cache, requests = new Map(), changes = false, assets = new Map()) {
  const verified = new Set(graph.nodes.filter(n => n.type === 'asset' && assets.has(n.model) &&
    assets.get(n.model)?.data === cache.get(n.id)?.value).map(n => n.id))
  const steps = schedule(graph, cache, changes, verified).map(({ node, reuse }) => {
    const kind = kinds[node.type]
    const missing = node.type === 'asset' && !assets.get(node.model)?.data
    return {
      id: node.id,
      title: kind.title,
      model: node.model || '',
      reuse,
      paid: !!kind.paid && !reuse,
      pending: !!kind.paid && !reuse && changes && requests.has(node.id),
      missing,
    }
  })
  return {
    steps,
    reused: steps.filter(s => s.reuse).length,
    possiblePaid: steps.filter(s => s.paid).length,
    pending: steps.filter(s => s.pending).length,
    missing: steps.filter(s => s.missing).length,
  }
}

export function showRunPreview(root, { graph, cache, requests, assets, focus }) {
  const dialog = document.createElement('dialog')
  dialog.className = 'wf-run-preview'
  dialog.setAttribute('aria-label', 'Workflow run preview')
  dialog.innerHTML = `
    <h2>Preview workflow run</h2>
    <p>No models or providers are contacted. Prices and availability are checked separately when you run.</p>
    <label>Run mode <select aria-label="Run mode"><option value="changes">Run changes</option><option value="full">Full run</option></select></label>
    <p data-summary role="status"></p>
    <p data-warning></p>
    <ol aria-label="Planned steps"></ol>
    <button type="button" data-close>Close preview</button>`
  const $ = s => dialog.querySelector(s)
  const draw = () => {
    const changes = $('select').value === 'changes'
    const result = runPreview(graph, cache, requests, changes, assets)
    $('[data-summary]').textContent = `${result.steps.length} steps · ${result.reused} reused · ${result.possiblePaid} potentially paid`
    const warnings = []
    if (result.pending) warnings.push(`${result.pending} step(s) have tracked jobs to check before resubmitting.`)
    if (result.missing) warnings.push(`${result.missing} saved image step(s) are missing their source. Choose an image before running.`)
    if (!changes && requests.size) warnings.push('Starting over may create another paid request for jobs still running.')
    $('[data-warning]').textContent = warnings.join(' ')
    $('ol').replaceChildren(...result.steps.map(step => {
      const row = document.createElement('li'), button = document.createElement('button'), status = document.createElement('span')
      button.type = 'button'
      button.textContent = step.title + (step.model ? ' · ' + step.model : '')
      button.onclick = () => { dialog.close(); focus(step.id) }
      status.textContent = step.missing ? 'Missing image' : step.reuse ? 'Reuse result' :
        step.pending ? 'Check tracked job' : step.paid ? 'Potentially paid' : 'Run'
      row.append(button, status)
      return row
    }))
  }
  $('select').onchange = draw
  $('[data-close]').onclick = () => dialog.close()
  dialog.onclose = () => dialog.remove()
  root.append(dialog)
  draw()
  dialog.showModal()
  $('select').focus()
  return dialog
}
