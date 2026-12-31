import { SHAPES, type CellCoord, type ColorId, type ShapeDef } from './shapes'

export type Rng = () => number
export type Board = (ColorId | null)[][]
export type Slot = { shape: ShapeDef | null; drop?: number }
/** drops: board cells (row * 8 + col) holding a honey drop. */
export type SpecialType = 'bomb' | 'beam_h' | 'beam_v' | 'queen'
export type Cell = CellCoord & { color: ColorId }
export type ChainWave = { kind: 'clear' | 'special' | 'fever' | 'waterfall'; sourceCells: CellCoord[]; clearedCells: Cell[]; specialTriggers: (CellCoord & { type: SpecialType })[]; points: number; nectar: number }
export const PALETTE: ColorId[] = ['gold', 'amber', 'cream', 'chestnut', 'berry']
/** Fever jar filling per cleared cell, line and triggered special. */
export const TUNE = { cell: 0.3, line: 1, trigger: 2, rest: 16 }
export const goalOf = (level: number) => (level % 2 ? { type: 'lines' as const, need: 5 + level } : { type: 'nectar' as const, need: 2 + Math.floor(level / 2) })
export type GameState = { specials: (SpecialType | null)[][]; feverCharge: number; feverMovesLeft: number; fevers: number; clusterRest: number; level: number; goal: number; maxChain: number; board: Board; drops: number[]; tray: Slot[]; score: number; combo: number; movesWithoutClear: number; maxCombo: number; totalLinesCleared: number; piecesPlaced: number; trayIndex: number; bestMoveDelta: number; gameOver: boolean }

const N = 8
export const emptyBoard = (): Board => Array.from({ length: N }, () => Array<ColorId | null>(N).fill(null))
export const seeded = (seed: number): Rng => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t ^= t + Math.imul(t ^ (t >>> 7), 61 | t)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

export const canPlace = (b: Board, s: ShapeDef, row: number, col: number) =>
  s.cells.every((c) => row + c.row >= 0 && row + c.row < N && col + c.col >= 0 && col + c.col < N && b[row + c.row][col + c.col] === null)

const spots = (b: Board, s: ShapeDef): CellCoord[] => {
  const out: CellCoord[] = []
  for (let row = 0; row <= N - s.rows; row++) for (let col = 0; col <= N - s.cols; col++) if (canPlace(b, s, row, col)) out.push({ row, col })
  return out
}
export const canPlaceAnywhere = (b: Board, s: ShapeDef) => spots(b, s).length > 0
export const hasAnyValidMove = (b: Board, tray: GameState['tray']) => tray.some((t) => t.shape !== null && canPlaceAnywhere(b, t.shape))

/** The dealer's look-ahead: lines only, which is the cautious case. */
function drop(board: Board, s: ShapeDef, row: number, col: number) {
  const next = board.map((r) => [...r])
  for (const c of s.cells) next[row + c.row][col + c.col] = s.color
  const rows = [0, 1, 2, 3, 4, 5, 6, 7].filter((r) => next[r].every(Boolean))
  const cols = [0, 1, 2, 3, 4, 5, 6, 7].filter((c) => next.every((r) => r[c]))
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (rows.includes(r) || cols.includes(c)) next[r][c] = null
  return { board: next, rows, cols }
}

const bonus = (n: number) => 5 * n * (n + 1)
const isEmpty = (b: Board) => b.every((r) => r.every((c) => c === null))

export function findSingleGapCells(b: Board): CellCoord[] {
  const found = new Map<number, CellCoord>()
  for (let i = 0; i < N; i++) {
    for (const line of [b[i].map((v, c) => ({ v, row: i, col: c })), b.map((r, j) => ({ v: r[i], row: j, col: i }))]) {
      const gaps = line.filter((x) => x.v === null)
      if (gaps.length === 1) found.set(gaps[0].row * N + gaps[0].col, { row: gaps[0].row, col: gaps[0].col })
    }
  }
  return [...found.values()]
}

export function weightsFor(b: Board, trayIndex: number): number[] {
  const fill = b.flat().filter(Boolean).length / 64
  const m = trayIndex < 2 ? [1.2, 1.2, 0.45] : fill < 0.22 ? [0.6, 1.1, 2.5] : fill <= 0.52 ? [0.6, 1, 2] : [0.6, 1, 2.5]
  if (trayIndex > 2 && trayIndex % 15 === 0) { m[0] *= 1.5; m[2] *= 0.5 }
  const gap = findSingleGapCells(b).length > 0
  return SHAPES.map((s) => s.weight * m[s.tier === 'small' ? 0 : s.tier === 'medium' ? 1 : 2] * (gap && s.tier !== 'large' && (s.rows === 1 || s.cols === 1) ? 1.25 : 1))
}

function pick(weights: number[], rng: Rng, skip: ShapeDef[] = []): ShapeDef {
  const w = weights.map((v, i) => (skip.includes(SHAPES[i]) ? 0 : v))
  let x = rng() * w.reduce((a, v) => a + v, 0)
  return SHAPES[w.findIndex((v) => (x -= v) < 0)] ?? SHAPES[0]
}

export function canPlaceAllInOrder(board: Board, shapes: ShapeDef[]): boolean {
  let nodes = 200
  const search = (b: Board, rest: ShapeDef[]): boolean =>
    rest.length === 0 ||
    rest.some((s, i) =>
      spots(b, s)
        .map((p) => drop(b, s, p.row, p.col))
        .sort((a, z) => z.rows.length + z.cols.length - a.rows.length - a.cols.length)
        .slice(0, 12)
        .some((d) => nodes-- > 0 && search(d.board, rest.filter((_, j) => j !== i))))
  return search(board, shapes)
}

export function dealTray(board: Board, trayIndex: number, rng: Rng): GameState['tray'] {
  const w = weightsFor(board, trayIndex)
  const three = () => { const out: ShapeDef[] = []; while (out.length < 3) out.push(pick(w, rng, out)); return out }
  const wrap = (list: ShapeDef[]) => {
    const count = PALETTE.map((c) => board.flat().filter((v) => v === c).length)
    const floor = [...count].sort((x, y) => y - x)[1]
    const cw = count.map((n) => (n && n >= floor ? 1 : 1))
    const color = () => { let x = rng() * cw.reduce((p, v) => p + v, 0); return PALETTE[cw.findIndex((v) => (x -= v) < 0)] ?? 'gold' }
    const out: Slot[] = list.map((shape) => ({ shape: { ...shape, color: color() } }))
    if (rng() < 0.3) {
      const i = Math.floor(rng() * 3)
      out[i].drop = Math.floor(rng() * list[i].cellCount)
    }
    return out
  }
  for (let i = 0; i < 30; i++) { const t = three(); if (canPlaceAllInOrder(board, t)) return wrap(t) }
  for (let i = 0; i < 20; i++) { const t = three(); if (t.some((s) => canPlaceAnywhere(board, s))) return wrap(t) }
  const fits = SHAPES.filter((s) => s.tier === 'small' && canPlaceAnywhere(board, s))
  const t = [fits[Math.floor(rng() * fits.length)] ?? SHAPES[0], pick(w, rng), pick(w, rng)]
  const at = Math.floor(rng() * 3)
  ;[t[0], t[at]] = [t[at], t[0]]
  return wrap(t)
}

export function newGame(rng: Rng): GameState {
  const board = emptyBoard()
  return { board, specials: board.map((r) => r.map(() => null)), feverCharge: 0, feverMovesLeft: 0, fevers: 0, clusterRest: 0, level: 1, goal: 0, maxChain: 0, drops: [], tray: dealTray(board, 0, rng), score: 0, combo: 0, movesWithoutClear: 0, maxCombo: 0, totalLinesCleared: 0, piecesPlaced: 0, trayIndex: 0, bestMoveDelta: 0, gameOver: false }
}


const ALL = [0, 1, 2, 3, 4, 5, 6, 7]
const EVERY: CellCoord[] = ALL.flatMap((row) => ALL.map((col) => ({ row, col })))
type Work = Pick<GameState, 'board' | 'specials' | 'drops'>

/** Clears the filled cells among those given. A special leaves the board as it fires, so no chain can loop. */
function wipe(w: Work, cells: CellCoord[], kind: ChainWave['kind'], sourceCells: CellCoord[]): ChainWave {
  const wave: ChainWave = { kind, sourceCells, clearedCells: [], specialTriggers: [], points: 0, nectar: 0 }
  for (const { row, col } of cells) {
    const color = w.board[row][col]
    if (!color) continue
    wave.clearedCells.push({ row, col, color })
    const type = w.specials[row][col]
    if (type) wave.specialTriggers.push({ row, col, type })
    w.board[row][col] = w.specials[row][col] = null
    if (w.drops.includes(row * N + col)) { wave.nectar++; w.drops = w.drops.filter((i) => i !== row * N + col) }
  }
  wave.points = (kind === 'clear' ? 0 : wave.clearedCells.length * 5) + wave.nectar * 40
  return wave
}
function area(w: Work, t: CellCoord & { type: SpecialType }): CellCoord[] {
  if (t.type === 'bomb') return EVERY.filter((c) => Math.abs(c.row - t.row) <= 1 && Math.abs(c.col - t.col) <= 1)
  if (t.type === 'beam_h') return EVERY.filter((c) => c.row === t.row)
  if (t.type === 'beam_v') return EVERY.filter((c) => c.col === t.col)
  const count = PALETTE.map((p) => w.board.flat().filter((v) => v === p).length)
  const top = PALETTE[count.indexOf(Math.max(...count))]
  return EVERY.filter((c) => w.board[c.row][c.col] === top)
}
function chain(w: Work, waves: ChainWave[]) {
  let wave = waves[waves.length - 1]
  while (wave.specialTriggers.length) {
    const cells = wave.specialTriggers.flatMap((t) => area(w, t))
    waves.push((wave = wipe(w, cells, 'special', wave.specialTriggers)))
  }
}
/** Same-colour groups of 5+ touching the new piece, with at least 2 cells that were there before. */
function clustersOf(board: Board, placed: CellCoord[]) {
  const seen = new Set<number>()
  const isNew = new Set(placed.map((c) => c.row * N + c.col))
  return placed.flatMap((start) => {
    if (seen.has(start.row * N + start.col)) return []
    const color = board[start.row][start.col]
    const group = [start]
    seen.add(start.row * N + start.col)
    for (const c of group)
      for (const [row, col] of [[c.row - 1, c.col], [c.row + 1, c.col], [c.row, c.col - 1], [c.row, c.col + 1]])
        if (board[row]?.[col] === color && !seen.has(row * N + col)) { seen.add(row * N + col); group.push({ row, col }) }
    return group.length >= 5 && group.filter((c) => !isNew.has(c.row * N + c.col)).length >= 2 ? [group] : []
  })
}

/** Everything about a move that needs no chance, so the preview and the move cannot differ. */
function resolve(state: GameState, s: ShapeDef, row: number, col: number, dropAt?: number) {
  if (!canPlace(state.board, s, row, col)) return null
  const work: Work = { board: state.board.map((r) => [...r]), specials: state.specials.map((r) => [...r]), drops: [...state.drops] }
  const placed = s.cells.map((c) => ({ row: row + c.row, col: col + c.col }))
  for (const c of placed) work.board[c.row][c.col] = s.color
  if (dropAt !== undefined) work.drops.push(placed[dropAt].row * N + placed[dropAt].col)
  const rows = ALL.filter((r) => work.board[r].every(Boolean))
  const cols = ALL.filter((c) => work.board.every((r) => r[c]))
  // After a cluster pops, the swarm rests: without this the board never fills.
  const clusters = state.clusterRest ? [] : clustersOf(work.board, placed)
  const n = rows.length + cols.length
  const cleared = n > 0 || clusters.length > 0
  const combo = cleared ? state.combo + 1 : state.combo
  const clearPoints = cleared ? (bonus(n) + clusters.flat().length * 6) * combo : 0
  const waves: ChainWave[] = []
  if (cleared) {
    waves.push(wipe(work, [...EVERY.filter((c) => rows.includes(c.row) || cols.includes(c.col)), ...clusters.flat()], 'clear', placed))
    waves[0].points += clearPoints
    chain(work, waves)
  }
  return { work, placed, rows, cols, clusters, combo, cleared, clearPoints, waves }
}
const sum = (waves: ChainWave[], key: 'points' | 'nectar') => waves.reduce((a, v) => a + v[key], 0)

export function getClearPreview(state: GameState, s: ShapeDef, row: number, col: number, dropAt?: number) {
  const r = resolve(state, s, row, col, dropAt)
  if (!r) return null
  const nectar = 40 * sum(r.waves, 'nectar')
  return { rows: r.rows, cols: r.cols, cluster: r.clusters.flat(), waves: r.waves, nectar, previewClearPoints: sum(r.waves, 'points') - nectar, nextCombo: r.combo, triggersAllClear: r.cleared && isEmpty(r.work.board) }
}

export function placePiece(state: GameState, slot: number, row: number, col: number, rng: Rng) {
  const s = state.tray[slot]?.shape
  const r = !state.gameOver && s ? resolve(state, s, row, col, state.tray[slot].drop) : null
  const result = { valid: false, state, placedCells: [] as CellCoord[], clearedRows: [] as number[], clearedCols: [] as number[], clearedCells: [] as Cell[], placementPoints: 0, clearPoints: 0, allClearBonus: 0, totalDelta: 0, allClear: false, newTrayDealt: false, comboReset: false, nectarBonus: 0, levelBonus: 0, clusterSize: 0, feverStarted: false, waves: [] as ChainWave[], spawnedSpecials: [] as (CellCoord & { type: SpecialType })[] }
  if (!r || !s) return result
  const { work: w, waves, rows, cols } = r
  const n = rows.length + cols.length
  let combo = r.combo, dry = r.cleared ? 0 : state.movesWithoutClear, comboReset = false
  if (!r.cleared && combo && ++dry >= 3) { combo = 0; dry = 0; comboReset = true }
  const allClear = r.cleared && isEmpty(w.board)
  const strike = (count: number, kind: 'fever' | 'waterfall') => {
    const filled = EVERY.filter((c) => w.board[c.row][c.col])
    const hit = Array.from({ length: Math.min(count, filled.length) }, () => filled.splice(Math.floor(rng() * filled.length), 1)[0])
    if (hit.length) { waves.push(wipe(w, hit, kind, [])); chain(w, waves) }
  }
  // The fever jar: fills from what was cleared, never while burning.
  const active = state.feverMovesLeft > 0
  let feverMovesLeft = Math.max(0, state.feverMovesLeft - 1), feverCharge = state.feverCharge, fevers = state.fevers
  let feverStarted = false
  if (!active) feverCharge = Math.min(100, feverCharge + waves.reduce((a, v) => a + v.clearedCells.length * TUNE.cell + v.specialTriggers.length * TUNE.trigger, n * TUNE.line))
  if (feverCharge >= 100) { feverCharge = 0; feverMovesLeft = 4; fevers++; feverStarted = true; strike(3 + Math.floor(rng() * 2), 'fever') }
  let level = state.level, goal = state.goal + (goalOf(level).type === 'lines' ? n : sum(waves, 'nectar')), levelBonus = 0
  if (goal >= goalOf(level).need) { strike(5, 'waterfall'); levelBonus = 200 + level * 50; level++; goal = 0 }
  // New specials land after every wave, so none can fire on the move that made it.
  const spawned = result.spawnedSpecials
  const spawn = (type: SpecialType, from: CellCoord[], at?: CellCoord) => {
    const mid = { row: from.reduce((a, c) => a + c.row, 0) / from.length, col: from.reduce((a, c) => a + c.col, 0) / from.length }
    const spot = at ?? [...from].sort((a, b) => Math.hypot(a.row - mid.row, a.col - mid.col) - Math.hypot(b.row - mid.row, b.col - mid.col))[0]
    if (w.specials.flat().filter(Boolean).length >= 4 || w.board[spot.row][spot.col]) return
    w.board[spot.row][spot.col] = s.color
    w.specials[spot.row][spot.col] = type
    spawned.push({ ...spot, type })
  }
  const beam = (): SpecialType => (rng() < 0.5 ? 'beam_h' : 'beam_v')
  if (n >= 2) spawn(n === 2 ? 'bomb' : beam(), r.placed, rows.length && cols.length ? { row: rows[0], col: cols[0] } : undefined)
  for (const group of r.clusters) spawn(group.length >= 7 ? 'queen' : beam(), group)
  const allClearBonus = allClear ? 300 : 0
  const nectarBonus = 40 * sum(waves, 'nectar')
  const totalDelta = (s.cellCount + sum(waves, 'points') + allClearBonus + levelBonus) * (active ? 2 : 1)
  let tray = state.tray.map((t, i): Slot => (i === slot ? { shape: null } : { ...t }))
  let trayIndex = state.trayIndex
  const newTrayDealt = tray.every((t) => !t.shape)
  if (newTrayDealt) tray = dealTray(w.board, ++trayIndex, rng)
  // A nectar goal must never wait on luck.
  if (goalOf(level).type === 'nectar' && !w.drops.length && !tray.some((t) => t.shape && t.drop !== undefined)) {
    const t = tray.find((x) => x.shape)!
    t.drop = Math.floor(rng() * t.shape!.cellCount)
  }
  const clusterRest = r.clusters.length ? TUNE.rest : Math.max(0, state.clusterRest - 1)
  const next: GameState = { ...w, clusterRest, tray, trayIndex, combo, movesWithoutClear: dry, feverCharge, feverMovesLeft, fevers, level, goal, maxChain: Math.max(state.maxChain, waves.length), score: state.score + totalDelta, maxCombo: Math.max(state.maxCombo, combo), totalLinesCleared: state.totalLinesCleared + n, piecesPlaced: state.piecesPlaced + 1, bestMoveDelta: Math.max(state.bestMoveDelta, totalDelta), gameOver: !hasAnyValidMove(w.board, tray) }
  return { ...result, waves, valid: true, state: next, placedCells: r.placed, clearedRows: rows, clearedCols: cols, clearedCells: waves[0]?.kind === 'clear' ? waves[0].clearedCells : [], placementPoints: s.cellCount, clearPoints: r.clearPoints, allClearBonus, totalDelta, allClear, newTrayDealt, comboReset, nectarBonus, levelBonus, clusterSize: r.clusters.flat().length, feverStarted }
}
