import { connect } from '@kampuse/games-kit'
import * as audio from './audio'
import { canPlace, canPlaceAnywhere, findSingleGapCells, getClearPreview, goalOf, newGame, placePiece, seeded, type GameState } from './engine'
import * as fx from './fx'
import { WORDS } from './i18n'
import { background, block, boardFrame, honeyDrop, piece, round, special } from './render'
import type { ShapeDef } from './shapes'

const kampuse = await connect('petek-patlat')
const w = WORDS[kampuse.lang] ?? WORDS.tr
const watching = kampuse.watching || kampuse.me.side === -1
const fill = (text: string, n: number) => text.replace('{n}', String(n))
const el = (id: string) => document.getElementById(id)!
const canvas = el('game') as HTMLCanvasElement
const g = canvas.getContext('2d')!
const mute = el('mute') as HTMLButtonElement
const card = el('card')
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches

// Kept in memory only: the game stores nothing in the browser.
let sessionBest = 0
let rng = seeded((Math.random() * 2 ** 32) >>> 0)
let state: GameState = newGame(rng)
let clock = 0, last = 0, frame = 0, shown = 0, warmth = 0
let reported = false, announced = false, hinted = false, paused = false, hostPaused = false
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
  const top = el('strip').getBoundingClientRect().bottom + 14
  cell = Math.floor(Math.min(Math.min(W, 520) - 28, (H - top) * 0.7) / 8)
  bx = (W - cell * 8) / 2
  by = top
  trayY = by + cell * 8 + 16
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
  g.strokeStyle = 'rgba(255,248,235,.8)'; g.lineWidth = 3
  g.beginPath(); g.arc(x, y, 13, 0, Math.PI * 2); g.stroke()
}

function draw(dt: number) {
  warmth += (Math.min(1, state.combo / 5) - warmth) * Math.min(1, dt * 2.5)
  background(g, W, H, warmth, clock, calm)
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
    glow.addColorStop(0, `rgba(254,243,199,${0.25 + 0.45 * pulse})`); glow.addColorStop(1, 'rgba(245,158,11,0)')
    g.fillStyle = glow
    g.fillRect(x - cell / 2, y - cell / 2, cell, cell)
  }
  if (t?.spot) for (const c of t.shape.cells) block(g, bx + (t.spot.col + c.col) * cell, by + (t.spot.row + c.row) * cell, cell, t.shape.color, 0.42)
  if (preview?.previewClearPoints) {
    g.save()
    g.shadowColor = '#FBBF24'; g.shadowBlur = 14
    g.strokeStyle = '#FDE68A'; g.lineWidth = 3
    g.setLineDash([cell * 0.8, cell * 0.25]); g.lineDashOffset = -clock / 18
    g.fillStyle = `rgba(251,191,36,${0.18 + 0.16 * pulse})`
    const lines = [...preview.rows.map((r) => [bx, by + r * cell, cell * 8, cell]), ...preview.cols.map((c) => [bx + c * cell, by, cell, cell * 8])]
    for (const [x, y, lw, lh] of lines) { round(g, x, y, lw, lh, cell * 0.22); g.fill(); g.stroke() }
    g.restore()
    // Everything the move would take: cluster, blast areas, the queen's colour.
    g.fillStyle = `rgba(253,230,138,${0.25 + 0.2 * pulse})`
    for (const c of preview.waves.flatMap((v) => v.clearedCells)) { round(g, bx + c.col * cell + 2, by + c.row * cell + 2, cell - 4, cell - 4, cell * 0.2); g.fill() }
    const x = preview.cols.length ? bx + (preview.cols[0] + 0.5) * cell : bx + cell * 4
    const y = preview.rows.length ? by + (preview.rows[0] + 0.5) * cell : by + cell * 4
    g.font = '900 20px system-ui, sans-serif'; g.textAlign = 'center'; g.fillStyle = 'rgba(255,248,235,.82)'
    g.fillText(`+${(t!.shape.cellCount + preview.previewClearPoints + preview.nectar) * (state.feverMovesLeft ? 2 : 1)}${preview.waves.length > 1 ? `  ${fill(w.chain, preview.waves.length)}!` : preview.nextCombo > 1 ? `  ${fill(w.combo, preview.nextCombo)}!` : ''}`, Math.min(bx + cell * 6, Math.max(bx + cell * 2, x)), y + 7)
  }
  if (fade) { g.fillStyle = `rgba(22,15,10,${0.65 * fade})`; g.fillRect(bx, by, cell * 8, cell * 8) }
  fx.draw(g, clock, dt, cell, calm)
  g.restore()
  audio.pad(state.feverMovesLeft > 0 && !state.gameOver)
  if (state.feverMovesLeft) {
    g.save()
    g.shadowColor = '#F59E0B'; g.shadowBlur = 30 + 14 * pulse
    g.strokeStyle = '#FBBF24'; g.lineWidth = 6
    g.strokeRect(0, 0, W, H)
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

function hud() {
  el('score').textContent = String(Math.round(shown))
  el('best').textContent = sessionBest ? `${w.best}: ${sessionBest}` : ''
  const near = sessionBest > 0 && state.score >= sessionBest * 0.85 && state.score < sessionBest
  const left = 3 - state.movesWithoutClear
  const combo = watching ? w.watching : state.combo ? `${fill(w.combo, state.combo)} <span class="${left === 1 ? 'last' : ''}">${'●'.repeat(left)}</span>` : ''
  if (el('combo').dataset.html !== combo) el('combo').innerHTML = el('combo').dataset.html = combo
  const goal = goalOf(state.level)
  el('goal').textContent = `Lv ${state.level} • ${state.goal}/${goal.need} ${goal.type === 'lines' ? w.goalLines : w.goalNectar}${state.clusterRest ? ` • 🐝 ${state.clusterRest}` : ''}`
  el('fever').style.width = `${state.feverMovesLeft ? state.feverMovesLeft * 25 : state.feverCharge}%`
  el('near').textContent = near ? fill(w.toBest, sessionBest - state.score) : ''
  el('bar').style.width = sessionBest ? `${Math.min(100, (state.score / sessionBest) * 100)}%` : '0'
  el('bar').classList.toggle('hot', near)
}

function loop(now: number) {
  if (paused) return
  const dt = last ? Math.min((now - last) / 1000, 0.05) : 0
  last = now
  clock += dt * 1000
  shown = calm || Math.abs(state.score - shown) < 1 ? state.score : shown + (state.score - shown) * Math.min(1, dt * 12)
  hud()
  draw(dt)
  frame = requestAnimationFrame(loop)
}

function over() {
  const nearMiss = sessionBest > 0 && state.score < sessionBest && state.score >= sessionBest * 0.8
  if (!reported) kampuse.score(state.score, true)
  reported = true
  card.innerHTML = `<h1>${w.gameOver}</h1><b>${state.score}</b><p>${nearMiss ? fill(w.nearMiss, sessionBest - state.score) : sessionBest && state.score > sessionBest ? w.newBest : ''}</p>
    <p>${w.bestMove}: +${state.bestMoveDelta}<br>${w.maxChain}: ${state.maxChain}<br>Lv: ${state.level}<br>${w.maxCombo}: ${state.maxCombo}<br>${w.lines}: ${state.totalLinesCleared}<br>${w.placed}: ${state.piecesPlaced}</p>
    <p class="share">🍯 ${w.title} • ${state.score} | 🔥 x${state.maxCombo}</p><button type="button" aria-label="${w.playAgain}" disabled>${w.playAgain}</button>`
  card.hidden = false
  sessionBest = Math.max(sessionBest, state.score)
  endAt = clock
  const button = card.querySelector('button')!
  button.addEventListener('click', restart)
  setTimeout(() => (button.disabled = false), 350)
  audio.playGameOver()
}

function restart() {
  rng = seeded((Math.random() * 2 ** 32) >>> 0)
  state = newGame(rng)
  shown = endAt = 0
  reported = announced = false
  squash = new Map()
  back = null
  fx.clear()
  card.hidden = true
  kampuse.score(0)
}

function release() {
  const t = target()!
  const slot = drag!.slot
  drag = null
  const out = t.spot ? placePiece(state, slot, t.spot.row, t.spot.col, rng) : null
  if (!out?.valid) {
    back = { slot, x: t.cx, y: t.cy, at: clock }
    return audio.playInvalid()
  }
  state = out.state
  kampuse.score(state.score)
  audio.playPlace()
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
    out.waves.forEach((wave, i) => {
      const at = start + i * 85
      for (const c of wave.clearedCells) {
        const [x, y] = mid(c)
        fx.die(x - cell / 2, y - cell / 2, c.color, at + (i ? 0 : (Math.hypot(x - mx, y - my) / cell) * 22))
        if (wave.kind === 'fever' || wave.kind === 'waterfall') fx.bolt(bx + cell * 4, by - 8, x, y, at)
      }
      if (i || n >= 2 || state.combo >= 3) { if (!calm) fx.shake(at, 0.5 + i * 0.12) }
      if (i || n >= 2) fx.ring(bx + cell * 4, by + cell * 4, at, cell * (3 + i), 6, 420)
      later(i, () => audio.playClear(Math.max(1, n), state.combo + i))
      if (wave.kind === 'fever') { fx.label(w.fever, bx + cell * 4, by + cell * 1.4, at, 30); later(i, audio.playFever) }
      if (wave.kind === 'waterfall') {
        fx.label(w.cascade, bx + cell * 4, by + cell * 5.6, at, 30)
        fx.label(fill(w.level, state.level), bx + cell * 4, by + cell * 6.6, at + 200, 28)
        later(i, audio.playCascade)
      }
      for (const t of wave.kind === 'special' ? out.waves[i - 1].specialTriggers : []) {
        const [x, y] = mid(t)
        if (t.type === 'beam_h') fx.beam(bx, y - cell / 2, cell * 8, cell, at)
        if (t.type === 'beam_v') fx.beam(x - cell / 2, by, cell, cell * 8, at)
        if (t.type === 'queen') for (const c of wave.clearedCells) fx.bolt(x, y, ...(mid(c) as [number, number]), at)
        if (t.type === 'bomb') fx.ring(x, y, at, cell * 2.4, 8, 300)
        later(i, t.type === 'bomb' ? audio.playBomb : t.type === 'queen' ? audio.playQueen : audio.playBeam)
      }
      if (wave.nectar) {
        fx.label(fill(w.nectar, wave.nectar * 40), bx + cell * 4, by + cell * 2.4, at, 28)
        for (let k = 0; k < 18; k++) { const [x, y] = mid(wave.clearedCells[0]); fx.spark(x, y, '#FFF3B0', k < 12) }
        later(i, audio.playNectar)
      }
    })
    const cx = bx + cell * 4, cy = by + cell * 3.6
    const rank = Math.min(6, Math.max(n, out.waves.length, state.combo, 1))
    fx.label([w.clear1, w.clear2, w.clear3, w.clear4, w.clear5, w.clear6][rank - 1], cx, cy, start, 36)
    fx.label(`+${out.totalDelta}`, cx, cy + 40, start + 80, 28)
    if (out.clusterSize) { fx.label(w.cluster, cx, cy - 44, start, 28); audio.playCluster() }
    if (out.waves.length > 1) fx.label(fill(w.chain, out.waves.length), cx, cy + 74, start + (out.waves.length - 1) * 85, 26)
    if (out.allClear) { fx.label(w.allClear, cx, cy + 108, start + 200, 24); audio.playAllClear() }
  }
  if (out.totalDelta >= 20 && !calm) el('score').animate([{ transform: 'scale(1)' }, { transform: 'scale(1.24)' }, { transform: 'scale(1)' }], 280)
  if (!announced && sessionBest && state.score > sessionBest) {
    announced = true
    fx.label(w.newBest, bx + cell * 4, by + cell * 1.5, clock + 250, 32)
    audio.playNewBest()
  }
  if (state.gameOver) over()
}

canvas.addEventListener('pointerdown', (e) => {
  if (watching || paused || drag || state.gameOver) return
  audio.unlock()
  hinted = true
  const slot = Math.min(2, Math.max(0, Math.floor((e.clientX - bx) / ((cell * 8) / 3))))
  if (e.clientY < trayY || !state.tray[slot].shape) return
  back = null
  drag = { id: e.pointerId, slot, x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch', at: clock }
  canvas.setPointerCapture(e.pointerId)
  // The context may still be waking on the very first tap.
  setTimeout(audio.playPickup, 0)
})
canvas.addEventListener('pointermove', (e) => { if (drag?.id === e.pointerId) Object.assign(drag, { x: e.clientX, y: e.clientY }) })
canvas.addEventListener('pointerup', (e) => { if (drag?.id === e.pointerId) { Object.assign(drag, { x: e.clientX, y: e.clientY }); release() } })
canvas.addEventListener('pointercancel', (e) => { if (drag?.id === e.pointerId) drag = null })

function pause() {
  paused = true
  drag = null
  cancelAnimationFrame(frame)
  audio.pad(false)
  audio.suspend()
}
function resume() {
  if (!paused || hostPaused || document.hidden) return
  paused = false
  last = 0
  frame = requestAnimationFrame(loop)
}
kampuse.on('pause', () => { hostPaused = true; pause() })
kampuse.on('resume', () => { hostPaused = false; resume() })
kampuse.on('refused', (reason) => fx.label(reason, W / 2, by + cell, clock, 18))
kampuse.on('players', () => {})
document.addEventListener('visibilitychange', () => (document.hidden ? pause() : resume()))
window.addEventListener('blur', () => (drag = null))
window.addEventListener('resize', resize)

const sound = (off: boolean) => {
  mute.textContent = off ? '🔇' : '🔊'
  mute.setAttribute('aria-label', off ? w.muteOff : w.muteOn)
}
mute.addEventListener('click', () => { audio.unlock(); sound(audio.toggleMute()) })
sound(false)
document.documentElement.lang = kampuse.lang
el('label').textContent = w.score
canvas.setAttribute('aria-label', w.title)
resize()
if (!paused) frame = requestAnimationFrame(loop)
