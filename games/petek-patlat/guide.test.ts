import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SIZE, colOf, place, rowOf, type State } from './engine'
import guide from './guide'

/** What comes of a step's moves, one after the other. */
const played = (n: number) => {
  let state = guide.steps[n].state as State
  return guide.steps[n].play.flatMap((act) => {
    if (!('drag' in act)) return []
    const [slot, at] = [act.drag, act.to].map((selector) => Number(/\d+/.exec(selector)![0]))
    const { rows, cols } = state.tray[slot]!.shape
    // Only a piece with a middle square has its middle over one.
    assert.ok(rows % 2 && cols % 2 && at <= SIZE * SIZE)
    const move = place(state, slot, rowOf(at - 1) - (rows - 1) / 2, colOf(at - 1) - (cols - 1) / 2, () => 0.4)
    assert.ok(move, `step ${n + 1}: the piece does not go there`)
    state = move.state
    return [move]
  })
}

test('a row that is full goes', () => assert.deepEqual(played(0).map((m) => m.n), [0, 1]))
test('one after the other makes a combo', () => {
  assert.deepEqual(played(1).map((m) => [m.n, m.swarm.length, m.state.combo]), [[1, 0, 2], [1, 0, 3]])
})
test('five of a colour bring the swarm, with no line in it', () => assert.deepEqual(played(2).map((m) => [m.n, m.swarm.length]), [[0, 6]]))
test('two lines leave a bomb, and one that goes takes what is around it', () => {
  const [cross, blast] = played(3)
  assert.deepEqual([cross.n, cross.waves.length, cross.state.board[cross.born[0]]?.special], [2, 1, 'bomb'])
  assert.deepEqual([blast.n, blast.waves[1].why, blast.waves[1].gone.length], [1, 'special', 3])
})
test('a full jar burns', () => assert.deepEqual(played(4).map((m) => [m.n, m.feverCame, m.state.fever]), [[1, true, 4]]))
test('a goal that is met brings the next level', () => assert.deepEqual(played(5).map((m) => [m.levelDone, m.state.level]), [[2, 3]]))
test('each step has its words', async () => assert.equal(guide.steps.length, 6))
