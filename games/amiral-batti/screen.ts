// First one's own sea, large, to place the ships in. Then the sea to fire at; under it one's own, small, and the ships still to find.
import { connect } from '@kampuse/games-kit'
import { SIZE, fleet, touching, type Sea, type View } from './rules'

const kampuse = await connect<View>()
const { t } = kampuse
const me = kampuse.watching ? 0 : kampuse.me.side
const them = 1 - me

const div = (name: string, ...kids: (Node | string)[]) => {
  const el = document.createElement('div')
  el.className = name
  el.append(...kids)
  return el
}

/** Where a ship lies in the grid of a sea. */
const area = (ship: number[]) => {
  const lies = ship[1] - ship[0] === 1
  const [row, col] = [Math.floor(ship[0] / SIZE) + 1, (ship[0] % SIZE) + 1]
  return `${row} / ${col} / ${row + (lies ? 1 : ship.length)} / ${col + (lies ? ship.length : 1)}`
}

/** A sea of squares, with the ships that can be seen under what was fired at them. */
function sea(name: string, tap?: (at: number) => void) {
  const el = div(`sea ${name}`)
  const squares = Array.from({ length: SIZE * SIZE }, (_, i) => {
    const square = tap ? document.createElement('button') : document.createElement('div')
    square.className = 'square'
    square.style.gridArea = `${Math.floor(i / SIZE) + 1} / ${(i % SIZE) + 1}`
    if (tap) {
      square.dataset.at = String(i)
      square.setAttribute('aria-label', t('Square {n}', { n: i + 1 }))
      square.onclick = () => tap(i)
    }
    el.append(square)
    return square
  })
  const hulls = new Map<string, HTMLElement>()
  const draw = (now: Sea, last: number | null, live: boolean) => {
    const here = new Set(now.ships.map((s) => s.squares.join()))
    for (const [key, hull] of hulls)
      if (!here.has(key)) {
        hull.remove()
        hulls.delete(key)
      }
    for (const { squares: at, sunk } of now.ships) {
      let hull = hulls.get(at.join())
      if (!hull) {
        hull = div(`hull${live ? ' k-pop' : ''}`)
        hull.style.gridArea = area(at)
        hulls.set(at.join(), hull)
        el.append(hull)
      }
      hull.classList.toggle('sunk', sunk)
    }
    now.marks.forEach((mark, i) => {
      const square = squares[i]
      if (live && i === last && square.dataset.mark !== mark) {
        square.classList.remove('splash')
        void square.offsetWidth
        square.classList.add('splash')
      }
      square.dataset.mark = mark ?? ''
      square.classList.toggle('last', i === last)
    })
  }
  return { el, squares, draw }
}

/** A ship of this size, lying or standing, from this row and column: pushed back in where it would stick out of the sea. */
const from = (size: number, lies: boolean, row: number, col: number) => {
  const inside = (n: number, room: number) => Math.min(Math.max(n, 0), room)
  const start = inside(row, SIZE - (lies ? 1 : size)) * SIZE + inside(col, SIZE - (lies ? size : 1))
  return Array.from({ length: size }, (_, k) => start + k * (lies ? 1 : SIZE))
}
const lying = (ship: number[]) => ship[1] - ship[0] === 1
const turned = (ship: number[]) => {
  const k = Math.floor((ship.length - 1) / 2)
  const [row, col] = [Math.floor(ship[k] / SIZE), ship[k] % SIZE]
  return lying(ship) ? from(ship.length, false, row - k, col) : from(ship.length, true, row, col - k)
}

const button = (name: string, text: string, onclick: () => void) => {
  const el = document.createElement('button')
  el.className = name
  el.textContent = text
  el.onclick = onclick
  return el
}

/** One's own sea before the first shot: a ship is dragged to where it should lie, and turns with a tap. */
function yard() {
  const { el, squares } = sea('yard')
  let ships: number[][] = []
  /** The last way they lay with none touching: what stands when time runs out. */
  let good: number[][] = []
  let hulls: HTMLElement[] = []
  let timer = 0
  const show = () => {
    const bad = touching(ships)
    if (!bad.includes(true)) good = ships
    hulls.forEach((hull, n) => {
      hull.style.gridArea = area(ships[n])
      hull.classList.toggle('bad', bad[n])
    })
  }
  const put = (n: number, ship: number[]) => {
    ships = ships.map((s, m) => (m === n ? ship : s))
    show()
  }
  const over = (ship: number[]) => squares.forEach((square, i) => square.classList.toggle('drop', ship.includes(i)))
  const hullOf = (n: number) => {
    let held: { x: number; y: number; to: number[] | null } | null = null
    let dragged = false
    const hull = button('hull', '', () => {
      // The click that ends a drag is no tap.
      if (dragged) return
      put(n, turned(ships[n]))
      kampuse.sound('flip')
    })
    hull.dataset.ship = String(n)
    hull.setAttribute('aria-label', t('Ship of {n}: turn it', { n: ships[n].length }))
    hull.onpointerdown = (e) => {
      dragged = false
      held = { x: e.clientX, y: e.clientY, to: null }
      hull.setPointerCapture(e.pointerId)
    }
    hull.onpointermove = (e) => {
      if (!held) return
      const [dx, dy] = [e.clientX - held.x, e.clientY - held.y]
      if (!dragged && Math.hypot(dx, dy) < 7) return
      dragged = true
      hull.classList.add('held')
      hull.style.translate = `${dx}px ${dy}px`
      const step = squares[1].offsetLeft - squares[0].offsetLeft
      const ship = ships[n]
      held.to = from(ship.length, lying(ship), Math.floor(ship[0] / SIZE) + Math.round(dy / step), (ship[0] % SIZE) + Math.round(dx / step))
      over(held.to)
    }
    const drop = () => {
      if (held?.to) {
        put(n, held.to)
        kampuse.sound('place')
      }
      held = null
      hull.classList.remove('held')
      hull.style.translate = ''
      over([])
    }
    hull.onpointerup = drop
    hull.onpointercancel = drop
    return hull
  }
  const lay = (now: number[][]) => {
    hulls.forEach((hull) => hull.remove())
    ships = now
    hulls = now.map((_, n) => hullOf(n))
    el.append(...hulls)
    show()
  }
  /** On their way: not sent twice, by a second tap or by the clock. */
  let gone = false
  const send = (now: number[][]) => {
    if (gone) return
    gone = !touching(now).includes(true)
    kampuse.move({ ships: now })
  }
  kampuse.on('refused', () => (gone = false))
  const shuffle = button('k-btn', t('Shuffle'), () => {
    lay(fleet(Math.random))
    kampuse.sound('dice')
  })
  const done = button('k-btn k-btn-honey', t('Ready'), () => {
    send(ships)
    // Kampüse says why they may not lie so; these are the ones it means.
    for (const hull of hulls.filter((h) => h.classList.contains('bad'))) {
      hull.classList.remove('k-shake')
      void hull.offsetWidth
      hull.classList.add('k-shake')
    }
  })
  done.dataset.ready = ''
  return {
    el: div('placing', el, div('tools', shuffle, done)),
    start(now: number[][]) {
      gone = false
      lay(now)
    },
    /** Time runs out then: they lie as they were last in order, a moment before. */
    until(ends: number | null) {
      clearTimeout(timer)
      if (ends !== null) timer = window.setTimeout(() => send(good), Math.max(0, ends - Date.now() - 500))
    },
  }
}

let seen: View | null = null
const target = sea('theirs', (at) => {
  if (kampuse.myTurn && !seen?.placing.length) kampuse.move({ at })
})
const home = sea('home')
const afloat = div('afloat')
const title = kampuse.watching ? t("{name}'s sea", { name: kampuse.players[me].name }) : t('Your sea')
const mine = yard()
document.getElementById('app')!.append(
  div('page', mine.el, target.el, div('under', div('part', div('k-chip', title), home.el), div('part rest', div('k-chip', t('Still to sink')), afloat))),
)

kampuse.on('view', ({ view, over, ends }) => {
  const { last } = view
  const placing = kampuse.myTurn && view.placing.includes(me)
  document.body.classList.toggle('to-place', placing)
  mine.until(placing ? ends : null)
  // Once, as it begins: what the player has moved since is known here alone.
  if (placing && !seen?.placing.includes(me)) mine.start(view.seas[me].ships.map((s) => s.squares))
  const live = !!seen && String(seen.last?.at) + seen.last?.side !== String(last?.at) + last?.side
  target.el.classList.toggle('mine', kampuse.myTurn && !over && !view.placing.length)
  target.draw(view.seas[them], last?.side === me ? last.at : null, live)
  home.draw(view.seas[me], last?.side === them ? last.at : null, live)
  afloat.replaceChildren(...view.seas[them].afloat.map((size) => div('ship', ...Array.from({ length: size }, () => div('deck')))))
  if (live && last) {
    kampuse.sound(last.what === 'sunk' ? 'take' : last.what === 'hit' ? 'dice' : 'tap')
    if (last.side === them && last.what !== 'miss') {
      kampuse.buzz()
      home.el.classList.remove('k-shake')
      void home.el.offsetWidth
      home.el.classList.add('k-shake')
    }
  }
  seen = view
})
