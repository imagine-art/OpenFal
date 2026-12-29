// Number a copy so that saving it never replaces another workflow in this browser.
export function copyName(name, all) {
  const base = name.replace(/ · Copy \d+$/, '').slice(0, 56)
  let n = 1
  while (all.some((g) => g.name === base + ' · Copy ' + n)) n++
  return base + ' · Copy ' + n
}

// Replace only the workflow that is open. Another one with the same name is kept.
export function saveWorkflow(all, graph, opened) {
  const taken = graph.name !== opened && all.some((g) => g.name === graph.name)
  // Undo can bring back the name this copy had before its first save.
  const own = opened?.match(/^(.*) · Copy \d+$/)?.[1] === graph.name.slice(0, 56)
  const saved = taken ? { ...graph, name: own ? opened : copyName(graph.name, all) } : graph
  return { saved, all: [saved, ...all.filter((g) => g.name !== saved.name)] }
}

// Hosted drafts use short names, where many different titles end up the same.
// Number a new draft so that it never replaces another one.
export function draftName(name, all, opened) {
  if (name === opened || !all.includes(name)) return name
  const base = name.replace(/-\d+$/, '').slice(0, 120)
  // Undo can bring back the name this draft had before its first save.
  if (opened?.replace(/-\d+$/, '') === base && opened !== base) return opened
  let n = 2
  while (all.includes(base + '-' + n)) n++
  return base + '-' + n
}
