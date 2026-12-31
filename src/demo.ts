/**
 * Batallas al azar para la demostración. Como la simulación, no depende de Three.js ni del navegador.
 * Cada clase de batalla fija qué se enfrenta a qué; el azar pone el resto.
 */
import { HALF_X, HALF_Z, setBoard } from './sim/board'
import { gapOf, randomLayout, type Rect, type Squad } from './sim/formation'
import { isEngine } from './sim/formation'
import type { ArmorId } from './sim/armor'
import type { MountId } from './sim/mounts'
import { WEAPONS } from './sim/weapons'
import { WEATHER, type WeatherId } from './sim/weather'
import { LANDS, type Land } from './presets'

/** Segundos de descanso entre batallas. */
export const REST = 10
/** Segundos de batalla tras los que se da por acabada sin vencedor: una que no termina pararía la demostración. */
export const LIMIT = 240

export interface Rules { friendlyFire: boolean; fleeRatio: number; escape: boolean; pauses: Record<string, number> }
export interface Show { kind: string; plan: Plan; land: string; weather: WeatherId; ground: Land; scale: number; seed: number; squads: Squad[]; rules: Rules }

type Rnd = () => number
/** `share`: parte de la fuerza de su ejército. `wings`: se reparte entre los dos flancos. */
interface Troop { weapon: string; share: number; mount?: MountId; shield?: boolean; tight?: boolean; lead?: boolean; armor?: ArmorId; wings?: boolean }
type Plan = 'frente' | 'azar' | 'emboscada' | 'cerco'
interface Kind {
  name: string
  /** Soldados entre los dos bandos, de menos a más. */
  size: [number, number]
  lands: string[]
  plans: Plan[]
  /** Distancia de cada vanguardia al centro, en metros. */
  gap?: [number, number]
  /** Fuerza del segundo ejército respecto al primero para que la batalla salga reñida; se ajusta con `npm run medir -- demo`. */
  edge: number
  /** La misma relación cuando el primero rodea al segundo, si cambia. */
  ring?: number
  /** Cuánto se rebaja además el segundo si lleva mando, porque aquí sus muros o sus cuadros le valen mucho más. */
  drill?: number
  /** Y lo que cambia la fuerza del segundo con cada clima que favorece a uno de los dos. */
  sway?: Partial<Record<WeatherId, number>>
  /** Armas que aquí disparan más despacio, para que no acaben en segundos: cuántas veces más. */
  slow?: Record<string, number>
  /** Los dos ejércitos. En una emboscada o un cerco, el primero es el que ataca desde fuera. */
  armies: (r: Rnd) => [Troop[], Troop[]]
}

/** Cuánto vale un soldado de cada clase frente a uno con espada. */
const WORTH: Record<string, number> = {
  punos: 0.4, garrote: 0.8, espada: 1, pica: 0.95, lanza: 1.1, arco: 1, rifle: 3, metralleta: 6, granada: 3.5, bazooka: 6,
  catapulta: 14, 'catapulta-fuego': 14, 'canon-bala': 18, 'canon-granada': 35, canon: 60,
}
const CLAD = { none: 1, light: 1.04, heavy: 1.08 }
const RIDE = { foot: 1, horse: 2.2, elephant: 14 }
/** Lo que aporta el mando: más a quien con él forma muros de escudos o cuadros de picas. */
const charge = (t: Troop) => (!t.lead ? 1 : t.mount === 'horse' || t.mount === 'elephant' ? 1.04 : t.shield ? 1.2 : t.weapon === 'pica' ? 1.12 : 1.04)
const worth = (t: Troop) => WORTH[t.weapon] * RIDE[t.mount ?? 'foot'] * (t.shield ? 1.3 : 1) * charge(t) * CLAD[t.armor ?? 'none']

const pick = <T>(r: Rnd, list: readonly T[]) => list[Math.min(list.length - 1, Math.floor(r() * list.length))]
const between = (r: Rnd, a: number, b: number) => a + (b - a) * r()
const OPEN = ['Llanura', 'Colinas', 'Pedregal'], ALL = Object.keys(LANDS)

export const KINDS: Kind[] = [
  {
    name: 'Choque de infantería', size: [240, 1000], lands: ALL, plans: ['frente', 'frente', 'azar'], edge: 1,
    armies: r => {
      const side = (): Troop[] => [{ weapon: pick(r, ['espada', 'espada', 'garrote']), share: 6, shield: r() < 0.3 }, { weapon: pick(r, ['garrote', 'lanza', 'pica']), share: 2 }, { weapon: 'arco', share: between(r, 1, 3) }]
      return [side(), side()]
    },
  },
  {
    name: 'Muro de escudos', size: [260, 800], lands: ['Llanura', 'Colinas', 'Bosque', 'Montaña'], plans: ['frente'], edge: 1.13,
    armies: r => [[{ weapon: 'espada', share: 5, shield: true, tight: true }, { weapon: 'arco', share: 2 }], [{ weapon: 'garrote', share: 3 }, { weapon: 'espada', share: 3 }, { weapon: pick(r, ['arco', 'lanza']), share: 2 }]],
  },
  {
    name: 'Falange de picas', size: [260, 900], lands: OPEN, plans: ['frente'], edge: 1,
    armies: r => [[{ weapon: 'pica', share: 5 }, { weapon: pick(r, ['lanza', 'arco']), share: 2 }], [{ weapon: 'espada', share: 5, shield: r() < 0.5 }, { weapon: 'espada', share: 1, mount: 'horse', wings: true }]],
  },
  {
    name: 'Carga de caballería', size: [240, 750], lands: [...OPEN, 'Aldea'], plans: ['frente', 'frente', 'cerco'], gap: [20, 28], edge: 0.97, ring: 1.1, drill: 0.8, sway: { mud: 0.93, storm: 0.94 },
    armies: r => [[{ weapon: pick(r, ['espada', 'espada', 'pica']), share: 6, mount: 'horse' }], [{ weapon: 'pica', share: 3 }, { weapon: 'espada', share: 4, shield: r() < 0.5 }, { weapon: 'arco', share: 2 }]],
  },
  {
    name: 'Choque de caballerías', size: [120, 420], lands: OPEN, plans: ['frente', 'azar'], gap: [22, 32], edge: 1,
    armies: r => {
      const side = (): Troop[] => [{ weapon: 'espada', share: 5, mount: 'horse' }, { weapon: pick(r, ['lanza', 'pica', 'arco']), share: 2, mount: 'horse', wings: true }]
      return [side(), side()]
    },
  },
  {
    name: 'Arqueros a caballo', size: [220, 620], lands: ['Llanura', 'Colinas'], plans: ['frente', 'cerco'], gap: [22, 30], edge: 1.08, drill: 0.75, sway: { rain: 1.02, mud: 0.845, fog: 1.05, storm: 1.05 },
    armies: () => [[{ weapon: 'arco', share: 4, mount: 'horse' }, { weapon: 'espada', share: 2, mount: 'horse', wings: true }], [{ weapon: 'espada', share: 5, shield: true }, { weapon: 'arco', share: 2 }]],
  },
  {
    name: 'Elefantes de guerra', size: [200, 650], lands: [...OPEN, 'Bosque'], plans: ['frente'], gap: [18, 26], edge: 0.47,
    armies: r => [[{ weapon: pick(r, ['arco', 'lanza']), share: 4, mount: 'elephant' }, { weapon: 'espada', share: 3 }], [{ weapon: 'lanza', share: 2 }, { weapon: 'pica', share: 3 }, { weapon: 'espada', share: 2, mount: 'horse', wings: true }]],
  },
  {
    name: 'Asedio con catapultas', size: [240, 800], lands: ['Aldea', 'Colinas', 'Llanura'], plans: ['frente'], gap: [18, 24], edge: 0.76,
    armies: r => [[{ weapon: 'espada', share: 5, shield: r() < 0.5 }, { weapon: 'catapulta', share: 1.5 }, { weapon: 'catapulta-fuego', share: 1.5 }], [{ weapon: 'espada', share: 5 }, { weapon: 'arco', share: 2 }]],
  },
  {
    name: 'Mosquetes y cañones', size: [180, 560], lands: OPEN, plans: ['frente'], gap: [26, 34], slow: { rifle: 2.6 }, edge: 0.88,
    armies: r => [[{ weapon: 'rifle', share: 5 }, { weapon: 'canon-bala', share: 1.5 }], [{ weapon: 'rifle', share: 3 }, { weapon: 'espada', share: 3, mount: 'horse', wings: r() < 0.6 }, { weapon: 'canon-bala', share: 1 }]],
  },
  {
    name: 'Duelo de artillería', size: [200, 700], lands: ['Colinas', 'Aldea', 'Montaña'], plans: ['frente'], gap: [18, 26], edge: 1,
    armies: r => {
      const side = (): Troop[] => [{ weapon: 'espada', share: 5 }, { weapon: pick(r, ['canon-bala', 'canon-granada', 'catapulta']), share: 2.5 }]
      return [side(), side()]
    },
  },
  {
    name: 'Guerra moderna', size: [160, 420], lands: ['Aldea', 'Colinas', 'Bosque', 'Montaña'], plans: ['frente', 'azar'], gap: [40, 48], slow: { rifle: 3, metralleta: 3, granada: 1.5, bazooka: 2 }, edge: 1,
    armies: r => {
      const side = (): Troop[] => [{ weapon: pick(r, ['metralleta', 'rifle']), share: 5 }, { weapon: 'granada', share: 1.5 }, { weapon: pick(r, ['bazooka', 'canon', 'rifle']), share: 1.5 }]
      return [side(), side()]
    },
  },
  {
    name: 'Metralletas contra una turba', size: [450, 1100], lands: [...OPEN, 'Aldea'], plans: ['frente', 'cerco'], gap: [20, 30], edge: 0.65, ring: 0.89, sway: { mud: 0.91, fog: 1.1 },
    armies: r => [[{ weapon: 'punos', share: 4 }, { weapon: 'garrote', share: 3 }], [{ weapon: 'espada', share: 3, shield: true, tight: true }, { weapon: pick(r, ['metralleta', 'rifle']), share: 4 }]],
  },
  {
    name: 'Emboscada', size: [240, 700], lands: ['Bosque', 'Montaña', 'Pedregal'], plans: ['emboscada'], edge: 0.95, sway: { rain: 0.97, storm: 0.96 },
    armies: r => [[{ weapon: 'garrote', share: 3 }, { weapon: 'espada', share: 2 }, { weapon: pick(r, ['arco', 'lanza']), share: 1 }], [{ weapon: 'espada', share: 5, shield: true }, { weapon: 'pica', share: 1 }]],
  },
  {
    name: 'Cercados', size: [240, 700], lands: ALL, plans: ['cerco'], edge: 1.02, sway: { mud: 0.94 },
    armies: r => [[{ weapon: 'espada', share: 4 }, { weapon: 'garrote', share: 2 }], [{ weapon: 'pica', share: 3 }, { weapon: 'espada', share: 3, shield: true }, { weapon: pick(r, ['arco', 'lanza']), share: 2 }]],
  },
  {
    name: 'Escaramuza', size: [50, 120], lands: ALL, plans: ['frente', 'azar'], gap: [11, 16], edge: 1,
    armies: r => {
      const side = (): Troop[] => [{ weapon: 'espada', share: 4, shield: r() < 0.4 }, { weapon: pick(r, ['garrote', 'pica', 'lanza', 'arco']), share: 2 }]
      return [side(), side()]
    },
  },
  {
    name: 'Un poco de todo', size: [320, 1000], lands: ALL, plans: ['frente', 'azar'], edge: 1,
    armies: r => {
      const side = (): Troop[] => [
        { weapon: 'pica', share: 2 }, { weapon: 'espada', share: 3, shield: true }, { weapon: 'espada', share: 2, mount: 'horse', wings: true },
        { weapon: 'arco', share: 2 }, { weapon: pick(r, ['catapulta', 'catapulta-fuego', 'canon-bala']), share: 1 },
        ...(r() < 0.4 ? [{ weapon: 'lanza', share: 1, mount: 'elephant' as const }] : []),
      ]
      return [side(), side()]
    },
  },
]

/** Reparte una fuerza entre las tropas y la pasa a número de soldados. */
function muster(troops: Troop[], force: number) {
  const all = troops.reduce((s, t) => s + t.share, 0)
  return troops.map(t => ({ ...t, count: Math.max(1, Math.round((force * t.share) / all / worth(t))) }))
}

/** Tropa sin colocar, y un rectángulo en ejes de batalla: `u` va de un ejército al otro y `v`, a lo ancho. */
type Unit = Omit<Squad, 'id' | 'rect'>
type Spot = [unit: Unit, u0: number, u1: number, v0: number, v1: number]

/** Sitio que pide una tropa, con algo de holgura, para un ancho dado. */
const depth = (q: Unit, count: number, width: number) => Math.max(gapOf(q), (count * gapOf(q) ** 2 * 1.25) / width)

/** Un ejército en filas, de la vanguardia a la retaguardia, con las alas a los lados de la primera. */
function ranks(units: (Unit & { wings?: boolean })[], front: number, half: number, slide: number, halfU: number, halfV: number): Spot[] {
  const s = units[0].team ? 1 : -1, out: Spot[] = [], core = units.filter(u => !u.wings), wings = units.filter(u => u.wings)
  // Si no caben a lo largo, las filas se ensanchan.
  const room = halfU - 2 - front, need = (w: number) => core.reduce((sum, u) => sum + depth(u, u.count, w * 2) + 2, 0)
  while (half < halfV - 2 && need(half) > room) half += 1
  const c = Math.max(-1, Math.min(1, slide)) * Math.max(0, halfV - 2 - half)
  let u = front
  for (const q of core) {
    const d = depth(q, q.count, half * 2)
    out.push([q, s * u, s * (u + d), c - half, c + half])
    u += d + 2
  }
  // A cada lado, media ala; si el tablero no da para tanto, detrás de todos.
  for (const q of wings) for (const side of [-1, 1]) {
    const count = side < 0 ? Math.floor(q.count / 2) : Math.ceil(q.count / 2), edge = c + side * (half + 2), wide = Math.min(14, halfV - 1 - Math.abs(edge) * Math.sign(edge * side))
    if (!count) continue
    if (wide >= 5) out.push([{ ...q, count }, s * front, s * (front + depth(q, count, wide)), edge, edge + side * wide])
    else { const d = depth(q, count, half - 1); out.push([{ ...q, count }, s * u, s * (u + d), c + side, c + side * half]) }
  }
  return out
}

/** Los de fuera, repartidos por varios lados alrededor de los de dentro. */
function around(outer: Unit[], inner: Unit[], sides: number, far: number, slim: number, halfU: number, halfV: number): Spot[] {
  const out: Spot[] = []
  // Los de dentro, en franjas a lo largo; las tropas de alcance, en el centro.
  const len = inner.reduce((s, q) => s + q.count * gapOf(q) ** 2 * 1.4, 0) / slim
  const reach = len / 2
  for (let k = 0; k < sides; k++) {
    const across = k < 2, s = k % 2 ? 1 : -1
    let at = (across ? slim / 2 : reach) + far
    const half = across ? Math.min(halfU - 4, Math.max(reach, 14)) : Math.min(halfV - 4, 14)
    for (const q of outer) {
      const count = Math.floor(q.count / sides) + (k < q.count % sides ? 1 : 0)
      if (!count) continue
      const d = depth(q, count, half * 2)
      out.push(across ? [{ ...q, count }, -half, half, s * at, s * (at + d)] : [{ ...q, count }, s * at, s * (at + d), -half, half])
      at += d + 1.5
    }
  }
  let u = -reach
  for (const q of inner) { const d = (q.count * gapOf(q) ** 2 * 1.4) / slim; out.push([q, u, u + d, -slim / 2, slim / 2]); u += d }
  return out
}

/** Monta una batalla de una clase, con todo lo demás al azar y como mucho `most` soldados. Deja puesto el tamaño de su tablero. */
export function stage(kind: Kind, most: number, r: Rnd = Math.random, not = '', sky?: WeatherId): Show {
  const land = pick(r, kind.lands.filter(l => l !== not))
  const [lo, hi] = kind.size, total = Math.min(most, lo * (hi / lo) ** r()), plan = pick(r, kind.plans)
  // Los ejércitos cambian de lado y de color: el primero de la lista no siempre es el bando A.
  const first = r() < 0.5 ? 0 : 1, sides = kind.armies(r)
  // Oficiales y estandartes: casi siempre en los dos ejércitos o en ninguno, y de vez en cuando en uno solo.
  const chiefs = r(), led = chiefs < 0.5 ? [true, true] : chiefs < 0.6 ? [true, false] : chiefs < 0.7 ? [false, true] : [false, false]
  // Casi la mitad de las veces está despejado.
  const calm = r() < 0.45, other = pick(r, WEATHER.slice(1)).id, weather = sky ?? (calm ? 'clear' : other)
  const edge = ((plan === 'cerco' && kind.ring) || kind.edge) * (led[1] ? kind.drill ?? 1 : 1) * (kind.sway?.[weather] ?? 1)
  sides.forEach((t, i) => { if (led[i]) for (const q of t) q.lead = true })
  // Armaduras: un ejército va sin ellas, con ligeras o lo mejor armado que puede; la pesada, para quien pelea cuerpo a cuerpo.
  for (const army of sides) {
    const best = pick(r, ['none', 'light', 'light', 'heavy'] as const)
    for (const q of army) if (!isEngine(q.weapon) && best !== 'none') q.armor = best === 'heavy' && ['espada', 'pica', 'garrote'].includes(q.weapon) ? 'heavy' : 'light'
  }
  const units = (k: number) => {
    const count = (f: number) => sides.map((t, i) => muster(t, f * (i ? edge : 1)))
    let f = total
    // La fuerza que da ese número de soldados: cada uno vale lo suyo, así que se busca por tanteo.
    for (let i = 0; i < 12; i++) f *= total / count(f).flat().reduce((s, t) => s + t.count, 0)
    return count(f)[k].map(({ share: _, ...t }) => ({ ...t, mount: t.mount ?? 'foot', team: (k === 0 ? first : 1 - first) as 0 | 1 }))
  }
  const a = units(0), b = units(1)

  // Los tableros grandes, para quien los llena o los recorre a caballo.
  const wide = total > 600 || sides.flat().some(t => t.mount === 'horse' && t.share > 3)
  const scale = r() < (wide ? 0.5 : 0.2) ? 1.5 : 1
  const turned = plan === 'frente' && total < 450 * scale && r() < 0.35
  setBoard(scale)
  const halfU = turned ? HALF_Z : HALF_X, halfV = turned ? HALF_X : HALF_Z
  let squads: Squad[]
  const place = (spots: Spot[]) => spots.map(([{ wings: _, ...q }, u0, u1, v0, v1]: [Unit & { wings?: boolean }, number, number, number, number], i): Squad => {
    const u = { a: Math.min(u0, u1), b: Math.max(u0, u1) }, v = { a: Math.min(v0, v1), b: Math.max(v0, v1) }
    const rect: Rect = turned ? { x0: v.a, x1: v.b, z0: u.a, z1: u.b } : { x0: u.a, x1: u.b, z0: v.a, z1: v.b }
    return { ...q, id: i + 1, rect }
  })
  if (plan === 'frente') {
    const [near, far] = kind.gap ?? [13, 22], slide = r() < 0.4 ? between(r, -0.5, 0.5) : 0
    squads = place([a, b].flatMap((army, k) => ranks(army, between(r, near, far) * (turned ? 0.8 : 1), Math.min(halfV - 3, between(r, 0.7, 1.1) * Math.sqrt(army.reduce((s, q) => s + q.count * gapOf(q) ** 2, 0)) + 6), k ? -slide : slide, halfU, halfV)))
  } else if (plan === 'azar') {
    squads = randomLayout([...a, ...b].map(({ wings: _, ...q }, i) => ({ ...q, id: i + 1, rect: { x0: 0, z0: 0, x1: 1, z1: 1 } })), r)
  } else squads = place(around(a, b, plan === 'emboscada' ? 2 : 4, between(r, 13, 17), plan === 'emboscada' ? 10 : 18, halfU, halfV))

  const base = LANDS[land], some = (n: number, max: number) => Math.min(max, Math.round(n * between(r, 0.6, 1.4)))
  const shooters = WEAPONS.filter(x => x.kind !== 'melee'), pace = between(r, 0.8, 1.35)
  return {
    kind: kind.name, plan, land, weather, scale, seed: Math.floor(r() * 1e9), squads,
    ground: { relief: Math.min(1, base.relief * between(r, 0.7, 1.3)), trees: some(base.trees, 120), rocks: some(base.rocks, 40), houses: some(base.houses, 12) },
    rules: {
      friendlyFire: r() < 0.75, fleeRatio: +between(r, 1.6, 3).toFixed(1), escape: r() < 0.8,
      pauses: Object.fromEntries(shooters.map(x => [x.id, +(x.cooldown * Math.min(3, pace * between(r, 0.9, 1.1) * (kind.slow?.[x.id] ?? 1))).toFixed(1)])),
    },
  }
}

/** El programa de la demostración: cada llamada da la batalla siguiente. Pasan todas las clases antes de repetir una, y nunca hay dos seguidas iguales. */
export function programme(r: Rnd = Math.random): (most: number) => Show {
  let bag: Kind[] = [], last: Show | null = null
  return most => {
    if (!bag.length) bag = [...KINDS]
    const next = pick(r, bag.filter(k => k.name !== last?.kind))
    bag = bag.filter(k => k !== next)
    return (last = stage(next, most, r, last?.land))
  }
}
