// Muestrario de soldados, con su ropa y sus caras: npm run dev y abrir /muestra.html. No forma parte del juego.
import { setBoard } from '../src/sim/board'
import { Sim } from '../src/sim/sim'
import { FLAT, Terrain } from '../src/sim/terrain'
import { Controls } from '../src/view/controls'
import { Mood } from '../src/view/faces'
import { View } from '../src/view/scene'
import { Vector3 } from 'three'

const ERAS: [string, string[]][] = [
  ['Campesinos', ['punos', 'garrote', 'garrote', 'punos', 'garrote', 'punos']],
  ['Medieval', ['espada', 'pica', 'arco', 'lanza', 'espada', 'arco']],
  ['Siglos XVII a XIX', ['canon-bala', 'canon-bala', 'canon-bala']],
  ['Hacia 1914', ['rifle', 'rifle', 'rifle', 'rifle', 'rifle', 'rifle']],
  ['Siglo XX', ['metralleta', 'bazooka', 'granada', 'metralleta', 'metralleta', 'granada']],
]
/** Metros entre épocas. */
const GAP = 8
/** Cada expresión, y con qué arma se enseña. */
const MOODS: [Mood, string, string][] = [
  [Mood.Calm, 'Tranquilo', 'garrote'], [Mood.Focus, 'Apunta', 'metralleta'], [Mood.Anger, 'Ira', 'espada'], [Mood.Shout, 'Ira, al golpear', 'garrote'], [Mood.Thrill, 'Adrenalina', 'metralleta'],
  [Mood.Joy, 'Victoria', 'punos'], [Mood.Fear, 'Miedo', 'arco'], [Mood.Hurt, 'Herido', 'metralleta'], [Mood.Dying, 'Moribundo', 'punos'], [Mood.Dead, 'Muerto', 'arco'],
  [Mood.Weary, 'Agotado', 'espada'],
]
/** Caras por fila. */
const ROW = 6
/** Fila donde están las caras. */
const FACES_Z = 16
setBoard(1)
const view = new View(document.getElementById('stage')!)
new Controls(view)
view.setColors('#e5432d', '#2456e6')
view.setLevel('detallados')
const terrain = new Terrain(FLAT)
view.setTerrain(terrain)

let id = 0, walking = false
const at = (team: 0 | 1, weapon: string, x: number, z: number, shield = false) => ({ id: id++, team, weapon, count: 1, shield, rect: { x0: x, x1: x, z0: z, z1: z } })
const squads = ERAS.flatMap(([, w], e) => w.flatMap((g, k) => ([0, 1] as const).map(t => at(t, g, (e - 2) * GAP + ((k % 3) - 1) * (g === 'canon-bala' ? 2.2 : 1.6), (t ? -1 : 1) * 1.7 + (k > 2 ? -0.8 : 0.8), g === 'espada'))))
MOODS.forEach(([, , g], k) => { for (const t of [0, 1] as const) squads.push(at(t, g, (k % ROW - 2.5) * 1.3 + t * 0.55, FACES_Z + (k >= ROW ? 2.6 : 0))) })
const sim = new Sim({ squads, terrain, friendlyFire: false, fleeRatio: 9, seed: 3 })
sim.heading.fill(-0.25)
// El simulador ordena por bandos: cada cara se reconoce por el sitio.
const kinds = Array.from({ length: sim.n }, (_, i) => sim.z[i] < FACES_Z - 2 ? Mood.Calm : MOODS[(sim.z[i] > FACES_Z + 0.8 ? ROW : 0) + Math.max(0, Math.min(ROW - 1, Math.round((sim.x[i] - 0.28) / 1.3 + 2.5)))][0])
view.moods = i => kinds[i]
const labels = MOODS.map(([, name], k) => {
  const e = document.createElement('span'); e.className = 'label'; e.textContent = name; document.body.append(e)
  return { e, p: new Vector3((k % ROW - 2.5) * 1.3 + 0.28, k >= ROW ? 0 : 2.5, FACES_Z + (k >= ROW ? 2.95 : 0)) }
})
let faces = false
view.pitch = 0.5; view.yaw = -0.35

const bar = document.getElementById('bar')!
const button = (text: string, on: () => void, pressed?: () => boolean) => {
  const b = document.createElement('button')
  b.textContent = text
  const show = () => { if (pressed) b.setAttribute('aria-pressed', String(pressed())) }
  b.onclick = () => { on(); for (const f of all) f() }
  all.push(show); bar.append(b)
}
const all: (() => void)[] = []
const look = (x: number, zoom: number, z = 0) => { faces = z > 0; view.setZoom(zoom); view.zoom = zoom; view.look.set(x, 0, z) }
ERAS.forEach(([name], e) => button(name, () => look((e - 2) * GAP, 11)))
button('Caras', () => { look(0.3, 14, FACES_Z - 1.4); view.yaw = -0.2 })
button('Todos', () => look(0, 3.6))
for (const [name, l] of [['Detallados', 'detallados'], ['Vestidos', 'vestidos'], ['Figuras', 'figuras'], ['Sencillo', 'sencillo']] as const) button(name, () => view.setLevel(l), () => view.level === l)
button('Andar', () => { walking = !walking; sim.vx.fill(walking ? 2 : 0) }, () => walking)
for (const f of all) f()
look(0, 3.6)
Object.assign(window, { view, sim, look })
let last = performance.now()
const frame = (now: number) => {
  if (walking) sim.time += Math.min(0.1, (now - last) / 1000)
  last = now
  view.render(sim, 1, 0)
  for (const { e, p } of labels) {
    const v = p.clone().project(view.camera)
    e.style.display = faces ? '' : 'none'
    e.style.transform = `translate(${(v.x + 1) / 2 * innerWidth}px, ${(1 - v.y) / 2 * innerHeight}px) translate(-50%, 0)`
  }
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
