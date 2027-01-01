import assert from 'node:assert/strict'
import test from 'node:test'
import { contender, pairsFor, standings, voteFor } from '../web/src/sandbox/votes.js'

const tile = (model, run, url = model + run) => ({ endpoint: model, provider: 'fal', label: model, url })
const round = (ids, repeat, fail = () => false) => ({
  id: 'round', mode: 'text-to-image', ids,
  results: Array.from({ length: repeat }, (_, run) => ids.map((id) => tile(id, run, fail(id, run) ? null : id + run))).flat(),
})
const vote = (a, b, winner, at = 1) => ({ a: { id: a, label: a }, b: { id: b, label: b }, winner, at })
const names = (pairs) => pairs.map((pair) => pair.map((t) => t.url).sort().join('-')).sort()

test('pairs compare different models within one run and leave out failures', () => {
  assert.deepEqual(names(pairsFor(round(['a', 'b', 'c'], 2))), ['a0-b0', 'a0-c0', 'a1-b1', 'a1-c1', 'b0-c0', 'b1-c1'])
  assert.deepEqual(names(pairsFor(round(['a', 'b'], 2, (id, run) => id === 'b' && run === 0))), ['a1-b1'])
  assert.deepEqual(pairsFor(round(['a'], 4)), [])
  assert.deepEqual(pairsFor({ id: 'empty', results: [] }), [])
})

test('the model order does not decide which side a model is on', () => {
  const r = round(['a', 'b'], 1)
  const sides = new Set([0, 0.99].map((n) => pairsFor(r, () => n)[0][0].endpoint))
  assert.equal(sides.size, 2)
})

test('a vote names the model on the chosen side and keeps updated deployments apart', () => {
  const pair = [tile('b', 0), tile('a', 0)]
  const r = round(['a', 'b'], 1)
  assert.equal(voteFor(r, pair, 'left').winner, 'b')
  assert.equal(voteFor(r, pair, 'right').winner, 'a')
  assert.equal(voteFor(r, pair, 'tie').winner, null)
  assert.throws(() => voteFor(r, pair, 'toString'), /Choose/)
  const app = (label) => contender({ endpoint: 'deployment:app', provider: 'deployment', label }).id
  assert.notEqual(app('app · v1'), app('app · v2'))
})

test('scores follow the votes, and ties leave models level', () => {
  const [first, second] = standings([...Array(6).fill(vote('a', 'b', 'a')), vote('a', 'b', null)])
  assert.deepEqual([first.id, first.wins, first.ties, first.losses, first.early], ['a', 6, 1, 0, false])
  assert.equal(second.losses, 6)
  assert.ok(first.score > 0.5 && first.score < 1 && second.score < 0.5 && second.score > 0)
  const level = standings([vote('a', 'b', null)])
  assert.ok(level.every((row) => Math.abs(row.score - 0.5) < 1e-6 && row.early))
  assert.deepEqual(standings([]), [])
})

test('beating a strong model counts for more than beating a weak one', () => {
  const votes = [
    ...Array(6).fill(vote('strong', 'weak', 'strong')),
    ...Array(2).fill(vote('giant-killer', 'strong', 'giant-killer')),
    ...Array(2).fill(vote('bully', 'weak', 'bully')),
  ]
  const order = standings(votes).map((row) => row.id)
  assert.ok(order.indexOf('giant-killer') < order.indexOf('bully'), order.join())
})

test('the newest label names a model', () => {
  const old = { ...vote('a', 'b', 'a', 1), a: { id: 'a', label: 'Old name' } }
  assert.equal(standings([old, vote('a', 'b', 'a', 2)]).find((row) => row.id === 'a').label, 'a')
})
