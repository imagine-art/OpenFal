import { html } from 'lit-html'
import { keyed } from 'lit-html/directives/keyed.js'
import { download } from '../console/store.js'
import { editorProfile, profiles } from './profiles.js'

export function remoteSetup(scope, change, copy, endpoint) {
  const { access, url, query, guide } = profiles[scope]
  const config = JSON.stringify(editorProfile(scope), null, 2)
  const check = scope === 'generation' ? (endpoint || 'fal-ai/flux/schnell') + ' · ' + query : query
  const save = (event) => {
    const status = event.currentTarget.closest('details').querySelector('[role=status]')
    try {
      download(new Blob([config], { type: 'application/json' }), 'mcp.json')
      status.textContent = 'Check your downloads for mcp.json.'
    } catch {
      status.textContent = 'The download could not start. Use Copy editor config and paste it into mcp.json.'
    }
  }
  return html`<div class="mc-remote">
      <label>Connection purpose
        <select @change=${(e) => change(e.target.value)}>
          ${Object.entries(profiles).map(([key, p]) => html`<option value=${key} ?selected=${key === scope}>${p.label}</option>`)}
        </select>
      </label>
      <p>${access} <a href=${guide}>Setup steps ↗</a></p>
      <pre>${url}</pre>
      ${copy(url, 'Copy URL')}
      <p>${check}</p>
      ${copy(check, 'Copy connection check')}
      <details>
        <summary>Advanced · VS Code editor</summary>
        <p>Merge the server into your user mcp.json. Keep existing entries and review access before enabling it.</p>
        <pre>${config}</pre>
        ${copy(config, 'Copy editor config')}
        <button type="button" @click=${save}>Download mcp.json</button>
        ${keyed(config, html`<p role="status"></p>`)}
      </details>
    </div>`
}
