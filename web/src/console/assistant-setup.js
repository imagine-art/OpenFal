import { html, render, nothing } from 'lit-html'
import { localConfig, exampleCall } from '../connectors/config.js'
import { copy } from '../models/reference-copy.js'
import { download } from './store.js'
import { sdkPanel } from './sdk.js'

function examples() {
  const block = document.createElement('div')
  const fields = { query: 'flux', endpoint: '', prompt: 'Sunlight on a mountain lake', id: '', seed: '' }
  let tool = 'search_models'
  const input = key => e => {
    fields[key] = e.target.value
    show()
  }
  function show() {
    const call = exampleCall(tool, fields)
    render(html`<div class="oc-form">
      <label>Local tool<select @change=${e => { tool = e.target.value; show() }}>
        <option value="search_models">Search the catalog</option>
        <option value="endpoints">List deployments</option>
        <option value="submit">Queue a local image</option>
        <option value="result">Check a local job</option>
      </select></label>
      ${tool === 'search_models' ? html`
        <label>Find image models<input maxlength="180" .value=${fields.query} @input=${input('query')} /></label>
        <a href=${'#models/q=' + encodeURIComponent(fields.query.trim())}>Search the full catalog →</a>
      ` : tool === 'submit' ? html`
        <label>Deployment name<input maxlength="48" .value=${fields.endpoint} @input=${input('endpoint')} /></label>
        <label>Image prompt<textarea maxlength="1500" .value=${fields.prompt} @input=${input('prompt')}></textarea></label>
        <label>Seed (optional)<input inputmode="numeric" .value=${fields.seed} @input=${input('seed')} /></label>
        <a href="#deployments">Find a deployment →</a>
      ` : tool === 'result' ? html`
        <label>Job ID<input .value=${fields.id} @input=${input('id')} /></label>
        <a href=${call ? '#local/' + fields.id.trim() : '#local'}>View in local queue →</a>
      ` : html`<a href="#deployments">View local deployments →</a>`}
    </div>
    ${call ? html`<pre>${call}</pre>${copy(call, 'Copy tool call')}` : html`
      <p role="status">${tool === 'result' ? 'Enter the full job ID returned by submit.'
        : 'Use a deployment name starting with a lowercase letter, followed by lowercase letters, digits or hyphens. Include a prompt and leave the seed blank or use 0 to 2147483647.'}</p>`}
    `, block)
  }
  show()
  return block
}

function configuration() {
  const block = document.createElement('div')
  function show(path = '') {
    const config = localConfig(path.trim())
    render(html`<label>Local server script
      <input placeholder="Full path to runtime/mcp.mjs" @input=${e => show(e.target.value)} />
    </label>
    ${config ? html`<pre>${config}</pre>
      <div class="oc-actions">
        ${copy(config, 'Copy local settings')}
        <button @click=${() => download(new Blob([config], { type: 'application/json' }), 'openfal-mcp.json')}>
          Download local settings
        </button>
      </div>
      <p>Add these settings to your client’s MCP configuration, restart it, then try the catalog search.</p>
    ` : path ? html`<p role="status">Choose an absolute path ending in runtime/mcp.mjs.</p>` : nothing}
    `, block)
  }
  show()
  return block
}

export async function assistantSetup(ctx, bar, snippet) {
  const { runner, signal, note, paint } = ctx
  const header = html`<div class="oc-setup">
    ${bar}
    <p>Let a chat app look up models with MCP. Search the local catalog without an account or a key.</p>
    <div class="oc-actions">
      <a class="oc-main" href="#connectors">Choose a chat app →</a>
      <a href="#deployments">Manage deployments →</a>
      <a href="#local">Local queue →</a>
    </div>
    <section class="oc-panel">
      <h2>Connect the local catalog</h2>
      <p>Choose a chat app above for guided setup, or create a settings file here for your own client.
        The file contains no keys.</p>
      <details><summary>Advanced · Set up the local server</summary>
        <p>Install Node.js, open a terminal in your OpenFal folder and install the runtime once.</p>
        ${snippet('npm ci --prefix runtime')}
        <p>Enter the script location on the computer running your chat app.</p>
        ${configuration()}
      </details>
      <details><summary>Prepare a local tool call</summary>
        <p>Copy a call for your MCP client. Editing an example here sends nothing.
          Jobs and deployments require local pairing. Scoped SDK clients use the examples under SDK access.</p>
        ${examples()}
      </details>
    </section>
  </div>`
  const legacy = html`<p>The local catalog works on its own. To use deployments with a trusted local client,
    start the runner on its default port from the OpenFal folder.</p>
    ${snippet('node runtime/server.mjs')}
    <p>Set STUDIO_TOKEN privately in the client environment. The runner’s pairing token grants owner access
      on port 8789. A submission key works for submit only. Keep tokens out of chat and settings downloads.
      Restart the client after changing its environment.</p>
    <p>For narrower access, use the SDK setup above. OPENFAL_SDK_TOKEN takes precedence over STUDIO_TOKEN.</p>
    <p>${runner.status ? 'This browser is connected to a runner.' : 'This browser has no runner connection.'}
      Use search_models to check the offline catalog. With a pairing token, use endpoints to check the runner connection.</p>`
  paint(header)
  try {
    await sdkPanel(ctx, header, snippet, legacy)
  } catch (error) {
    if (!signal.aborted) note('Could not load SDK access. Reconnect the runner and retry. ' + error.message)
  }
}
