/** A report describes what changed, not the data sent to a provider. */
export function comparisonReport(diff) {
  const { nodes, wires, inputs, outputs, modules, paid } = diff
  return {
    version:1, ...diff,
    counts:{
      addedNodes:nodes.added.length, removedNodes:nodes.removed.length,
      changedSettings:nodes.settings.length, movedNodes:nodes.layout.length,
      addedWires:wires.added.length, removedWires:wires.removed.length,
      interfaceChanges:inputs.length+outputs.length, moduleChanges:modules.length, paidChanges:paid.length,
    }
  }
}
export function comparisonLines(report) {
  const {nodes,wires} = report
  const lines = []
  if(report.graphNameChanged) lines.push({group:'Workflow',description:'Display name changed'})
  for(const n of nodes.added) lines.push({group:'Added step',description:`#${n.id} · ${n.type}`})
  for(const n of nodes.removed) lines.push({group:'Removed step',description:`#${n.id} · ${n.type}`})
  for(const n of nodes.settings) lines.push({group:'Settings changed',description:`#${n.id} · ${n.beforeType===n.afterType?n.afterType:n.beforeType+' → '+n.afterType}: ${n.fields.join(', ')}`})
  for(const n of nodes.layout) lines.push({group:'Layout only / moved',description:`#${n.id} · ${n.type}`})
  for(const [kind,edges] of [['Added wire',wires.added],['Removed wire',wires.removed]]) {
    for(const e of edges) lines.push({group:kind,description:`#${e.from} → #${e.to}, input ${e.port}`})
  }
  for(const [group,entries] of [['Input',report.inputs],['Output',report.outputs],['Module pin',report.modules],['Paid step',report.paid]]) {
    for(const entry of entries) lines.push({group,description:`${entry.name} · ${entry.change}`})
  }
  return lines
}

/** A layout-only change needn't trigger a new execution test. All other changes merit review. */
export function comparisonSummary(report) {
  const lines = comparisonLines(report)
  const layout = lines.filter(line=>line.group==='Layout only / moved')
  const operational = lines.filter(line=>line.group!=='Layout only / moved')
  return {
    lines,
    layout,
    operational,
    assessment: operational.length
      ? 'Execution or release metadata changed. Review before running.'
      : layout.length ? 'Only canvas positions changed.' : 'No differences detected.',
  }
}
