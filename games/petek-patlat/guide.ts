import { defineSoloGuide } from '@kampuse/games-kit/guide'
import { SIZE, type Board, type Piece, type Square, type State } from './engine'
import { SHAPES } from './shapes'

/** The board from its lowest rows as they look: a number is a colour, B a bomb, h a square with honey, a dot an empty one. */
function board(...rows: string[]): Board {
  const text = rows.join('').padStart(SIZE * SIZE, '.')
  return [...text].map((c): Square | null => (c === '.' ? null : c === 'B' ? { colour: 1, special: 'bomb' } : c === 'h' ? { colour: 2, honey: true } : { colour: Number(c) }))
}
const piece = (id: string, colour: number): Piece => ({ shape: SHAPES.find((s) => s.id === id)!, colour })
const round = (on: Board, tray: Piece[], more: Partial<State> = {}): State => ({
  board: on, tray, trays: 2, score: 0, combo: 0, dry: 0, level: 1, goal: 0, jar: 0, fever: 0, rest: 0, best: { move: 0, combo: 0, chain: 0 }, over: false, ...more,
})
/** A piece of the tray, carried until its middle is over this square. */
const carry = (slot: number, row: number, col: number) => ({ drag: `[data-slot="${slot}"]`, to: `.comb .k-cell:nth-child(${row * SIZE + col + 1})` })

export default defineSoloGuide<State>([
  { state: round(board('21......', '110....3'), [piece('###', 3), piece('#', 4), piece('##/##', 2)]), play: [carry(0, 7, 4), carry(1, 7, 6)] },
  { state: round(board('...2....', '1302...1', '24...310'), [piece('###', 1), piece('###', 0), piece('#/#', 3)], { combo: 1, goal: 1 }), play: [carry(0, 7, 3), carry(1, 6, 5)] },
  { state: round(board('3.00.21.', '14032..1'), [piece('#/#', 4), piece('###', 0), piece('##', 1)], { goal: 2 }), play: [carry(1, 5, 3)] },
  {
    state: round(board('.....1..', '.....3..', '.....0..', '.....2..', '.....4.1', '12034.01', '.240.3..', '31B2.0.4'), [piece('#', 1), piece('###', 2), piece('##', 3)], { goal: 1 }),
    play: [carry(0, 5, 5), carry(1, 7, 5)],
  },
  { state: round(board('.31.....', '2204.13.', '130...24'), [piece('#/#', 2), piece('##', 4), piece('###', 3)], { jar: 97, goal: 2 }), play: [carry(2, 7, 4), { wait: 700 }] },
  { state: round(board('..1.....', '03.2..41', '4h13...0'), [piece('##', 3), piece('###', 4), piece('#', 0)], { level: 2, goal: 2 }), play: [carry(1, 7, 5), { wait: 700 }] },
])
