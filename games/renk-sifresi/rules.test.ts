import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fuzz, startGame } from '@kampuse/games-kit/testing'
import rules, { ROUNDS, compare, type Balls, type State } from './rules'

const ctx = { players: 2, random: () => 0.3, now: 0 }
const [A, B]: Balls[] = [[0, 1, 2, 3], [4, 4, 5, 0]]
const game = (over: Partial<State> = {}): State => ({ codes: [A, B], guesses: [[], []], late: null, winners: null, ...over })
const go = (state: State, side: number, balls: Balls) => rules.move(state, side, { balls }, ctx) as State

test('a ball is counted once: in its place, or elsewhere', () => {
  assert.deepEqual(compare([0, 1, 2, 3], [0, 1, 2, 3]), { right: 4, near: 0 })
  assert.deepEqual(compare([0, 1, 2, 3], [3, 2, 1, 0]), { right: 0, near: 4 })
  assert.deepEqual(compare([0, 0, 1, 1], [0, 0, 0, 2]), { right: 2, near: 0 })
  assert.deepEqual(compare([0, 0, 1, 2], [1, 1, 0, 3]), { right: 0, near: 2 })
  assert.deepEqual(compare([4, 4, 4, 4], [5, 5, 5, 5]), { right: 0, near: 0 })
})
test('both hide first, in any order, and then both guess in every round', () => {
  const s = rules.setup(ctx)
  assert.deepEqual(rules.turn(s), [0, 1])
  go(s, 1, B)
  assert.deepEqual(rules.turn(s), [0])
  go(s, 0, A)
  assert.deepEqual(rules.turn(s), [0, 1])
  go(s, 1, [5, 5, 5, 5])
  assert.deepEqual(rules.turn(s), [0])
  go(s, 0, [5, 5, 5, 5])
  assert.deepEqual(rules.turn(s), [0, 1])
})
test('whoever finds it wins once the other has guessed in that round too', () => {
  for (const side of [0, 1]) {
    const s = go(game(), side, [B, A][side])
    assert.deepEqual([rules.turn(s), rules.result(s)], [[1 - side], null])
    assert.deepEqual(rules.result(go(structuredClone(s), 1 - side, [5, 5, 5, 5])), { winners: [side] })
    assert.deepEqual(rules.result(go(structuredClone(s), 1 - side, [A, B][side])), { winners: [] })
  }
})
test('after the last round it is a draw', () => {
  const some = Array.from({ length: ROUNDS - 1 }, () => ({ balls: [5, 5, 5, 5], right: 0, near: 0 }))
  const s = go(game({ guesses: [[...some], [...some]] }), 0, [1, 1, 1, 1])
  assert.equal(rules.result(s), null)
  assert.deepEqual(rules.result(go(s, 1, [4, 4, 4, 4])), { winners: [] })
})
test('what the other has hidden is never sent before the end', () => {
  assert.deepEqual(rules.view(game(), 0).codes, [A, null])
  assert.deepEqual(rules.view(game(), 1).codes, [null, B])
  assert.deepEqual(rules.view(game(), null).codes, [null, null])
  assert.deepEqual(rules.view(game({ winners: [0] }), null).codes, [A, B])
})
test('nothing but four balls, and no guess twice', () => {
  for (const balls of [[0, 1, 2], [0, 1, 2, 6], [0, 1, 2, -1], [0, 1, 2, 1.5], [0, 1, 2, '3'], '0123', null, undefined, [0, 1, 2, 3, 4]])
    for (const s of [game(), rules.setup(ctx)]) assert.ok('refused' in rules.move(s, 0, { balls } as never, ctx), JSON.stringify(balls))
  assert.ok('refused' in rules.move(game({ guesses: [[{ balls: A, right: 0, near: 1 }], []] }), 0, { balls: A }, ctx))
})
test('when the clock runs out balls are hidden or guessed for them', () => {
  const hid = rules.timeout!(rules.setup(ctx), 0, ctx)
  assert.deepEqual([hid.codes[0]?.length, hid.codes[1], hid.late], [4, null, 0])
  assert.equal(rules.timeout!(game(), 1, ctx).guesses[1].length, 1)
})
test('the strong robot finds it sooner than the weak one', () => {
  const rounds = (level: 'low' | 'high') => {
    let sum = 0
    for (let seed = 1; seed <= 40; seed++) {
      const g = startGame(rules, { players: 2, seed })
      let r = seed
      const random = () => (r = (r * 16807) % 2147483647) / 2147483647
      while (g.turn.length) for (const side of [...g.turn]) if (g.turn.includes(side)) g.move(side, rules.bot!(g.state as State, side, level, { ...ctx, random })!)
      sum += (g.state as State).guesses[0].length
    }
    return sum / 40
  }
  assert.ok(rounds('high') + 1 < rounds('low'), `${rounds('high')} and ${rounds('low')}`)
})
test('a hundred games come to an end', () => {
  assert.deepEqual(fuzz(rules, { games: 100, players: 2 }).problems, [])
})
