// Petek Patlat's screen: the board and its tray, and nothing else. Kampüse draws the title, the score, the best and
// "How to play" around it. The screen plays the round itself (a solo game has no rules.ts) and reports the score.
import { connect } from '@kampuse/games-kit'
import { canPlace, canPlaceAnywhere, findSingleGapCells, getClearPreview, goalOf, newGame, placePiece, seeded, type GameState } from './engine'
import * as fx from './fx'
import { block, boardFrame, honeyDrop, piece, round, setTheme, special, themeColors } from './render'
import type { ShapeDef } from './shapes'

const kampuse = await connect()
const watching = kampuse.watching
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
const app = document.getElementById('app')!

// The board's frame: a thin status strip (fever jar, level goal, combo) over a full-frame canvas.
const canvas = document.createElement('canvas')
canvas.className = 'petek-canvas'
const strip = document.createElement('div')
strip.className = 'petek-strip'
const jar = document.createElement('div')
jar.className = 'petek-jar'
const feverBar = document.createElement('i')
jar.append(feverBar)
const goalEl = document.createElement('span')
goalEl.className = 'k-chip k-num'
const comboEl = document.createElement('span')
comboEl.className = 'k-chip k-chip-honey'
strip.append(jar, goalEl, comboEl)

const overEl = document.createElement('div')
overEl.className = 'petek-over'
overEl.hidden = true
const card = document.createElement('div')
card.className = 'k-card petek-card'
const titleEl = document.createElement('h2')
titleEl.className = 'k-title'
const scoreEl = document.createElement('b')
scoreEl.className = 'k-num petek-big'
const statsEl = document.createElement('p')
statsEl.className = 'petek-stats'
const againBtn = document.createElement('button')
againBtn.type = 'button'
againBtn.className = 'k-btn k-btn-honey'
card.append(titleEl, scoreEl, statsEl, againBtn)
overEl.append(card)
app.replaceChildren(canvas, strip, overEl)

const g = canvas.getContext('2d')!

/** Reads the theme's colours for the canvas: they change with the hour on campus (day, dawn, dusk, night). */
function refreshTheme() {
  const cs = getComputedStyle(document.documentElement)
  const v = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback
  setTheme({ ink: v('--ink', '#0e2148'), board: v('--surface-2', '#e4eaf4'), cell: v('--card', '#ffffff'), text: v('--text', '#0e2148'), honey: v('--honey', '#ffc233') })
}

// Kept in memory only: the game stores nothing in the browser.
let rng = seeded((Math.random() * 2 ** 32) >>> 0)
let state: GameState = newGame(rng)
let clock = 0, last = 0, frame = 0, warmth = 0
let reported = false, hinted = false, paused = false, hostPaused = false
let drag: { id: number; slot: number; x: number; y: number; touch: boolean; at: number } | null = null
let back: { slot: number; x: number; y: number; at: number } | null = null
let squash = new Map<number, number>()
let endAt = 0
let W = 0, H = 0, cell = 0, bx = 0, by = 0, trayY = 0

function resize() {
  drag = null
  back = null
  fx.clear()
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  W = window.innerWidth; H = window.innerHeight
  canvas.width = Math.round(W * dpr)
  canvas.height = Math.round(H * dpr)
  g.setTransform(dpr, 0, 0, dpr, 0, 0)
  const top = strip.getBoundingClientRect().bottom + 10
  cell = Math.floor(Math.min(Math.min(W, 520) - 28, Math.max(160, H - top) * 0.7) / 8)
  bx = (W - cell * 8) / 2
  by = top
  trayY = by + cell * 8 + 16
  refreshTheme()
}
const home = (slot: number) => ({ x: bx + (cell * 8 * (slot + 0.5)) / 3, y: trayY + (H - trayY) / 2 })
const small = () => Math.min(cell * 0.54, (H - trayY) / 5.2)

/** Where the dragged piece is drawn, and the board square it would snap to. */
function target() {
  if (!drag) return null
  const shape = state.tray[drag.slot].shape!
  const lift = drag.touch ? Math.min(Math.max(cell * 1.65, 72), cell * 2.2) : 0
  const cx = drag.x
  const cy = Math.max(drag.y - lift, (shape.rows * cell) / 2)
  const c = (cx - (shape.cols * cell) / 2 - bx) / cell
  const r = (cy - (shape.rows * cell) / 2 - by) / cell
  const near: { row: number; col: number; d: number }[] = []
  for (const dr of [-1, 0, 1])
    for (const dc of [-1, 0, 1]) {
      const row = Math.round(r) + dr, col = Math.round(c) + dc
      const d = Math.hypot(row - r, col - c)
      if (((!dr && !dc) || d <= 0.6) && canPlace(state.board, shape, row, col)) near.push({ row, col, d })
    }
  return { shape, cx, cy, spot: near.sort((a, b) => a.d - b.d)[0] ?? null }
}

/** The first move's wordless guide: a ghost of a piece gliding onto the board. */
function hint() {
  const slot = state.tray.findIndex((t) => t.shape && canPlaceAnywhere(state.board, t.shape))
  if (hinted || watching || drag || state.piecesPlaced || slot < 0) return
  const shape: ShapeDef = state.tray[slot].shape!
  const from = home(slot)
  const to = { x: bx + cell * (Math.floor((8 - shape.cols) / 2) + shape.cols / 2), y: by + cell * (Math.floor((8 - shape.rows) / 2) + shape.rows / 2) }
  const k = (clock % 1800) / 1800
  const e = 1 - (1 - k) ** 3
  const x = from.x + (to.x - from.x) * e, y = from.y + (to.y - from.y) * e
  piece(g, shape, x, y, small() + (cell - small()) * e, clock, undefined, 0.45 * Math.sin(Math.PI * k))
  g.save()
  g.strokeStyle = themeColors().text; g.globalAlpha = 0.85; g.lineWidth = 3
  g.beginPath(); g.arc(x, y, 13, 0, Math.PI * 2); g.stroke()
  g.restore()
}

function draw(dt: number) {
  warmth += (Math.min(1, state.combo / 5) - warmth) * Math.min(1, dt * 2.5)
  g.clearRect(0, 0, W, H)
  const tc = themeColors()
  const t = target()
  const carried = drag ? state.tray[drag.slot].drop : undefined
  const preview = t?.spot ? getClearPreview(state, t.shape, t.spot.row, t.spot.col, carried) : null
  const pulse = calm ? 0.5 : 0.5 + 0.5 * Math.sin((clock / 1000) * Math.PI * 3.6)
  const fade = endAt ? Math.min(1, (clock - endAt) / 850) : 0
  g.save()
  const [ox, oy] = fx.offset(clock, dt)
  g.translate(ox, oy)
  boardFrame(g, bx, by, cell, state.combo >= 3 ? 16 + 20 * pulse : 0)
  state.board.forEach((line, r) => line.forEach((color, c) => {
    if (!color) return
    const at = squash.get(r * 8 + c)
    const k = at === undefined ? 1 : Math.min(1, (clock - at) / 130)
    const s = k >= 1 ? 1 : k < 0.5 ? 1.1 - 0.32 * k : 0.94 + 0.12 * (k - 0.5)
    block(g, bx + c * cell, by + r * cell, cell, color, 1, s, k >= 1 ? 1 : 2 - s)
  }))
  for (const i of state.drops) honeyDrop(g, bx + (i % 8) * cell + cell / 2, by + Math.floor(i / 8) * cell + cell / 2, cell * 0.17, clock)
  const marks: { x: number; y: number; row: number; col: number }[] = []
  state.specials.forEach((line, row) => line.forEach((type, col) => {
    if (!type) return
    const x = bx + (col + 0.5) * cell, y = by + (row + 0.5) * cell
    special(g, x, y, cell, type, calm ? 0 : clock)
    marks.push({ x, y, row, col })
  }))
  // Two specials that can reach each other crackle.
  g.strokeStyle = 'rgba(251,191,36,.6)'; g.lineWidth = 1.5
  marks.forEach((a, i) => marks.slice(i + 1).forEach((b) => {
    if (a.row !== b.row && a.col !== b.col && (Math.abs(a.row - b.row) > 1 || Math.abs(a.col - b.col) > 1)) return
    g.beginPath(); g.moveTo(a.x, a.y)
    g.lineTo((a.x + b.x) / 2 + (calm ? 0 : Math.sin(clock / 40) * 4), (a.y + b.y) / 2 + (calm ? 0 : Math.cos(clock / 53) * 4))
    g.lineTo(b.x, b.y); g.stroke()
  }))
  for (const gap of findSingleGapCells(state.board)) {
    const x = bx + gap.col * cell + cell / 2, y = by + gap.row * cell + cell / 2
    const glow = g.createRadialGradient(x, y, 1, x, y, cell * 0.55)
    glow.addColorStop(0, `rgba(253,230,138,${0.3 + 0.45 * pulse})`); glow.addColorStop(1, 'rgba(245,158,11,0)')
    g.fillStyle = glow
    g.fillRect(x - cell / 2, y - cell / 2, cell, cell)
  }
  if (t?.spot) for (const c of t.shape.cells) block(g, bx + (t.spot.col + c.col) * cell, by + (t.spot.row + c.row) * cell, cell, t.shape.color, 0.42)
  if (preview?.previewClearPoints) {
    g.save()
    g.shadowColor = tc.honey; g.shadowBlur = 12
    g.strokeStyle = tc.honey; g.lineWidth = 3
    g.setLineDash([cell * 0.8, cell * 0.25]); g.lineDashOffset = -clock / 18
    g.fillStyle = `rgba(251,191,36,${0.2 + 0.16 * pulse})`
    const lines = [...preview.rows.map((r) => [bx, by + r * cell, cell * 8, cell]), ...preview.cols.map((c) => [bx + c * cell, by, cell, cell * 8])]
    for (const [x, y, lw, lh] of lines) { round(g, x, y, lw, lh, cell * 0.22); g.fill(); g.stroke() }
    g.restore()
    // Everything the move would take: cluster, blast areas, the queen's colour.
    g.fillStyle = `rgba(253,230,138,${0.25 + 0.2 * pulse})`
    for (const c of preview.waves.flatMap((v) => v.clearedCells)) { round(g, bx + c.col * cell + 2, by + c.row * cell + 2, cell - 4, cell - 4, cell * 0.2); g.fill() }
    const x = preview.cols.length ? bx + (preview.cols[0] + 0.5) * cell : bx + cell * 4
    const y = preview.rows.length ? by + (preview.rows[0] + 0.5) * cell : by + cell * 4
    const note = preview.waves.length > 1 ? kampuse.t('Chain x{n}', { n: preview.waves.length }) : preview.nextCombo > 1 ? kampuse.t('Combo x{n}', { n: preview.nextCombo }) : ''
    const gain = `+${(t!.shape.cellCount + preview.previewClearPoints + preview.nectar) * (state.feverMovesLeft ? 2 : 1)}${note ? `  ${note}!` : ''}`
    const lx = Math.min(bx + cell * 6, Math.max(bx + cell * 2, x)), ly = y + 7
    g.font = '900 20px system-ui, sans-serif'; g.textAlign = 'center'; g.lineJoin = 'round'
    g.lineWidth = 5; g.strokeStyle = tc.cell; g.strokeText(gain, lx, ly)
    g.fillStyle = tc.text; g.fillText(gain, lx, ly)
  }
  if (fade) { g.save(); g.globalAlpha = 0.55 * fade; g.fillStyle = tc.ink; g.fillRect(bx, by, cell * 8, cell * 8); g.restore() }
  fx.draw(g, clock, dt, cell, calm)
  g.restore()
  if (state.feverMovesLeft) {
    g.save()
    g.shadowColor = tc.honey; g.shadowBlur = 22 + 10 * pulse
    g.strokeStyle = tc.honey; g.lineWidth = 5
    round(g, bx - 11, by - 11, cell * 8 + 22, cell * 8 + 22, 18); g.stroke()
    g.restore()
  }
  if (!calm && state.combo >= 5 && Math.random() < 0.25) fx.spark(bx + Math.random() * cell * 8, by + cell * 8 + 8, Math.random() < 0.5 ? '#FBBF24' : '#FB923C', false)
  state.tray.forEach(({ shape, drop }, i) => {
    if (!shape || drag?.slot === i || back?.slot === i) return
    const { x, y } = home(i)
    piece(g, shape, x, y, small(), clock, drop, canPlaceAnywhere(state.board, shape) ? 1 : 0.35)
  })
  if (back) {
    const k = Math.min(1, (clock - back.at) / 150)
    const e = 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2
    const to = home(back.slot)
    const { shape, drop } = state.tray[back.slot]
    piece(g, shape!, back.x + (to.x - back.x) * e, back.y + (to.y - back.y) * e, cell + (small() - cell) * k, clock, drop)
    if (k === 1) back = null
  }
  if (t) piece(g, t.shape, t.cx, t.cy, small() + (cell * 0.98 - small()) * Math.min(1, (clock - drag!.at) / 90), clock, carried, 1, true)
  hint()
}

let shownGoal = '', shownCombo = '', shownFever = -1
function hud() {
  const goal = goalOf(state.level)
  const goalText = `${kampuse.t('Level {n}', { n: state.level })} · ${state.goal}/${goal.need} ${kampuse.t(goal.type === 'lines' ? 'lines' : 'nectar')}${state.clusterRest ? ` 🐝 ${state.clusterRest}` : ''}`
  if (goalText !== shownGoal) goalEl.textContent = shownGoal = goalText
  const comboText = state.combo ? kampuse.t('Combo x{n}', { n: state.combo }) : ''
  if (comboText !== shownCombo) { comboEl.textContent = shownCombo = comboText; comboEl.hidden = !comboText }
  const fever = state.feverMovesLeft ? state.feverMovesLeft * 25 : state.feverCharge
  if (fever !== shownFever) { feverBar.style.width = `${shownFever = fever}%` }
}

function loop(now: number) {
  if (paused) return
  const dt = last ? Math.min((now - last) / 1000, 0.05) : 0
  last = now
  clock += dt * 1000
  hud()
  draw(dt)
  frame = requestAnimationFrame(loop)
}

function over() {
  if (reported) return
  reported = true
  endAt = clock
  kampuse.score(state.score, true)
  kampuse.sound('bad')
  titleEl.textContent = kampuse.t('No Moves Left!')
  scoreEl.textContent = String(state.score)
  statsEl.textContent = [
    `${kampuse.t('Best Move')}: +${state.bestMoveDelta}`,
    `${kampuse.t('Max Chain')}: ${state.maxChain}`,
    kampuse.t('Level {n}', { n: state.level }),
    `${kampuse.t('Max Combo')}: ${state.maxCombo}`,
    `${kampuse.t('Lines Cleared')}: ${state.totalLinesCleared}`,
    `${kampuse.t('Placed')}: ${state.piecesPlaced}`,
  ].join('\n')
  againBtn.textContent = kampuse.t('Play Again')
  overEl.hidden = false
}

function restart() {
  rng = seeded((Math.random() * 2 ** 32) >>> 0)
  state = newGame(rng)
  endAt = 0
  reported = false
  squash = new Map()
  back = null
  fx.clear()
  overEl.hidden = true
  kampuse.score(0)
}

function release() {
  const t = target()!
  const slot = drag!.slot
  drag = null
  const out = t.spot ? placePiece(state, slot, t.spot.row, t.spot.col, rng) : null
  if (!out?.valid) {
    back = { slot, x: t.cx, y: t.cy, at: clock }
    kampuse.sound('bad')
    return
  }
  state = out.state
  kampuse.score(state.score)
  kampuse.sound('place')
  squash = new Map(out.placedCells.map((c) => [c.row * 8 + c.col, clock]))
  const mx = bx + (t.spot!.col + t.shape.cols / 2) * cell, my = by + (t.spot!.row + t.shape.rows / 2) * cell
  fx.ring(mx, my, clock, cell * 1.3)
  for (let i = 0; i < (calm ? 0 : 7); i++) fx.spark(mx, my, '#FDE68A', false)
  const n = out.clearedRows.length + out.clearedCols.length
  if (out.waves.length) {
    fx.hush()
    const start = clock + (!calm && (n >= 2 || state.combo >= 2) ? 55 : 0)
    const mid = (c: { row: number; col: number }) => [bx + (c.col + 0.5) * cell, by + (c.row + 0.5) * cell]
    const later = (i: number, play: () => void) => setTimeout(play, i * 85)
    const names = [kampuse.t('Clean!'), kampuse.t('Double!'), kampuse.t('Triple!'), kampuse.t('Superb!'), kampuse.t('On Fire!'), kampuse.t('UNREAL!')]
    out.waves.forEach((wave, i) => {
      const at = start + i * 85
      for (const c of wave.clearedCells) {
        const [x, y] = mid(c)
        fx.die(x - cell / 2, y - cell / 2, c.color, at + (i ? 0 : (Math.hypot(x - mx, y - my) / cell) * 22))
        if (wave.kind === 'fever' || wave.kind === 'waterfall') fx.bolt(bx + cell * 4, by - 8, x, y, at)
      }
      if (i || n >= 2 || state.combo >= 3) { if (!calm) fx.shake(at, 0.5 + i * 0.12) }
      if (i || n >= 2) fx.ring(bx + cell * 4, by + cell * 4, at, cell * (3 + i), 6, 420)
      later(i, () => kampuse.sound(i ? 'pop' : 'good'))
      if (wave.kind === 'fever') { fx.label(kampuse.t('Hive Fever! x2'), bx + cell * 4, by + cell * 1.4, at, 30); later(i, () => kampuse.sound('good')) }
      if (wave.kind === 'waterfall') {
        fx.label(kampuse.t('Honey Cascade!'), bx + cell * 4, by + cell * 5.6, at, 30)
        fx.label(kampuse.t('Level {n}!', { n: state.level }), bx + cell * 4, by + cell * 6.6, at + 200, 28)
        later(i, () => kampuse.sound('good'))
      }
      for (const sp of wave.kind === 'special' ? out.waves[i - 1].specialTriggers : []) {
        const [x, y] = mid(sp)
        if (sp.type === 'beam_h') fx.beam(bx, y - cell / 2, cell * 8, cell, at)
        if (sp.type === 'beam_v') fx.beam(x - cell / 2, by, cell, cell * 8, at)
        if (sp.type === 'queen') for (const c of wave.clearedCells) fx.bolt(x, y, ...(mid(c) as [number, number]), at)
        if (sp.type === 'bomb') fx.ring(x, y, at, cell * 2.4, 8, 300)
        later(i, () => kampuse.sound(sp.type === 'queen' ? 'good' : 'pop'))
      }
      if (wave.nectar) {
        fx.label(kampuse.t('Nectar! +{n}', { n: wave.nectar * 40 }), bx + cell * 4, by + cell * 2.4, at, 28)
        for (let k = 0; k < 18; k++) { const [x, y] = mid(wave.clearedCells[0]); fx.spark(x, y, '#FFF3B0', k < 12) }
        later(i, () => kampuse.sound('pop'))
      }
    })
    const cx = bx + cell * 4, cy = by + cell * 3.6
    const rank = Math.min(6, Math.max(n, out.waves.length, state.combo, 1))
    fx.label(names[rank - 1], cx, cy, start, 36)
    fx.label(`+${out.totalDelta}`, cx, cy + 40, start + 80, 28)
    if (out.clusterSize) { fx.label(kampuse.t('Cluster!'), cx, cy - 44, start, 28); later(0, () => kampuse.sound('pop')) }
    if (out.waves.length > 1) fx.label(kampuse.t('Chain x{n}', { n: out.waves.length }), cx, cy + 74, start + (out.waves.length - 1) * 85, 26)
    if (out.allClear) { fx.label(kampuse.t('Clear Hive! +300'), cx, cy + 108, start + 200, 24); later(0, () => kampuse.sound('good')) }
  }
  if (state.gameOver) over()
}

canvas.addEventListener('pointerdown', (e) => {
  if (watching || paused || drag || state.gameOver) return
  hinted = true
  const slot = Math.min(2, Math.max(0, Math.floor((e.clientX - bx) / ((cell * 8) / 3))))
  if (e.clientY < trayY || !state.tray[slot].shape) return
  back = null
  drag = { id: e.pointerId, slot, x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch', at: clock }
  canvas.setPointerCapture(e.pointerId)
  kampuse.sound('take')
})
canvas.addEventListener('pointermove', (e) => { if (drag?.id === e.pointerId) Object.assign(drag, { x: e.clientX, y: e.clientY }) })
canvas.addEventListener('pointerup', (e) => { if (drag?.id === e.pointerId) { Object.assign(drag, { x: e.clientX, y: e.clientY }); release() } })
canvas.addEventListener('pointercancel', (e) => { if (drag?.id === e.pointerId) drag = null })

function pause() {
  paused = true
  drag = null
  cancelAnimationFrame(frame)
}
function resume() {
  if (!paused || hostPaused || document.hidden) return
  paused = false
  last = 0
  frame = requestAnimationFrame(loop)
}
kampuse.on('pause', () => { hostPaused = true; pause() })
kampuse.on('resume', () => { hostPaused = false; resume() })
kampuse.on('time', () => refreshTheme())
document.addEventListener('visibilitychange', () => (document.hidden ? pause() : resume()))
window.addEventListener('blur', () => (drag = null))
window.addEventListener('resize', resize)
againBtn.addEventListener('click', restart)

canvas.setAttribute('aria-label', kampuse.t('Game board'))
kampuse.score(0)
resize()
hud()
if (!paused) frame = requestAnimationFrame(loop)
