// Two boards of ten rows: on the left the balls you hunt with your guesses at them, on the right your own with theirs. Under them, the colours.
import { connect } from '@kampuse/games-kit'
import { COLOURS, ROUNDS, type Guess, type View } from './rules'

const kampuse = await connect<View>()
const { t } = kampuse
const mine = kampuse.me.side
const me = kampuse.watching ? 0 : mine
const NAMES = ['Red', 'Yellow', 'Green', 'Blue', 'Pink', 'White'].map((name) => t(name))

const div = (name: string, ...kids: (Node | string)[]) => {
  const made = document.createElement('div')
  made.className = name
  made.append(...kids)
  return made
}
const button = (name: string, label: Node | string, press: () => void) => {
  const made = document.createElement('button')
  made.className = name
  made.append(label)
  made.onclick = press
  return made
}
/** A ball, or the hollow it goes in. */
const ball = (colour?: number | null) => {
  const made = div(colour == null ? 'hole' : 'ball')
  if (colour != null) made.dataset.c = String(colour)
  return made
}

/** One side's board: the balls they hunt, and how near each guess came. */
function board(hunter: number) {
  const target = 1 - hunter
  const title = mine < 0 ? kampuse.players[target].name : t(target === mine ? 'Yours' : 'Theirs')
  const code = div('code')
  const rows = Array.from({ length: ROUNDS }, () => div('row'))
  return { hunter, target, code, rows, el: div('k-card pad', div('pad-title', title), code, div('rows', ...rows)) }
}
const boards = [board(me), board(1 - me)]
const page = div('page', div('pads', ...boards.map((b) => b.el)))
document.getElementById('app')!.append(page)

/** What is being picked: a hollow is null. */
let entry: (number | null)[] = [null, null, null, null]
let hiding = false
const slots = entry.map((_, i) => {
  const slot = button('slot', '', () => {
    if (entry[i] === null) return
    entry[i] = null
    kampuse.sound('tap')
    write()
  })
  slot.dataset.slot = String(i)
  return slot
})
const keys = Array.from({ length: COLOURS }, (_, colour) => {
  const key = button('key', ball(colour), () => {
    const at = entry.indexOf(null)
    if (at < 0) return
    entry[at] = colour
    kampuse.sound('tap')
    write()
  })
  key.dataset.key = String(colour)
  key.setAttribute('aria-label', NAMES[colour])
  return key
})
/** While hiding: any four. While guessing: takes the last one out. */
const side = button('k-btn side', '', () => {
  if (hiding) entry = entry.map(() => Math.floor(Math.random() * COLOURS))
  else {
    const last = Math.max(...entry.map((c, i) => (c === null ? -1 : i)))
    entry = entry.map((c, i) => (i === last ? null : c))
  }
  kampuse.sound(hiding ? 'dice' : 'tap')
  write()
})
const go = button('k-btn go', '', () => {
  if (kampuse.myTurn && !entry.includes(null)) kampuse.move({ balls: entry })
})
const tray = div('slots', ...slots)
if (!kampuse.watching) page.append(div('entry', tray, side, go), div('keys', ...keys))

function write() {
  const next = entry.indexOf(null)
  slots.forEach((slot, i) => {
    slot.replaceChildren(ball(entry[i]))
    slot.classList.toggle('now', i === next)
    slot.setAttribute('aria-label', entry[i] === null ? '' : NAMES[entry[i]])
  })
  side.textContent = hiding ? '🎲' : '⌫'
  side.setAttribute('aria-label', t(hiding ? 'Any four' : 'Delete'))
  go.textContent = t(hiding ? 'Hide' : 'Guess')
  go.classList.toggle('k-btn-honey', next < 0 && kampuse.myTurn)
}

/** A row of the board: a guess with its dots, or hollows. */
function fill(row: HTMLElement, g: Guess | undefined) {
  const dots = div('dots', ...[0, 1, 2, 3].map((i) => div(!g ? '' : i < g.right ? 'right' : i < g.right + g.near ? 'near' : '')))
  if (g) {
    dots.setAttribute('role', 'img')
    dots.setAttribute('aria-label', t('{right} in place, {near} elsewhere', { right: g.right, near: g.near }))
  }
  row.replaceChildren(...[0, 1, 2, 3].map((i) => ball(g?.balls[i])), dots)
  row.classList.toggle('found', g?.right === 4)
}

/** How many guesses of each side are on the screen; null before the first view. */
let drawn: number[] | null = null
kampuse.on('view', ({ view, over }) => {
  const was = hiding
  hiding = mine >= 0 && !view.hidden[mine]
  if (was && !hiding) entry = [null, null, null, null]
  page.classList.toggle('over', !!over)
  // Where there is little height, only the rows that are needed so far: the balls stay big enough to see.
  const need = Math.min(ROUNDS, Math.max(5, view.guesses[0].length + 1, view.guesses[1].length + 1))
  page.style.setProperty('--need', String(need))
  for (const { hunter, target, code, rows, el } of boards) {
    // Yours while you hide them, theirs while you hunt.
    el.classList.toggle('now', (hiding ? target : hunter) === me)
    const balls = view.codes[target]
    code.classList.toggle('empty', !view.hidden[target])
    code.replaceChildren(...[0, 1, 2, 3].map((i) => (balls ? ball(balls[i]) : div('cover', view.hidden[target] ? '?' : ''))))
    const guesses = view.guesses[hunter]
    const before = drawn?.[hunter] ?? guesses.length
    const hunts = !over && view.hidden.every(Boolean) && guesses.at(-1)?.right !== 4
    rows.forEach((row, i) => {
      fill(row, guesses[i])
      row.classList.toggle('later', i >= need)
      row.classList.toggle('now', hunts && i === guesses.length)
      row.classList.toggle('k-pop', i >= before && i < guesses.length)
    })
    if (guesses.length > before) {
      kampuse.sound(guesses.at(-1)!.right === 4 ? 'good' : 'place')
      if (hunter === mine) entry = [null, null, null, null]
    }
  }
  drawn = [view.guesses[0].length, view.guesses[1].length]
  write()
})
kampuse.on('refused', () => {
  tray.classList.remove('k-shake')
  void tray.offsetWidth
  tray.classList.add('k-shake')
})
