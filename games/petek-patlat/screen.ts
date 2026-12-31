// The comb, the three pieces under it, and what the round asks for above it. A solo game: the round is played here, and Kampüse is told
// the score. Nothing here runs between two moves, so a round that is left alone costs the phone nothing.
import { connect } from '@kampuse/games-kit'
import { SIZE, begin, colOf, fits, goalOf, place, rowOf, settle, type Piece, type Special, type Square, type State } from './engine'

const kampuse = await connect()
const { t } = kampuse
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
/** Between one wave and the next, and how long what is said stays. */
const WAVE = 130
const SAID = 850

const div = (name: string, ...kids: (Node | string)[]) => {
  const el = document.createElement('div')
  el.className = name
  el.append(...kids)
  return el
}

const SVG = 'http://www.w3.org/2000/svg'
const PICTURES: Record<Special | 'honey', string> = {
  bomb: 'M10.5 8.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM14 9l2-3q1.500-2 4.500-1.500',
  row: 'M2 12 8 5.500V9.500h8V5.500L22 12l-6 6.500v-4H8v4Z',
  column: 'M12 2 5.500 8H9.500v8H5.500L12 22l6.500-6h-4V8h4Z',
  queen: 'M3 19V7.500l5 4L12 4.500l4 7 5-4V19Z',
  honey: 'M12 2.500c3.500 4.500 6 7.800 6 11.500a6 6 0 0 1-12 0c0-3.700 2.500-7 6-11.500Z',
}
const picture = (name: Special | 'honey') => {
  const svg = document.createElementNS(SVG, 'svg')
  const path = document.createElementNS(SVG, 'path')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('class', `picture ${name}`)
  path.setAttribute('d', PICTURES[name])
  svg.append(path)
  return svg
}

const block = (square: Square) => {
  const el = div('block')
  el.dataset.colour = String(square.colour)
  if (square.special) el.append(picture(square.special))
  else if (square.honey) el.append(picture('honey'))
  return el
}

// ---------- the board ----------

const area = (row: number, col: number, rows = 1, cols = 1) => `${row + 1} / ${col + 1} / span ${rows} / span ${cols}`
const cells = Array.from({ length: SIZE * SIZE }, (_, at) => {
  const cell = div('k-cell')
  cell.style.gridArea = area(rowOf(at), colOf(at))
  return cell
})
const gain = div('gain k-chip k-chip-honey k-num')
gain.hidden = true
const comb = div('k-board comb', ...cells, gain)
comb.setAttribute('aria-label', t('Board'))
const blocks = new Map<number, HTMLElement>()

const goalChip = div('k-chip k-num')
const jarFill = div('jar-fill')
const jarSays = div('jar-says')
const jar = div('jar', jarFill, jarSays)
const swarmChip = div('k-chip k-num')
const comboChip = div('k-chip k-chip-honey k-num')
const slots = [0, 1, 2].map((n) => {
  const slot = div('slot')
  slot.dataset.slot = String(n)
  return slot
})
const said = div('said')
const tray = div('tray', ...slots)
const page = div('page', div('top', goalChip, jar, swarmChip, comboChip), div('middle', comb, said), tray)
document.getElementById('app')!.append(page)

let state: State = begin(Math.random)
/** The pieces as they are drawn, by slot. */
let pieces: (HTMLElement | null)[] = [null, null, null]

const pieceOf = ({ shape, colour, honey }: Piece) => {
  const el = div('piece')
  el.style.setProperty('--rows', String(shape.rows))
  el.style.setProperty('--cols', String(shape.cols))
  shape.squares.forEach(([row, col], i) => {
    const square = block({ colour, honey: i === honey })
    square.style.gridArea = area(row, col)
    el.append(square)
  })
  return el
}

function drawTray(fresh: boolean) {
  state.tray.forEach((piece, n) => {
    if (fresh || !piece) {
      pieces[n]?.remove()
      pieces[n] = piece ? pieceOf(piece) : null
      if (pieces[n]) slots[n].append(pieces[n])
      pieces[n]?.classList.add('k-pop')
    }
    slots[n].classList.toggle('stuck', !!piece && !fits(state.board, piece.shape))
  })
}

function drawTop() {
  const { what, need } = goalOf(state.level)
  goalChip.textContent = `${t('Level {n}', { n: state.level })} · ${t(what === 'lines' ? '{n}/{need} lines' : '{n}/{need} nectar', { n: state.goal, need })}`
  jar.classList.toggle('burning', state.fever > 0)
  jarFill.style.width = `${state.fever ? state.fever * 25 : state.jar}%`
  jarSays.textContent = state.fever ? `×2 · ${state.fever}` : ''
  jar.setAttribute('aria-label', state.fever ? t('Hive Fever') : t('Honey jar'))
  comb.classList.toggle('burning', state.fever > 0)
  swarmChip.textContent = state.rest ? `🐝 ${state.rest}` : '🐝'
  swarmChip.classList.toggle('k-chip-honey', !state.rest)
  swarmChip.classList.toggle('resting', state.rest > 0)
  comboChip.textContent = t('Combo ×{n}', { n: state.combo })
  comboChip.hidden = !state.combo
}

// ---------- what a move does ----------

let timers: number[] = []
const later = (ms: number, what: () => void) => timers.push(window.setTimeout(what, ms))
/** Something that shows for a moment and is gone. */
const flash = (el: HTMLElement, to: HTMLElement, wait: number, ms: number) => {
  el.style.setProperty('--wait', `${wait}ms`)
  to.append(el)
  setTimeout(() => el.remove(), wait + ms)
}

const RANKS = [t('Clean!'), t('Double!'), t('Triple!'), t('Superb!'), t('On fire!'), t('Unreal!')]
/** What is said over the board, one after the other. */
function say(lines: [string, string?][], wait: number) {
  lines.forEach(([title, more], i) =>
    later(wait + i * SAID, () => {
      const words = div('words k-card', div('k-title', title))
      if (more) words.append(div('more k-num', more))
      said.replaceChildren(words)
      if (i === lines.length - 1) later(SAID, () => said.replaceChildren())
    }),
  )
}

function put(slot: number, row: number, col: number) {
  const piece = state.tray[slot]
  const move = place(state, slot, row, col, Math.random)
  if (!piece || !move) return false
  timers.forEach(clearTimeout)
  timers = []
  said.replaceChildren()
  state = move.state
  kampuse.score(state.score)
  kampuse.sound('place')
  move.placed.forEach((at, i) => {
    const el = block({ colour: piece.colour, honey: i === piece.honey })
    el.classList.add('set')
    cells[at].append(el)
    blocks.set(at, el)
  })

  const middle = [row + piece.shape.rows / 2 - 0.5, col + piece.shape.cols / 2 - 0.5]
  move.waves.forEach((wave, i) => {
    const wait = 60 + i * WAVE
    for (const at of wave.gone) {
      const el = blocks.get(at)
      blocks.delete(at)
      const own = i ? 0 : Math.round(Math.hypot(rowOf(at) - middle[0], colOf(at) - middle[1]) * 16)
      el?.classList.add('gone')
      el?.style.setProperty('--wait', `${wait + own}ms`)
      setTimeout(() => el?.remove(), wait + own + 300)
    }
    for (const { at, special } of wave.fired) {
      const what = div(special === 'bomb' ? 'blast' : special === 'queen' ? 'blast wide' : 'ray')
      const near = [Math.max(0, rowOf(at) - 1), Math.max(0, colOf(at) - 1)]
      what.style.gridArea =
        special === 'row' ? area(rowOf(at), 0, 1, SIZE) : special === 'column' ? area(0, colOf(at), SIZE)
        : special === 'queen' ? area(0, 0, SIZE, SIZE)
        : area(near[0], near[1], Math.min(SIZE - 1, rowOf(at) + 1) - near[0] + 1, Math.min(SIZE - 1, colOf(at) + 1) - near[1] + 1)
      flash(what, comb, wait + WAVE, 320)
    }
    later(wait, () => kampuse.sound(i ? 'pop' : 'good'))
  })
  const end = 60 + move.waves.length * WAVE
  for (const at of move.born) {
    const el = block(state.board[at]!)
    el.classList.add('born')
    el.style.setProperty('--wait', `${end + 60}ms`)
    cells[at].append(el)
    blocks.set(at, el)
  }

  if (move.waves.length) {
    kampuse.buzz()
    const rank = RANKS[Math.min(RANKS.length, Math.max(move.n, move.waves.length, state.combo, 1)) - 1]
    const more = [`+${move.points}`, move.waves.length > 1 ? t('Chain ×{n}', { n: move.waves.length }) : ''].filter(Boolean).join(' · ')
    const lines: [string, string?][] = []
    // A line on its own says only what it gave, where it was: the board stays in sight.
    if (move.empty || move.swarm.length || move.n > 1 || move.waves.length > 1) lines.push([move.empty ? t('Spotless hive!') : move.swarm.length ? t('Swarm!') : rank, more])
    else {
      const plus = div('plus k-chip k-chip-honey k-num', more)
      plus.style.gridArea = area(move.rows[0] ?? row, 0, 1, SIZE)
      flash(plus, comb, 60, 800)
    }
    if (move.feverCame) lines.push([t('Hive Fever'), t('Double points for {n} moves', { n: state.fever })])
    if (move.levelDone) lines.push([t('Level {n}', { n: state.level }), t(goalOf(state.level).what === 'lines' ? 'Now: {n} lines' : 'Now: {n} nectar', { n: goalOf(state.level).need })])
    say(lines, 60)
  }
  if (!calm && move.waves.length > 1) {
    comb.classList.remove('k-shake')
    void comb.offsetWidth
    comb.classList.add('k-shake')
  }
  drawTray(move.dealt)
  drawTop()
  if (state.over) finish(end + 700)
  return true
}

// ---------- a piece in the hand ----------

type Held = { slot: number; piece: Piece; el: HTMLElement; id: number; touch: boolean; step: number; left: number; top: number; to: { row: number; col: number } | null }
let held: Held | null = null

function aim(to: Held['to']) {
  if (!held || (held.to?.row === to?.row && held.to?.col === to?.col)) return
  held.to = to
  for (const cell of cells) {
    cell.classList.remove('ghost', 'going')
    delete cell.dataset.colour
  }
  gain.hidden = true
  const move = to && settle(state, held.piece, to.row, to.col)
  if (!move) return
  for (const at of move.placed) {
    cells[at].classList.add('ghost')
    cells[at].dataset.colour = String(held.piece.colour)
  }
  if (!move.waves.length) return
  for (const wave of move.waves) for (const at of wave.gone) cells[at].classList.add('going')
  const more = move.waves.length > 1 ? t('Chain ×{n}', { n: move.waves.length }) : move.combo > 1 ? t('Combo ×{n}', { n: move.combo }) : ''
  gain.textContent = [`+${move.points * (state.fever ? 2 : 1)}`, more].filter(Boolean).join(' · ')
  // On the line it is for, and over the piece only where there is no other place.
  gain.style.gridArea = area(move.rows[0] ?? Math.max(0, rowOf(move.placed[0]) - 1), 0, 1, SIZE)
  gain.hidden = false
}

function carry(x: number, y: number) {
  if (!held) return
  const { piece: { shape }, step, touch, el } = held
  // Under a finger nothing is seen: the piece hangs above it.
  const left = x - (shape.cols * step) / 2
  const top = y - (touch ? shape.rows * step + 34 : (shape.rows * step) / 2)
  el.style.translate = `${left}px ${top}px`
  const [row, col] = [(top - held.top) / step, (left - held.left) / step]
  const near = [-1, 0, 1]
    .flatMap((r) => [-1, 0, 1].map((c) => ({ row: Math.round(row) + r, col: Math.round(col) + c })))
    .map((to) => ({ ...to, off: Math.hypot(to.row - row, to.col - col) }))
    .filter((to) => to.off <= 0.75 && settle(state, held!.piece, to.row, to.col))
    .sort((a, b) => a.off - b.off)[0]
  aim(near ?? null)
}

function letGo(done: boolean) {
  if (!held) return
  const { slot, el, to } = held
  aim(null)
  held = null
  if (done && to) {
    el.remove()
    pieces[slot] = null
    if (put(slot, to.row, to.col)) return
  }
  // Back to its place, from where it was.
  const from = el.getBoundingClientRect()
  el.classList.remove('held')
  el.style.translate = ''
  el.style.removeProperty('--s')
  slots[slot].append(el)
  pieces[slot] = el
  const at = el.getBoundingClientRect()
  if (!calm) el.animate([{ transform: `translate(${from.left - at.left}px, ${from.top - at.top}px) scale(${from.width / at.width})`, transformOrigin: '0 0' }, { transform: 'none', transformOrigin: '0 0' }], { duration: 170, easing: 'ease-out' })
}

slots.forEach((slot, n) => {
  slot.onpointerdown = (e) => {
    const piece = state.tray[n]
    const el = pieces[n]
    if (held || !piece || !el || state.over || kampuse.watching) return
    hint?.remove()
    hint = null
    const first = cells[0].getBoundingClientRect()
    const step = cells[1].getBoundingClientRect().left - first.left
    held = { slot: n, piece, el, id: e.pointerId, touch: e.pointerType !== 'mouse', step, left: first.left, top: first.top, to: null }
    slot.setPointerCapture(e.pointerId)
    el.classList.remove('k-pop')
    el.classList.add('held')
    el.style.setProperty('--s', `${first.width}px`)
    page.append(el)
    carry(e.clientX, e.clientY)
    kampuse.sound('take')
  }
  slot.onpointermove = (e) => {
    if (held?.id === e.pointerId) carry(e.clientX, e.clientY)
  }
  slot.onpointerup = (e) => {
    if (held?.id === e.pointerId) letGo(true)
  }
  slot.onpointercancel = (e) => {
    if (held?.id === e.pointerId) letGo(false)
  }
})
addEventListener('resize', () => letGo(false))

// ---------- a round's beginning and end ----------

/** Before the first move, a hand shows it once and again: a piece, from the tray to the board. */
let hint: HTMLElement | null = null
function show() {
  const n = state.tray.findIndex((piece) => piece)
  const el = pieces[n]
  const piece = state.tray[n]
  if (kampuse.watching || !el || !piece) return
  const [from, to] = [slots[n].getBoundingClientRect(), comb.getBoundingClientRect()]
  hint = div('hint', pieceOf(piece), div('hand', '👆'))
  hint.style.left = `${from.left + from.width / 2}px`
  hint.style.top = `${from.top + from.height / 2}px`
  hint.style.setProperty('--dx', `${to.left + to.width / 2 - from.left - from.width / 2}px`)
  hint.style.setProperty('--dy', `${to.top + to.height / 2 - from.top - from.height / 2}px`)
  page.append(hint)
}

function finish(wait: number) {
  kampuse.score(state.score, true)
  later(wait, () => {
    kampuse.sound('bad')
    const again = document.createElement('button')
    again.className = 'k-btn k-btn-honey'
    again.textContent = t('Play again')
    again.onclick = () => {
      end.remove()
      start(begin(Math.random))
    }
    const fact = (name: string, value: string) => div('fact', div('fact-name', name), div('k-num', value))
    const end = div(
      'end',
      div(
        'k-card k-pop',
        div('k-title', t('No moves left')),
        div('total k-num', String(state.score)),
        fact(t('Best move'), `+${state.best.move}`),
        fact(t('Longest combo'), `×${state.best.combo}`),
        fact(t('Level'), String(state.level)),
        again,
      ),
    )
    page.append(end)
  })
}

/** A round from here on, whatever was on the board before. */
function start(from: State) {
  timers.forEach(clearTimeout)
  timers = []
  said.replaceChildren()
  for (const el of blocks.values()) el.remove()
  blocks.clear()
  state = from
  state.board.forEach((square, at) => {
    if (!square) return
    const el = block(square)
    cells[at].append(el)
    blocks.set(at, el)
  })
  kampuse.score(state.score)
  drawTray(true)
  drawTop()
}

start(begin(Math.random))
show()
// "How to play" (guide.ts): each of its steps is a round that has come this far.
kampuse.on('guide', (from) => {
  hint?.remove()
  hint = null
  letGo(false)
  start(from as State)
})
