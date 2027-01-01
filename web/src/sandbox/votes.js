import Dexie from 'dexie'

const store = new Dexie('openfal-votes-v1')
store.version(1).stores({ votes: 'id,round,mode' })

// A deployment keeps its ID after an update, but its label has the version.
// Rank each version separately.
export function contender(tile) {
  const id = tile.provider === 'deployment' ? tile.endpoint + '@' + tile.label : tile.endpoint
  return { id, label: tile.label }
}

export function shuffle(items, random = Math.random) {
  const list = [...items]
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return list
}

// Results are stored run by run, with every model once in each run. Compare models
// within a run, so both used the same seed when they accept one. Shuffle the order and the sides.
export function pairsFor(round, random = Math.random) {
  const models = round.ids?.length || 1
  const pairs = []
  for (let start = 0; start < round.results.length; start += models) {
    const ready = round.results.slice(start, start + models).filter((tile) => tile.url)
    ready.forEach((left, i) => {
      for (const right of ready.slice(i + 1))
        if (contender(left).id !== contender(right).id) pairs.push(shuffle([left, right], random))
    })
  }
  return shuffle(pairs, random)
}

export function voteFor(round, [left, right], choice, at = Date.now()) {
  const sides = { left, right }
  if (choice !== 'tie' && !Object.hasOwn(sides, choice)) throw Error('Choose a picture or a tie.')
  return {
    id: crypto.randomUUID(), round: round.id, mode: round.mode, at,
    a: contender(left), b: contender(right),
    winner: choice === 'tie' ? null : contender(sides[choice]).id,
  }
}

// Bradley-Terry strengths with ties as half a win each. Beating a strong model counts
// for more than beating a weak one. One imaginary tie against an average model keeps
// a model with a single vote away from 0% and 100%.
function strengths(names, votes) {
  const wins = new Map(names.map((id) => [id, 0.5]))
  const met = new Map(names.map((id) => [id, new Map()]))
  for (const { a, b, winner } of votes) {
    for (const [own, other] of [[a.id, b.id], [b.id, a.id]]) {
      wins.set(own, wins.get(own) + (winner === null ? 0.5 : Number(winner === own)))
      met.get(own).set(other, (met.get(own).get(other) || 0) + 1)
    }
  }
  let power = new Map(names.map((id) => [id, 1]))
  for (let step = 0; step < 500; step++) {
    const next = new Map(names.map((id) => {
      let expected = 1 / (power.get(id) + 1)
      for (const [other, count] of met.get(id)) expected += count / (power.get(id) + power.get(other))
      return [id, wins.get(id) / expected]
    }))
    const change = Math.max(...names.map((id) => Math.abs(next.get(id) / power.get(id) - 1)))
    power = next
    if (change < 1e-9) break
  }
  return power
}

export const enoughVotes = 5
export function standings(votes) {
  const rows = new Map()
  const newest = [...votes].sort((left, right) => right.at - left.at)
  for (const { a, b, winner } of newest) {
    for (const { id, label } of [a, b]) {
      if (!rows.has(id)) rows.set(id, { id, label, wins: 0, ties: 0, losses: 0 })
      rows.get(id)[winner === null ? 'ties' : winner === id ? 'wins' : 'losses']++
    }
  }
  if (!rows.size) return []
  const power = strengths([...rows.keys()], votes)
  return [...rows.values()].map((row) => {
    const count = row.wins + row.ties + row.losses
    const strength = power.get(row.id)
    return { ...row, votes: count, score: strength / (strength + 1), early: count < enoughVotes }
  }).sort((left, right) => right.score - left.score || right.votes - left.votes || left.label.localeCompare(right.label))
}

export const ballots = {
  contract: 1,
  version: '1.0.0',
  load: () => store.votes.toArray(),
  // Voting again on a comparison replaces its earlier votes, so nothing counts twice.
  save(round, votes) {
    return store.transaction('rw', store.votes, async () => {
      await store.votes.where('round').equals(round.id).delete()
      await store.votes.bulkAdd(votes)
    })
  },
  clear: () => store.votes.clear(),
}
