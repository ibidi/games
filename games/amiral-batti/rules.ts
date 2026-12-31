// Battleships on seas of seven by seven. Both place their fleets at once, no two ships touching, and a hit fires again.
import { defineRules, refuse } from '@kampuse/games-kit/rules'

export const SIZE = 7
const SQUARES = SIZE * SIZE
const FLEET = [4, 3, 3, 2, 2]

export type State = {
  /** Each side's ships: the squares of each. */
  ships: [number[][], number[][]]
  /** The squares each side has fired at, in the other's sea. */
  shots: [number[], number[]]
  /** Who is still placing their ships; until they have, the ships lie as Kampüse laid them. */
  placing: number[]
  next: 0 | 1
  last: { side: 0 | 1; at: number; what: 'miss' | 'hit' | 'sunk' } | null
  late: 0 | 1 | null
  winners: number[] | null
}
/** A shot; or, while placing, the whole fleet: the squares of each ship, largest first. */
export type Move = { at: number } | { ships: number[][] }
/** What is known of a square: fired at with nothing there, water round a ship that sank, a hit, a ship that sank, or nothing yet. */
export type Mark = 'miss' | 'clear' | 'hit' | 'sunk' | null
/** A sea as somebody sees it: the ships they may see (their own, those that sank, all once it is over), and the sizes still afloat. */
export type Sea = { marks: Mark[]; ships: { squares: number[]; sunk: boolean }[]; afloat: number[] }
export type View = { seas: Sea[]; placing: number[]; last: State['last'] }

const around = (i: number) =>
  [-1, 0, 1].flatMap((dr) => [-1, 0, 1].flatMap((dc) => {
    const [r, c] = [Math.floor(i / SIZE) + dr, (i % SIZE) + dc]
    return (dr || dc) && r >= 0 && r < SIZE && c >= 0 && c < SIZE ? [r * SIZE + c] : []
  }))
const AROUND = Array.from({ length: SQUARES }, (_, i) => around(i))

/** Every way a ship of this size can lie. */
const LAID = new Map([2, 3, 4].map((size) => [
  size,
  Array.from({ length: SQUARES }, (_, i) => i).flatMap((i) => [
    ...((i % SIZE) + size <= SIZE ? [Array.from({ length: size }, (_, k) => i + k)] : []),
    ...(Math.floor(i / SIZE) + size <= SIZE ? [Array.from({ length: size }, (_, k) => i + k * SIZE)] : []),
  ]),
]))

/** A fleet laid out by chance. */
export function fleet(random: () => number): number[][] {
  for (;;) {
    const ships: number[][] = []
    const taken = new Set<number>()
    for (const size of FLEET) {
      const free = LAID.get(size)!.filter((squares) => squares.every((i) => !taken.has(i)))
      if (!free.length) break
      const ship = free[Math.floor(random() * free.length)]
      ships.push(ship)
      for (const i of ship) for (const j of [i, ...AROUND[i]]) taken.add(j)
    }
    // No room for the last one: laid out again.
    if (ships.length === FLEET.length) return ships
  }
}

/** Which ships lie on another or touch one. */
export const touching = (ships: number[][]): boolean[] =>
  ships.map((ship, n) => ships.some((o, m) => m !== n && ship.some((i) => o.includes(i) || AROUND[i].some((j) => o.includes(j)))))

/** A fleet as a player sent it, if every ship is whole, straight and inside the sea. */
function sent(ships: unknown): number[][] | null {
  if (!Array.isArray(ships) || ships.length !== FLEET.length) return null
  const lies = FLEET.flatMap((size, n) => LAID.get(size)!.filter((squares) => String(squares) === String(ships[n])).map((squares) => [...squares]))
  return lies.length === FLEET.length ? lies : null
}

const other = (side: number): 0 | 1 => (side === 0 ? 1 : 0)
const isSunk = (ship: number[], shots: number[]) => ship.every((i) => shots.includes(i))

/** What the shots have told of a side's sea. */
function marks(state: State, owner: number): Mark[] {
  const shots = state.shots[other(owner)]
  const out = Array<Mark>(SQUARES).fill(null)
  for (const i of shots) out[i] = 'miss'
  for (const ship of state.ships[owner]) {
    const sunk = isSunk(ship, shots)
    for (const i of ship) {
      if (shots.includes(i)) out[i] = sunk ? 'sunk' : 'hit'
      if (sunk) for (const j of AROUND[i]) out[j] ??= 'clear'
    }
  }
  return out
}
const unknown = (state: State, side: number) => marks(state, other(side)).flatMap((m, i) => (m === null ? [i] : []))

function ready(state: State, side: number): State {
  state.placing = state.placing.filter((s) => s !== side)
  return state
}

function fire(state: State, side: 0 | 1, at: number): State {
  const sea = other(side)
  state.shots[side].push(at)
  state.late = null
  const ship = state.ships[sea].find((s) => s.includes(at))
  state.last = { side, at, what: !ship ? 'miss' : isSunk(ship, state.shots[side]) ? 'sunk' : 'hit' }
  if (!ship) state.next = sea
  else if (state.ships[sea].every((s) => isSunk(s, state.shots[side]))) state.winners = [side]
  return state
}

export default defineRules<State, Move, View>({
  setup: (ctx) => ({ ships: [fleet(ctx.random), fleet(ctx.random)], shots: [[], []], placing: [0, 1], next: ctx.random() < 0.5 ? 0 : 1, last: null, late: null, winners: null }),
  turn: (state) => (state.winners ? [] : state.placing.length ? state.placing : [state.next]),
  move(state, side, move) {
    if (state.placing.includes(side)) {
      const ships = sent((move as { ships?: unknown } | null)?.ships)
      if (!ships) return refuse('Place all five ships in your sea.')
      if (touching(ships).includes(true)) return refuse('Ships may not touch each other.')
      state.ships[side] = ships
      return ready(state, side)
    }
    const at = (move as { at?: unknown } | null)?.at
    if (typeof at !== 'number' || !Number.isInteger(at) || at < 0 || at >= SQUARES) return refuse('Pick a square of their sea.')
    if (marks(state, other(side))[at] !== null) return refuse('You know what is there already.')
    return fire(state, side as 0 | 1, at)
  },
  // While placing: the fleet as it lies, or its mirror image.
  moves: (state, side) =>
    state.placing.includes(side)
      ? [{ ships: state.ships[side] }, { ships: state.ships[side].map((ship) => ship.map((i) => i + SIZE - 1 - 2 * (i % SIZE)).sort((a, b) => a - b)) }]
      : unknown(state, side).map((at) => ({ at })),
  view: (state, side) => ({
    seas: [0, 1].map((owner) => {
      const shots = state.shots[other(owner)]
      const ships = state.ships[owner].map((squares) => ({ squares, sunk: isSunk(squares, shots) }))
      return { marks: marks(state, owner), ships: ships.filter((s) => s.sunk || owner === side || state.winners), afloat: ships.filter((s) => !s.sunk).map((s) => s.squares.length) }
    }),
    placing: state.placing,
    last: state.last,
  }),
  result: (state) => (state.winners ? { winners: state.winners } : null),
  // Ships each has sunk.
  scores: (state) => [0, 1].map((side) => state.ships[other(side)].filter((s) => isSunk(s, state.shots[side])).length),
  // A robot looks at what its own shots told. The strong one counts every way the ships still afloat could lie; the middle one does so
  // only round a hit; the weak one fires anywhere.
  bot(state, side, level, ctx) {
    if (state.placing.includes(side)) return { ships: state.ships[side] }
    const known = marks(state, other(side))
    const hits = known.flatMap((m, i) => (m === 'hit' ? [i] : []))
    const free = unknown(state, side)
    if (level === 'low' || (level === 'mid' && !hits.length)) return { at: free[Math.floor(ctx.random() * free.length)] }
    const worth = Array<number>(SQUARES).fill(0)
    for (const ship of state.ships[other(side)]) {
      // Only its size is used here, and which sizes are afloat both players are shown.
      if (isSunk(ship, state.shots[side])) continue
      for (const squares of LAID.get(ship.length)!) {
        if (!squares.every((i) => known[i] === null || known[i] === 'hit')) continue
        const through = squares.filter((i) => known[i] === 'hit').length
        if (hits.length && !through) continue
        for (const i of squares) if (known[i] === null) worth[i] += 12 ** through
      }
    }
    const most = Math.max(...free.map((i) => worth[i]))
    const best = free.filter((i) => worth[i] === most)
    return { at: best[Math.floor(ctx.random() * best.length)] }
  },
  timeout(state, side, ctx) {
    if (state.placing.includes(side)) return ready(state, side)
    const list = unknown(state, side)
    const next = fire(state, side as 0 | 1, list[Math.floor(ctx.random() * list.length)])
    next.late = side as 0 | 1
    return next
  },
  say(state, side) {
    const { last } = state
    if (state.winners) return null
    if (state.placing.length) return side === null ? 'The ships are being placed.' : state.placing.includes(side) ? 'Drag a ship to move it, tap it to turn it.' : null
    if (state.late !== null) return { text: 'Time ran out for {who}: a shot was fired for them.', vars: { who: `{p${state.late}}` } }
    if (!last || last.what === 'miss' || side === null) return null
    if (last.side === side) return last.what === 'sunk' ? 'Sunk! Fire again.' : 'Hit! Fire again.'
    return { text: last.what === 'sunk' ? '{who} sank your ship.' : '{who} hit your ship.', vars: { who: `{p${last.side}}` } }
  },
  leave(state, side) {
    state.winners = [other(side)]
    return state
  },
})
