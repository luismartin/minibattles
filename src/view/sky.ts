import * as THREE from 'three'
import { BOARD, HALF_X, HALF_Z } from '../sim/board'
import type { Terrain } from '../sim/terrain'
import type { Weather } from '../sim/weather'
import { cover, hash } from './land'

/** Altura desde la que se ve caer la lluvia. */
const HIGH = 24
/** Rapidez de las gotas y de las rachas, en m/s. */
const FALL = 30, GUST = 24
/** Tope de gotas o rachas, para que un tablero grande no ahogue a un móvil. */
const MOST = 6000
/** Azar de cada gota y de cada racha, echado una sola vez: cinco números por cada una. */
const DICE = Float32Array.from({ length: MOST * 5 }, (_, i) => hash(Math.floor(i / 5), (i % 5) + 1))
/** Metros por encima del suelo de cada capa de niebla. */
const BANKS = [0.5, 2.6]

/** Jirones de niebla: una textura que se repite sin costuras, con huecos por los que se ve la batalla. */
function wisps(): THREE.Texture | null {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')
  if (!g) return null
  for (let k = 0; k < 46; k++) {
    const r = 26 + hash(k, 3) * 44
    for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) {
      const x = hash(k, 1) * 256 + ox, y = hash(k, 2) * 256 + oy
      if (x < -r || x > 256 + r || y < -r || y > 256 + r) continue
      const f = g.createRadialGradient(x, y, 0, x, y, r)
      f.addColorStop(0, 'rgba(255,255,255,.34)'); f.addColorStop(1, 'rgba(255,255,255,0)')
      g.fillStyle = f; g.fillRect(x - r, y - r, r * 2, r * 2)
    }
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

/** Lo que cae o flota en el aire: lluvia, rachas de viento y niebla. Solo se mueve mientras corre la batalla. */
export class Sky {
  readonly group = new THREE.Group()
  private time = 0
  private weather: Weather | null = null
  private wx = 0; private wz = 0
  private readonly rain = this.lines(0x3f5680, 0.8); private readonly gusts = this.lines(0x7d8592, 0.6)
  private readonly banks: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = []

  private lines(color: number, opacity: number) {
    const l = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color, transparent: true, opacity }))
    l.frustumCulled = false; l.visible = false
    this.group.add(l)
    return l
  }

  set(w: Weather, bearing: number, t: Terrain) {
    this.weather = w
    this.wx = Math.sin(bearing) * w.gale; this.wz = Math.cos(bearing) * w.gale
    const area = (BOARD.width * BOARD.depth) / 10800
    for (const [l, n] of [[this.rain, w.rain ? 2600 + 1200 * w.gale : 0], [this.gusts, w.gale ? 170 : 0]] as const) {
      l.visible = n > 0
      l.geometry.dispose()
      l.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(Math.min(MOST, Math.round(n * area)) * 6), 3).setUsage(THREE.DynamicDrawUsage))
    }
    for (const b of this.banks) { b.geometry.dispose(); this.group.remove(b) }
    if (w.view < Infinity) {
      if (!this.banks.length) for (const k of BANKS.keys()) {
        const map = wisps()
        map?.repeat.set(BOARD.width / (44 + k * 16), BOARD.depth / (44 + k * 16))
        this.banks.push(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ map, transparent: true, vertexColors: true, opacity: map ? 0.6 : 0.2, depthWrite: false })))
      }
      this.banks.forEach((b, k) => {
        b.geometry = cover(t); b.position.y = BANKS[k]; b.renderOrder = 0.5
        b.material.map?.repeat.set(BOARD.width / (44 + k * 16), BOARD.depth / (44 + k * 16))
        this.group.add(b)
      })
    }
    this.restart()
  }

  restart() { this.time = 0; this.draw() }
  update(dt: number) { if (dt > 0) { this.time += dt; this.draw() } }

  private draw() {
    const { time, wx, wz } = this
    // Lo que sale por un lado del tablero entra por el otro.
    const wrap = (v: number, half: number) => v - Math.floor((v + half) / (half * 2)) * half * 2
    if (this.rain.visible) {
      const a = this.rain.geometry.getAttribute('position') as THREE.BufferAttribute, p = a.array as Float32Array
      const gale = Math.hypot(wx, wz), slant = 0.06 + 0.42 * gale, sx = (gale ? wx / gale : 0.7) * slant, sz = (gale ? wz / gale : 0.7) * slant
      for (let k = 0, d = 0, o = 0; k < a.count / 2; k++, d += 5, o += 6) {
        const y = HIGH - ((DICE[d] * HIGH + time * FALL * (0.85 + DICE[d + 3] * 0.3)) % HIGH), x = wrap(DICE[d + 1] * BOARD.width - y * sx, HALF_X), z = wrap(DICE[d + 2] * BOARD.depth - y * sz, HALF_Z)
        p[o] = x; p[o + 1] = y; p[o + 2] = z; p[o + 3] = x - sx * 2.4; p[o + 4] = y + 2.4; p[o + 5] = z - sz * 2.4
      }
      a.needsUpdate = true
    }
    if (this.gusts.visible) {
      const a = this.gusts.geometry.getAttribute('position') as THREE.BufferAttribute, p = a.array as Float32Array
      for (let k = 0; k < a.count / 2; k++) {
        const d = k * 5, v = GUST * (0.7 + DICE[d + 3] * 0.6), x = wrap(DICE[d + 1] * BOARD.width + time * v * wx, HALF_X), z = wrap(DICE[d + 2] * BOARD.depth + time * v * wz, HALF_Z)
        const y = 2.5 + DICE[d] * 11 + Math.sin(time * 2 + k) * 0.4, long = 2.5 + DICE[d + 4] * 3.5
        p.set([x, y, z, x - wx * long, y, z - wz * long], k * 6)
      }
      a.needsUpdate = true
    }
    if (this.weather && this.weather.view < Infinity) this.banks.forEach((b, k) => b.material.map?.offset.set(time * (k ? -0.009 : 0.013), time * (k ? 0.006 : 0.004)))
  }
}
