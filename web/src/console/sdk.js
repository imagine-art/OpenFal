import { html } from 'lit-html'
import { localConfig } from '../connectors/config.js'
import { exportJSON } from './store.js'

export async function sdkPanel(ctx, bar, snippet, legacy) {
  const { runner, handle, paint, note, signal } = ctx
  let grant, data, hosted = false, pending = false, loadError = '', revision = 0
  signal.addEventListener('abort', () => { grant = undefined }, { once: true })
  const actions = body => runner.sdkGrants(body)
  const refresh = async () => {
    const ticket = ++revision
    try {
      const next = await actions({ action: 'list' })
      if (signal.aborted || ticket !== revision) return
      data = next
      if (!data.grants.some(item => item.id === grant?.id)) grant = undefined
      loadError = ''
    } catch {
      if (ticket !== revision) return
      loadError = 'Could not refresh SDK access. Check your runner and refresh the list before making another change.'
    }
    show()
  }
  const issue = handle(async e => {
    if (pending || grant || loadError) return
    const fields = new FormData(e.currentTarget)
    const endpoint = fields.get('endpoint')?.trim()
    if (!endpoint) throw Error(hosted ? 'Enter the model endpoint.' : 'Deploy or resume a local endpoint first.')
    if (hosted && (endpoint.startsWith('local/') || !/^[a-z0-9_-]+(?:\/[a-z0-9_-][a-z0-9_.-]*)+$/i.test(endpoint)))
      throw Error('Enter a hosted model name such as fal-ai/flux/schnell. Choose Local deployment for a local endpoint.')
    const limit = Number(fields.get('limit'))
    if (hosted && !confirm('Authorize up to ' + limit + ' paid submissions to ' + endpoint +
      '? This limit counts requests. It does not cap their cost.')) return
    revision++
    pending = true
    show()
    try {
      const result = await actions({ action: 'issue', endpoint, limit, cancel: fields.has('cancel'), confirmed: hosted })
      if (signal.aborted) return
      grant = { ...result, endpoint }
      await refresh()
    } catch {
      loadError = 'Could not confirm token creation. Refresh the list and revoke any unused token before trying again.'
    } finally {
      pending = false
      show()
    }
  })
  function setup() {
    const port = String(data.port)
    const prompt = 'Mountain lake'
    return html`
      <div class="oc-panel">
        <h2>Connect a client</h2>
        <p>Set OPENFAL_SDK_TOKEN privately in your client’s environment. Use the runner port shown here.
          Every token expires when this runner exits. Never put your provider key in a client.</p>
        ${grant ? html`<p>New token for ${grant.endpoint}. Copy it before hiding it or leaving this page.
          Hiding the token removes it from view permanently and leaves it active.</p>
        <div class="oc-actions">
          <button @click=${handle(async () => {
            try {
              await navigator.clipboard.writeText(grant.secret)
              note('Copied the SDK token. Save it privately before leaving this view.')
            } catch {
              note('Copying is blocked. Reveal the new token and copy it manually.')
            }
          })}>Copy new token</button>
          <button @click=${() => { grant = undefined; show() }}>Hide token</button>
          <details style="min-width:0"><summary>Reveal new token</summary><pre>${grant.secret}</pre></details>
        </div>` : ''}
        <p>From the OpenFal folder, set the port in your shell. Choose one example.
          Each submission uses a request from your limit. Check that your endpoint accepts a prompt.</p>
        <p>The examples run on local deployments. Hosted requests require your approval for each submission.
          After reviewing the price, set <code>confirmed: true</code> in JavaScript, <code>"confirmed": true</code> in MCP,
          <code>confirmed=True</code> in Python or add <code>--confirm-hosted</code> to the submit command.
          If the connection drops, check existing jobs with info before submitting again.</p>
        ${snippet('export OPENFAL_SDK_PORT=' + port)}
        <details>
          <summary>JavaScript · Node.js</summary>
          <p>Save this as <code>example.mjs</code> in the OpenFal folder and run <code>node example.mjs</code>.</p>
          ${snippet('import { sdkClient } from "./runtime/sdk/client.mjs"\n' +
            'const client = await sdkClient()\nconsole.log(await client.info())\n' +
            'const job = await client.submit({ prompt: "' + prompt + '" }, { confirmed: false })\n' +
            'console.log(job.request_id)\nconsole.log(await client.wait(job.request_id, s => console.log(s.status)))')}
        </details>
        <details>
          <summary>Python and command line</summary>
          <p>Use a Python 3.11+ virtual environment and install the client packages first.</p>
          ${snippet('python3 -m pip install -r runtime/sdk/requirements.txt')}
          ${snippet('from runtime.sdk.openfal import Client\nwith Client() as client:\n' +
            '    print(client.info())\n    job = client.submit({"prompt": "' + prompt + '"}, confirmed=False)\n' +
            '    print(job.request_id)\n    print(job.get())')}
          ${snippet('python3 runtime/sdk/openfal.py info\npython3 runtime/sdk/openfal.py submit --input \'{"prompt":"' +
            prompt + '"}\'')}
          <p>Replace JOB_ID with the returned request ID. Use cancel instead of result to stop a waiting
            or running request if you granted cancellation.</p>
          ${snippet('python3 runtime/sdk/openfal.py status JOB_ID\npython3 runtime/sdk/openfal.py result JOB_ID')}
        </details>
        <details>
          <summary>MCP client configuration</summary>
          <p>Use the full path to the script. The config omits the SDK token.
            Set OPENFAL_SDK_TOKEN separately in the private MCP environment.</p>
          <form class="oc-form" @submit=${handle(e => {
            const path = new FormData(e.currentTarget).get('path').trim()
            const config = localConfig(path)
            if (!config) throw Error('Use an absolute path ending in runtime/mcp.mjs.')
            const settings = JSON.parse(config)
            settings.mcpServers.openfal.env = { OPENFAL_SDK_PORT: port }
            exportJSON(settings, 'openfal-mcp')
          })}>
            <label>Absolute script path<input required name="path" placeholder="/path/to/OpenFal/runtime/mcp.mjs" /></label>
            <button>Download scoped config</button>
          </form>
          <p>Use endpoints to inspect the grant, then submit with an input object.
            Use the returned ID with status, result or cancel. Hosted submissions require explicit confirmation.</p>
          ${snippet(JSON.stringify({ name: 'submit', arguments: { input: { prompt }, confirmed: false } }, null, 2))}
        </details>
      </div>`
  }
  function show() {
    if (signal.aborted) return
    paint(html`${bar}
      <h2>SDK access</h2>
      <p>Grant access to one endpoint and only the jobs made with this token. The same token
        works with JavaScript, Python, the command line and MCP.</p>
      ${loadError ? html`<p role="alert">${loadError}
        <button @click=${handle(refresh)}>Refresh grants</button></p>` : ''}
      ${!data ? html`<button @click=${runner.open}>Connect to manage access</button>` : html`
        <form class="oc-form" @submit=${issue}>
          <label>Destination<select ?disabled=${pending} @change=${e => {
            hosted = e.target.value === 'hosted'
            show()
          }}>
            <option value="local">Local deployment</option><option value="hosted">Hosted model</option>
          </select></label>
          ${hosted ? html`
            <label>Hosted endpoint<input name="endpoint" required maxlength="250" placeholder="owner/app/path" /></label>
            <p>Inputs and files go to the model provider and may incur charges.
              ${runner.status.providers.includes('fal') ? '' : html`<a href="#keys">Set up your fal key first →</a>`}
              <a href="#estimate">Check model pricing →</a></p>`
          : data.apps.length ? html`<label>Local endpoint<select name="endpoint">
              ${data.apps.map(a => html`<option>${a}</option>`)}
            </select></label>` : html`<a href="#deployments">Deploy a local endpoint first →</a>`}
          <label>Submission limit<input type="number" name="limit" min="1" max="100" value="1" required /></label>
          <label><input type="checkbox" name="cancel" /> Allow cancellation of this token’s jobs</label>
          <button class="oc-main" ?disabled=${pending || grant || loadError || (hosted ? !runner.status.providers.includes('fal') : !data.apps.length)}>
            ${pending ? 'Creating token…' : 'Create SDK token'}
          </button>
        </form>
        ${setup()}
        <div class="oc-title"><h2>Active tokens</h2>
          ${loadError ? '' : html`<button ?disabled=${pending} @click=${handle(refresh)}>Refresh grants</button>`}
        </div>
        ${loadError ? html`<p>The current list is unavailable.</p>` : data.grants.length ? data.grants.map(item => html`
          <section class="oc-panel" style="overflow-wrap:anywhere">
            <div class="oc-title"><h3>${item.endpoint}</h3><button ?disabled=${pending} @click=${handle(async (event) => {
              const button = event.currentTarget
              button.disabled = true
              try {
                await actions({ action: 'revoke', id: item.id })
                if (grant?.id === item.id) grant = undefined
                await refresh()
              } catch {
                loadError = 'Could not confirm revocation. Refresh the list to check whether this token is still active.'
                show()
              } finally {
                button.disabled = false
              }
            })}>Revoke token</button></div>
            <p>${item.id.slice(0, 8)} · ${item.used} of ${item.limit} used · ${item.cancel ? 'Can cancel' : 'Cannot cancel'}</p>
            ${item.requests.map(id => item.local
              ? html`<p><a href=${'#local/' + id}>${id} →</a></p>`
              : html`<button @click=${() => ctx.recover(item.endpoint, id)}>Inspect ${id}</button>`)}
          </section>`) : html`<p>No active SDK tokens.</p>`}
      `}
      <details><summary>Local MCP pairing and catalog tools</summary>${legacy}</details>`)
  }
  if (runner.status) await refresh()
  else show()
}
