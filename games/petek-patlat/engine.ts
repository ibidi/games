// The game itself, with nothing of the screen in it: what a piece does where it is put, what goes with it, and what the tray brings next.
import { SHAPES, type Shape } from './shapes'

export const SIZE = 8
export const COLOURS = 5
/** Points: for each honey drop taken, for an empty board, and for each square that goes after the lines. */
export const HONEY = 40
export const EMPTY = 300
const SQUARE = 5
/** Moves of double points once the jar is full, and moves the swarm rests after it has come. */
export const FEVER = 4
export const REST = 16
/** Moves in a row without a line before the combo is lost. */
const DRY = 3
const MOST_SPECIALS = 4

export type Special = 'bomb' | 'row' | 'column' | 'queen'
export type Square = { colour: number; special?: Special; honey?: boolean }
/** The squares, row by row. */
export type Board = (Square | null)[]
/** `honey`: which of its squares has a drop on it. */
export type Piece = { shape: Shape; colour: number; honey?: number }
/** What went at one moment. A special that goes fires, and what it takes goes in the next wave. */
export type Wave = { why: 'lines' | 'special' | 'fever' | 'level'; gone: number[]; fired: { at: number; special: Special }[]; honey: number; points: number }
export type State = {
  board: Board
  tray: (Piece | null)[]
  /** How many trays have come. */
  trays: number
  score: number
  combo: number
  dry: number
  level: number
  /** How much of the level's goal is done. */
  goal: number
  /** How full the jar is, of 100. */
  jar: number
  fever: number
  rest: number
  /** The best of the round: a move's points, a combo, the waves of one move. */
  best: { move: number; combo: number; chain: number }
  over: boolean
}
type Random = () => number

const ALL = Array.from({ length: SIZE * SIZE }, (_, i) => i)
const EACH = ALL.slice(0, SIZE)
export const rowOf = (at: number) => Math.floor(at / SIZE)
export const colOf = (at: number) => at % SIZE
const below = (n: number, random: Random) => Math.floor(random() * n)

/** What a level asks for: lines, then nectar, and so on. */
export const goalOf = (level: number) => (level % 2 ? { what: 'lines' as const, need: 5 + level } : { what: 'nectar' as const, need: 2 + level / 2 })

/** The squares a shape covers with its corner here, or null where it does not fit. */
export function cover(board: Board, shape: Shape, row: number, col: number): number[] | null {
  if (row < 0 || col < 0 || row + shape.rows > SIZE || col + shape.cols > SIZE) return null
  const squares = shape.squares.map(([r, c]) => (row + r) * SIZE + col + c)
  return squares.every((at) => !board[at]) ? squares : null
}
const places = (board: Board, shape: Shape) => ALL.map((at) => cover(board, shape, rowOf(at), colOf(at))).filter((squares) => squares !== null)
export const fits = (board: Board, shape: Shape) => ALL.some((at) => cover(board, shape, rowOf(at), colOf(at)))

const linesOf = (board: Board) => ({
  rows: EACH.filter((row) => EACH.every((col) => board[row * SIZE + col])),
  cols: EACH.filter((col) => EACH.every((row) => board[row * SIZE + col])),
})
const onLines = ({ rows, cols }: { rows: number[]; cols: number[] }) => ALL.filter((at) => rows.includes(rowOf(at)) || cols.includes(colOf(at)))
/** The empty square of each line that lacks only that one. */
export function gaps(board: Board): number[] {
  const lines = EACH.flatMap((n) => [EACH.map((m) => n * SIZE + m), EACH.map((m) => m * SIZE + n)])
  return [...new Set(lines.map((line) => line.filter((at) => !board[at])).filter((empty) => empty.length === 1).flat())]
}

// ---------- what goes ----------

/** Takes these squares off the board, those that are full. A special leaves as it fires, so no chain goes round for ever. */
function burst(board: Board, squares: number[], why: Wave['why']): Wave {
  const wave: Wave = { why, gone: [], fired: [], honey: 0, points: 0 }
  for (const at of squares) {
    const square = board[at]
    if (!square) continue
    board[at] = null
    wave.gone.push(at)
    if (square.special) wave.fired.push({ at, special: square.special })
    if (square.honey) wave.honey++
  }
  wave.points = wave.honey * HONEY + (why === 'lines' ? 0 : wave.gone.length * SQUARE)
  return wave
}

/** What a special takes: the squares around it, its row, its column, or the colour there is most of. */
function reach(board: Board, at: number, special: Special): number[] {
  if (special === 'row') return ALL.filter((i) => rowOf(i) === rowOf(at))
  if (special === 'column') return ALL.filter((i) => colOf(i) === colOf(at))
  if (special === 'bomb') return ALL.filter((i) => Math.abs(rowOf(i) - rowOf(at)) <= 1 && Math.abs(colOf(i) - colOf(at)) <= 1)
  const count = Array.from({ length: COLOURS }, (_, colour) => board.filter((s) => s?.colour === colour).length)
  return ALL.filter((i) => board[i]?.colour === count.indexOf(Math.max(...count)))
}

function chain(board: Board, waves: Wave[]) {
  let { fired } = waves[waves.length - 1]
  while (fired.length) {
    const wave = burst(board, fired.flatMap((f) => reach(board, f.at, f.special)), 'special')
    waves.push(wave)
    fired = wave.fired
  }
}

/** The swarm takes a colour that five or more squares of touch, the new piece's with at least two that were there before. */
function swarmOf(board: Board, placed: number[]): number[] {
  const { colour } = board[placed[0]]!
  const group = [placed[0]]
  for (const at of group)
    for (const next of [at - SIZE, at + SIZE, ...(colOf(at) ? [at - 1] : []), ...(colOf(at) < SIZE - 1 ? [at + 1] : [])])
      if (board[next]?.colour === colour && !group.includes(next)) group.push(next)
  return group.length >= 5 && group.length - placed.length >= 2 ? group : []
}

/** All of a move that chance has no part in, so that what is shown before a piece is let go is what comes of it. Null: it does not fit. */
export function settle(state: State, piece: Piece, row: number, col: number) {
  const placed = cover(state.board, piece.shape, row, col)
  if (!placed) return null
  const board = [...state.board]
  placed.forEach((at, i) => (board[at] = { colour: piece.colour, honey: i === piece.honey }))
  const lines = linesOf(board)
  const n = lines.rows.length + lines.cols.length
  const swarm = state.rest ? [] : swarmOf(board, placed)
  const waves: Wave[] = []
  if (!n && !swarm.length) return { board, placed, ...lines, n, swarm, combo: state.combo, waves, points: piece.shape.squares.length, empty: false }
  const combo = state.combo + 1
  waves.push(burst(board, [...onLines(lines), ...swarm], 'lines'))
  waves[0].points += (5 * n * (n + 1) + 6 * swarm.length) * combo
  chain(board, waves)
  const empty = board.every((square) => !square)
  return { board, placed, ...lines, n, swarm, combo, waves, points: piece.shape.squares.length + waves.reduce((sum, wave) => sum + wave.points, 0) + (empty ? EMPTY : 0), empty }
}

export type Done = NonNullable<ReturnType<typeof settle>> & { state: State; feverCame: boolean; levelDone: number | null; born: number[]; dealt: boolean }

/** A piece of the tray, put on the board. Null where it does not go. */
export function place(state: State, slot: number, row: number, col: number, random: Random): Done | null {
  const piece = state.tray[slot]
  const move = piece && !state.over ? settle(state, piece, row, col) : null
  if (!piece || !move) return null
  const { board, waves, n, swarm, placed } = move
  let { combo } = move
  let dry = waves.length || !combo ? 0 : state.dry + 1
  if (dry >= DRY) combo = dry = 0

  /** Some of the squares, whichever they are, and what they set off. */
  const strike = (count: number, why: 'fever' | 'level') => {
    const full = ALL.filter((at) => board[at])
    const hit = Array.from({ length: Math.min(count, full.length) }, () => full.splice(below(full.length, random), 1)[0])
    if (!hit.length) return 0
    const from = waves.push(burst(board, hit, why)) - 1
    chain(board, waves)
    return waves.slice(from).reduce((sum, wave) => sum + wave.points, 0)
  }
  let { points } = move

  // The jar fills with what went, and not while it burns.
  let fever = Math.max(0, state.fever - 1)
  let jar = state.fever ? 0 : state.jar + n + waves.reduce((sum, wave) => sum + wave.gone.length * 0.3 + wave.fired.length * 2, 0)
  const feverCame = jar >= 100
  if (feverCame) {
    jar = 0
    fever = FEVER
    points += strike(3 + below(2, random), 'fever')
  }

  let { level } = state
  const { what, need } = goalOf(level)
  let goal = state.goal + (what === 'lines' ? n : waves.reduce((sum, wave) => sum + wave.honey, 0))
  const levelDone = goal >= need ? level : null
  if (levelDone !== null) {
    points += strike(5, 'level') + 200 + level * 50
    level++
    goal = 0
  }

  // Specials are born when all is over, so none goes off in the move that made it.
  const born: number[] = []
  const bear = (special: Special, squares: number[]) => {
    const free = squares.filter((at) => !board[at])
    if (!free.length || board.filter((s) => s?.special).length >= MOST_SPECIALS) return
    const middle = [rowOf, colOf].map((of) => squares.reduce((sum, at) => sum + of(at), 0) / squares.length)
    const off = (at: number) => Math.hypot(rowOf(at) - middle[0], colOf(at) - middle[1])
    const at = free.reduce((a, b) => (off(b) < off(a) ? b : a))
    board[at] = { colour: piece.colour, special }
    born.push(at)
  }
  const ray = (): Special => (random() < 0.5 ? 'row' : 'column')
  const crossing = move.rows.length && move.cols.length ? [move.rows[0] * SIZE + move.cols[0]] : placed
  if (n >= 2) bear(n === 2 ? 'bomb' : ray(), crossing)
  if (swarm.length) bear(swarm.length >= 7 ? 'queen' : ray(), swarm)

  if (state.fever) points *= 2
  let tray = state.tray.map((p, i) => (i === slot ? null : p))
  const dealt = tray.every((p) => !p)
  const trays = state.trays + (dealt ? 1 : 0)
  if (dealt) tray = deal(board, trays, random)
  // A level that asks for nectar never waits for luck.
  if (goalOf(level).what === 'nectar' && !board.some((s) => s?.honey) && !tray.some((p) => p?.honey !== undefined)) {
    const i = tray.findIndex((p) => p)
    tray = tray.map((p, j) => (p && i === j ? { ...p, honey: below(p.shape.squares.length, random) } : p))
  }
  const best = { move: Math.max(state.best.move, points), combo: Math.max(state.best.combo, combo), chain: Math.max(state.best.chain, waves.length) }
  const rest = swarm.length ? REST : Math.max(0, state.rest - 1)
  const over = !tray.some((p) => p && fits(board, p.shape))
  return { ...move, points, feverCame, levelDone, born, dealt, state: { board, tray, trays, score: state.score + points, combo, dry, level, goal, jar, fever, rest, best, over } }
}

// ---------- the tray ----------

/** How likely each shape is now: small ones first, large ones to a board with room, and what fills a line that lacks one square. */
export function odds(board: Board, trays: number): number[] {
  const full = board.filter(Boolean).length / board.length
  const [small, medium, large] = trays < 2 ? [1.2, 1.2, 0.45] : full < 0.22 ? [0.6, 1.1, 2.5] : full <= 0.52 ? [0.6, 1, 2] : [0.6, 1, 2.5]
  // Every fifteenth tray is a kind one.
  const kind = trays > 2 && trays % 15 === 0
  const by = { small: small * (kind ? 1.5 : 1), medium, large: large * (kind ? 0.5 : 1) }
  const lacks = gaps(board).length > 0
  return SHAPES.map((s) => s.weight * by[s.size] * (lacks && s.size !== 'large' && (s.rows === 1 || s.cols === 1) ? 1.25 : 1))
}

/** Three shapes, each another one. */
function three(chances: number[], random: Random): Shape[] {
  const left = [...chances]
  return [0, 1, 2].map(() => {
    let x = random() * left.reduce((sum, chance) => sum + chance, 0)
    const i = Math.max(0, left.findIndex((chance) => (x -= chance) < 0))
    left[i] = 0
    return SHAPES[i]
  })
}

/** Whether they can all be placed, one after the other, in some order. It looks where most lines go first, and not for ever. */
export function allFit(board: Board, shapes: Shape[]): boolean {
  let looks = 200
  const search = (now: Board, rest: Shape[]): boolean =>
    !rest.length ||
    rest.some((shape, i) =>
      places(now, shape)
        .map((squares) => {
          const next = [...now]
          for (const at of squares) next[at] = { colour: 0 }
          const lines = linesOf(next)
          for (const at of onLines(lines)) next[at] = null
          return { next, n: lines.rows.length + lines.cols.length }
        })
        .sort((a, b) => b.n - a.n)
        .slice(0, 12)
        .some(({ next }) => looks-- > 0 && search(next, rest.filter((_, j) => j !== i))))
  return search(board, shapes)
}

/** The next three pieces: ones that can all be placed, if such are found; else three with one that can, as long as anything can. */
export function deal(board: Board, trays: number, random: Random): Piece[] {
  const chances = odds(board, trays)
  const find = (tries: number, good: (list: Shape[]) => boolean) => {
    for (let i = 0; i < tries; i++) {
      const list = three(chances, random)
      if (good(list)) return list
    }
    return null
  }
  const small = SHAPES.filter((s) => s.size === 'small' && fits(board, s))
  const shapes = find(30, (list) => allFit(board, list)) ?? find(20, (list) => list.some((s) => fits(board, s))) ?? [small[below(small.length, random)] ?? SHAPES[0], ...three(chances, random).slice(1)]
  const honey = random() < 0.3 ? below(3, random) : -1
  return shapes.map((shape, i) => ({ shape, colour: below(COLOURS, random), ...(i === honey ? { honey: below(shape.squares.length, random) } : {}) }))
}

export function begin(random: Random): State {
  const board: Board = ALL.map(() => null)
  return { board, tray: deal(board, 0, random), trays: 0, score: 0, combo: 0, dry: 0, level: 1, goal: 0, jar: 0, fever: 0, rest: 0, best: { move: 0, combo: 0, chain: 0 }, over: false }
}
