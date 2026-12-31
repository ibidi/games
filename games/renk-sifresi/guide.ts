import { defineGuide } from '@kampuse/games-kit/guide'
import rules, { compare, type Balls, type State } from './rules'

const THEIRS: Balls = [0, 3, 1, 4]
const MINE: Balls = [2, 2, 5, 0]
const game = (mine: Balls[], theirs: Balls[]): State => ({
  codes: [MINE, THEIRS],
  guesses: [mine.map((balls) => ({ balls, ...compare(THEIRS, balls) })), theirs.map((balls) => ({ balls, ...compare(MINE, balls) }))],
  late: null, winners: null,
})

export default defineGuide(rules, [
  { state: { codes: [null, THEIRS], guesses: [[], []], late: null, winners: null }, play: [...MINE.map((c) => ({ tap: `[data-key="${c}"]` })), { tap: '.go' }] },
  // A red in its place, and nothing else.
  { state: game([], []), play: [{ side: 0, move: { balls: [0, 5, 5, 2] } }, { side: 1, move: { balls: [1, 2, 3, 3] } }, { wait: 1_400 }] },
  // Blue and red are there, each in another place.
  { state: game([[0, 5, 5, 2]], [[1, 2, 3, 3]]), play: [{ side: 0, move: { balls: [3, 0, 5, 5] } }, { wait: 1_800 }] },
  { state: game([[0, 5, 5, 2], [3, 0, 5, 5], [0, 3, 4, 4]], [[1, 2, 3, 3], [2, 4, 1, 1], [2, 2, 4, 4]]), play: [{ side: 0, move: { balls: THEIRS } }, { side: 1, move: { balls: [2, 2, 0, 5] } }, { wait: 900 }] },
])
