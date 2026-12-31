// A row of four coloured balls hidden by each player, and hunted by the other. Both guess in every round, so nobody waits long and
// whoever is asked first has no turn more than the other.
import { defineRules, refuse, type Ctx } from '@kampuse/games-kit/rules'

export const COLOURS = 6
/** How many rounds there are before it is a draw. */
export const ROUNDS = 10
/** Four balls, each a colour from 0 to 5. */
export type Balls = number[]
/** A guess, how many of its balls are in their right place, and how many more are of a right colour elsewhere. */
export type Guess = { balls: Balls; right: number; near: number }
export type State = {
  /** What each side has hidden; null until they have. */
  codes: [Balls | null, Balls | null]
  /** What each side has guessed of the other's. */
  guesses: [Guess[], Guess[]]
  late: number | null
  winners: number[] | null
}
export type Move = { balls: Balls }
/** `codes`: your own, and the other's once it is over. */
export type View = { codes: (Balls | null)[]; hidden: boolean[]; guesses: [Guess[], Guess[]] }

/** A ball counts once: in its place, or else for one of its colour that no other ball has counted. */
export function compare(code: Balls, balls: Balls): { right: number; near: number } {
  let right = 0
  let same = 0
  for (let i = 0; i < 4; i++) if (code[i] === balls[i]) right++
  for (let c = 0; c < COLOURS; c++) same += Math.min(code.filter((x) => x === c).length, balls.filter((x) => x === c).length)
  return { right, near: same - right }
}

/** Every row there is, 1,296 of them. */
const ROWS: Balls[] = Array.from({ length: COLOURS ** 4 }, (_, i) => [216, 36, 6, 1].map((n) => Math.floor(i / n) % COLOURS))
const same = (a: Balls, b: Balls) => a.every((x, i) => x === b[i])
/** The rows that could be the hidden one, by what these guesses have told. */
const left = (guesses: Guess[]) => ROWS.filter((row) => guesses.every((g) => {
  const c = compare(row, g.balls)
  return c.right === g.right && c.near === g.near
}))
const pick = (ctx: Ctx, list: Balls[]) => list[Math.floor(ctx.random() * list.length)]
const isRow = (balls: unknown): balls is Balls => Array.isArray(balls) && balls.length === 4 && balls.every((b) => Number.isInteger(b) && b >= 0 && b < COLOURS)

/** Whose move it is: whoever has not hidden theirs, then whoever has not guessed in this round. */
function toMove({ codes, guesses, winners }: State): number[] {
  if (winners) return []
  const hiding = [0, 1].filter((side) => !codes[side])
  if (hiding.length) return hiding
  const round = Math.min(guesses[0].length, guesses[1].length)
  return [0, 1].filter((side) => guesses[side].length === round)
}

function put(state: State, side: number, balls: Balls): State {
  state.late = null
  if (!state.codes[side]) {
    state.codes[side] = [...balls]
    return state
  }
  state.guesses[side].push({ balls: [...balls], ...compare(state.codes[1 - side]!, balls) })
  const [a, b] = state.guesses
  // Both have guessed: the round is over.
  if (a.length === b.length) {
    const found = [0, 1].filter((s) => state.guesses[s].at(-1)!.right === 4)
    if (found.length === 1) state.winners = found
    else if (found.length === 2 || a.length >= ROUNDS) state.winners = []
  }
  return state
}

export default defineRules<State, Move, View>({
  setup: () => ({ codes: [null, null], guesses: [[], []], late: null, winners: null }),
  turn: toMove,
  move(state, side, move) {
    const balls = move?.balls
    if (!isRow(balls)) return refuse('Pick four balls.')
    if (state.codes[side] && state.guesses[side].some((g) => same(g.balls, balls))) return refuse('You have tried that one.')
    return put(state, side, balls)
  },
  // Not all of them: some that fit what is known so far.
  moves(state, side) {
    const list = state.codes[side] ? left(state.guesses[side]) : ROWS
    const every = Math.max(1, Math.floor(list.length / 24))
    return list.filter((_, i) => i % every === 0).map((balls) => ({ balls }))
  },
  view: (state, side) => ({
    codes: state.codes.map((code, i) => (i === side || state.winners ? code : null)),
    hidden: state.codes.map((code) => !!code),
    guesses: state.guesses,
  }),
  result: (state) => (state.winners ? { winners: state.winners } : null),
  // A robot has only its own guesses to go by. The strong one uses all of them, the weaker ones the last few.
  bot(state, side, level, ctx) {
    if (!state.codes[side]) return { balls: pick(ctx, ROWS) }
    const mine = state.guesses[side]
    const list = left(mine.slice(-{ low: 1, mid: 2, high: ROUNDS }[level])).filter((row) => !mine.some((g) => same(g.balls, row)))
    return list.length ? { balls: pick(ctx, list) } : null
  },
  timeout(state, side, ctx) {
    const next = put(state, side, pick(ctx, ROWS.filter((row) => !state.guesses[side].some((g) => same(g.balls, row)))))
    next.late = side
    return next
  },
  say(state, side) {
    const waited = toMove(state)
    if (state.late !== null) return { text: 'Time ran out for {who}: balls were picked for them.', vars: { who: `{p${state.late}}` } }
    if (state.codes.includes(null)) {
      if (side === null) return { text: 'They are hiding their balls.' }
      return state.codes[side] ? null : { text: 'Hide four balls for {who} to find.', vars: { who: `{p${1 - side}}` } }
    }
    const found = [0, 1].find((s) => state.guesses[s].at(-1)?.right === 4)
    if (found !== undefined) return waited[0] === side ? { text: '{who} found your balls. One last guess!', vars: { who: `{p${found}}` } } : { text: '{who} has one last guess.', vars: { who: `{p${waited[0]}}` } }
    return Math.min(state.guesses[0].length, state.guesses[1].length) === ROUNDS - 1 ? { text: 'This is the last round.' } : null
  },
  leave(state, side) {
    state.winners = [1 - side]
    return state
  },
})
