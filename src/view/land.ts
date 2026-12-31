import * as THREE from 'three'
import { BOARD, HALF_X, HALF_Z, TILE, TX, TZ } from '../sim/board'
import type { Prop, Terrain } from '../sim/terrain'
import { WEATHER, type Weather, type WeatherId } from '../sim/weather'

type Vec = [number, number, number]

const corner = (t: Terrain) => (i: number, j: number): Vec => [i * TILE - HALF_X, t.heights[j * (TX + 1) + i], j * TILE - HALF_Z]
/** Triángulos de la superficie, los mismos que usa la simulación. */
function surface(t: Terrain): number[] {
  const pos: number[] = [], at = corner(t)
  for (let j = 0; j < TZ; j++) for (let i = 0; i < TX; i++) {
    const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1)
    pos.push(...a, ...c, ...b, ...b, ...c, ...d)
  }
  return pos
}
/** Coordenadas de textura: el tablero entero, visto desde arriba. */
function chart(pos: number[], top: number) {
  const uv = new Float32Array((pos.length / 3) * 2)
  for (let k = 0; k < top; k++) { uv[k * 2] = pos[k * 3] / BOARD.width + 0.5; uv[k * 2 + 1] = 0.5 - pos[k * 3 + 2] / BOARD.depth }
  return new THREE.BufferAttribute(uv, 2)
}
/** Manto que se ciñe al relieve, para lo que lo cubre todo. */
export function cover(t: Terrain): THREE.BufferGeometry {
  const pos = surface(t), n = pos.length / 3, tint = new Float32Array(n * 4).fill(1)
  // Se desvanece hacia los cantos.
  for (let k = 0; k < n; k++) tint[k * 4 + 3] = Math.min(1, Math.min(HALF_X - Math.abs(pos[k * 3]), HALF_Z - Math.abs(pos[k * 3 + 2])) / 6)
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('uv', chart(pos, n)).setAttribute('color', new THREE.BufferAttribute(tint, 4))
}

/** Losa facetada: la superficie, más los cantos. */
function slab(t: Terrain): THREE.BufferGeometry {
  const pos = surface(t), at = corner(t)
  const wall = (a: Vec, b: Vec) => {
    const low = (v: Vec): Vec => [v[0], -BOARD.thickness, v[2]]
    pos.push(...a, ...b, ...low(b), ...a, ...low(b), ...low(a))
  }
  const top = pos.length / 3
  for (let i = 0; i < TX; i++) { wall(at(i, 0), at(i + 1, 0)); wall(at(i + 1, TZ), at(i, TZ)) }
  for (let j = 0; j < TZ; j++) { wall(at(TX, j), at(TX, j + 1)); wall(at(0, j + 1), at(0, j)) }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  g.setAttribute('uv', chart(pos, top))
  g.addGroup(0, top, 0); g.addGroup(top, pos.length / 3 - top, 1)
  return g
}

export const ROAD_COLOR = '#d3d4d6'
/** Tono del suelo con cada clima: blanco, salvo que esté mojado o cubierto. */
export const SOIL: Record<WeatherId, number> = { clear: 0xffffff, rain: 0xd3d9e1, mud: 0xffffff, wind: 0xffffff, fog: 0xc9ced6, storm: 0xc3cad4 }
/** Suelo blanco con los caminos y el barro pintados: así se ciñen al relieve sin costuras. */
function ground(t: Terrain, w: Weather): THREE.Texture | null {
  if (!t.roads.length && !w.mud) return null
  const px = Math.min(12, 2048 / BOARD.width), c = document.createElement('canvas')
  c.width = Math.round(BOARD.width * px); c.height = Math.round(BOARD.depth * px)
  const g = c.getContext('2d')
  if (!g) return null
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height)
  g.scale(px, px); g.translate(HALF_X, HALF_Z)
  if (w.mud) { // manchas de barro que se juntan, y encima algunos charcos
    const area = BOARD.width * BOARD.depth
    g.fillStyle = `rgba(176,152,120,${0.08 + 0.37 * w.mud})`; g.fillRect(-HALF_X, -HALF_Z, BOARD.width, BOARD.depth)
    const blot = (k: number, r: number, color: string, hard: number) => {
      const x = (hash(k, 11) - 0.5) * BOARD.width, z = (hash(k, 12) - 0.5) * BOARD.depth
      g.save(); g.translate(x, z); g.rotate(hash(k, 7) * 3); g.scale(1, 0.45 + hash(k, 6) * 0.4)
      const f = g.createRadialGradient(0, 0, 0, 0, 0, r)
      f.addColorStop(0, `rgba(${color})`); f.addColorStop(hard, `rgba(${color})`); f.addColorStop(1, `rgba(${color.replace(/[^,]*$/, '0')})`)
      g.fillStyle = f; g.fillRect(-r, -r, r * 2, r * 2); g.restore()
    }
    for (let k = 0; k < area * 0.07 * w.mud; k++) blot(k, 2 + hash(k, 8) * 5, '128,101,70,.24', 0.1)
    for (let k = 0; k < area * 0.012 * w.mud; k++) blot(k + 5000, 0.7 + hash(k, 9) * 1.6, '112,128,148,.75', 0.85)
  }
  g.strokeStyle = ROAD_COLOR; g.lineCap = g.lineJoin = 'round'
  for (const r of t.roads) {
    g.lineWidth = r.w
    g.beginPath()
    r.pts.forEach((p, i) => (i ? g.lineTo(p.x, p.z) : g.moveTo(p.x, p.z)))
    g.stroke()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8
  return tex
}

/** Hastial: prisma triangular de lado 1 con la cumbrera a lo largo de Z. */
function prism(): THREE.BufferGeometry {
  const a = [-0.5, 0], b = [0.5, 0], c = [0, 1], v: number[] = []
  const tri = (...p: number[][]) => v.push(...p.flat())
  const at = (p: number[], z: number) => [p[0], p[1], z]
  tri(at(a, 0.5), at(b, 0.5), at(c, 0.5)); tri(at(b, -0.5), at(a, -0.5), at(c, -0.5))
  for (const [p, q] of [[b, c], [c, a]]) { tri(at(p, 0.5), at(p, -0.5), at(q, -0.5)); tri(at(p, 0.5), at(q, -0.5), at(q, 0.5)) }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3))
  g.computeVertexNormals()
  return g
}

const RUBBLE = 30
const TEETH = 26
const FALL_TIME = { tree: 0.9, house: 0.7, rock: 0 }

type Pool = 'trunk' | 'leaf' | 'rock' | 'wall' | 'gable' | 'roof' | 'window' | 'trim' | 'grass' | 'pebble'
/** Con el detalle más alto: matas y guijarros por el suelo, como mucho, y molduras por casa. */
const TUFTS = 2600, PEBBLES = 2600, TRIM = 460
/** Copas de un árbol, de abajo arriba: altura, radio, alto y giro, respecto a su alto y a su radio. */
const TIERS = [[0.37, 1.08, 0.3, 0], [0.52, 0.88, 0.28, 0.6], [0.67, 0.66, 0.25, 1.1], [0.8, 0.44, 0.22, 0.3], [0.91, 0.24, 0.2, 0.8]]

/** Ruido fijo por objeto, para que los escombros no cambien entre fotogramas. */
export const hash = (a: number, b: number) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s) }

/** Tablero y objetos, en tonos de maqueta para que solo los soldados tengan color. */
export class Land {
  readonly group = new THREE.Group()
  private terrain: Terrain | null = null
  /** ¿Se dibuja con el detalle más alto? */
  private fine = false
  /** Lo último que se construyó, para rehacerlo con otro detalle. */
  private made: [Terrain, Weather, number] | null = null
  /** Hacia dónde y cuánto se inclinan los árboles con el viento. */
  private bend = { dir: 0, a: 0 }
  /** Derribos en curso: segundos desde que empezó cada uno. */
  private readonly falling = new Map<Prop, { age: number; h: number }>()
  private readonly pools = new Map<Pool, THREE.InstancedMesh>()
  /** Tono con que se pinta el objeto en curso: blanco, o tiznado. */
  private readonly tone = new THREE.Color()
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly e = new THREE.Euler()
  private readonly v = new THREE.Vector3()
  private readonly s = new THREE.Vector3()
  private readonly axis = new THREE.Vector3()
  private readonly lean = new THREE.Quaternion()

  private readonly geo = {
    box: new THREE.BoxGeometry(1, 1, 1),
    cone: new THREE.ConeGeometry(1, 1, 7),
    rock: new THREE.IcosahedronGeometry(1, 0),
    prism: prism(),
  }
  private readonly mat = {
    board: new THREE.MeshLambertMaterial({ color: 0xffffff }),
    top: new THREE.MeshLambertMaterial({ color: 0xffffff }),
    gable: new THREE.MeshLambertMaterial({ color: 0xf0f1f3 }),
    leaf: new THREE.MeshLambertMaterial({ color: 0xccd2d3, flatShading: true }),
    trunk: new THREE.MeshLambertMaterial({ color: 0x8d9096 }),
    rock: new THREE.MeshLambertMaterial({ color: 0xaeb2ba, flatShading: true }),
    wall: new THREE.MeshLambertMaterial({ color: 0xf0f1f3 }),
    roof: new THREE.MeshLambertMaterial({ color: 0xb9bec7 }),
    window: new THREE.MeshLambertMaterial({ color: 0x6d727c }),
    trim: new THREE.MeshLambertMaterial({ color: 0xd3d6db }),
    grass: new THREE.MeshLambertMaterial({ color: 0xe4e9e6, flatShading: true }),
    pebble: new THREE.MeshLambertMaterial({ color: 0xc4c7cd, flatShading: true }),
  }

  /** Cambia el detalle sin interrumpir los derribos en curso. */
  refine(on: boolean) {
    if (on === this.fine) return
    this.fine = on
    if (!this.made) return
    const half = [...this.falling]
    this.build(...this.made)
    for (const [p, f] of half) this.falling.set(p, f)
    this.write()
  }

  build(t: Terrain, w: Weather = WEATHER[0], bearing = 0) {
    this.made = [t, w, bearing]
    for (const c of this.group.children) {
      if (c instanceof THREE.InstancedMesh) c.dispose()
      else (c as THREE.Mesh).geometry.dispose()
    }
    this.group.clear()
    this.pools.clear()
    this.terrain = t
    this.mat.top.map?.dispose()
    this.mat.top.map = ground(t, w)
    this.mat.top.color.setHex(SOIL[w.id])
    this.bend = { dir: bearing, a: w.gale * 0.13 }
    this.mat.top.needsUpdate = true
    const board = new THREE.Mesh(slab(t), [this.mat.top, this.mat.board])
    board.receiveShadow = true
    board.castShadow = !t.flat
    this.group.add(board)

    const n = (k: Prop['kind']) => t.props.filter(p => p.kind === k).length
    const trees = n('tree'), houses = n('house')
    const pool = (name: Pool, g: THREE.BufferGeometry, size: number, shadow = true) => {
      const mesh = new THREE.InstancedMesh(g, this.mat[name], Math.max(1, size))
      mesh.castShadow = shadow; mesh.receiveShadow = true; mesh.frustumCulled = false
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, size) * 3).fill(1), 3)
      this.pools.set(name, mesh)
      this.group.add(mesh)
    }
    const fine = this.fine
    pool('trunk', this.geo.box, trees * (fine ? 12 : 1) + houses * (fine ? 10 : 0))
    pool('leaf', this.geo.cone, trees * (fine ? TIERS.length : 2))
    pool('rock', this.geo.rock, n('rock') * (fine ? 7 : 1))
    pool('wall', this.geo.box, houses * (1 + RUBBLE + TEETH + (fine ? RUBBLE * 2 : 0)))
    pool('gable', this.geo.prism, houses)
    pool('roof', this.geo.box, houses * (2 + RUBBLE + (fine ? 30 : 0)))
    pool('window', this.geo.box, houses * 64, false)
    if (fine) {
      pool('trim', this.geo.box, houses * TRIM, false)
      pool('grass', this.geo.cone, TUFTS * 3, false); pool('pebble', this.geo.rock, PEBBLES, false)
      this.pools.get('grass')!.count = this.pools.get('pebble')!.count = 0
      this.scatter(t)
    }
    this.sync()
  }

  /** Matas y guijarros, que no estorban a nadie: fuera de los caminos y de las casas, y con piedras en las cunetas. */
  private scatter(t: Terrain) {
    const area = BOARD.width * BOARD.depth, houses = t.props.filter(p => p.kind === 'house')
    this.tone.setScalar(1)
    const free = (x: number, z: number) => Math.abs(x) < HALF_X - 0.4 && Math.abs(z) < HALF_Z - 0.4 && !houses.some(p => Math.abs(x - p.x) < p.hw + 0.5 && Math.abs(z - p.z) < p.hd + 0.5)
    const spot = (k: number, a: number) => [(hash(k, a) - 0.5) * BOARD.width, (hash(k, a + 1) - 0.5) * BOARD.depth]
    for (let k = 0; k < Math.min(TUFTS, area / 7); k++) {
      const [x, z] = spot(k, 21)
      if (!free(x, z) || t.onRoad(x, z)) continue
      const y = t.height(x, z), s = 0.6 + hash(k, 23) * 0.7
      this.tone.setScalar(0.85 + hash(k, 24) * 0.2)
      for (let j = 0; j < 3; j++) { const a = hash(k, 25) * 6.28 + j * 2.1; this.put('grass', x + Math.cos(a) * 0.09 * s, y + 0.13 * s, z + Math.sin(a) * 0.09 * s, 0.045 * s, 0.34 * s, 0.045 * s, 0, Math.sin(a) * 0.35, -Math.cos(a) * 0.35) }
    }
    const pebble = (x: number, z: number, k: number) => {
      const s = 0.05 + hash(k, 27) * 0.1
      this.tone.setScalar(0.8 + hash(k, 28) * 0.25)
      this.put('pebble', x, t.height(x, z) + s * 0.2, z, s * 1.4, s, s, hash(k, 29) * 6.28)
    }
    for (let k = 0; k < Math.min(PEBBLES / 3, area / 18); k++) { const [x, z] = spot(k, 31); if (free(x, z)) pebble(x, z, k) }
    let k = 9000
    for (const r of t.roads) for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1], b = r.pts[i], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1
      for (let d = 0; d < l; d += 0.9, k++) for (const s of [-1, 1]) {
        const o = s * (r.w / 2 + hash(k, s + 41) * 0.35), u = (d + hash(k, s + 43) * 0.8) / l, x = a.x + dx * u - (dz / l) * o, z = a.z + dz * u + (dx / l) * o
        if (free(x, z)) pebble(x, z, k + s * 0.5)
      }
    }
  }

  /** Vuelve a leer el estado de los objetos y olvida las caídas a medias. */
  sync() { this.falling.clear(); this.write() }

  wreck(p: Prop, h: number) {
    if (p.down) this.falling.set(p, { age: 0, h })
    this.write()
  }

  update(dt: number) {
    if (!this.falling.size || dt <= 0) return
    for (const [p, f] of this.falling) if ((f.age += dt) > FALL_TIME[p.kind]) this.falling.delete(p)
    this.write()
  }

  private put(name: Pool, x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0, rx = 0, rz = 0) {
    const mesh = this.pools.get(name)!
    if (mesh.count >= mesh.instanceMatrix.count) return
    this.q.setFromEuler(this.e.set(rx, ry, rz))
    mesh.setColorAt(mesh.count, this.tone)
    mesh.setMatrixAt(mesh.count++, this.m.compose(this.v.set(x, y, z), this.q, this.s.set(sx, sy, sz)))
  }

  private write() {
    for (const [name, m] of this.pools) if (name !== 'grass' && name !== 'pebble') m.count = 0
    for (const p of this.terrain!.props) {
      this.tone.setScalar(p.charred ? 0.12 : 1)
      if (p.kind === 'tree') this.tree(p)
      else if (p.kind === 'rock' && this.fine) this.boulder(p)
      else if (p.kind === 'rock') this.put('rock', p.x, p.y + p.h * 0.25, p.z, p.r * 1.08, p.h * 0.8, p.r * 1.08, p.rot, 0.2)
      else if (p.down) this.ruin(p)
      else this.house(p)
    }
    for (const m of this.pools.values()) m.instanceMatrix.needsUpdate = m.instanceColor!.needsUpdate = true
  }

  /** La roca y las que se le han desprendido; ninguna sobresale de lo que estorba la grande. */
  private boulder(p: Prop) {
    this.put('rock', p.x, p.y + p.h * 0.25, p.z, p.r * 1.04, p.h * 0.8, p.r * 1.04, p.rot, 0.2)
    const char = this.tone.r
    for (let k = 0; k < 6; k++) {
      const a = p.rot + k * 1.05 + hash(k, p.x) * 0.7, top = k > 3, s = p.r * (top ? 0.42 : 0.2 + hash(p.z, k) * 0.16), d = p.r * (top ? 0.4 : 1.02 - s / p.r * 0.5)
      this.tone.setScalar(char * (0.82 + hash(k, p.z) * 0.3))
      this.put('rock', p.x + Math.cos(a) * d, p.y + (top ? p.h * 0.62 : s * 0.35), p.z + Math.sin(a) * d, s, s * 0.8, s, a, 0.3, a)
    }
  }

  private tree(p: Prop) {
    const r = p.h * (p.charred ? 0.13 : 0.26) // quemado, se queda en las ramas
    let a = p.charred ? 0 : this.bend.a
    const dir = p.down ? p.dir : this.bend.dir
    if (p.down) {
      const f = this.falling.get(p), t = f ? Math.min(1, f.age / FALL_TIME.tree) : 1
      a = t * t * 1.42 // la copa la deja algo levantada del suelo
    }
    this.lean.setFromAxisAngle(this.axis.set(Math.cos(dir), 0, -Math.sin(dir)), a)
    const part = (name: Pool, up: number, sx: number, sy: number, rot: number) => {
      const mesh = this.pools.get(name)!
      this.v.set(0, up, 0).applyQuaternion(this.lean)
      this.v.x += p.x; this.v.y += p.y + (a > 1 ? 0.2 : 0); this.v.z += p.z
      this.q.setFromEuler(this.e.set(0, rot, 0)).premultiply(this.lean)
      mesh.setColorAt(mesh.count, this.tone)
      mesh.setMatrixAt(mesh.count++, this.m.compose(this.v, this.q, this.s.set(sx, sy, sx)))
    }
    if (this.fine) {
      part('trunk', p.h * 0.2, 0.36, p.h * 0.5, p.rot); part('trunk', p.h * 0.05, 0.52, p.h * 0.12, p.rot + 0.5)
      if (p.charred) part('trunk', p.h * 0.6, 0.18, p.h * 0.7, p.rot)
      /** Rama o raíz: sale del tronco a la altura `up`, hacia `yaw`. */
      const mesh = this.pools.get('trunk')!, twig = (up: number, yaw: number, pitch: number, l: number, t: number) => {
        const c = Math.cos(pitch)
        this.v.set(Math.sin(yaw) * c * l * 0.5, up - Math.sin(pitch) * l * 0.5, Math.cos(yaw) * c * l * 0.5).applyQuaternion(this.lean)
        this.v.x += p.x; this.v.y += p.y + (a > 1 ? 0.2 : 0); this.v.z += p.z
        this.q.setFromEuler(this.e.set(pitch, yaw, 0, 'YXZ')).premultiply(this.lean); this.e.order = 'XYZ'
        mesh.setColorAt(mesh.count, this.tone)
        mesh.setMatrixAt(mesh.count++, this.m.compose(this.v, this.q, this.s.set(t, t, l)))
      }
      for (let k = 0; k < 4; k++) twig(0.16, p.rot + k * 1.57 + hash(p.x, k) * 0.6, 0.2, 0.62, 0.15)
      if (p.charred) for (let k = 0; k < 5; k++) twig(p.h * (0.24 + k * 0.13), p.rot + k * 2.4, -0.45, p.h * 0.24, 0.1)
      const c = this.tone.r
      if (!p.charred) TIERS.forEach(([up, wide, high, turn], k) => { this.tone.setScalar(c * (0.9 + k * 0.035 + hash(p.x, p.z + k) * 0.05)); part('leaf', p.h * up, r * wide, p.h * high, p.rot + turn) })
      return
    }
    part('trunk', p.h * 0.17, 0.42, p.h * 0.4, p.rot)
    part('leaf', p.h * 0.52, r, p.h * 0.5, p.rot)
    part('leaf', p.h * 0.79, r * 0.72, p.h * 0.42, p.rot + 0.5)
  }

  /** Tejado a dos aguas: hastiales de pared y dos faldones con alero. */
  private gable(p: Prop, y: number, rise: number) {
    const alongX = p.hw >= p.hd, half = alongX ? p.hd : p.hw, long = (alongX ? p.hw : p.hd) * 2
    this.put('gable', p.x, y, p.z, half * 2, rise, long, alongX ? Math.PI / 2 : 0)
    const a = Math.atan2(rise, half), out = half + 0.4, l = out / Math.cos(a), cy = y + rise - (out / 2) * Math.tan(a) + 0.1
    for (const s of [-1, 1])
      if (alongX) this.put('roof', p.x, cy, p.z + (s * out) / 2, long + 0.7, 0.22, l, 0, s * a)
      else this.put('roof', p.x + (s * out) / 2, cy, p.z, l, 0.22, long + 0.7, 0, 0, -s * a)
    if (!this.fine) return
    const c = this.tone.r, place = (name: Pool, u: number, h: number, v: number, su: number, sh: number, sv: number, pitch = 0) => // u: a través de la cumbrera; v: a lo largo
      alongX ? this.put(name, p.x + v, h, p.z + u, sv, sh, su, 0, pitch) : this.put(name, p.x + u, h, p.z + v, su, sh, sv, 0, 0, -pitch)
    place('roof', 0, y + rise + 0.16, 0, 0.34, 0.2, long + 0.8) // cumbrera
    const rows = Math.max(3, Math.round(l / 0.5))
    for (const s of [-1, 1]) for (let k = 0; k < Math.min(9, rows); k++) { // hiladas de tejas
      const u = ((k + 0.5) / Math.min(9, rows)) * out
      this.tone.setScalar(c * (k % 2 ? 0.84 : 0.95))
      place('trim', s * u, y + rise - u * Math.tan(a) + 0.24, 0, 0.12, 0.07, long + 0.72, s * a)
    }
    this.tone.setScalar(c)
    if (hash(p.x, p.z) > 0.25) { // chimenea
      const v = (hash(p.z, p.x) > 0.5 ? 1 : -1) * long * 0.28, u = half * 0.4, h = y + rise - u * Math.tan(a)
      place('wall', u, h + 0.45, v, 0.55, 1.5, 0.55); place('roof', u, h + 1.22, v, 0.72, 0.14, 0.72); place('window', u, h + 1.32, v, 0.32, 0.1, 0.32)
    }
    for (const s of [-1, 1]) { place('window', 0, y + rise * 0.38, s * long / 2, 0.42, 0.42, 0.1); place('trim', 0, y + rise * 0.38 - 0.27, s * (long / 2 + 0.04), 0.62, 0.09, 0.14) } // ventanuco del desván
  }

  private house(p: Prop) {
    const top = p.broken ? p.h : p.h - (p.gable || 0.4)
    this.put('wall', p.x, p.y + top / 2, p.z, p.hw * 2, top, p.hd * 2)
    if (p.broken) {
      // Interior a la vista y paredes melladas.
      this.put('roof', p.x, p.y + top, p.z, p.hw * 2 - 0.7, 0.06, p.hd * 2 - 0.7)
      const around = 4 * (p.hw + p.hd)
      for (let k = 0; k < TEETH; k++) {
        const h = Math.max(0, hash(p.x + k, p.z) * 2 - 0.5), w = around / TEETH
        if (!h) continue
        let o = (k + 0.5) * w
        const X = p.hw - 0.18, Z = p.hd - 0.18, y = p.y + top + h / 2
        if (o < 2 * p.hw) this.put('wall', p.x - p.hw + o, y, p.z - Z, w, h, 0.36)
        else if ((o -= 2 * p.hw) < 2 * p.hd) this.put('wall', p.x + X, y, p.z - p.hd + o, 0.36, h, w)
        else if ((o -= 2 * p.hd) < 2 * p.hw) this.put('wall', p.x + p.hw - o, y, p.z + Z, w, h, 0.36)
        else this.put('wall', p.x - X, y, p.z + p.hd - (o - 2 * p.hw), 0.36, h, w)
      }
    } else if (p.gable) this.gable(p, p.y + top, p.gable)
    else this.put('roof', p.x, p.y + p.h - 0.2, p.z, p.hw * 2 + 0.5, 0.4, p.hd * 2 + 0.5)

    if (this.fine) this.adorn(p, top)
    const floors = Math.max(1, Math.floor((top + 0.4) / 2.4))
    for (let f = 0; f < floors; f++) {
      const y = p.y + 1.6 + f * 2.4
      if (y + 0.55 > p.y + top) break
      for (const [half, depth, alongX] of [[p.hw, p.hd, true], [p.hd, p.hw, false]] as const) {
        const n = Math.floor((half * 2 - 0.8) / 1.9)
        for (let k = 0; k < n; k++) for (const s of [-1, 1]) {
          const o = (k - (n - 1) / 2) * 1.9, door = f === 0 && k === n >> 1 && s > 0 && alongX
          const h = door ? 2 : 1.1, cy = door ? p.y + 1 : y
          if (alongX) this.put('window', p.x + o, cy, p.z + s * depth, 0.8, h, 0.12)
          else this.put('window', p.x + s * depth, cy, p.z + o, 0.12, h, 0.8)
          if (this.fine) this.casement(alongX ? p.x + o : p.x + s * depth, cy, alongX ? p.z + s * depth : p.z + o, h, s, alongX, door)
        }
      }
    }
  }

  /** Marco, parteluz, alféizar y contraventanas; o el dintel, el picaporte y el escalón de la puerta. */
  private casement(x: number, y: number, z: number, h: number, out: number, alongX: boolean, door: boolean) {
    const c = this.tone.r, bar = (name: Pool, tone: number, u: number, v: number, w: number, tall: number, deep: number, off = 0) => {
      this.tone.setScalar(c * tone)
      alongX ? this.put(name, x + u, y + v, z + out * off, w, tall, deep) : this.put(name, x + out * off, y + v, z + u, deep, tall, w)
    }
    for (const s of [-1, 1]) bar('trim', 1, s * 0.44, 0, 0.1, h + 0.1, 0.2)
    bar('trim', 1, 0, h / 2 + 0.04, 0.98, 0.1, 0.22)
    if (door) { bar('trim', 0.45, 0.24, -0.05, 0.08, 0.08, 0.24); bar('trim', 0.55, 0, 0.35, 0.78, 0.05, 0.16); bar('trim', 0.55, 0, -0.45, 0.78, 0.05, 0.16); bar('wall', 0.86, 0, -h / 2 + 0.07, 1.2, 0.16, 0.55, 0.25) }
    else {
      bar('trim', 1, 0, 0, 0.06, h, 0.17); bar('trim', 1, 0, 0.1, 0.8, 0.06, 0.17)
      bar('trim', 0.95, 0, -h / 2 - 0.04, 1.08, 0.09, 0.34)
      for (const s of [-1, 1]) { bar('trim', 0.72, s * 0.68, 0, 0.36, h, 0.17); bar('trim', 0.6, s * 0.68, h * 0.28, 0.3, 0.05, 0.2); bar('trim', 0.6, s * 0.68, -h * 0.28, 0.3, 0.05, 0.2) }
    }
    this.tone.setScalar(c)
  }

  /** Zócalo, esquinas y franja entre plantas. */
  private adorn(p: Prop, top: number) {
    const c = this.tone.r, w = p.hw * 2, d = p.hd * 2
    this.tone.setScalar(c * 0.82); this.put('trim', p.x, p.y + 0.18, p.z, w + 0.14, 0.42, d + 0.14)
    this.tone.setScalar(c * 0.9)
    for (const a of [-1, 1]) for (const b of [-1, 1]) this.put('trim', p.x + a * (p.hw - 0.1), p.y + top / 2, p.z + b * (p.hd - 0.1), 0.28, top, 0.28)
    for (let y = 2.75; y < top - 0.5; y += 2.4) this.put('trim', p.x, p.y + y, p.z, w + 0.1, 0.1, d + 0.1)
    if (!p.broken && !p.gable) { // azotea con pretil y trampilla
      const y = p.y + p.h + 0.12
      for (const s of [-1, 1]) { this.put('trim', p.x, y, p.z + s * (p.hd + 0.12), w + 0.5, 0.34, 0.2); this.put('trim', p.x + s * (p.hw + 0.12), y, p.z, 0.2, 0.34, d + 0.5) }
      this.put('wall', p.x + p.hw * 0.4, y, p.z - p.hd * 0.3, 0.9, 0.5, 0.9)
    }
    this.tone.setScalar(c)
  }

  private ruin(p: Prop) {
    const f = this.falling.get(p)
    if (f) { // la mole se hunde ladeándose
      const t = f.age / FALL_TIME.house, h = f.h * (1 - t * t), lean = t * 0.16 * (hash(p.x, p.z) < 0.5 ? -1 : 1)
      this.put('wall', p.x, p.y + h / 2, p.z, p.hw * 2, h, p.hd * 2, 0, lean, lean * 0.7)
      this.put('roof', p.x, p.y + h, p.z, p.hw * 2, 0.3, p.hd * 2, 0, lean * 1.5, lean)
    }
    for (let k = 0; k < RUBBLE; k++) {
      const a = hash(p.x + k, p.z + 1) * 2 - 1, b = hash(p.z + k, p.x + 2) * 2 - 1
      const mid = 1 - Math.max(Math.abs(a), Math.abs(b)), s = 0.5 + hash(k, p.x) * 1.3
      const x = p.x + a * (p.hw + 0.9), z = p.z + b * (p.hd + 0.9)
      this.put(k % 3 ? 'wall' : 'roof', x, this.terrain!.height(x, z) + 0.12 + mid * 0.5, z,
        s, 0.25 + hash(k, p.z) * 0.5, s * (0.5 + hash(p.z, k) * 0.6), hash(k, 3) * 6.28, (hash(k, 5) - 0.5) * 0.9, (hash(k, 7) - 0.5) * 0.7)
    }
    if (!this.fine) return
    for (let k = 0; k < RUBBLE * 2; k++) { // ladrillos sueltos, y vigas que asoman
      const a = hash(p.x - k, p.z + 5) * 2 - 1, b = hash(p.z - k, p.x + 6) * 2 - 1, x = p.x + a * (p.hw + 1), z = p.z + b * (p.hd + 1), y = this.terrain!.height(x, z), beam = k < 8, s = 0.16 + hash(k, 13) * 0.16
      if (beam) this.put('trunk', x * 0.4 + p.x * 0.6, y + 0.7, z * 0.4 + p.z * 0.6, 0.18, 0.18, 1.6 + hash(k, 14) * 1.6, hash(k, 15) * 6.28, (hash(k, 16) - 0.5) * 1.3)
      else this.put('wall', x, y + s * 0.3, z, s * 1.6, s * 0.7, s, hash(k, 17) * 6.28, (hash(k, 18) - 0.5) * 0.6)
    }
  }
}
