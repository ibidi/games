import type { ColorId, ShapeDef } from './shapes'

type Ctx = CanvasRenderingContext2D
type Ink = { ink: string; board: string; cell: string; text: string; honey: string }
let ink: Ink = { ink: '#0e2148', board: '#e4eaf4', cell: '#ffffff', text: '#0e2148', honey: '#ffc233' }
export const setTheme = (next: Ink) => { ink = next }
export const themeColors = () => ink

const COLORS: Record<ColorId, [string, string, string]> = { gold: ['#FBBF24', '#FEF3C7', '#B45309'], amber: ['#F59E0B', '#FDE68A', '#92400E'], cream: ['#E7D3B0', '#FFF8EB', '#A68A64'], chestnut: ['#C26D3A', '#F0B085', '#78350F'], berry: ['#B94E7C', '#F5B7D2', '#6E2142'] }
export const colorOf = (c: ColorId) => COLORS[c]
const cache = new Map<string, HTMLCanvasElement>()

export function round(g: Ctx, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath()
  g.moveTo(x + r, y)
  g.arcTo(x + w, y, x + w, y + h, r)
  g.arcTo(x + w, y + h, x, y + h, r)
  g.arcTo(x, y + h, x, y, r)
  g.arcTo(x, y, x + w, y, r)
  g.closePath()
}
export function hexagon(g: Ctx, x: number, y: number, r: number) {
  g.moveTo(x + r, y)
  for (let i = 1; i <= 6; i++) g.lineTo(x + r * Math.cos((i * Math.PI) / 3), y + r * Math.sin((i * Math.PI) / 3))
}

/** A plump honey-jelly block, drawn once per colour and reused. */
function sprite(color: ColorId) {
  let c = cache.get(color)
  if (c) return c
  c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  const [main, light, dark] = COLORS[color]
  round(g, 4, 4, 120, 120, 30); g.fillStyle = dark; g.fill()
  const warm = g.createRadialGradient(52, 44, 8, 64, 60, 84)
  warm.addColorStop(0, light); warm.addColorStop(0.45, main); warm.addColorStop(1, dark)
  round(g, 7, 6, 114, 106, 27); g.fillStyle = warm; g.fill()
  const sheen = g.createLinearGradient(0, 10, 0, 56)
  sheen.addColorStop(0, 'rgba(255,255,255,.85)'); sheen.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = sheen
  g.beginPath(); g.moveTo(18, 52); g.quadraticCurveTo(14, 14, 54, 14); g.lineTo(90, 14); g.quadraticCurveTo(40, 22, 18, 52); g.fill()
  // A motif per colour, so blocks differ by more than colour.
  g.strokeStyle = g.fillStyle = 'rgba(60,25,5,.28)'
  g.lineWidth = 6
  g.beginPath()
  if (color === 'gold') hexagon(g, 64, 62, 24)
  if (color === 'amber') { g.moveTo(40, 88); g.lineTo(88, 40) }
  if (color === 'cream') for (const y of [52, 74]) { g.moveTo(36, y); g.lineTo(92, y) }
  if (color === 'chestnut') for (const [x, y] of [[36, 40], [92, 40], [36, 86], [92, 86]]) g.rect(x - 3, y - 3, 6, 6)
  if (color === 'berry') { g.moveTo(64, 40); g.lineTo(86, 62); g.lineTo(64, 84); g.lineTo(42, 62); g.closePath() }
  g.stroke()
  cache.set(color, c)
  return c
}

export function block(g: Ctx, x: number, y: number, size: number, color: ColorId, alpha = 1, sx = 1, sy = sx) {
  g.globalAlpha = alpha
  g.drawImage(sprite(color), x + (size * (1 - sx)) / 2, y + (size * (1 - sy)) / 2, size * sx, size * sy)
  g.globalAlpha = 1
}

export function honeyDrop(g: Ctx, x: number, y: number, r: number, t: number) {
  g.save()
  g.shadowColor = '#FDE68A'
  g.shadowBlur = r * (1.4 + 0.6 * Math.sin(t / 180))
  g.fillStyle = '#FFF3B0'
  g.strokeStyle = '#92400E'
  g.lineWidth = 1.5
  g.beginPath(); g.moveTo(x, y - r * 1.4); g.quadraticCurveTo(x + r * 1.3, y + r * 0.4, x, y + r); g.quadraticCurveTo(x - r * 1.3, y + r * 0.4, x, y - r * 1.4)
  g.fill(); g.stroke()
  g.restore()
}

/** A shape centred on (cx, cy), with its honey drop if it carries one. */
export function piece(g: Ctx, shape: ShapeDef, cx: number, cy: number, size: number, t: number, drop?: number, alpha = 1, shadow = false) {
  shape.cells.forEach((c, i) => {
    const x = cx + (c.col - shape.cols / 2) * size, y = cy + (c.row - shape.rows / 2) * size
    if (shadow) { round(g, x + 4, y + 10, size * 0.94, size * 0.94, size * 0.22); g.fillStyle = 'rgba(14,33,72,.28)'; g.fill() }
    block(g, x, y, size, shape.color, alpha)
    if (i === drop) honeyDrop(g, x + size / 2, y + size / 2, size * 0.17, t)
  })
}

/** The board's face and hollows in the theme's colours (day, dawn, dusk, night). */
export function boardFrame(g: Ctx, x: number, y: number, cell: number, aura: number) {
  const size = cell * 8
  const pad = 8
  g.save()
  if (aura) { g.shadowColor = ink.honey; g.shadowBlur = aura }
  round(g, x - pad, y - pad + 3, size + pad * 2, size + pad * 2, 16)
  g.fillStyle = ink.ink; g.fill()
  g.restore()
  round(g, x - pad, y - pad, size + pad * 2, size + pad * 2, 16)
  g.fillStyle = ink.board; g.fill()
  g.strokeStyle = ink.ink; g.lineWidth = 2; g.stroke()
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++) {
      const cx = x + c * cell, cy = y + r * cell
      round(g, cx + 1.5, cy + 1.5, cell - 3, cell - 3, cell * 0.2)
      g.fillStyle = ink.cell; g.fill()
      g.fillStyle = 'rgba(14,33,72,.14)'; g.fillRect(cx + cell * 0.2, cy + 2, cell * 0.6, 2)
      g.strokeStyle = 'rgba(14,33,72,.10)'; g.lineWidth = 1
      g.beginPath(); hexagon(g, cx + cell / 2, cy + cell / 2, cell * 0.28); g.stroke()
    }
}

export function special(g: Ctx, x: number, y: number, s: number, type: string, t: number) {
  g.save()
  g.translate(x, y)
  const pulse = 1 + 0.1 * Math.sin(t / 160)
  g.shadowColor = '#FBBF24'; g.shadowBlur = 8 * pulse
  g.fillStyle = '#FFF8EB'; g.strokeStyle = '#78350F'; g.lineWidth = 2
  g.beginPath()
  if (type === 'bomb') {
    g.fillStyle = '#F59E0B'
    g.arc(0, s * 0.05, s * 0.26 * pulse, 0, Math.PI * 2); g.fill(); g.stroke()
    g.beginPath(); g.moveTo(s * 0.1, -s * 0.18); g.quadraticCurveTo(s * 0.15, -s * 0.36, s * 0.3, -s * 0.3); g.stroke()
    g.fillStyle = '#FFF3B0'; g.beginPath(); g.arc(s * 0.3, -s * 0.3, s * 0.06 * pulse, 0, Math.PI * 2); g.fill()
  } else {
    if (type === 'beam_v') g.rotate(Math.PI / 2)
    if (type === 'queen') g.rotate(Math.sin(t / 600) * 0.25)
    const p = type === 'queen' ? [-32, 20, -32, -18, -14, 0, 0, -30, 14, 0, 32, -18, 32, 20] : [-38, 0, -16, -22, -16, -8, 16, -8, 16, -22, 38, 0, 16, 22, 16, 8, -16, 8, -16, 22]
    for (let i = 0; i < p.length; i += 2) g.lineTo((p[i] * s) / 100, (p[i + 1] * s) / 100)
    g.closePath(); g.fill(); g.stroke()
  }
  g.restore()
}
