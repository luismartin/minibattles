import * as THREE from 'three'
import { BASE, BOARD } from '../sim/board'
import type { Rect } from '../sim/formation'
import { DT, St, type Sim, type Wreck } from '../sim/sim'
import { FLAT, Terrain, type Point } from '../sim/terrain'
import { WEAPONS } from '../sim/weapons'
import { WEATHER, type Weather, type WeatherId } from '../sim/weather'
import { drawBeasts, MAX_PARTS } from './beasts'
import { FLYING, type Bit } from './arsenal'
import { drawEngine, FINE_ENGINE, MAX_ENGINE_PARTS } from './engines'
import { Land } from './land'
import type { Mood } from './faces'
import { Sky } from './sky'
import { drawSoldiers, DRESSED, HELD, TRIMS, type Level, type Look } from './soldiers'

const MAX_UNITS = 4000
const MAX_STUCK = 1500
const MAX_BITS = 2400
const MAX_TRACERS = 600
const MAX_BLASTS = 48
const MAX_FLAMES = 1600
/** Con el detalle más alto: lenguas y pavesas, chispas y fogonazos, piezas de proyectiles y chispas en vuelo. */
const FINE_FLAMES = 4800, MAX_GLOWS = 2600, MAX_MUNITIONS = 16000, MAX_SPARKS = 700
const EDGE_POINTS = 40
/** Luz del sol y del cielo con cada clima: sin sol, las sombras se borran, pero no se oscurece tanto como para confundir los bandos. */
const LIGHT: Record<WeatherId, [sun: number, sky: number]> = { clear: [2.45, 1.15], rain: [1.1, 2.2], mud: [2.1, 1.3], wind: [2.45, 1.15], fog: [0.8, 2.3], storm: [0.75, 2.2] }
/** Rapidez a la que el viento se lleva el humo, en m/s. */
const WAFT = 6
/** Píxeles por metro a partir de los cuales los soldados se dibujan con brazos y piernas. */
const DETAIL = 8
/** Y a partir de los cuales se distinguen las prendas pequeñas. */
const CLOSE = 22
/** Y las caras. */
const FACE = 36
/** Con el detalle más alto se distinguen antes las prendas, y desde aquí se dibuja todo. */
const FINEST = 15
/** Soldados con todo el detalle a la vez, para que siga yendo fluido; si se ven más, todos bajan un escalón. */
const CROWD = 1200

/** Escribe una caja girada (guiñada + cabeceo) en el buffer de instancias. */
function put(a: Float32Array, i: number, x: number, y: number, z: number, yaw: number, pitch: number, w: number, h: number, l: number) {
  const o = i * 16, cy = Math.cos(yaw), sy = Math.sin(yaw), c = Math.cos(pitch), s = Math.sin(pitch)
  a[o] = cy * w; a[o + 1] = 0; a[o + 2] = -sy * w; a[o + 3] = 0
  a[o + 4] = s * sy * h; a[o + 5] = c * h; a[o + 6] = s * cy * h; a[o + 7] = 0
  a[o + 8] = c * sy * l; a[o + 9] = -s * l; a[o + 10] = c * cy * l; a[o + 11] = 0
  a[o + 12] = x; a[o + 13] = y; a[o + 14] = z; a[o + 15] = 1
}

export class View {
  readonly renderer: THREE.WebGLRenderer
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 600)
  private readonly scene = new THREE.Scene()
  private readonly beasts; private readonly bodies; private readonly limbs; private readonly arms; private readonly shields; private readonly shots
  private readonly stuck; private readonly bits; private readonly tracers; private readonly blasts
  private readonly engines; private readonly flames
  private readonly trims; private readonly munitions; private readonly lodged; private readonly glows
  /** Dónde está clavado cada proyectil: posición, guiñada, cabeceo y arma. */
  private readonly lodgedAt = new Float32Array(MAX_STUCK * 6)
  private lodgedDirty = true
  /** Chispas en vuelo. */
  private readonly spark = Array.from({ length: MAX_SPARKS }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 0, life: 0 }))
  private sparkAt = 0
  private glowN = 0
  /** ¿Corre el tiempo en este fotograma? */
  private moving = false
  /** Tiempo de dibujo: agita las llamas. */
  private clock = 0
  private readonly outline: THREE.LineLoop
  private readonly trace = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x000000, depthTest: false }))
  private readonly land = new Land()
  private readonly sky = new Sky()
  private readonly dome = new THREE.HemisphereLight(0xffffff, 0xa4acbc, 1.15)
  private readonly sun = new THREE.DirectionalLight(0xffffff, 2.45)
  private terrain = new Terrain(FLAT)
  /** Tamaño del tablero respecto al normal. */
  private scale = 1
  private stuckN = 0

  private readonly bit = Array.from({ length: MAX_BITS }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 0, s: 0, life: 0, tone: 0, float: false }))
  private bitAt = 0
  private tracerList: { x: number; y: number; z: number; tx: number; ty: number; tz: number; life: number }[] = []
  private blastList: { x: number; y: number; z: number; r: number; life: number }[] = []
  private readonly colors = [new THREE.Color(), new THREE.Color()]
  private readonly tmp = new THREE.Color()

  // Cámara isométrica: solo giran la guiñada, el zoom y el punto de mira.
  yaw = Math.PI / 4
  /** Detalle con que se dibujan los soldados. */
  level: Level = 'figuras'
  /** Soldados con todo el detalle que aguanta el equipo a la vez. */
  crowd = CROWD
  /** Caras impuestas, para enseñarlas todas; si no, salen de lo que le pasa a cada uno. */
  moods: ((i: number) => Mood) | null = null
  pitch = Math.atan(1 / Math.SQRT2)
  zoom = 1
  readonly look = new THREE.Vector3()
  /** Encuadre hacia el que se desliza la cámara; lo cancela cualquier gesto. */
  private goal: { x: number; z: number; zoom: number; yaw: number; pitch: number } | null = null
  /** Repite el encuadre automático si cambia la ventana; lo cancela cualquier gesto. */
  private follow: (() => void) | null = null
  /** Ángulo de la preparación, para recuperarlo después. */
  private home: { yaw: number; pitch: number } | null = null

  constructor(private readonly host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    host.appendChild(this.renderer.domElement)
    this.scene.background = new THREE.Color(0x000000)

    this.scene.add(this.land.group)
    this.scene.add(this.dome, this.sky.group)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(4096, 4096)
    this.sun.shadow.bias = -0.0006
    this.sun.shadow.normalBias = 0.05
    this.scene.add(this.sun)

    const box = new THREE.BoxGeometry(1, 1, 1)
    const make = (geo: THREE.BufferGeometry, mat: THREE.Material, n: number, shadow: boolean) => {
      const m = new THREE.InstancedMesh(geo, mat, n)
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      m.frustumCulled = false; m.castShadow = shadow; m.count = 0
      this.scene.add(m)
      return m
    }
    const dark = () => new THREE.MeshLambertMaterial({ color: 0x23252b })
    this.bodies = make(box, new THREE.MeshLambertMaterial(), MAX_UNITS, true)
    this.bodies.receiveShadow = true
    this.bodies.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_UNITS * 3), 3)
    this.limbs = make(box, new THREE.MeshLambertMaterial(), MAX_UNITS * DRESSED, true)
    this.limbs.receiveShadow = true
    this.limbs.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_UNITS * DRESSED * 3), 3)
    this.arms = make(box, dark(), MAX_UNITS * HELD, true)
    this.shields = make(box, new THREE.MeshLambertMaterial(), MAX_UNITS, true)
    this.shields.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_UNITS * 3), 3)
    this.beasts = make(box, new THREE.MeshLambertMaterial(), MAX_PARTS, true)
    this.beasts.receiveShadow = true
    this.beasts.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PARTS * 3), 3)
    this.engines = make(box, new THREE.MeshLambertMaterial(), MAX_ENGINE_PARTS, true)
    this.engines.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_ENGINE_PARTS * 3), 3)
    this.flames = make(box, new THREE.MeshBasicMaterial(), FINE_FLAMES, false)
    this.flames.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(FINE_FLAMES * 3), 3)
    this.shots = make(box, dark(), 8000, true)
    this.stuck = make(box, dark(), MAX_STUCK, false)
    const tinted = (mat: THREE.Material, n: number, shadow: boolean) => {
      const m = make(box, mat, n, shadow)
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3)
      return m
    }
    this.trims = tinted(new THREE.MeshLambertMaterial(), CROWD * TRIMS, false)
    this.trims.receiveShadow = true
    this.munitions = tinted(new THREE.MeshLambertMaterial(), MAX_MUNITIONS, true)
    this.lodged = tinted(new THREE.MeshLambertMaterial(), MAX_STUCK * 5, false)
    this.glows = tinted(new THREE.MeshBasicMaterial(), MAX_GLOWS, false)
    this.bits = tinted(new THREE.MeshLambertMaterial(), MAX_BITS * 3, true)
    this.tracers = make(box, new THREE.MeshBasicMaterial({ color: 0xffa51f, transparent: true, opacity: 0.8 }), MAX_TRACERS, false)
    this.blasts = make(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ flatShading: true, emissive: 0x7a2c00 }), MAX_BLASTS, false)
    this.blasts.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BLASTS * 3), 3)

    this.outline = new THREE.LineLoop(
      new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(EDGE_POINTS * 12), 3)),
      new THREE.LineBasicMaterial({ color: 0x000000, depthTest: false }),
    )
    this.outline.visible = false; this.outline.frustumCulled = false
    this.trace.frustumCulled = false
    // Los últimos: como no miran la profundidad, el suelo los taparía si se dibujara después.
    this.outline.renderOrder = this.trace.renderOrder = 1
    this.scene.add(this.outline, this.trace)

    new ResizeObserver(() => this.resize()).observe(host)
    this.resize()
  }

  setColors(a: string, b: string) { this.colors[0].set(a); this.colors[1].set(b) }

  setOutline(r: Rect | null) {
    this.outline.visible = !!r
    if (!r) return
    const p = this.outline.geometry.getAttribute('position') as THREE.BufferAttribute
    const c = [[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]]
    // Subdividido para que se pegue al relieve.
    for (let i = 0; i < EDGE_POINTS * 4; i++) {
      const e = Math.floor(i / EDGE_POINTS), t = (i % EDGE_POINTS) / EDGE_POINTS, a = c[e], b = c[(e + 1) % 4]
      const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t
      p.setXYZ(i, x, this.terrain.height(x, z) + 0.06, z)
    }
    p.needsUpdate = true
  }

  /** Trazo provisional del camino que se está dibujando. */
  setTrace(pts: Point[]) {
    this.trace.visible = pts.length > 1
    this.trace.geometry.dispose()
    this.trace.geometry = new THREE.BufferGeometry().setFromPoints(pts.map(p => new THREE.Vector3(p.x, this.terrain.height(p.x, p.z) + 0.1, p.z)))
  }

  setTerrain(t: Terrain, w: Weather = WEATHER[0], bearing = 0) {
    this.terrain = t
    this.scale = BOARD.width / BASE.width
    this.land.build(t, w, bearing)
    this.sky.set(w, bearing, t)
    ;[this.sun.intensity, this.dome.intensity] = LIGHT[w.id]
    const k = this.scale
    this.sun.position.set(-62 * k, 70 * k, 28 * k)
    Object.assign(this.sun.shadow.camera, { left: -78 * k, right: 78 * k, top: 72 * k, bottom: -72 * k, near: 1, far: 220 * k })
    this.sun.shadow.camera.updateProjectionMatrix()
    this.camera.far = 600 * k
    this.setZoom(this.zoom)
  }

  /** ¿Se dibuja todo con el detalle más alto? */
  private get fine() { return this.level === 'detallados' }

  /** Dibuja un proyectil pieza a pieza. */
  private assemble(mesh: THREE.InstancedMesh, n: number, bits: readonly Bit[], x: number, y: number, z: number, yaw: number, pitch: number) {
    const m = mesh.instanceMatrix.array as Float32Array, col = mesh.instanceColor!.array as Float32Array
    const a = Math.sin(yaw), c = Math.cos(yaw), s = Math.sin(pitch), d = Math.cos(pitch)
    for (const [px, py, pz, w, h, l, p, tone] of bits) {
      col.set(tone as readonly number[], n * 3)
      put(m, n++, x + c * px + s * a * py + d * a * pz, y + d * py - s * pz, z - a * px + s * c * py + d * c * pz, yaw, pitch + p, w, h, l)
    }
    return n
  }

  /** Bloque que brilla: fogonazos, chispas y brasas. */
  private glow(x: number, y: number, z: number, yaw: number, pitch: number, w: number, h: number, l: number, hue: number, light: number) {
    if (this.glowN >= MAX_GLOWS) return
    this.tmp.setHSL(hue, 1, light).toArray(this.glows.instanceColor!.array as Float32Array, this.glowN * 3)
    put(this.glows.instanceMatrix.array as Float32Array, this.glowN++, x, y, z, yaw, pitch, w, h, l)
  }

  private sparkle(x: number, y: number, z: number, n: number, v: number, s = 0.09) {
    for (let k = 0; k < n; k++) {
      const p = this.spark[this.sparkAt++ % MAX_SPARKS], a = Math.random() * 6.283, out = v * (0.3 + Math.random() * 0.7)
      p.x = x; p.y = y; p.z = z; p.vx = Math.cos(a) * out; p.vz = Math.sin(a) * out; p.vy = v * (0.3 + Math.random() * 0.8)
      p.s = s * (0.6 + Math.random() * 0.8); p.life = 0.25 + Math.random() * 0.6
    }
  }

  reset() {
    for (const p of this.spark) p.life = 0
    this.land.sync(); this.sky.restart()
    this.stuckN = 0; this.tracerList = []; this.blastList = []
    for (const b of this.bit) b.life = 0
  }

  private resize() {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight)
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.setSize(w, h)
    this.follow?.()
  }

  private aspect() { return this.host.clientWidth / Math.max(1, this.host.clientHeight) }
  /** Metros que hay que ver a lo alto para que quepa el tablero entero, se gire como se gire. */
  private whole(pitch = this.pitch) {
    const diagonal = Math.hypot(BOARD.width, BOARD.depth)
    return Math.max((diagonal * 1.03) / this.aspect(), diagonal * Math.sin(pitch) + 10)
  }
  /** Altura visible en metros. */
  private span() { return this.whole() / this.zoom }

  /** Encuadra a quienes siguen en pie y gira hacia donde el tablero llena mejor la ventana; `pad`, píxeles tapados arriba y abajo. */
  frame(sim: Sim, pad: () => { top: number; bottom: number }) {
    this.home ??= { yaw: this.yaw, pitch: this.pitch }
    this.follow = () => this.frame(sim, pad)
    const up: number[] = [], covered = pad()
    for (let i = 0; i < sim.n; i++) if (sim.state[i] <= St.Flee) up.push(i)
    if (!up.length) { this.goal = { x: 0, z: 0, zoom: 1, yaw: this.yaw, pitch: this.pitch }; return }
    let best = -Infinity
    for (let a = -18; a <= 18; a++) for (const pitch of [this.pitch, 0.5, 0.62, 0.74, 0.86, 0.98, 1.1]) {
      const yaw = this.yaw + (a * Math.PI) / 36, shot = this.shot(sim, up, yaw, pitch, covered)
      // A igualdad de pantalla llena, soldados más grandes y el menor giro posible.
      const score = shot.cover + 0.05 * shot.goal.zoom / this.scale - 0.003 * Math.abs(a) - 0.1 * Math.abs(pitch - this.pitch)
      if (score > best) { best = score; this.goal = shot.goal }
    }
  }

  /** Encuadre más ceñido a esos soldados desde un ángulo, y qué parte de la ventana cubre entonces el tablero. */
  private shot(sim: Sim, units: number[], yaw: number, pitch: number, pad: { top: number; bottom: number }) {
    const c = Math.cos(yaw), s = Math.sin(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch), aspect = this.aspect()
    const px = Math.max(1, this.host.clientHeight)
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity
    for (const i of units) {
      const u = sim.x[i] * c - sim.z[i] * s, v = sim.y[i] * cp - (sim.x[i] * s + sim.z[i] * c) * sp
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v)
    }
    const free = Math.max(0.5, 1 - (pad.top + pad.bottom) / px), whole = this.whole(pitch)
    const zoom = Math.max(0.9, Math.min(3.5 * this.scale, whole / Math.max(((u1 - u0) * 1.04 + 4) / aspect, (v1 - v0 + 5) / free)))
    const h = whole / zoom, u = (u0 + u1) / 2
    // El centro sube o baja para que los ejércitos queden en la parte despejada.
    const v = -((v0 + v1) / 2 + ((pad.top - pad.bottom) / 2 / px) * h) / sp
    const N = 24
    let hit = 0
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const a = u + ((i + 0.5) / N - 0.5) * h * aspect, b = v + (((j + 0.5) / N - 0.5) * h) / sp
      if (Math.abs(a * c + b * s) <= BOARD.width / 2 && Math.abs(b * c - a * s) <= BOARD.depth / 2) hit++
    }
    return { cover: hit / (N * N), goal: { x: u * c + v * s, z: v * c - u * s, zoom, yaw, pitch } }
  }

  /** Vuelve al tablero entero, con el ángulo que había antes de la batalla. */
  unframe() {
    this.goal = { x: 0, z: 0, zoom: 1, yaw: this.yaw, pitch: this.pitch, ...this.home }
    this.home = this.follow = null
  }

  private glide() {
    const g = this.goal
    if (!g) return
    this.yaw += (g.yaw - this.yaw) * 0.1; this.pitch += (g.pitch - this.pitch) * 0.1
    this.zoom *= Math.pow(g.zoom / this.zoom, 0.1)
    this.look.x += (g.x - this.look.x) * 0.1; this.look.z += (g.z - this.look.z) * 0.1
    if (Math.abs(g.zoom - this.zoom) < 0.002 && Math.abs(g.yaw - this.yaw) + Math.abs(g.pitch - this.pitch) < 0.001 && Math.hypot(g.x - this.look.x, g.z - this.look.z) < 0.05) this.goal = null
  }

  /** Gira la vista a mano. */
  turn(yaw: number, pitch: number) {
    this.goal = this.follow = null
    this.yaw += yaw
    this.pitch = Math.max(0.42, Math.min(1.1, this.pitch + pitch))
  }

  updateCamera() {
    const h = this.span() / 2, w = h * (this.host.clientWidth / Math.max(1, this.host.clientHeight)), c = this.camera
    c.left = -w; c.right = w; c.top = h; c.bottom = -h
    const far = 250 * this.scale, k = Math.cos(this.pitch) * far
    c.position.set(this.look.x + Math.sin(this.yaw) * k, this.look.y + Math.sin(this.pitch) * far, this.look.z + Math.cos(this.yaw) * k)
    c.lookAt(this.look)
    c.updateProjectionMatrix(); c.updateMatrixWorld()
  }

  /** Vestidos hay más que ver, así que deja acercarse el doble; y con el detalle más alto, el triple. */
  private closest() { return (this.fine ? 21 : this.level === 'vestidos' ? 14 : 7) * this.scale }
  setZoom(z: number) { this.zoom = Math.max(0.9, Math.min(this.closest(), z)); this.pan(0, 0) }
  /** Cambia el detalle sin mover la cámara, salvo que esté más cerca de lo que admite el nuevo. */
  setLevel(level: Level) {
    this.level = level
    this.land.refine(this.fine)
    this.lodgedDirty = true
    if (this.zoom > this.closest()) this.setZoom(this.zoom)
  }

  /** Desplaza la vista; solo tiene recorrido al acercarse, y nunca más allá del tablero. */
  pan(dxPx: number, dyPx: number) {
    this.goal = this.follow = null
    const m = this.span() / Math.max(1, this.host.clientHeight)
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw), fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw)
    const a = -dxPx * m, b = (dyPx * m) / Math.sin(this.pitch)
    const room = Math.max(0, Math.min(1, (this.zoom - 1) * 1.2))
    this.look.x = THREE.MathUtils.clamp(this.look.x + rx * a + fx * b, -room * BOARD.width / 2, room * BOARD.width / 2)
    this.look.z = THREE.MathUtils.clamp(this.look.z + rz * a + fz * b, -room * BOARD.depth / 2, room * BOARD.depth / 2)
  }

  /** Punto del tablero bajo el puntero. */
  pick(clientX: number, clientY: number): { x: number; z: number } {
    const r = this.renderer.domElement.getBoundingClientRect()
    const ray = new THREE.Raycaster()
    this.updateCamera()
    ray.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2), this.camera)
    const o = ray.ray.origin, d = ray.ray.direction
    let t = -o.y / d.y
    // Con relieve, el primer punto del rayo que toca el suelo queda antes que el plano.
    if (!this.terrain.flat) for (let s = (14 - o.y) / d.y; s < t; s += 0.25) {
      const x = o.x + d.x * s, z = o.z + d.z * s
      if (Math.abs(x) <= BOARD.width / 2 && Math.abs(z) <= BOARD.depth / 2 && o.y + d.y * s <= this.terrain.height(x, z)) { t = s; break }
    }
    return {
      x: THREE.MathUtils.clamp(o.x + d.x * t, -BOARD.width / 2, BOARD.width / 2),
      z: THREE.MathUtils.clamp(o.z + d.z * t, -BOARD.depth / 2, BOARD.depth / 2),
    }
  }

  private consume(sim: Sim) {
    for (const t of sim.tracers) {
      if (this.tracerList.length < MAX_TRACERS) this.tracerList.push({ ...t, life: 0.07 })
      if (!this.fine) continue
      // Las trazas cortas son chispas de acero contra acero, no disparos.
      if (Math.hypot(t.tx - t.x, t.tz - t.z) < 1) this.sparkle(t.x, t.y, t.z, 3, 2, 0.05)
      else if (Math.random() < 0.35) { this.smoke(t.x, t.y, t.z, 0.28); this.sparkle(t.tx, Math.max(t.ty, this.terrain.height(t.tx, t.tz)), t.tz, 2, 2.5, 0.05) }
    }
    sim.tracers.length = 0
    for (const s of sim.stuck) {
      const w = WEAPONS[s.weapon], ball = w.kind === 'ball'
      const t = ball ? w.shot[0] : 0.07, l = ball ? w.shot[1] : w.id === 'lanza' ? 1.9 : 0.9
      this.lodgedAt.set([s.x, ball ? s.y : s.y + l * 0.33, s.z, ball ? s.x : Math.atan2(s.vx, s.vz), ball ? 0.6 : -Math.atan2(s.vy, Math.hypot(s.vx, s.vz)), s.weapon], (this.stuckN % MAX_STUCK) * 6)
      this.lodgedDirty = true
      if (ball) put(this.stuck.instanceMatrix.array as Float32Array, this.stuckN++ % MAX_STUCK, s.x, s.y, s.z, s.x, 0.6, t, t, l)
      else put(this.stuck.instanceMatrix.array as Float32Array, this.stuckN++ % MAX_STUCK, s.x, s.y + l * 0.33, s.z,
        Math.atan2(s.vx, s.vz), -Math.atan2(s.vy, Math.hypot(s.vx, s.vz)), 0.07, 0.07, l)
      this.stuck.instanceMatrix.needsUpdate = true
    }
    sim.stuck.length = 0
    this.stuck.count = Math.min(this.stuckN, MAX_STUCK)
    for (const b of sim.blasts) {
      if (this.blastList.length >= MAX_BLASTS) this.blastList.shift()
      this.blastList.push({ ...b, life: 0 })
      if (this.fine) {
        this.sparkle(b.x, b.y + 0.3, b.z, b.r < 2 ? 5 : 22, 3 + b.r * 1.6, 0.13)
        for (let k = 0; k < (b.r < 2 ? 1 : 4); k++) { const a = k * 2.4, d = b.r * 0.3; this.smoke(b.x + Math.cos(a) * d, b.y + 0.4 + Math.random() * b.r * 0.4, b.z + Math.sin(a) * d, 0.35 + b.r * 0.06) }
      }
      if (b.r < 2) continue
      for (let i = 0; i < 26; i++) {
        const p = this.bit[this.bitAt++ % MAX_BITS], a = Math.random() * 6.283, v = b.r * (0.5 + Math.random() * 1.6)
        p.x = b.x; p.y = b.y + 0.2; p.z = b.z
        p.vx = Math.cos(a) * v; p.vz = Math.sin(a) * v; p.vy = 4 + Math.random() * b.r * 2
        p.r = a; p.s = 0.12 + Math.random() * 0.3; p.life = 1.2 + Math.random() * 1.4
        p.tone = 0.11; p.float = false
      }
    }
    sim.blasts.length = 0
    for (const w of sim.wrecks) { this.land.wreck(w.prop, w.h); if (w.what !== 'charred') this.crumble(w) }
    sim.wrecks.length = 0
  }

  /** Cascotes y polvo de un derribo. */
  private crumble({ prop: q, what, h }: Wreck) {
    const house = q.kind === 'house', all = what === 'down'
    const chunks = house ? (all ? 90 : 45) : 8, dust = house ? (all ? 60 : 25) : 6
    for (let i = 0; i < chunks + dust; i++) {
      const p = this.bit[this.bitAt++ % MAX_BITS], a = Math.random() * 6.283, soft = i >= chunks
      const u = Math.random() * 2 - 1, v = Math.random() * 2 - 1
      p.x = q.x + u * (q.hw + 0.3); p.z = q.z + v * (q.hd + 0.3)
      // Lo que se rompe es la parte alta; al hundirse, todo el volumen.
      p.y = q.y + (all ? Math.random() * h : h * (0.6 + Math.random() * 0.4))
      const out = (soft ? 1.5 : 3) * (0.4 + Math.random())
      p.vx = u * out + Math.cos(a) * 0.8; p.vz = v * out + Math.sin(a) * 0.8
      p.vy = soft ? 0.6 + Math.random() * 1.6 : Math.random() * 4
      p.r = a; p.s = soft ? 0.7 + Math.random() * 1.3 : 0.2 + Math.random() * 0.55
      p.life = soft ? 1.2 + Math.random() * 1.6 : 2.5 + Math.random() * 3
      p.tone = soft ? 0.62 : 0.4 + Math.random() * 0.4; p.float = soft
    }
  }

  /** `alpha`: fracción entre el paso anterior y el actual; `dt`: segundos simulados desde el último dibujo. */
  render(sim: Sim, alpha: number, dt: number) {
    const fine = this.fine
    this.glowN = 0; this.moving = dt > 0
    this.consume(sim)
    this.land.update(dt); this.sky.update(dt)
    this.glide()
    this.updateCamera()
    this.drawUnits(sim, alpha)
    this.commit(this.beasts, drawBeasts(sim, alpha, this.terrain, this.colors, this.beasts.instanceMatrix.array as Float32Array, this.beasts.instanceColor!.array as Float32Array, fine ? this.near() : undefined))

    let m = this.shots.instanceMatrix.array as Float32Array
    const back = (1 - alpha) * DT
    const parts = fine && sim.shots * 6 <= MAX_MUNITIONS
    let pieces = 0
    for (let k = 0; k < sim.shots; k++) {
      const w = WEAPONS[sim.sweapon[k]], vx = sim.svx[k], vy = sim.svy[k], vz = sim.svz[k]
      const [t, l] = w.shot
      if (parts) {
        const x = sim.sx[k] - vx * back, y = sim.sy[k] - vy * back, z = sim.sz[k] - vz * back, yaw = Math.atan2(vx, vz)
        // Las rocas, las balas y las granadas ruedan por el aire.
        const tumble = w.kind === 'ball' || w.id === 'granada' || w.fire > 0
        pieces = this.assemble(this.munitions, pieces, FLYING[w.id] ?? FLYING.arco, x, y, z, yaw, tumble ? (sim.time - back) * 7 + k : -Math.atan2(vy, Math.hypot(vx, vz)))
        if (w.id === 'bazooka' && dt > 0 && Math.random() < dt * 40) this.smoke(x - vx * 0.02, y, z - vz * 0.02, 0.3)
        continue
      }
      put(m, k, sim.sx[k] - vx * back, sim.sy[k] - vy * back, sim.sz[k] - vz * back,
        Math.atan2(vx, vz), -Math.atan2(vy, Math.hypot(vx, vz)), t, t, l)
    }
    this.commit(this.shots, sim.shots)
    if (parts) this.shots.count = 0
    this.commit(this.munitions, pieces)
    if (fine && this.lodgedDirty) {
      let n = 0
      const p = this.lodgedAt
      for (let k = 0; k < Math.min(this.stuckN, MAX_STUCK); k++) { const o = k * 6; n = this.assemble(this.lodged, n, FLYING[WEAPONS[p[o + 5]].id] ?? FLYING.arco, p[o], p[o + 1], p[o + 2], p[o + 3], p[o + 4]) }
      this.commit(this.lodged, n)
      this.lodgedDirty = false
    }
    if (!fine || !this.stuckN) this.lodged.count = 0
    this.stuck.count = fine ? 0 : Math.min(this.stuckN, MAX_STUCK)
    this.burn(sim, back, dt)

    m = this.tracers.instanceMatrix.array as Float32Array
    this.tracerList = this.tracerList.filter(t => (t.life -= dt) > 0)
    this.tracerList.forEach((t, i) => {
      const dx = t.tx - t.x, dy = t.ty - t.y, dz = t.tz - t.z, h = Math.hypot(dx, dz), l = Math.hypot(h, dy)
      put(m, i, t.x + dx / 2, t.y + dy / 2, t.z + dz / 2, Math.atan2(dx, dz), -Math.atan2(dy, h), fine ? 0.045 : 0.07, fine ? 0.045 : 0.07, l)
      if (!fine || t.life < 0.02 || l < 1) return
      // Fogonazo en la boca del arma y chispazo donde da.
      const yaw = Math.atan2(dx, dz), s = t.life / 0.07
      this.glow(t.x + (dx / l) * 0.25, t.y + (dy / l) * 0.25, t.z + (dz / l) * 0.25, yaw, 0, 0.1, 0.1, 0.5 * s, 0.14, 0.75)
      this.glow(t.x + (dx / l) * 0.12, t.y + (dy / l) * 0.12, t.z + (dz / l) * 0.12, yaw, 0.78, 0.28 * s, 0.2 * s, 0.2 * s, 0.09, 0.55)
      this.glow(t.tx, t.ty, t.tz, yaw, 0.78, 0.12, 0.12, 0.12, 0.13, 0.7)
    })
    this.commit(this.tracers, this.tracerList.length)

    m = this.blasts.instanceMatrix.array as Float32Array
    this.blastList = this.blastList.filter(b => (b.life += dt) < 0.42)
    this.blastList.forEach((b, i) => {
      const t = b.life / 0.42, r = b.r * 0.75 * Math.sqrt(t) * (t > 0.55 ? (1 - t) / 0.45 : 1) + 0.01
      put(m, i, b.x, b.y + r * 0.35, b.z, b.x, 0, r, r, r)
      this.blasts.setColorAt(i, this.tmp.setHSL(0.13 - t * 0.09, 1, 0.66 - t * 0.26))
      if (!fine) return
      // Lenguas que rompen la bola de fuego.
      for (let k = 0; k < 10; k++) {
        const a = k * 0.628 + b.x, up = 0.2 + (k % 3) * 0.45, q = r * (0.75 + (k % 4) * 0.12), s = r * (0.34 - t * 0.2)
        this.glow(b.x + Math.cos(a) * Math.cos(up) * q, b.y + r * 0.35 + Math.sin(up) * q, b.z + Math.sin(a) * Math.cos(up) * q, a, up + t * 3, s, s, s, 0.15 - t * 0.1 - (k % 2) * 0.03, 0.72 - t * 0.3)
      }
    })
    this.commit(this.blasts, this.blastList.length)

    m = this.bits.instanceMatrix.array as Float32Array
    let n = 0
    for (const p of this.bit) {
      if (p.life <= 0) continue
      p.life -= dt
      if (p.float) { const k = Math.exp(-dt * 1.2); const gx = sim.gustX * WAFT, gz = sim.gustZ * WAFT; p.vx = gx + (p.vx - gx) * k; p.vy *= k; p.vz = gz + (p.vz - gz) * k } else p.vy -= 9.8 * dt
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt
      const floor = this.terrain.height(p.x, p.z) + p.s / 2
      if (p.y < floor && p.y > floor - 3 && Math.abs(p.x) < BOARD.width / 2 && Math.abs(p.z) < BOARD.depth / 2) { p.y = floor; p.vy = 0; p.vx *= 0.8; p.vz *= 0.8 }
      const s = p.s * Math.max(0, Math.min(1, p.life * 2))
      const c = this.bits.instanceColor!.array, o = n * 3
      if (fine) { // el humo, en jirones de varios tonos que se abren; los cascotes, irregulares
        const puff = p.float ? 3 : 1, grow = p.float ? 0.75 + Math.min(0.5, 0.4 / (p.life + 0.4)) : 1
        for (let k = 0; k < puff; k++) {
          const a = p.r + k * 2.1, d = puff > 1 ? s * 0.42 * grow : 0, q = p.float ? s * grow * (0.72 - k * 0.12) : s, j = n * 3
          c[j] = c[j + 1] = c[j + 2] = p.tone * (1 + (k - 1) * 0.16)
          put(m, n++, p.x + Math.cos(a) * d, p.y + (k - 1) * d * 0.7, p.z + Math.sin(a) * d, a, p.float ? a : p.r + p.y, p.float ? q : q * (0.7 + (p.r % 0.5)), p.float ? q : q * 0.62, p.float ? q : q * (1.5 - (p.r % 0.7)))
        }
        continue
      }
      c[o] = c[o + 1] = c[o + 2] = p.tone
      put(m, n++, p.x, p.y, p.z, p.r, p.float ? p.r : p.r + p.y, s, s, s)
    }
    this.commit(this.bits, n)
    if (fine) for (const p of this.spark) if (p.life > 0) {
      p.life -= dt; p.vy -= 9.8 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt
      const l = Math.min(1, p.life * 3)
      if (l > 0) this.glow(p.x, p.y, p.z, Math.atan2(p.vx, p.vz), -Math.atan2(p.vy, Math.hypot(p.vx, p.vz)), p.s * l, p.s * l, p.s * 3 * l, 0.05 + l * 0.09, 0.45 + l * 0.3)
    }
    this.commit(this.glows, this.glowN)

    this.renderer.render(this.scene, this.camera)
  }

  /** Llamas y humo de lo que arde, en el suelo, en los objetos y por el aire. */
  private burn(sim: Sim, back: number, dt: number) {
    this.clock += dt
    const m = this.flames.instanceMatrix.array as Float32Array, col = this.flames.instanceColor!.array as Float32Array, time = this.clock
    const fine = this.fine, most = fine ? FINE_FLAMES : MAX_FLAMES
    let n = 0
    const flame = (x: number, y: number, z: number, size: number, seed: number) => {
      if (n + 3 > most) return
      // Cada lengua sube, se estrecha y vuelve a empezar.
      const t = (time * (0.9 + (seed % 7) * 0.1) + seed * 0.37) % 1, s = size * (1 - t) * (0.7 + (seed % 5) * 0.12)
      this.tmp.setHSL(0.1 - t * 0.085, 1, 0.54 - t * 0.08)
      col[n * 3] = this.tmp.r; col[n * 3 + 1] = this.tmp.g; col[n * 3 + 2] = this.tmp.b
      put(m, n++, x + Math.sin(time * 3 + seed) * 0.12 + sim.gustX * t * size * 1.6, y + t * size * 2.4 + s * 0.5, z + sim.gustZ * t * size * 1.6, seed + t * 2, 0.4, s, s * 1.5, s)
      if (!fine) return
      // Una lengua menor y más clara al lado, y una pavesa que sube mucho más.
      const a = seed * 2.4 + time, d = size * 0.34, u = (t + 0.45) % 1, e = size * (1 - u) * 0.5, w = (time * 0.35 + seed * 0.61) % 1
      this.tmp.setHSL(0.145 - u * 0.05, 1, 0.68 - u * 0.12).toArray(col, n * 3)
      put(m, n++, x + Math.cos(a) * d + sim.gustX * u * size, y + u * size * 1.8 + e * 0.5, z + Math.sin(a) * d + sim.gustZ * u * size, a, 0.5, e, e * 1.8, e)
      this.tmp.setHSL(0.07, 1, 0.6 - w * 0.25).toArray(col, n * 3)
      put(m, n++, x + Math.sin(a * 1.3 + w * 5) * size * 0.6 + sim.gustX * w * 5, y + w * size * 6, z + Math.cos(a * 1.7 + w * 4) * size * 0.6 + sim.gustZ * w * 5, a, w * 6, 0.07 * (1 - w), 0.07 * (1 - w), 0.07 * (1 - w))
    }
    for (const b of sim.blazes) {
      const p = b.prop, fade = Math.min(1, b.left / 2, (b.life - b.left) * 1.5 + 0.2)
      const wide = p?.kind === 'house' ? p.hw : p ? p.h * 0.16 : b.r * 0.8, deep = p?.kind === 'house' ? p.hd : wide
      const count = p?.kind === 'house' ? 34 : p ? 9 : 11, tall = !p || p.down ? 0 : p.h
      for (let k = 0; k < count; k++) {
        const u = Math.sin(k * 12.9898 + b.x) * 0.98, v = Math.sin(k * 78.233 + b.z) * 0.98
        if (p?.kind === 'house' && !p.down && k % 2) { // por las paredes; el resto, en el tejado
          const s = k % 4 === 1 ? 1 : -1, up = (k / count) * tall * 0.75
          if (k % 8 < 4) flame(b.x + u * wide, b.y + up, b.z + s * (deep + 0.1), 0.8 * fade, k)
          else flame(b.x + s * (wide + 0.1), b.y + up, b.z + v * deep, 0.8 * fade, k)
        } else if (p?.kind === 'tree') flame(b.x + (p.down ? Math.sin(p.dir) * p.h * (k / count) : u * wide), b.y + tall * (0.2 + (k / count) * 0.65), b.z + (p.down ? Math.cos(p.dir) * p.h * (k / count) : v * wide), 0.85 * fade, k)
        else flame(b.x + u * wide, b.y + (p && !p.down ? tall * 0.85 : 0.05), b.z + v * deep, (p ? 1.1 : 0.65) * fade, k)
      }
      if (Math.random() < dt * (p?.kind === 'house' ? 16 : p ? 5 : 2) * fade) this.smoke(b.x + (Math.random() - 0.5) * wide, b.y + tall + 0.6, b.z + (Math.random() - 0.5) * deep, p ? 1 : 0.6)
    }
    for (let k = 0; k < sim.shots; k++) if (WEAPONS[sim.sweapon[k]].fire)
      for (let j = 0; j < 4; j++) flame(sim.sx[k] - sim.svx[k] * (back + j * 0.02), sim.sy[k] - sim.svy[k] * (back + j * 0.02) - 0.3, sim.sz[k] - sim.svz[k] * (back + j * 0.02), 0.9 - j * 0.15, k * 4 + j)
    this.commit(this.flames, n)
  }

  private smoke(x: number, y: number, z: number, size: number) {
    const p = this.bit[this.bitAt++ % MAX_BITS]
    p.x = x; p.y = y; p.z = z
    p.vx = 0.6 + Math.random() * 0.6; p.vz = Math.random() - 0.5; p.vy = 3 + Math.random() * 2
    p.r = Math.random() * 6; p.s = size * (0.6 + Math.random() * 0.8); p.life = 1.6 + Math.random() * 1.6
    p.tone = 0.16 + Math.random() * 0.14; p.float = true
  }

  /** Sube a la gráfica solo las `n` piezas en uso. */
  private commit(mesh: THREE.InstancedMesh, n: number) {
    mesh.count = n
    if (!n) return
    for (const b of [mesh.instanceMatrix, mesh.instanceColor]) if (b) {
      b.clearUpdateRanges(); b.addUpdateRange(0, n * b.itemSize)
      b.needsUpdate = true
    }
  }

  /** ¿Se ve a ese soldado, y lo bastante grande como para distinguirle los brazos? */
  private near() {
    const h = this.span(), c = Math.cos(this.yaw), s = Math.sin(this.yaw), sp = Math.sin(this.pitch), cp = Math.cos(this.pitch), { x: lx, z: lz } = this.look
    if (this.host.clientHeight / h < DETAIL) return () => false
    const u = (h / 2) * this.aspect() + 2, v = h / 2 + 2
    return (x: number, y: number, z: number) =>
      Math.abs((x - lx) * c - (z - lz) * s) < u && Math.abs(y * cp - ((x - lx) * s + (z - lz) * c) * sp) < v
  }

  /** Cuánto se dibuja de cada soldado según lo cerca que esté la cámara; con el detalle más alto, también según cuántos se vean. */
  private style(sim: Sim, near: (x: number, y: number, z: number) => boolean): Look {
    if (this.level === 'sencillo') return 'bar'
    if (this.level === 'figuras') return 'figure'
    const px = this.host.clientHeight / this.span(), usual: Look = px < CLOSE ? 'plain' : px < FACE ? 'full' : 'face'
    if (!this.fine) return usual
    let seen = 0
    for (let i = 0; i < Math.min(sim.n, MAX_UNITS); i++) if (sim.state[i] !== St.Gone && near(sim.x[i], sim.y[i], sim.z[i])) seen++
    if (px >= FINEST && seen * 1.1 <= Math.min(CROWD, this.crowd)) return 'fine'
    return usual === 'plain' && seen <= this.crowd * 2.5 ? 'full' : usual
  }

  private drawUnits(sim: Sim, a: number) {
    const array = (b: THREE.InstancedBufferAttribute | null) => b!.array as Float32Array
    const { bodies, limbs, arms, shields, engines } = this
    const near = this.near(), fine = this.fine
    const n = drawSoldiers(sim, a, this.terrain, this.colors, near, {
      trunk: array(bodies.instanceMatrix), trunkColor: array(bodies.instanceColor), limbs: array(limbs.instanceMatrix), limbsColor: array(limbs.instanceColor),
      held: array(arms.instanceMatrix), shields: array(shields.instanceMatrix), shieldsColor: array(shields.instanceColor),
      trims: array(this.trims.instanceMatrix), trimsColor: array(this.trims.instanceColor),
    }, MAX_UNITS, this.style(sim, near), this.moods)
    this.commit(this.trims, n.trims ?? 0)
    this.commit(bodies, n.bodies); this.commit(limbs, n.limbs); this.commit(arms, n.held); this.commit(shields, n.shields)

    const m = array(engines.instanceMatrix), col = array(engines.instanceColor)
    let parts = 0, guns = sim.relics.length
    if (fine) for (let i = 0; i < n.bodies; i++) if (WEAPONS[sim.weapon[i]].engine) guns++
    const rich = fine && guns * FINE_ENGINE <= MAX_ENGINE_PARTS
    for (let i = 0; i < n.bodies; i++) { // pieza apoyada en el suelo, delante del artillero
      const w = WEAPONS[sim.weapon[i]]
      if (!w.engine || (sim.mate[i] >= 0 && !sim.air[i] && sim.state[i] < St.Dying)) continue
      const x = sim.px[i] + (sim.x[i] - sim.px[i]) * a, z = sim.pz[i] + (sim.z[i] - sim.pz[i]) * a
      parts = drawEngine(m, col, parts, w, x, z, sim.heading[i], sim.lunge[i], sim.cool[i], this.terrain, put, rich)
      const kick = sim.lunge[i]
      if (!fine || w.arc > 0.6 || kick < 0.5) continue
      // Fogonazo y humareda en la boca.
      const s = Math.sin(sim.heading[i]), c = Math.cos(sim.heading[i]), d = 2.3 + w.size[2] / 2, y = this.terrain.height(x + s * d, z + c * d) + 1.05 + w.arc * 0.4 * w.size[2] / 2, f = (kick - 0.7) / 0.3
      if (f > 0) for (let k = 0; k < 4; k++) this.glow(x + s * (d + k * 0.32), y, z + c * (d + k * 0.32), sim.heading[i], k * 0.8, (0.75 - k * 0.15) * f, (0.75 - k * 0.15) * f, 0.7 * f, 0.13 - k * 0.02, 0.72 - k * 0.07)
      if (this.moving && Math.random() < 0.5) this.smoke(x + s * (d + Math.random()), y, z + c * (d + Math.random()), 0.6)
    }
    for (const r of sim.relics) parts = drawEngine(m, col, parts, WEAPONS[r.weapon], r.x, r.z, r.yaw, 0, 9, this.terrain, put, rich)
    this.commit(engines, parts)
  }
}
