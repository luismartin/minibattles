/** Relieve y obstáculos. Sin dependencias de dibujo: la vista lee `heights` y `props`. */
import { CELL, COLS, HALF_X, HALF_Z, ROWS, TILE, TX, TZ } from './board'

export interface TerrainConfig { seed: number; relief: number; trees: number; rocks: number; houses: number; paths?: Point[][] }
export interface Point { x: number; z: number }
export interface Road { pts: Point[]; w: number }
export const FLAT: TerrainConfig = { seed: 1, relief: 0, trees: 0, rocks: 0, houses: 0 }

export interface Prop {
  kind: 'tree' | 'rock' | 'house'
  x: number; y: number; z: number
  h: number
  /** Radio si es redondo; 0 si es una caja alineada con el tablero. */
  r: number
  hw: number; hd: number
  rot: number
  /** Resistencia a explosivos. Las rocas son indestructibles. */
  hp: number
  /** Edificio que ha perdido la planta alta. */
  broken: boolean
  /** Derribado: ya no estorba. Un edificio deja escombros y un árbol cae hacia `dir`. */
  down: boolean
  dir: number
  /** Altura del tejado a dos aguas; 0 si es plano. La cumbrera sigue el lado largo. */
  gable: number
  /** Está ardiendo; y si ya se ha tiznado. */
  burning: boolean
  charred: boolean
}

/** Ancho de los caminos y de los ramales que llevan a casas aisladas. */
const ROAD_W = 4, LANE_W = 2.6
/** Distancia desde la que se nota que hay un camino cerca. */
const ROAD_REACH = 7

/** Altura que conserva un edificio dañado. */
const BROKEN = 0.6
const newProp = (p: Pick<Prop, 'kind' | 'x' | 'y' | 'z' | 'h' | 'r' | 'hw' | 'hd' | 'rot'>, gable = 0): Prop => ({
  ...p, hp: fullHp(p), broken: false, down: false, dir: 0, gable, burning: false, charred: false,
})
const fullHp = (p: Pick<Prop, 'kind' | 'h' | 'hw' | 'hd'>) =>
  p.kind === 'rock' ? Infinity : p.kind === 'tree' ? 30 : 120 + p.hw * p.hd * 4 * p.h * 0.9

export const MAX_RELIEF = 11

/** Distancia a la que un soldado empieza a rodear un obstáculo. */
export const LOOKAHEAD = 3.5
const NONE: Prop[] = []

function rng(seed: number) {
  let s = seed | 0
  return () => {
    let t = (s = (s + 0x6d2b79f5) | 0)
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function noise(seed: number, size: number) {
  const at = (i: number, j: number) => {
    let n = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(seed, 1274126177)
    n = Math.imul(n ^ (n >>> 13), 1103515245)
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296
  }
  const ease = (t: number) => t * t * (3 - 2 * t)
  return (x: number, z: number) => {
    const u = x / size, v = z / size, i = Math.floor(u), j = Math.floor(v), a = ease(u - i), b = ease(v - j)
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b
  }
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

export class Terrain {
  readonly heights = new Float32Array((TX + 1) * (TZ + 1))
  readonly props: Prop[] = []
  /** Caminos: los dibujados o, si no hay, la calle de la aldea; y los ramales a casas aisladas. */
  readonly roads: Road[] = []
  private readonly segs: { x: number; z: number; ux: number; uz: number; len: number; w: number }[] = []
  /** Por metro cuadrado: tramo más cercano y distancia a su eje. */
  private readonly segAt = new Int16Array(HALF_X * 2 * HALF_Z * 2).fill(-1)
  private readonly segDist = new Float32Array(HALF_X * 2 * HALF_Z * 2).fill(Infinity)
  readonly flat: boolean
  private buckets: Prop[][] = []
  /** Escombros: se pueden cruzar, pero despacio. */
  rubble: Prop[] = []
  /** Obstáculos bastante grandes para tapar la vista (los troncos no). */
  private masses: Prop[] = []

  constructor(readonly cfg: TerrainConfig) {
    this.flat = cfg.relief <= 0
    if (!this.flat) {
      const big = noise(cfg.seed, 30), mid = noise(cfg.seed + 7, 14)
      for (let j = 0; j <= TZ; j++) for (let i = 0; i <= TX; i++) {
        const x = i * TILE, z = j * TILE
        // Por debajo del umbral queda llano: colinas sueltas sobre una planicie.
        const n = big(x, z) * 0.8 + mid(x, z) * 0.2
        this.heights[j * (TX + 1) + i] = Math.pow(Math.max(0, (n - 0.34) / 0.6), 1.25) * MAX_RELIEF * cfg.relief
      }
    }
    this.place()
    this.index()
  }

  /** Deja todo en pie otra vez, para empezar una batalla nueva. */
  restore() {
    let touched = false
    for (const p of this.props) {
      if (p.broken) p.h /= BROKEN
      p.burning = p.charred = false
      if (p.broken || p.down) touched = true
      p.broken = p.down = false
      p.hp = fullHp(p)
    }
    this.rubble = []
    if (touched) this.index()
  }

  /** Aplica daño estructural; devuelve lo que ha pasado, si ha pasado algo visible. */
  damage(p: Prop, amount: number, dir: number): 'broken' | 'down' | null {
    if (p.down) return null
    p.hp -= amount
    if (p.hp <= 0) {
      p.down = true; p.dir = dir
      if (p.kind === 'house') this.rubble.push(p)
      this.buckets = this.buckets.map(b => (b.includes(p) ? b.filter(q => q !== p) : b))
      return 'down'
    }
    if (p.kind === 'house' && !p.broken && p.hp < fullHp(p) * 0.5) {
      p.broken = true; p.h *= BROKEN
      return 'broken'
    }
    return null
  }

  private index() {
    this.masses = this.props.filter(p => p.kind !== 'tree')
    this.buckets = Array.from({ length: COLS * ROWS }, () => NONE)
    const reach = LOOKAHEAD + 1
    for (const p of this.props) {
      const ex = (p.r || p.hw) + reach, ez = (p.r || p.hd) + reach
      for (let r = this.bz(p.z - ez); r <= this.bz(p.z + ez); r++)
        for (let c = this.bx(p.x - ex); c <= this.bx(p.x + ex); c++) {
          const k = r * COLS + c
          if (this.buckets[k] === NONE) this.buckets[k] = []
          this.buckets[k].push(p)
        }
    }
  }

  private bx(x: number) { return clamp(Math.floor((x + HALF_X) / CELL), 0, COLS - 1) }
  private bz(z: number) { return clamp(Math.floor((z + HALF_Z) / CELL), 0, ROWS - 1) }
  /** Obstáculos cercanos a un punto. */
  around(x: number, z: number): readonly Prop[] { return this.buckets[this.bz(z) * COLS + this.bx(x)] }

  height(x: number, z: number): number {
    if (this.flat) return 0
    const gx = clamp((x + HALF_X) / TILE, 0, TX - 1e-4), gz = clamp((z + HALF_Z) / TILE, 0, TZ - 1e-4)
    const i = Math.floor(gx), j = Math.floor(gz), u = gx - i, v = gz - j, o = j * (TX + 1) + i, H = this.heights
    const b = H[o + 1], c = H[o + TX + 1]
    if (u + v <= 1) return H[o] + u * (b - H[o]) + v * (c - H[o])
    const d = H[o + TX + 2]
    return d + (1 - u) * (c - d) + (1 - v) * (b - d)
  }

  private place() {
    const { seed, houses, rocks, trees } = this.cfg
    // Un generador por tipo: al mover un control, los demás objetos no cambian de sitio.
    const gap = (x: number, z: number, hw: number, hd: number, want: number, treeWant = want) => this.props.every(p => {
      const w = p.kind === 'tree' ? treeWant : want
      return Math.hypot(Math.max(0, Math.abs(p.x - x) - (p.r || p.hw) - hw), Math.max(0, Math.abs(p.z - z) - (p.r || p.hd) - hd)) >= w
    })
    for (const pts of this.cfg.paths ?? []) this.pave(pts, ROAD_W)
    let rnd = rng(seed + 11)
    if (houses > 1) this.village(houses, gap)
    else for (let n = 0; n < houses; n++) for (let k = 0; k < 80; k++) {
      const hw = 2.5 + rnd() * 2.5, hd = 2.5 + rnd() * 2, h = 3.5 + rnd() * 3.5
      const x = (rnd() * 2 - 1) * (HALF_X - hw - 5), z = (rnd() * 2 - 1) * (HALF_Z - hd - 5)
      if (!gap(x, z, hw, hd, 7) || !this.offRoad(x, z, hw, hd, 1)) continue
      this.build(x, z, hw, hd, h)
      break
    }
    rnd = rng(seed + 23)
    for (let n = 0; n < rocks; n++) for (let k = 0; k < 60; k++) {
      const r = 0.8 + rnd() * rnd() * 2, x = (rnd() * 2 - 1) * (HALF_X - r - 4), z = (rnd() * 2 - 1) * (HALF_Z - r - 4), rot = rnd() * 6.28
      // Entre dos rocas cabe un elefante.
      if (!gap(x, z, r, r, 4) || !this.offRoad(x, z, r, r, 0.6)) continue
      this.props.push(newProp({ kind: 'rock', x, z, y: this.height(x, z), h: r * (0.8 + rnd() * 0.5), r, hw: r, hd: r, rot }))
      break
    }
    rnd = rng(seed + 37)
    const grove = noise(seed + 5, 22)
    for (let n = 0; n < trees; n++) for (let k = 0; k < 80; k++) {
      const x = (rnd() * 2 - 1) * (HALF_X - 2), z = (rnd() * 2 - 1) * (HALF_Z - 2), h = 4 + rnd() * 3.5, rot = rnd() * 6.28
      // Tienden a agruparse en bosquecillos.
      if (rnd() > Math.pow(grove(x + HALF_X, z + HALF_Z), 2.5) * 2.2 && k < 60) continue
      if (!gap(x, z, 0.3, 0.3, 3, 2) || !this.offRoad(x, z, 0.3, 0.3, 0.6)) continue
      this.props.push(newProp({ kind: 'tree', x, z, y: this.height(x, z), h, r: 0.3, hw: 0.3, hd: 0.3, rot }))
      break
    }
  }

  private build(x: number, z: number, hw: number, hd: number, h: number) {
    // Casi todos a dos aguas: solo uno de cada diez tiene azotea.
    const flat = this.props.length % 10 === 9
    this.props.push(newProp({ kind: 'house', x, z, y: this.level(x, z, hw, hd), h, r: 0, hw, hd, rot: 0 }, flat ? 0 : Math.min(h * 0.42, Math.min(hw, hd) * 0.85)))
  }

  /** Casas a ambos lados de los caminos, y alguna apartada con su propio ramal. */
  private village(houses: number, gap: (x: number, z: number, hw: number, hd: number, want: number) => boolean) {
    const rnd = rng(this.cfg.seed + 53)
    if (!this.roads.length) {
      const c = (rnd() - 0.5) * HALF_Z * 0.5, amp = 3 + rnd() * 5, ph = rnd() * 6.28, wave = 1.5 + rnd() * 1.5
      const mid = (x: number) => c + Math.sin((x / HALF_X) * wave + ph) * amp
      const line = (f: (t: number) => Point) => Array.from({ length: 25 }, (_, i) => f(i / 12 - 1))
      this.pave(line(t => ({ x: t * HALF_X, z: mid(t * HALF_X) })), ROAD_W)
      if (houses > 5) { // cruce de calles
        const cx = (rnd() - 0.5) * HALF_X * 0.7, ph2 = rnd() * 6.28
        this.pave(line(t => ({ x: cx + Math.sin(t * 2 + ph2) * amp * 0.6, z: t * HALF_Z })), ROAD_W)
      }
    }
    const streets = this.segs.slice(), length = streets.reduce((s, g) => s + g.len, 0)
    const apart = houses < 4 ? 0 : Math.max(1, Math.round(houses * 0.2))
    const size = () => ({ hw: 2.5 + rnd() * 2.5, hd: 2.5 + rnd() * 2, h: 4 + rnd() * 3.5 })
    const fits = (x: number, z: number, hw: number, hd: number) =>
      Math.abs(x) < HALF_X - hw - 2 && Math.abs(z) < HALF_Z - hd - 2 && gap(x, z, hw, hd, 7) && this.offRoad(x, z, hw, hd, 1)
    let left = houses - apart
    for (let k = 0; k < houses * 60 && left > 0; k++) {
      const { hw, hd, h } = size(), side = rnd() < 0.5 ? -1 : 1
      // El centro de la aldea queda más poblado que las afueras.
      let at = (0.5 + (rnd() - 0.5) * Math.min(1, 0.45 + k / (houses * 25))) * length
      const s = streets.find(g => (at -= g.len) <= 0) ?? streets[0], along = s.len + Math.min(0, at)
      const nx = -s.uz * side, nz = s.ux * side, off = s.w / 2 + 1.7 + hw * Math.abs(nx) + hd * Math.abs(nz)
      const x = s.x + s.ux * along + nx * off, z = s.z + s.uz * along + nz * off
      if (!fits(x, z, hw, hd)) continue
      this.build(x, z, hw, hd, h)
      left--
    }
    left += apart
    for (let k = 0; k < houses * 120 && left > 0; k++) {
      const { hw, hd, h } = size(), x = (rnd() * 2 - 1) * (HALF_X - hw - 4), z = (rnd() * 2 - 1) * (HALF_Z - hd - 4)
      if (!fits(x, z, hw, hd)) continue
      let to: Point | null = null, best = 45
      for (const s of streets) {
        const t = clamp((x - s.x) * s.ux + (z - s.z) * s.uz, 0, s.len), p = { x: s.x + s.ux * t, z: s.z + s.uz * t }, d = Math.hypot(p.x - x, p.z - z)
        if (d < best) { best = d; to = p }
      }
      if (!to || best < 14) continue
      // Ramal algo curvo, que no puede atravesar otra casa.
      const dx = to.x - x, dz = to.z - z, bend = (rnd() - 0.5) * 0.3, lane: Point[] = []
      for (let i = 0; i <= 10; i++) {
        const t = i / 10, b = Math.sin(t * Math.PI) * bend
        lane.push({ x: x + dx * t - dz * b, z: z + dz * t + dx * b })
      }
      const free = lane.every(q => this.props.every(p => !inside(p, q.x, q.z, LANE_W / 2 + 1.2)) && Math.abs(q.x) < HALF_X && Math.abs(q.z) < HALF_Z)
      if (!free) continue
      this.build(x, z, hw, hd, h)
      this.pave(lane, LANE_W)
      left--
    }
  }

  private pave(pts: Point[], w: number) {
    if (pts.length < 2) return
    this.roads.push({ pts, w })
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], len = Math.hypot(b.x - a.x, b.z - a.z)
      if (len < 0.01) continue
      const s = { x: a.x, z: a.z, ux: (b.x - a.x) / len, uz: (b.z - a.z) / len, len, w }, id = this.segs.push(s) - 1
      const lo = (p: number, q: number, half: number) => Math.max(0, Math.floor(Math.min(p, q) + half - ROAD_REACH))
      const hi = (p: number, q: number, half: number) => Math.min(half * 2 - 1, Math.ceil(Math.max(p, q) + half + ROAD_REACH))
      for (let r = lo(a.z, b.z, HALF_Z); r <= hi(a.z, b.z, HALF_Z); r++) for (let c = lo(a.x, b.x, HALF_X); c <= hi(a.x, b.x, HALF_X); c++) {
        const x = c + 0.5 - HALF_X, z = r + 0.5 - HALF_Z, t = clamp((x - s.x) * s.ux + (z - s.z) * s.uz, 0, len)
        const d = Math.hypot(s.x + s.ux * t - x, s.z + s.uz * t - z), k = r * HALF_X * 2 + c
        if (d < ROAD_REACH && d < this.segDist[k]) { this.segDist[k] = d; this.segAt[k] = id }
      }
    }
  }

  private offRoad(x: number, z: number, hw: number, hd: number, margin: number) {
    for (const s of this.segs) for (let t = 0; t <= s.len; t += Math.min(1, s.len || 1))
      if (Math.hypot(Math.max(0, Math.abs(s.x + s.ux * t - x) - hw), Math.max(0, Math.abs(s.z + s.uz * t - z) - hd)) < s.w / 2 + margin) return false
    return true
  }

  private cell(x: number, z: number) { return clamp(Math.floor(z + HALF_Z), 0, HALF_Z * 2 - 1) * HALF_X * 2 + clamp(Math.floor(x + HALF_X), 0, HALF_X * 2 - 1) }
  onRoad(x: number, z: number): boolean {
    const k = this.cell(x, z), id = this.segAt[k]
    return id >= 0 && this.segDist[k] <= this.segs[id].w / 2
  }

  /** Desvía un rumbo largo hacia un camino cercano que lleve en la misma dirección. */
  follow(x: number, z: number, dx: number, dz: number): [number, number] {
    const id = this.segAt[this.cell(x, z)]
    if (id < 0) return [dx, dz]
    const s = this.segs[id], dot = s.ux * dx + s.uz * dz
    if (Math.abs(dot) < 0.7) return [dx, dz]
    const t = (x - s.x) * s.ux + (z - s.z) * s.uz, ox = s.x + s.ux * t - x, oz = s.z + s.uz * t - z, off = Math.hypot(ox, oz)
    const pull = off > s.w * 0.35 ? 0.6 / off : 0, g = Math.sign(dot)
    dx += s.ux * g * 0.8 + ox * pull; dz += s.uz * g * 0.8 + oz * pull
    const l = Math.hypot(dx, dz) || 1
    return [dx / l, dz / l]
  }

  /** Allana el suelo bajo un edificio y devuelve su cota. */
  private level(x: number, z: number, hw: number, hd: number): number {
    const y = this.height(x, z)
    if (this.flat) return 0
    for (let j = 0; j <= TZ; j++) for (let i = 0; i <= TX; i++)
      if (Math.abs(i * TILE - HALF_X - x) <= hw + TILE && Math.abs(j * TILE - HALF_Z - z) <= hd + TILE) this.heights[j * (TX + 1) + i] = y
    return y
  }

  /** Obstáculo macizo en ese punto, o undefined. */
  solidAt(x: number, y: number, z: number, margin = 0): Prop | undefined {
    for (const p of this.around(x, z)) if (y < p.y + p.h && inside(p, x, z, margin) && y < p.y + topAt(p, x, z)) return p
    return undefined
  }

  /** Refugios en pie donde cabe esconderse una persona, a menos de `reach` metros. */
  shelters(x: number, z: number, reach: number): Prop[] {
    return this.masses.filter(p => !p.down && !p.burning && p.h >= 1.1 && p.hw >= 0.9 && Math.abs(p.x - x) < reach + p.hw && Math.abs(p.z - z) < reach + p.hd)
  }

  /** Distancia que recorre una recta antes de dar con el suelo o un obstáculo (como mucho `max`). Con `sight`, los árboles no cuentan. */
  ray(ox: number, oy: number, oz: number, ux: number, uz: number, slope: number, max: number, sight = false): number {
    let end = max
    rayHit = null
    if (this.flat) { if (slope < 0) end = Math.min(end, -oy / slope) }
    else for (let s = 1.5; s < end; s += 1.5) {
      const x = ox + ux * s, z = oz + uz * s
      if (Math.abs(x) > HALF_X || Math.abs(z) > HALF_Z) break
      if (oy + slope * s < this.height(x, z)) { end = s; break }
    }
    for (const p of sight ? this.masses : this.props) {
      if (p.down || !cross(p, ox, oz, ux, uz, 0) || tIn >= end) continue
      const top = p.y + p.h
      if (oy + slope * tIn < top) { end = tIn; rayHit = p }
      else if (oy + slope * tOut < top) { end = Math.min(end, (top - oy) / slope); rayHit = p }
    }
    return end
  }

  /** Saca un punto de los obstáculos en los que se haya metido. `rocks`: holgura de más con las rocas. */
  pushOut(x: number, z: number, margin: number, trees = true, rocks = 0): { x: number; z: number } | null {
    let moved = false
    for (const p of this.around(x, z)) {
      const m = p.kind === 'rock' ? margin + rocks : margin
      if ((!trees && p.kind === 'tree') || !inside(p, x, z, m)) continue
      moved = true
      const dx = x - p.x, dz = z - p.z
      if (p.r) {
        const d = Math.hypot(dx, dz), k = (p.r + m + 0.001) / (d || 1)
        x = p.x + (d ? dx * k : k); z = p.z + dz * k
      } else if (p.hw - Math.abs(dx) < p.hd - Math.abs(dz)) x = p.x + (dx < 0 ? -1 : 1) * (p.hw + margin + 0.001)
      else z = p.z + (dz < 0 ? -1 : 1) * (p.hd + margin + 0.001)
    }
    return moved ? { x, z } : null
  }
}

/** Altura de la cubierta de un obstáculo sobre un punto: con tejado a dos aguas baja hacia los aleros. */
export function topAt(p: Prop, x: number, z: number): number {
  if (!p.gable || p.broken) return p.h
  const off = p.hw >= p.hd ? Math.abs(z - p.z) / p.hd : Math.abs(x - p.x) / p.hw
  return p.h - p.gable * Math.min(1, off)
}

export function inside(p: Prop, x: number, z: number, m: number): boolean {
  const dx = x - p.x, dz = z - p.z
  return p.r ? dx * dx + dz * dz < (p.r + m) * (p.r + m) : Math.abs(dx) < p.hw + m && Math.abs(dz) < p.hd + m
}

/** Obstáculo que detuvo la última llamada a `ray`; null si fue el suelo o nada. */
export let rayHit: Prop | null = null
/** Entrada y salida del último cruce calculado por `cross`. */
export let tIn = 0
export let tOut = 0
/** ¿Atraviesa la semirrecta el obstáculo? Quien ya está dentro no cuenta como bloqueado. */
export function cross(p: Prop, ox: number, oz: number, ux: number, uz: number, m: number): boolean {
  const dx = p.x - ox, dz = p.z - oz
  if (p.r) {
    const along = dx * ux + dz * uz, off = dx * uz - dz * ux, r = p.r + m
    if (Math.abs(off) >= r) return false
    const half = Math.sqrt(r * r - off * off)
    tIn = along - half; tOut = along + half
  } else {
    const ix = 1 / (ux || 1e-9), iz = 1 / (uz || 1e-9)
    const ax = (dx - p.hw - m) * ix, bx = (dx + p.hw + m) * ix, az = (dz - p.hd - m) * iz, bz = (dz + p.hd + m) * iz
    tIn = Math.max(Math.min(ax, bx), Math.min(az, bz)); tOut = Math.min(Math.max(ax, bx), Math.max(az, bz))
  }
  return tIn < tOut && tIn > 0
}

/** Recoloca los puntos que caen dentro de un obstáculo en el hueco libre más cercano. */
export function settle(points: { x: number; z: number }[], terrain: Terrain, taken: Set<string>, margin = 0.5) {
  const key = (x: number, z: number) => `${Math.round(x / 0.8)},${Math.round(z / 0.8)}`
  const bad: { x: number; z: number }[] = []
  for (const p of points) if (terrain.solidAt(p.x, -Infinity, p.z, margin)) bad.push(p); else taken.add(key(p.x, p.z))
  for (const p of bad) {
    search: for (let ring = 1; ring < 60; ring++) {
      const steps = ring * 6
      for (let k = 0; k < steps; k++) {
        const a = (k / steps) * Math.PI * 2, x = p.x + Math.cos(a) * ring * 0.8, z = p.z + Math.sin(a) * ring * 0.8
        if (Math.abs(x) > HALF_X - 0.6 || Math.abs(z) > HALF_Z - 0.6 || taken.has(key(x, z)) || terrain.solidAt(x, -Infinity, z, margin)) continue
        p.x = x; p.z = z
        taken.add(key(x, z))
        break search
      }
    }
  }
}
