import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SHAPES } from './shapes'
import { canPlace, canPlaceAnywhere, dealTray, emptyBoard, findSingleGapCells, getClearPreview, hasAnyValidMove, newGame, placePiece, seeded, weightsFor, type Board, type GameState } from './engine'

const shape = (id: string) => SHAPES.find((s) => s.id === id)!
const rng = () => seeded(1)
const state = (board: Board, ids: string[], extra: Partial<GameState> = {}): GameState => ({ ...newGame(rng()), board, tray: [0, 1, 2].map((i) => ({ shape: ids[i] ? shape(ids[i]) : null })), ...extra })
/** A board with the given rows full except the listed columns, plus a marker so it is not all clear. */
function lines(rows: number[], gap = 0, marker = true): Board {
  const b = emptyBoard()
  for (const r of rows) for (let c = 0; c < 8; c++) if (c !== gap) b[r][c] = (r + c) % 2 ? 'chestnut' : 'cream'
  if (marker) b[7][7] = 'cream'
  return b
}
const dot = (s: GameState, row: number, col: number) => placePiece(s, 0, row, col, rng())
const DOTS = ['dot_1x1', 'dot_1x1', 'dot_1x1']

test('catalogue', () => {
  assert.equal(new Set(SHAPES.map((s) => s.id)).size, 37)
  assert.equal(SHAPES.reduce((a, s) => a + s.weight, 0), 177)
  for (const s of SHAPES) assert.ok(s.cells.length === s.cellCount && s.rows <= 5 && s.cols <= 5 && s.matrix.every((r) => r.length === s.cols))
})
test('start', () => {
  const s = newGame(rng())
  assert.ok(s.score === 0 && s.combo === 0 && s.tray.length === 3 && !s.gameOver && hasAnyValidMove(s.board, s.tray))
  assert.ok(s.board.flat().every((c) => c === null))
})
test('canPlace bounds and overlap', () => {
  const b = lines([0])
  assert.equal(canPlace(b, shape('dot_1x1'), -1, 0), false)
  assert.equal(canPlace(b, shape('bar_1x2'), 1, 7), false)
  assert.equal(canPlace(b, shape('dot_1x1'), 0, 1), false)
  assert.equal(canPlace(b, shape('dot_1x1'), 0, 0), true)
})
test('one row', () => {
  const r = dot(state(lines([0]), DOTS), 0, 0)
  assert.deepEqual([r.totalDelta, r.state.combo, r.state.movesWithoutClear], [11, 1, 0])
})
test('row and column together', () => {
  const b = lines([0])
  for (let r = 1; r < 8; r++) b[r][0] = r % 2 ? 'chestnut' : 'cream'
  const r = dot(state(b, DOTS), 0, 0)
  assert.deepEqual([r.clearedRows.length, r.clearedCols.length, r.clearedCells.length, r.clearPoints], [1, 1, 15, 30])
})
test('three and four lines', () => {
  for (const [rows, points] of [[[0, 1, 2], 60], [[0, 1, 2, 3], 100]] as const) {
    const s = state(lines([...rows]), [rows.length === 3 ? 'bar_3x1' : 'bar_4x1'])
    assert.equal(placePiece(s, 0, 0, 0, rng()).clearPoints, points)
  }
})
test('combo survives two dry moves', () => {
  const r = dot(state(lines([0]), DOTS, { combo: 1, movesWithoutClear: 2 }), 0, 0)
  assert.deepEqual([r.state.combo, r.clearPoints], [2, 20])
})
test('combo resets on the third dry move', () => {
  const r = dot(state(emptyBoard(), DOTS, { combo: 1, movesWithoutClear: 2 }), 4, 4)
  assert.deepEqual([r.state.combo, r.state.movesWithoutClear, r.comboReset], [0, 0, true])
})
test('all clear', () => {
  const r = dot(state(lines([0], 0, false), DOTS), 0, 0)
  assert.deepEqual([r.allClear, r.allClearBonus], [true, 300])
})
test('tray refills after the third piece', () => {
  let s = state(emptyBoard(), DOTS)
  for (let i = 0; i < 3; i++) {
    const r = placePiece(s, i, 0, i, rng())
    assert.equal(r.newTrayDealt, i === 2)
    s = r.state
  }
  assert.equal(s.trayIndex, 1)
})
test('preview matches the move and mutates nothing', () => {
  const s = state(lines([0]), DOTS)
  const before = JSON.stringify(s)
  const p = getClearPreview(s, shape('dot_1x1'), 0, 0)!
  assert.equal(JSON.stringify(s), before)
  const r = dot(s, 0, 0)
  assert.deepEqual([p.rows, p.cols, p.previewClearPoints], [r.clearedRows, r.clearedCols, r.clearPoints])
  assert.equal(JSON.stringify(s), before)
})
test('dealer weights and single gaps', () => {
  const w = (b: Board, i: number, id: string) => weightsFor(b, i)[SHAPES.indexOf(shape(id))]
  const full = lines([0, 1, 2, 3, 4], 0, false)
  assert.ok(w(emptyBoard(), 3, 'sq_3x3') > 7 && w(full, 3, 'sq_2x2') < 10 && w(full, 15, 'sq_3x3') < w(full, 3, 'sq_3x3'))
  assert.equal(w(lines([0, 1, 2], 0, false), 3, 'sq_3x3'), 14)
  assert.equal(findSingleGapCells(lines([0], 3, false)).length, 1)
})
test('a dealt tray always has a move', () => {
  for (let seed = 0; seed < 100; seed++) {
    const r = seeded(seed)
    const b = emptyBoard().map((row) => row.map(() => (r() < 0.3 + (seed % 7) / 10 ? 'gold' as const : null)))
    b[seed % 8][3] = null
    assert.ok(dealTray(b, 5, r).some((t) => canPlaceAnywhere(b, t.shape!)))
  }
  const one = emptyBoard().map((row) => row.map(() => 'gold' as const)) as Board
  one[4][4] = null
  assert.ok(dealTray(one, 5, rng()).some((t) => t.shape!.id === 'dot_1x1'))
})
test('game over', () => {
  const b = emptyBoard().map((row, r) => row.map((_, c) => ((r + c) % 2 ? ('gold' as const) : null)))
  assert.equal(hasAnyValidMove(b, [{ shape: shape('sq_3x3') }]), false)
  assert.equal(dot(state(b, ['dot_1x1', 'sq_3x3']), 0, 0).state.gameOver, true)
})

test('honey drop: kept on the board, +40 once when its line clears', () => {
  const s = state(lines([0]), DOTS)
  s.tray[0].drop = 0
  assert.equal(getClearPreview(s, shape('dot_1x1'), 0, 0, 0)!.nectar, 40)
  const r = dot(s, 0, 0)
  assert.deepEqual([r.nectarBonus, r.totalDelta, r.state.drops], [40, 51, []])
  const kept = state(emptyBoard(), DOTS)
  kept.tray[0].drop = 0
  assert.deepEqual(dot(kept, 2, 3).state.drops, [19])
  const crossed = lines([0])
  for (let row = 1; row < 8; row++) crossed[row][0] = row % 2 ? 'chestnut' : 'cream'
  assert.equal(dot(state(crossed, DOTS, { drops: [1] }), 0, 0).nectarBonus, 40)
})
test('about three trays in ten carry a drop', () => {
  const r = seeded(9)
  const n = Array.from({ length: 1000 }, () => dealTray(emptyBoard(), 3, r)).filter((t) => t.some((x) => x.drop !== undefined)).length
  assert.ok(n > 240 && n < 360, String(n))
})

const paint = (cells: number[][], color: 'gold' | 'chestnut' | 'amber') => {
  const b = emptyBoard()
  for (const [r, c] of cells) b[r][c] = color
  b[7][7] = 'cream'
  return b
}
test('a piece cannot blow itself up; two older cells make a cluster', () => {
  const put = (cells: number[][]) => placePiece(state(paint(cells, 'chestnut'), ['bar_1x5']), 0, 0, 0, rng())
  assert.equal(put([]).clusterSize, 0)
  assert.equal(put([[1, 0]]).clusterSize, 0)
  const big = put([[1, 0], [1, 1]])
  assert.deepEqual([big.clusterSize, big.clearPoints, big.spawnedSpecials[0].type], [7, 42, 'queen'])
  const five = dot(state(paint([[0, 1], [0, 2], [0, 3], [0, 4]], 'gold'), DOTS), 0, 0)
  assert.ok(five.clusterSize === 5 && five.spawnedSpecials[0].type.startsWith('beam'))
})
test('two lines make a bomb, three a beam, never more than four, none fires at birth', () => {
  const two = lines([0])
  for (let r = 1; r < 8; r++) two[r][0] = r % 2 ? 'chestnut' : 'cream'
  const r = dot(state(two, DOTS), 0, 0)
  assert.deepEqual([r.spawnedSpecials[0].type, r.state.specials[0][0], r.waves.length], ['bomb', 'bomb', 1])
  const three = placePiece(state(lines([0, 1, 2]), ['bar_3x1']), 0, 0, 0, rng())
  assert.ok(three.spawnedSpecials[0].type.startsWith('beam'))
  const s = state(two, DOTS)
  for (const c of [1, 3, 5, 7]) { s.board[5][c] = 'cream'; s.specials[5][c] = 'bomb' }
  assert.equal(dot(s, 0, 0).spawnedSpecials.length, 0)
})
test('bomb, beam, queen and nectar chain once each; the queen takes the commonest colour', () => {
  const b = lines([0])
  b[1][1] = b[5][1] = 'berry'
  b[6][3] = b[6][5] = b[4][6] = 'amber'
  const s = state(b, DOTS, { drops: [6 * 8 + 5] })
  s.specials[0][1] = 'bomb'; s.specials[1][1] = 'beam_v'; s.specials[5][1] = 'queen'
  const preview = getClearPreview(s, shape('dot_1x1'), 0, 0)!
  const r = dot(s, 0, 0)
  assert.deepEqual(preview.waves, r.waves)
  assert.deepEqual([r.waves.length, r.nectarBonus, r.state.board[6][3], r.state.board[7][7]], [4, 40, null, 'cream'])
  const hit = r.waves.flatMap((w) => w.clearedCells.map((c) => c.row * 8 + c.col))
  assert.equal(new Set(hit).size, hit.length)
})
test('a full jar strikes, doubles four moves and does not refill while burning', () => {
  const lit = dot(state(lines([0]), DOTS, { feverCharge: 99 }), 0, 0)
  assert.deepEqual([lit.feverStarted, lit.state.feverMovesLeft, lit.state.feverCharge], [true, 4, 0])
  assert.ok(lit.waves.some((w) => w.kind === 'fever'))
  const hot = dot(state(lines([0]), DOTS, { feverMovesLeft: 1 }), 0, 0)
  assert.deepEqual([hot.totalDelta, hot.state.feverCharge, hot.state.feverMovesLeft], [22, 0, 0])
})
test('reaching a goal pours a cascade and the nectar level gets its drop', () => {
  const r = dot(state(lines([0]), DOTS, { goal: 5 }), 0, 0)
  assert.deepEqual([r.levelBonus, r.state.level, r.state.goal], [250, 2, 0])
  assert.ok(r.waves.some((w) => w.kind === 'waterfall'))
  assert.ok(r.state.drops.length || r.state.tray.some((t) => t.drop !== undefined))
})

test('the swarm rests after a cluster', () => {
  const b = paint([[1, 0], [1, 1]], 'chestnut')
  const first = placePiece(state(b, ['bar_1x5']), 0, 0, 0, rng())
  assert.equal(first.state.clusterRest, 16)
  const again = placePiece(state(b, ['bar_1x5'], { clusterRest: 2 }), 0, 0, 0, rng())
  assert.deepEqual([again.clusterSize, again.state.clusterRest], [0, 1])
})

/** Greedy bot: most lines first, then the move that leaves the most touching sides. */
let special = 0
let clusters = 0
function play(seed: number) {
  const r = seeded(seed)
  let s = newGame(r)
  while (!s.gameOver && s.piecesPlaced < 3000) {
    let best = { slot: -1, row: 0, col: 0, value: -1 }
    s.tray.forEach((t, slot) => {
      if (!t.shape) return
      for (let row = 0; row < 8; row++)
        for (let col = 0; col < 8; col++) {
          const p = getClearPreview(s, t.shape, row, col, t.drop)
          if (!p) continue
          let touch = 0
          for (const c of t.shape.cells)
            for (const [y, x] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) if (s.board[row + c.row + y]?.[col + c.col + x] !== null) touch++
          const value = (p.rows.length + p.cols.length) * 100 + p.waves.reduce((a, v) => a + v.clearedCells.length * 10, 0) + touch / t.shape.cellCount
          if (value > best.value) best = { slot, row, col, value }
        }
    })
    assert.ok(best.slot >= 0, 'not over, yet no move')
    const out = placePiece(s, best.slot, best.row, best.col, r)
    assert.ok(out.valid && out.state.tray.length === 3)
    special += out.waves.filter((v) => v.kind === 'special').length
    if (out.clusterSize) clusters++
    s = out.state
  }
  return s
}
test('same seed, same game', () => assert.deepEqual(play(5), play(5)))
test('200 bot games', () => {
  special = clusters = 0
  const start = performance.now()
  const games = Array.from({ length: 200 }, (_, i) => play(i + 100))
  const sorted = (k: 'score' | 'piecesPlaced') => games.map((g) => g[k]).sort((a, b) => a - b)
  const show = (a: number[]) => `min ${a[0]} p10 ${a[20]} median ${a[100]} p90 ${a[180]} max ${a[199]}`
  console.log(`# fevers per game: ${(games.reduce((a, g) => a + g.fevers, 0) / 200).toFixed(2)}, special waves per game ${(special / 200).toFixed(1)}, clusters per game ${(clusters / 200).toFixed(1)}, level median ${games.map((g) => g.level).sort((a, b) => a - b)[100]}, max chain median ${games.map((g) => g.maxChain).sort((a, b) => a - b)[100]} max ${Math.max(...games.map((g) => g.maxChain))}\n# moves: ${show(sorted('piecesPlaced'))}\n# score: ${show(sorted('score'))}\n# capped: ${games.filter((g) => !g.gameOver).length}, ms per move: ${((performance.now() - start) / games.reduce((a, g) => a + g.piecesPlaced, 0)).toFixed(2)}`)
})
