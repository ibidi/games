import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SIZE, allFit, begin, cover, deal, fits, gaps, odds, place, settle, type Board, type Piece, type State } from './engine'
import { SHAPES } from './shapes'

/** Chance that comes out the same every time. */
const chance = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let x = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  x ^= x + Math.imul(x ^ (x >>> 7), 61 | x)
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296
}
const shape = (id: string) => SHAPES.find((s) => s.id === id)!
const piece = (id: string, colour = 0, honey?: number): Piece => ({ shape: shape(id), colour, ...(honey === undefined ? {} : { honey }) })
/** A board from its rows: a number is a colour, a dot an empty square. Rows left out are empty. */
const board = (...rows: string[]): Board => Array.from({ length: SIZE * SIZE }, (_, i) => { const c = rows[Math.floor(i / SIZE)]?.[i % SIZE] ?? '.'; return c === '.' ? null : { colour: Number(c) } })
const game = (on: Board, tray: (Piece | null)[], more: Partial<State> = {}): State => ({ ...begin(chance(1)), board: on, tray, ...more })
const DOTS = () => [piece('#', 4), piece('#', 4), piece('#', 4)]
const put = (state: State, row = 0, col = 0, seed = 1) => place(state, 0, row, col, chance(seed))!
/** A row that lacks its first square, and one square far off, so that the board is not empty when it goes. */
const ONE = board('.1212121', '', '', '', '', '', '', '.......3')
const CROSS = board('.1212121', '1', '2', '1', '2', '1', '2', '1......3')

test('37 shapes, none twice, none larger than five', () => {
  assert.equal(new Set(SHAPES.map((s) => s.id)).size, 37)
  assert.ok(SHAPES.every((s) => s.rows <= 5 && s.cols <= 5 && s.squares.length >= 1))
})

test('a piece goes where all of it is on the board and nothing is under it', () => {
  assert.equal(cover(ONE, shape('#'), -1, 0), null)
  assert.equal(cover(ONE, shape('##'), 1, 7), null)
  assert.equal(cover(ONE, shape('#'), 0, 1), null)
  assert.deepEqual(cover(ONE, shape('#/#'), 0, 0), [0, 8])
  assert.equal(place(game(ONE, DOTS()), 0, 0, 1, chance(1)), null)
})

test('one line: ten points and the piece; the combo begins', () => {
  const { points, state, placed, waves } = put(game(ONE, DOTS()))
  assert.deepEqual([points, state.score, state.combo, state.dry, placed, waves.length], [11, 11, 1, 0, [0], 1])
  assert.equal(state.board.filter(Boolean).length, 1)
})

test('a row and a column at once: thirty points, and a bomb where they cross', () => {
  const { points, state, born } = put(game(CROSS, DOTS()))
  assert.deepEqual([points, born, state.board[0]?.special], [31, [0], 'bomb'])
})

test('three lines leave a ray; four specials are the most there are', () => {
  const three = board('.1212121', '.2121212', '.1212121', '', '', '', '', '.......3')
  const { points, state, born } = put(game(three, [piece('#/#/#', 4)]))
  assert.equal(points, 3 + 60)
  assert.match(state.board[born[0]]!.special!, /row|column/)
  const many = [...CROSS]
  for (const at of [18, 20, 34, 36]) many[at] = { colour: 3, special: 'bomb' }
  assert.deepEqual(put(game(many, DOTS())).born, [])
})

test('two lines leave their bomb even when the middle of the piece stays', () => {
  // The first and the last row of a standing three: the square between them is on no line.
  const on = board('.1212121', '', '.1212121', '', '', '', '', '.......3')
  const { n, born, state } = put(game(on, [piece('#/#/#', 4)]))
  assert.equal(n, 2)
  assert.deepEqual([born.length, state.board[born[0]]?.special, state.board[8]?.colour], [1, 'bomb', 4])
})

test('a combo lives through two moves without a line, and not a third', () => {
  assert.deepEqual([put(game(ONE, DOTS(), { combo: 1, dry: 2 })).state.combo, put(game(ONE, DOTS(), { combo: 1, dry: 2 })).points], [2, 21])
  const kept = put(game(board(), DOTS(), { combo: 1, dry: 1 }), 4, 4).state
  assert.deepEqual([kept.combo, kept.dry], [1, 2])
  const lost = put(game(board(), DOTS(), { combo: 1, dry: 2 }), 4, 4).state
  assert.deepEqual([lost.combo, lost.dry], [0, 0])
})

test('an empty board: three hundred more', () => {
  const { empty, points } = put(game(board('.1212121'), DOTS()))
  assert.deepEqual([empty, points], [true, 311])
})

test('a tray comes when the third piece has gone', () => {
  let state = game(board(), DOTS())
  for (const n of [0, 1, 2]) {
    const move = place(state, n, 0, n * 2, chance(n))!
    assert.equal(move.dealt, n === 2)
    state = move.state
  }
  assert.deepEqual([state.trays, state.tray.filter(Boolean).length], [1, 3])
})

test('what is shown before it is let go is what comes of it, and showing it changes nothing', () => {
  const state = game(CROSS, [piece('#', 4, 0)])
  const before = JSON.stringify(state)
  const shown = settle(state, state.tray[0]!, 0, 0)!
  const done = put(state)
  assert.equal(JSON.stringify(state), before)
  assert.deepEqual([shown.points, shown.waves, shown.rows, shown.cols], [done.points, done.waves, [0], [0]])
})

test('a honey drop: kept on the board, forty points once when it goes, also where two lines cross', () => {
  assert.equal(put(game(board(), [piece('#', 4, 0)]), 2, 3).state.board[19]?.honey, true)
  assert.equal(put(game(ONE, [piece('#', 4, 0)])).points, 51)
  assert.equal(put(game(CROSS, [piece('#', 4, 0)])).points, 71)
})

test('the swarm: five of a colour with two from before; seven bring the queen; then it rests', () => {
  const five = shape('#####')
  const with_ = (...rows: string[]) => put(game(board(...rows, ...Array(7 - rows.length).fill(''), '.......3'), [{ shape: five, colour: 1 }]))
  assert.equal(with_('').swarm.length, 0)
  assert.equal(with_('', '1').swarm.length, 0)
  const { swarm, points, born, state } = with_('', '11')
  assert.deepEqual([swarm.length, points, state.board[born[0]]?.special, state.rest], [7, 5 + 42, 'queen', 16])
  const tired = put(game(board('', '11'), [{ shape: five, colour: 1 }], { rest: 2 }))
  assert.deepEqual([tired.swarm.length, tired.state.rest], [0, 1])
  // The end of one row does not touch the beginning of the next.
  assert.equal(put(game(board('.....111', '.1111...', '', '', '', '', '', '3'), [piece('#', 1)]), 1, 0).swarm.length, 5)
  assert.equal(put(game(board('....1111', '........', '', '', '', '', '', '3'), [piece('#', 1)]), 1, 0).swarm.length, 0)
})

test('specials set each other off, nothing goes twice, and the queen takes the colour there is most of', () => {
  const on = board('.1212121', '.4', '', '', '......0', '.4', '...0.0', '.......3')
  Object.assign(on[1]!, { special: 'bomb' })
  Object.assign(on[9]!, { special: 'column' })
  Object.assign(on[41]!, { special: 'queen' })
  Object.assign(on[53]!, { honey: true })
  const { waves, state } = put(game(on, DOTS()))
  assert.deepEqual(waves.map((w) => w.why), ['lines', 'special', 'special', 'special'])
  assert.deepEqual([state.board[51], state.board[38], state.board[63]?.colour, waves[3].honey], [null, null, 3, 1])
  const gone = waves.flatMap((w) => w.gone)
  assert.equal(new Set(gone).size, gone.length)
})

test('a full jar: some squares go, the next four moves are double, and it does not fill meanwhile', () => {
  const lit = put(game(ONE, DOTS(), { jar: 99 }))
  assert.deepEqual([lit.feverCame, lit.state.fever, lit.state.jar, lit.waves.some((w) => w.why === 'fever')], [true, 4, 0, true])
  const hot = put(game(ONE, DOTS(), { fever: 1 }))
  assert.deepEqual([hot.points, hot.state.fever, hot.state.jar], [22, 0, 0])
})

test('a goal reached: the next level, and nectar to be had where it is asked for', () => {
  const { levelDone, state, waves } = put(game(ONE, DOTS(), { goal: 5 }))
  assert.deepEqual([levelDone, state.level, state.goal], [1, 2, 0])
  assert.ok(waves.some((w) => w.why === 'level'))
  assert.ok(state.board.some((s) => s?.honey) || state.tray.some((p) => p?.honey !== undefined))
})

test('it is over when no piece fits', () => {
  const chess = board('.0.0.0.0', '0.0.0.0.', '.0.0.0.0', '0.0.0.0.', '.0.0.0.0', '0.0.0.0.', '.0.0.0.0', '0.0.0.0.')
  assert.equal(place(game(chess, [piece('#', 4), piece('###/###/###'), null], { rest: 5 }), 0, 0, 0, chance(1))!.state.over, true)
})

test('the tray: always something that fits, all three of them if such are found, honey in three of ten', () => {
  for (let seed = 0; seed < 100; seed++) {
    const random = chance(seed)
    const on: Board = board().map(() => (random() < 0.3 + (seed % 7) / 10 ? { colour: 0 } : null))
    on[(seed % 8) * 8 + 3] = null
    assert.ok(deal(on, 5, random).some((p) => fits(on, p.shape)))
  }
  const one: Board = board().map((_, i) => (i === 36 ? null : { colour: 0 }))
  assert.ok(deal(one, 5, chance(1)).some((p) => p.shape.id === '#'))
  assert.deepEqual(gaps(one), [36])
  assert.ok(allFit(board(), [shape('#####'), shape('###/###/###'), shape('#/#/#/#/#')]))
  assert.ok(!allFit(one, [shape('##')]))
  const random = chance(9)
  const honey = Array.from({ length: 1000 }, () => deal(board(), 3, random)).filter((tray) => tray.some((p) => p.honey !== undefined)).length
  assert.ok(honey > 240 && honey < 360, String(honey))
})

test('small shapes come first, large ones when there is room, long ones when a line lacks a square', () => {
  const of = (on: Board, trays: number, id: string) => odds(on, trays)[SHAPES.indexOf(shape(id))]
  assert.ok(of(board(), 0, '###/###/###') < 7 && of(board(), 3, '###/###/###') > 7)
  assert.ok(of(board(), 15, '###/###/###') < of(board(), 14, '###/###/###'))
  assert.equal(of(ONE, 3, '###') / of(board('1'), 3, '###'), 1.25)
})

/** Plays as someone does who looks: what clears most, else where it touches most. */
function round(seed: number) {
  const random = chance(seed)
  let state = begin(random)
  let moves = 0
  let fevers = 0
  let swarms = 0
  while (!state.over && moves < 3000) {
    let best = { slot: -1, row: 0, col: 0, worth: -1 }
    state.tray.forEach((p, slot) => {
      if (!p) return
      for (let at = 0; at < SIZE * SIZE; at++) {
        const [row, col] = [Math.floor(at / SIZE), at % SIZE]
        const move = settle(state, p, row, col)
        if (!move) continue
        const touches = move.placed.flatMap((i) => [i < 8 || state.board[i - 8], i > 55 || state.board[i + 8], i % 8 === 0 || state.board[i - 1], i % 8 === 7 || state.board[i + 1]]).filter(Boolean).length
        const worth = move.n * 100 + move.waves.reduce((sum, w) => sum + w.gone.length * 10, 0) + touches / move.placed.length
        if (worth > best.worth) best = { slot, row, col, worth }
      }
    })
    assert.ok(best.slot >= 0, 'not over, and nothing to play')
    const move = place(state, best.slot, best.row, best.col, random)
    assert.ok(move)
    if (move.feverCame) fevers++
    if (move.swarm.length) swarms++
    state = move.state
    moves++
  }
  return { ...state, moves, fevers, swarms }
}
test('200 rounds: every one ends, and the same chance gives the same round', () => {
  assert.deepEqual(round(5), round(5))
  const rounds = Array.from({ length: 200 }, (_, i) => round(i + 100))
  assert.ok(rounds.every((r) => r.over))
  const spread = (of: (r: ReturnType<typeof round>) => number) => {
    const list = rounds.map(of).sort((a, b) => a - b)
    return `min ${list[0]} p10 ${list[20]} median ${list[100]} p90 ${list[180]} max ${list[199]}`
  }
  const mean = (of: (r: ReturnType<typeof round>) => number) => (rounds.reduce((sum, r) => sum + of(r), 0) / 200).toFixed(2)
  console.log(`# moves: ${spread((r) => r.moves)}\n# score: ${spread((r) => r.score)}\n# level: ${spread((r) => r.level)}\n# longest chain: ${spread((r) => r.best.chain)}\n# fevers ${mean((r) => r.fevers)}, swarms ${mean((r) => r.swarms)} a round`)
})
