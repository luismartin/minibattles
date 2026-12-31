import { BOARD, HALF_X, HALF_Z } from './board'
import { ARMOR, type ArmorId } from './armor'
import { mountInfo, type MountId } from './mounts'
import { WEAPONS } from './weapons'

export interface Rect { x0: number; z0: number; x1: number; z1: number }
export interface Squad { id: number; team: 0 | 1; weapon: string; count: number; rect: Rect; mount?: MountId; shield?: boolean; /** Formación cerrada; sin indicar, solo los piqueros. */ tight?: boolean; /** Con oficiales y estandartes. */ lead?: boolean; armor?: ArmorId }
/** ¿Lucha en formación cerrada? Solo a pie y cuerpo a cuerpo. */
export const isTight = (q: Pick<Squad, 'weapon' | 'mount' | 'tight'>) => canTight(q) && (q.tight ?? q.weapon === 'pica')
export const canTight = (q: Pick<Squad, 'weapon' | 'mount'>) => (!q.mount || q.mount === 'foot') && WEAPONS.some(w => w.id === q.weapon && w.kind === 'melee')

/** La armadura que lleva, como posición en `ARMOR`. Los artilleros, ninguna: no cargan con ella y con la pieza. */
export const armorOf = (q: Pick<Squad, 'weapon' | 'armor'>) => (isEngine(q.weapon) ? 0 : Math.max(0, ARMOR.findIndex(a => a.id === q.armor)))
/** Los artilleros van cada uno con su pieza: ni oficial ni estandarte. */
export const canLead = (q: Pick<Squad, 'weapon'>) => !isEngine(q.weapon)
/** Soldados a cargo de cada oficial, con un estandarte a pocos metros. Una tropa de menos de `LED` no los tiene. */
const CHARGE = 150, LED = 6, APART = 7
/** Desde cuántos soldados va a caballo el oficial de una tropa de infantería, y con qué armas: la de línea. Los tiradores sueltos y las turbas lo llevan a pie. */
const RIDES = 100, LINE = ['espada', 'pica', 'rifle']
export const canRide = (q: Pick<Squad, 'weapon' | 'mount' | 'count'>) => (!q.mount || q.mount === 'foot') && q.count >= RIDES && LINE.includes(q.weapon)
/** Quiénes mandan en una tropa ya colocada: por cada oficial, su puesto y el del estandarte, repartidos a lo largo de la formación y en su centro. */
export function leaders(spots: { x: number; z: number }[]): [officer: number, banner: number][] {
  if (spots.length < LED) return []
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
  for (const p of spots) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z) }
  const pairs = Math.max(1, Math.round(spots.length / CHARGE)), wide = x1 - x0 > z1 - z0, used = new Set<number>()
  const nearest = (x: number, z: number) => {
    let best = -1, d = Infinity
    spots.forEach((p, i) => { const e = Math.hypot(p.x - x, p.z - z); if (e < d && !used.has(i)) { d = e; best = i } })
    used.add(best)
    return best
  }
  return Array.from({ length: pairs }, (_, k) => {
    const t = (k + 0.5) / pairs, x = wide ? x0 + (x1 - x0) * t : (x0 + x1) / 2, z = wide ? (z0 + z1) / 2 : z0 + (z1 - z0) * t
    return [nearest(x, z), nearest(x + (wide ? APART : 0), z + (wide ? 0 : APART))]
  })
}

const MARGIN = 0.6

/** Una pieza de artillería necesita sitio a su alrededor. */
const ENGINE_GAP = 3.2
export const isEngine = (weapon: string) => WEAPONS.some(w => w.id === weapon && w.engine)
/** Separación entre los soldados de una tropa. */
export const gapOf = (q: Pick<Squad, 'weapon' | 'mount'>) => (isEngine(q.weapon) ? ENGINE_GAP : mountInfo(q.mount).gap)

const fit = (a: number, b: number, need: number, half: number): [number, number] => {
  const lim = half - MARGIN
  let lo = Math.max(-lim, Math.min(a, b)), hi = Math.min(lim, Math.max(a, b))
  lo = Math.min(lo, lim); hi = Math.max(hi, -lim)
  if (hi - lo < need) {
    const c = (lo + hi) / 2
    lo = c - need / 2; hi = c + need / 2
    if (lo < -lim) { hi += -lim - lo; lo = -lim }
    if (hi > lim) { lo = Math.max(-lim, lo - (hi - lim)); hi = lim }
  }
  return [lo, hi]
}

/**
 * Reparte `count` soldados en filas dentro del rectángulo. Si no caben
 * hombro con hombro, el rectángulo crece hasta que caben.
 */
export function formation(rect: Rect, count: number, gap = 0.85): { x: number; z: number }[] {
  let w = Math.max(Math.abs(rect.x1 - rect.x0), 0.5)
  let d = Math.max(Math.abs(rect.z1 - rect.z0), 0.5)
  const need = Math.sqrt((count * gap * gap) / (w * d))
  if (need > 1) { w *= need; d *= need }
  w = Math.min(w, BOARD.width - 2 * MARGIN)
  d = Math.min(Math.max(d, (count * gap * gap) / w), BOARD.depth - 2 * MARGIN)
  const [x0, x1] = fit(rect.x0, rect.x1, w, HALF_X)
  const [z0, z1] = fit(rect.z0, rect.z1, d, HALF_Z)
  w = x1 - x0; d = z1 - z0

  const cols = Math.max(1, Math.min(count, Math.round(Math.sqrt((count * w) / d))))
  const rows = Math.ceil(count / cols)
  const out: { x: number; z: number }[] = []
  for (let i = 0; i < count; i++) {
    const r = Math.floor(i / cols)
    const inRow = r === rows - 1 ? count - r * cols : cols
    out.push({
      x: x0 + (w * ((i % cols) + 0.5)) / inRow,
      z: z0 + (d * (r + 0.5)) / rows,
    })
  }
  return out
}

const gapBetween = (a: Rect, b: Rect) =>
  Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.z0 - b.z1, b.z0 - a.z1))

/** Recoloca las tropas en rectángulos al azar, sin solapes y con hueco entre enemigos si cabe. */
export function randomLayout(squads: Squad[], rnd: () => number = Math.random): Squad[] {
  const placed: Squad[] = []
  // Las tropas grandes primero: son las que menos sitio encuentran.
  for (const q of [...squads].sort((a, b) => b.count - a.count)) {
    let best: Rect | undefined, bestScore = -Infinity
    for (let k = 0; k < 150; k++) {
      const area = q.count * Math.max(1, gapOf(q) ** 2 * 1.1) * (1 + rnd() * 1.5 * (1 - k / 150))
      const aspect = Math.exp((rnd() - 0.5) * 2.8)
      const w = Math.min(BOARD.width - 4, Math.max(1, Math.sqrt(area * aspect)))
      const d = Math.min(BOARD.depth - 4, Math.max(1, area / w))
      const x0 = -HALF_X + 2 + rnd() * (BOARD.width - 4 - w), z0 = -HALF_Z + 2 + rnd() * (BOARD.depth - 4 - d)
      const rect = { x0, z0, x1: x0 + w, z1: z0 + d }
      let score = 0
      for (const p of placed) {
        const g = gapBetween(rect, p.rect), want = p.team === q.team ? 1.5 : 18
        if (g < want) score -= (want - g) * (g === 0 ? 4 : 1)
      }
      if (score > bestScore) { bestScore = score; best = rect }
      if (score === 0) break
    }
    placed.push({ ...q, rect: best! })
  }
  return squads.map(q => placed.find(p => p.id === q.id)!)
}
