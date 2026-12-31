// Cosmetic effects only. Times are on the screen's own clock, which stops while the game is paused.
import { block, colorOf, round } from './render'
import type { ColorId } from './shapes'

type P = { x: number; y: number; vx: number; vy: number; life: number; max: number; r: number; color: string; gravity: number }
type Ring = { x: number; y: number; at: number; ms: number; size: number; width: number }
type Label = { text: string; x: number; y: number; at: number; size: number }
type Dying = { x: number; y: number; color: ColorId; at: number; burst: boolean }

let parts: P[] = [], rings: Ring[] = [], labels: Label[] = [], dying: Dying[] = []
let trauma = 0, shakes: { at: number; amount: number }[] = []
let beams: { x: number; y: number; w: number; h: number; at: number }[] = []
let bolts: { x: number; y: number; tx: number; ty: number; at: number }[] = []

export const clear = () => { parts = []; rings = []; labels = []; dying = []; shakes = []; beams = []; bolts = []; trauma = 0 }
export const ring = (x: number, y: number, at: number, size: number, width = 3, ms = 320) => rings.push({ x, y, at, ms, size, width })
export const label = (text: string, x: number, y: number, at: number, size = 30) => labels.push({ text, x, y, at, size })
export const die = (x: number, y: number, color: ColorId, at: number) => dying.push({ x, y, color, at, burst: false })
export const shake = (at: number, amount: number) => shakes.push({ at, amount })
export const beam = (x: number, y: number, w: number, h: number, at: number) => beams.push({ x, y, w, h, at })
export const bolt = (x: number, y: number, tx: number, ty: number, at: number) => bolts.push({ x, y, tx, ty, at })
export function spark(x: number, y: number, color: string, drip: boolean) {
  if (parts.length >= 140) return
  const life = 0.5 + Math.random() * 0.5
  parts.push({ x, y, color, life, max: life, r: drip ? 2.5 + Math.random() * 2 : 1 + Math.random() * 1.5, vx: (Math.random() - 0.5) * (drip ? 160 : 50), vy: drip ? -90 - Math.random() * 140 : -25 - Math.random() * 45, gravity: drip ? 620 : -12 })
}

export function offset(now: number, dt: number) {
  shakes = shakes.filter((s) => now < s.at || ((trauma = Math.max(trauma, Math.min(1, s.amount))), false))
  if (trauma <= 0) return [0, 0]
  trauma = Math.max(0, trauma - dt * 2.8)
  const m = trauma * trauma * 5
  return [(Math.random() * 2 - 1) * m, (Math.random() * 2 - 1) * m]
}

export function draw(g: CanvasRenderingContext2D, now: number, dt: number, cell: number, calm: boolean) {
  dying = dying.filter((d) => {
    const age = now - d.at
    if (age < 0) block(g, d.x, d.y, cell, d.color)
    else if (age < 45) { round(g, d.x + 1, d.y + 1, cell - 2, cell - 2, cell * 0.22); g.fillStyle = '#FFFBEB'; g.fill() }
    else {
      const k = (age - 45) / 190
      if (!d.burst) {
        d.burst = true
        for (let i = 0; i < (calm ? 1 : 4); i++) spark(d.x + cell / 2, d.y + cell / 2, colorOf(d.color)[i % 2], i < 2)
      }
      if (k < 1) block(g, d.x, d.y, cell, d.color, 1 - k * k, k < 0.3 ? 1 + k * 0.4 : 1.12 * (1 - (k - 0.3) / 0.7))
      return k < 1
    }
    return true
  })
  beams = beams.filter((b) => {
    const age = now - b.at
    if (age >= 0 && age < 180) {
      g.globalAlpha = 1 - age / 180
      g.fillStyle = '#FDE68A'; g.fillRect(b.x, b.y, b.w, b.h)
      g.fillStyle = '#FFFBEB'; g.fillRect(b.x + b.w * (b.w > b.h ? 0 : 0.3), b.y + b.h * (b.w > b.h ? 0.3 : 0), b.w * (b.w > b.h ? 1 : 0.4), b.h * (b.w > b.h ? 0.4 : 1))
    }
    return age < 180
  })
  bolts = bolts.filter((b) => {
    const age = now - b.at
    if (age >= 0 && age < 200) {
      g.globalAlpha = 1 - age / 200
      g.strokeStyle = '#FFF3B0'; g.lineWidth = 3
      g.beginPath(); g.moveTo(b.x, b.y)
      for (let i = 1; i < 6; i++) g.lineTo(b.x + ((b.tx - b.x) * i) / 6 + (calm ? 0 : (i % 2 ? 7 : -7)), b.y + ((b.ty - b.y) * i) / 6)
      g.lineTo(b.tx, b.ty); g.stroke()
    }
    return age < 200
  })
  g.globalAlpha = 1
  rings = rings.filter((r) => {
    const k = (now - r.at) / r.ms
    if (k >= 0 && k < 1) {
      g.globalAlpha = 1 - k
      g.strokeStyle = '#FDE68A'
      g.lineWidth = r.width
      g.beginPath(); g.arc(r.x, r.y, r.size * (1 - (1 - k) ** 2), 0, Math.PI * 2); g.stroke()
    }
    return k < 1
  })
  parts = parts.filter((p) => {
    p.life -= dt
    p.vy += p.gravity * dt
    p.x += p.vx * dt
    p.y += p.vy * dt
    g.globalAlpha = Math.max(0, p.life / p.max)
    g.fillStyle = p.color
    g.beginPath(); g.arc(p.x, p.y, p.r, 0, Math.PI * 2); g.fill()
    return p.life > 0
  })
  g.globalAlpha = 1
  labels = labels.filter((l) => {
    const age = now - l.at
    if (age < 0) return true
    const k = Math.min(1, age / 260)
    const pop = 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2
    g.globalAlpha = Math.max(0, Math.min(1, (1100 - age) / 300))
    g.font = `900 ${Math.max(1, l.size * pop)}px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`
    g.textAlign = 'center'
    g.lineJoin = 'round'
    g.lineWidth = 6
    g.strokeStyle = '#3B1D06'
    g.fillStyle = '#FDE68A'
    g.save()
    g.translate(l.x, l.y - age * 0.035)
    if (l.size >= 34) {
      g.rotate(-0.08)
      const light = g.createRadialGradient(0, -10, 4, 0, -10, 110)
      light.addColorStop(0, 'rgba(251,191,36,.55)'); light.addColorStop(1, 'rgba(251,191,36,0)')
      g.fillStyle = light; g.fillRect(-110, -120, 220, 220)
      g.fillStyle = '#FDE68A'
    }
    g.strokeText(l.text, 0, 0)
    g.fillText(l.text, 0, 0)
    g.restore()
    g.globalAlpha = 1
    return age < 1100
  })
}
export const hush = () => { labels = [] }
