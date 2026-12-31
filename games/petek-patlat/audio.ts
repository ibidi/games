// Every sound is synthesised here with Web Audio: no files.
let ctx: AudioContext | null = null
let out: GainNode
let echo: DelayNode
let hiss: AudioBuffer
let muted = false

/** Call inside a tap: browsers only start sound from one. */
export function unlock() {
  if (!ctx) {
    ctx = new AudioContext()
    const limit = ctx.createDynamicsCompressor()
    limit.connect(ctx.destination)
    out = ctx.createGain()
    out.connect(limit)
    echo = ctx.createDelay()
    echo.delayTime.value = 0.11
    const feedback = ctx.createGain()
    feedback.gain.value = 0.28
    echo.connect(feedback).connect(echo)
    echo.connect(out)
    hiss = ctx.createBuffer(1, ctx.sampleRate / 4, ctx.sampleRate)
    const data = hiss.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  void ctx.resume()
}
export const suspend = () => void ctx?.suspend()
export const toggleMute = () => { muted = !muted; if (muted) pad(false); return muted }
const ready = () => !muted && ctx?.state === 'running'
const jitter = () => 0.93 + Math.random() * 0.14

function envelope(source: AudioNode, at: number, ms: number, volume: number, wet: number) {
  const g = ctx!.createGain()
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(volume, at + 0.005)
  g.gain.exponentialRampToValueAtTime(0.0001, at + ms / 1000)
  source.connect(g).connect(out)
  if (wet) {
    const send = ctx!.createGain()
    send.gain.value = wet
    g.connect(send).connect(echo)
  }
}
function tone(from: number, to: number, ms: number, delay = 0, volume = 0.12, type: OscillatorType = 'sine', wet = 0) {
  if (!ready()) return
  const at = ctx!.currentTime + delay / 1000
  const osc = ctx!.createOscillator()
  osc.type = type
  osc.frequency.setValueAtTime(from, at)
  osc.frequency.exponentialRampToValueAtTime(to, at + ms / 1000)
  envelope(osc, at, ms, volume, wet)
  osc.start(at)
  osc.stop(at + ms / 1000)
}
function noise(type: BiquadFilterType, freq: number, ms: number, volume: number, to = freq) {
  if (!ready()) return
  const source = ctx!.createBufferSource()
  source.buffer = hiss
  const filter = ctx!.createBiquadFilter()
  filter.type = type
  filter.frequency.setValueAtTime(freq, ctx!.currentTime)
  filter.frequency.exponentialRampToValueAtTime(to, ctx!.currentTime + ms / 1000)
  source.connect(filter)
  envelope(filter, ctx!.currentTime, ms, volume, 0)
  source.start()
  source.stop(ctx!.currentTime + ms / 1000)
}
/** Marimba over glass: the note, a quiet octave, and a short echo. */
function bell(f: number, delay = 0, volume = 0.16, ms = 320) {
  tone(f, f, ms, delay, volume, 'sine', 0.5)
  tone(f * 2, f * 2, ms * 0.45, delay, volume * 0.25, 'triangle', 0.3)
}
const SCALE = [523, 587, 659, 784, 880, 1047, 1175, 1319]

export function playPickup() {
  const j = jitter()
  noise('highpass', 3200 * j, 30, 0.12)
  tone(520 * j, 700 * j, 55, 0, 0.07)
}
export function playPlace() {
  const j = jitter()
  noise('bandpass', 900 * j, 45, 0.3)
  tone(170 * j, 78 * j, 110, 0, 0.3, 'triangle')
  tone(120 * j, 70 * j, 90, 0, 0.12)
}
export function playInvalid() {
  tone(190, 130, 90, 0, 0.14, 'triangle')
  tone(150, 95, 130, 70, 0.14, 'triangle')
}
export function playClear(lines: number, combo: number) {
  const i = Math.max(0, Math.min(combo - 1, SCALE.length - 1))
  bell(SCALE[i])
  bell(SCALE[(i + 2) % SCALE.length], 45, 0.1)
  noise('highpass', 5000, 90, 0.05)
  if (lines >= 2) {
    tone(120, 46, 220, 0, 0.4)
    bell(SCALE[i] * 1.5, 90, 0.09, 420)
  }
}
const arpeggio = (list: number[], step: number) => list.forEach((f, i) => bell(f, i * step, 0.13, 450))
export const playAllClear = () => { arpeggio([523, 659, 784, 1047, 1319], 85); tone(131, 131, 600, 0, 0.14, 'triangle') }
export const playNewBest = () => arpeggio([784, 988, 1175, 1568], 75)
export const playNectar = () => { arpeggio([1568, 2093, 2637], 55); noise('highpass', 7000, 160, 0.06) }
export const playGameOver = () => [330, 262, 220].forEach((f, i) => { tone(f, f * 0.97, 340, i * 160, 0.15, 'triangle', 0.3); tone(f / 2, f / 2, 340, i * 160, 0.12) })
export const playBomb = () => { tone(95, 34, 320, 0, 0.5); noise('lowpass', 2400, 200, 0.35, 300); noise('highpass', 3500, 50, 0.15) }
export const playBeam = () => { noise('bandpass', 400, 280, 0.4, 6000); tone(220, 990, 240, 0, 0.07, 'sawtooth') }
export const playQueen = () => { arpeggio([1047, 1319, 1568, 2093, 2637], 40); noise('highpass', 7000, 280, 0.09, 1800); tone(70, 40, 260, 0, 0.3) }
export const playCluster = () => [392, 494, 587, 784, 988].forEach((f, i) => { tone(f, f * 1.5, 110, i * 40, 0.09, 'sine', 0.4); noise('highpass', 4000, 40, 0.04) })
export const playFever = () => [262, 330, 392, 523].forEach((f) => tone(f, f, 1100, 0, 0.11, 'triangle', 0.4))
export const playCascade = () => arpeggio([523, 659, 784, 1047, 1319, 1568], 70)

// A quiet warm chord under the fever. Safe to call every frame.
let held: OscillatorNode[] = []
export function pad(on: boolean) {
  if (on && !held.length && ready()) {
    const g = ctx!.createGain()
    g.gain.value = 0.018
    g.connect(out)
    held = [131, 196, 262.8].map((f) => { const o = ctx!.createOscillator(); o.type = 'triangle'; o.frequency.value = f; o.connect(g); o.start(); return o })
  } else if (!on && held.length) {
    held.forEach((o) => o.stop())
    held = []
  }
}
