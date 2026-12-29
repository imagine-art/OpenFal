import Dexie from 'dexie'
import { copies, collectionKey } from './template-directory.js'
import { saveWorkflow as place } from './saved.js'

// Keep the graph index compatible with saved template copies. Large run outputs
// and playable blobs go to IndexedDB and never pass through localStorage.
const sessions = new Dexie('openfal-workflow-sessions')
sessions.version(1).stores({ runs: 'id' })

// Returns the name it was saved with and the undo steps under that name.
export async function saveWorkflow(graph, view, run, opened) {
  const { name } = place(copies(), graph, opened).saved
  const states = run?.journal?.states.map((state) => state.name === graph.name ? { ...state, name } : state)
  const journal = states && { ...run.journal, states }
  const id = run ? crypto.randomUUID() : undefined
  if (id) await sessions.runs.put({ id, ...run, journal })
  let previous
  try {
    const all = copies()
    previous = all.find((g) => g.name === name)
    const rest = all.filter((g) => g.name !== name)
    localStorage.setItem(collectionKey, JSON.stringify([{ ...graph, name, view, session: id }, ...rest]))
  } catch (error) {
    if (id) await sessions.runs.delete(id)
    throw error
  }
  if (previous?.session) await sessions.runs.delete(previous.session)
  return { name, journal }
}
export const readRun = (id) => sessions.runs.get(id)
