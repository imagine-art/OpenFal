import { html, nothing } from 'lit-html'
import { comparisonReport, comparisonSummary } from './version-diff-report.js'

export function versionComparison({current,records,comparison,choose,download}) {
  const candidates = records.filter(record=>record.name===current.name && record.revision!==current.revision)
  const report = comparison ? comparisonReport(comparison) : null
  const summary = report ? comparisonSummary(report) : null
  const lines = summary?.lines ?? []
  return html`<section class="wfv-comparison">
    <h4>Compare published versions</h4>
    <p>Review changes before running or editing a release. The comparison reads version metadata only; prompt values and input defaults are not displayed or exported.</p>
    <label>Compare against
      <select aria-label="Compare against version" @change=${choose}>
        <option value="">Choose a different version</option>
        ${candidates.map(record=>html`<option value=${String(record.revision)} .selected=${comparison?.before.revision===record.revision}>v${record.revision}</option>`)}
      </select>
    </label>
    ${!candidates.length ? html`<small>Publish another version of this workflow to compare.</small>` : nothing}
    ${report ? html`<div>
      <p role="status">v${report.before.revision} → v${report.after.revision}: ${lines.length} changes</p>
      <p><strong>${summary.assessment}</strong> ${summary.operational.length} non-layout · ${summary.layout.length} layout</p>
      <p>${report.counts.addedNodes} added · ${report.counts.removedNodes} removed · ${report.counts.changedSettings} configured steps · ${report.counts.paidChanges} paid step changes</p>
      ${lines.length ? html`
        ${summary.operational.length ? html`
          <h5>Release changes</h5>
          <ol class="wfv-diff">${summary.operational.map(line=>html`<li><strong>${line.group}</strong> · ${line.description}</li>`)}</ol>
        ` : nothing}
        ${summary.layout.length ? html`
          <details><summary>Canvas movements (${summary.layout.length})</summary>
            <ol class="wfv-diff">${summary.layout.map(line=>html`<li><strong>${line.group}</strong> · ${line.description}</li>`)}</ol>
          </details>` : nothing}
      ` : html`<p>No changes between these releases.</p>`}
      <button type="button" @click=${()=>download(report)}>Download comparison JSON</button>
    </div>` : nothing}
  </section>`
}
