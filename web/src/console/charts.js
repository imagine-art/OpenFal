import { html } from 'lit-html'
import { metrics, series } from './metrics.js'

export function charts({ root, signal, note, id }, local = false) {
  const palette = ['#b390ff', '#75bcff', '#a9cf5b', '#ee9861', '#e85d8d']
  let chart, generation = 0, metric = 'requests', group = local ? 'state' : 'provider'
  signal.addEventListener('abort', () => chart?.destroy(), { once: true })
  function panel(rows, refresh) {
    const { labels, datasets, measured, stacked } = series(rows, metric, group)
    const current = ++generation
    chart?.destroy()
    chart = undefined
    if (measured) {
      import('chart.js/auto').then(({ default: Chart }) => {
        if (signal.aborted || current !== generation) return
        const canvas = root.querySelector('.oc-chart canvas')
        if (!canvas) return
        chart = new Chart(canvas, {
          type: 'bar',
          data: { labels, datasets: datasets.map((entry, i) => ({
            ...entry, backgroundColor: palette[i % palette.length], maxBarThickness: 64,
          })) },
          options: {
            color: '#dddde3',
            animation: false,
            maintainAspectRatio: false,
            scales: {
              x: { stacked, ticks: { color: '#c7c7cf' } },
              y: { stacked, beginAtZero: true, ticks: {
                color: '#c7c7cf',
                precision: ['requests', 'failed'].includes(metric) ? 0 : undefined,
              } },
            },
          },
        })
      }).catch(() => note('The chart could not load. Use the request list below or reload to try again.'))
    }
    return html`<section class="oc-chart">
      <div class="oc-title">
        <h3>Daily activity</h3>
        <select aria-label="Measure" @change=${e => { metric = e.target.value; refresh() }}>
          ${Object.entries(metrics).filter(([key]) => !(local && key === 'estimate') &&
            !((local || id === 'fleet') && key === 'charge')).map(([value, [name]]) =>
            html`<option value=${value} ?selected=${metric === value}>${name}</option>`)}
        </select>
        <select aria-label="Group by" @change=${e => { group = e.target.value; refresh() }}>
          ${local ? '' : html`<option value="provider">${id === 'fleet' ? 'By runner' : 'By provider'}</option>`}
          <option value="state" ?selected=${group === 'state'}>By status</option>
          <option value="endpoint" ?selected=${group === 'endpoint'}>By endpoint</option>
        </select>
      </div>
      ${measured ? html`<div style="height:218px;position:relative">
          <canvas role="img" aria-label=${metrics[metric][0] + ' by ' + group}></canvas>
        </div><small>UTC days · ${measured} of ${rows.length} requests with this measure</small>`
        : html`<p>No recorded ${metrics[metric][0].toLowerCase()} for this selection.</p>`}
    </section>`
  }
  return panel
}
