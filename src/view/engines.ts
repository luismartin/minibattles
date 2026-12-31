import type { Terrain } from '../sim/terrain'
import type { Weapon } from '../sim/weapons'
import { rgb, type RGB } from './outfits'

/** Bloques para todas las piezas de artillería; las que no quepan no se dibujan. */
export const MAX_ENGINE_PARTS = 16000
/** Bloques de una pieza con el detalle más alto, como mucho. */
export const FINE_ENGINE = 60

type Put = (a: Float32Array, i: number, x: number, y: number, z: number, yaw: number, pitch: number, w: number, h: number, l: number) => void
const WOOD = 0.32, IRON = 0.02, STEEL = 0.14
const OAK = rgb(0x8a6138), BEAM = rgb(0x6d4a2a), BRONZE = rgb(0xa8792f), BLACK = rgb(0x26282d), GREY = rgb(0x5c6470), OLIVE = rgb(0x565d3a), ROPE = rgb(0xc7ae7c), STONE = rgb(0x85868a), SHINE = rgb(0xb4bac2), HIDE = rgb(0x5a3820), EMBER = rgb(0xff8a1e)

/**
 * Cañones y catapultas con bloques, delante de quien los sirve. `kick`: retroceso, de 1 a 0;
 * `cool`: segundos hasta el próximo tiro. Devuelve cuántos bloques van ya.
 */
export function drawEngine(m: Float32Array, col: Float32Array, n: number, w: Weapon, x: number, z: number, yaw: number, kick: number, cool: number, land: Terrain, put: Put, fine = false): number {
  if (n + (fine ? FINE_ENGINE : 10) > MAX_ENGINE_PARTS) return n
  const s = Math.sin(yaw), c = Math.cos(yaw), sling = w.arc > 0.6, f = 1.9 - (sling ? 0 : kick * 0.5)
  const y = land.height(x + s * f, z + c * f)
  /** Bloque en coordenadas de la pieza: a la derecha, arriba y hacia delante. */
  const part = (tone: number | RGB, rx: number, up: number, fw: number, pitch: number, sx: number, sy: number, sz: number) => {
    if (typeof tone === 'number') col.fill(tone, n * 3, n * 3 + 3); else col.set(tone, n * 3)
    put(m, n++, x + c * rx + s * (f + fw), y + up, z - s * rx + c * (f + fw), yaw, pitch, sx, sy, sz)
  }
  if (fine) return detail(part, w, sling, kick, cool), n
  if (sling) {
    for (const k of [-1, 1]) {
      part(WOOD, k * 0.75, 0.35, 0, 0, 0.22, 0.28, 3)
      part(WOOD, k * 0.75, 1.2, 0.3, 0, 0.2, 1.7, 0.24)
    }
    for (const k of [-1, 1]) part(WOOD * 0.8, 0, 0.35, k * 1.2, 0, 1.9, 0.4, 0.4) // ejes
    part(WOOD * 0.8, 0, 2, 0.3, 0, 1.7, 0.22, 0.22) // tope del brazo
    // El brazo salta hacia delante al disparar y se vuelve a tensar despacio.
    const raised = Math.max(kick, Math.min(1, cool / 4)), a = 0.15 + raised * 1.35, l = 2.7
    part(WOOD * 1.25, 0, 0.55 + Math.sin(a) * l * 0.5, 0.35 - Math.cos(a) * l * 0.5, a, w.size[0], w.size[1], l)
    const ty = 0.6 + Math.sin(a) * l, tz = 0.35 - Math.cos(a) * l
    part(WOOD, 0, ty, tz, a, 0.8, 0.16, 0.7)
    if (raised < 0.5) part(w.fire ? IRON : 0.45, 0, ty + 0.45, tz, 0.5, 0.65, 0.65, 0.65)
    return n
  }
  const [bw, bh, bl] = w.size, shell = w.kind === 'blast', modern = w.radius > 6, ring = modern ? 0.95 : 1.15
  part(modern ? STEEL : IRON, 0, 0.85, 0.25, -0.12 - w.arc * 0.4, bw * (modern ? 0.6 : 1), bh * (modern ? 0.6 : 1), bl)
  if (modern) part(IRON, 0, 0.8, -0.8, -0.12 - w.arc * 0.4, bw * 1.1, bh * 1.1, 1.1)
  part(modern ? STEEL : WOOD, 0, 0.42, -0.9, 0.3, 0.3, 0.25, 2) // cureña
  for (const k of [-1, 1]) { // ruedas: dos cuadrados cruzados
    part(shell ? STEEL : WOOD, k * 0.62, ring / 2, 0, 0, 0.16, ring * 0.86, ring * 0.86)
    part(shell ? STEEL : WOOD, k * 0.62, ring / 2, 0, Math.PI / 4, 0.14, ring * 0.86, ring * 0.86)
  }
  if (shell) part(modern ? STEEL : 0.22, 0, 1, 0.2, 0.12, 1.7, modern ? 1.2 : 0.9, 0.1) // escudo de la pieza
  return n
}

type Part = (tone: number | RGB, rx: number, up: number, fw: number, pitch: number, sx: number, sy: number, sz: number) => void
/** Rueda de radios con llanta, o de goma maciza. */
function wheel(part: Part, x: number, up: number, fw: number, r: number, wood: RGB, rim: RGB, wide = 0.13) {
  for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4; part(rim, x, up + Math.sin(a) * r * 0.9, fw + Math.cos(a) * r * 0.9, -(a + Math.PI / 2), wide, r * 0.2, r * 0.8) }
  for (let k = 0; k < 4; k++) part(wood, x, up, fw, (k * Math.PI) / 4, wide * 0.6, r * 0.13, r * 1.75)
  part(BLACK, x, up, fw, Math.PI / 4, wide * 1.7, r * 0.32, r * 0.32)
}
/** Las mismas piezas con el detalle más alto: madera, bronce y acero, ruedas de radios, sogas y herrajes. */
function detail(part: Part, w: Weapon, sling: boolean, kick: number, cool: number) {
  if (sling) {
    for (const k of [-1, 1]) {
      part(OAK, k * 0.75, 0.35, 0, 0, 0.22, 0.28, 3); part(OAK, k * 0.75, 1.2, 0.3, 0, 0.2, 1.7, 0.24)
      part(BEAM, k * 0.75, 1, -0.25, -0.75, 0.13, 0.16, 1.5); part(BEAM, k * 0.75, 1, 0.82, 0.85, 0.13, 0.16, 1.35) // riostras
      part(BEAM, 0, 0.35, k * 1.2, 0, 1.5, 0.22, 0.22)
      for (const e of [-1.45, 1.45]) part(BLACK, k * 0.75, 0.35, e, 0, 0.26, 0.32, 0.08) // zunchos
      part(BLACK, k * 0.75, 1.95, 0.3, 0, 0.26, 0.1, 0.3); part(SHINE, k * 0.87, 1.2, 0.3, 0, 0.04, 0.1, 0.1)
      part(ROPE, k * 0.55, 0.55, 0.35, 0, 0.16, 0.42, 0.42); part(ROPE, k * 0.55, 0.55, 0.35, Math.PI / 4, 0.14, 0.42, 0.42) // haces de soga que dan la fuerza
      for (const e of [-1.2, 1.2]) { part(OAK, k * 0.98, 0.3, e, 0, 0.16, 0.56, 0.56); part(OAK, k * 0.98, 0.3, e, Math.PI / 4, 0.15, 0.56, 0.56); part(BLACK, k * 0.98, 0.3, e, 0, 0.24, 0.14, 0.14) }
    }
    part(BEAM, 0, 2, 0.3, 0, 1.7, 0.22, 0.22); part(HIDE, 0, 2, 0.18, 0, 0.5, 0.3, 0.16) // tope acolchado
    const raised = Math.max(kick, Math.min(1, cool / 4)), a = 0.15 + raised * 1.35, l = 2.7, S = Math.sin(a), C = Math.cos(a)
    part(OAK, 0, 0.55 + S * l * 0.5, 0.35 - C * l * 0.5, a, w.size[0] * 0.8, w.size[1] * 0.8, l)
    for (const t of [0.35, 0.6, 0.85]) part(ROPE, 0, 0.55 + S * l * t, 0.35 - C * l * t, a, w.size[0], w.size[1], 0.12)
    const ty = 0.6 + S * l, tz = 0.35 - C * l
    part(BEAM, 0, ty, tz, a, 0.8, 0.12, 0.7)
    for (const k of [-1, 1]) { part(BEAM, k * 0.38, ty + C * 0.12, tz + S * 0.12, a, 0.08, 0.26, 0.7) }
    if (raised < 0.5) for (const [p, k] of [[0.3, 1], [1, 0.92]] as const) part(w.fire ? BLACK : STONE, 0, ty + 0.42, tz, p, 0.62 * k, 0.6 * k, 0.6 * k)
    if (raised < 0.5 && w.fire) part(EMBER, 0, ty + 0.5, tz, 0.65, 0.5, 0.62, 0.5)
    part(BEAM, 0, 0.55, -1.38, 0, 1.75, 0.12, 0.12); part(ROPE, 0, 0.55, -1.38, 0, 0.5, 0.2, 0.2) // torno
    return
  }
  const [bw, bh, bl] = w.size, shell = w.kind === 'blast', modern = w.radius > 6, r = (modern ? 0.95 : 1.15) / 2, p = -0.12 - w.arc * 0.4, s = Math.sin(p), c = Math.cos(p)
  const tube = modern ? OLIVE : shell ? GREY : BRONZE, body = modern ? OLIVE : shell ? GREY : OAK
  /** Tramo del tubo, a `t` metros de su centro. */
  const ring = (tone: RGB, t: number, k: number, l: number) => part(tone, 0, 0.85 - s * t, 0.25 + c * t, p, bw * k, bh * k, l)
  const slim = modern ? 0.55 : 0.8
  ring(tube, -bl * 0.22, slim * 1.12, bl * 0.56); ring(tube, bl * 0.22, slim * 0.88, bl * 0.56)
  ring(tube, bl * 0.47, slim * 1.15, 0.14); ring(BLACK, bl * 0.5 + 0.025, slim * 0.6, 0.03) // boca
  ring(shell ? BLACK : BRONZE, 0.02, slim * 1.22, 0.08); ring(shell ? BLACK : BRONZE, -bl * 0.3, slim * 1.24, 0.08)
  if (shell) { ring(BLACK, -bl * 0.48, 1.05, modern ? 0.7 : 0.4); part(SHINE, bw * 0.6, 0.85 + s * bl * 0.48, 0.25 - c * bl * 0.48, p, 0.12, 0.1, 0.3) } // cierre
  else { ring(BRONZE, -bl * 0.52, 0.5, 0.12); ring(BRONZE, -bl * 0.57, 0.25, 0.14) } // cascabel
  if (modern) { part(GREY, 0, 1.12, 0.35, p, 0.2, 0.16, 1.5); part(BLACK, 0, 0.85 - s * bl * 0.56, 0.25 + c * bl * 0.56, p, bw * 0.95, bh * 0.6, 0.26) } // freno de retroceso y de boca
  for (const k of [-1, 1]) {
    part(body, k * 0.3, 0.6, -0.15, 0.12, 0.12, 0.42, 1.2) // gualderas
    part(body, modern ? k * 0.4 : k * 0.16, 0.36, -1.05, 0.3, 0.14, 0.2, 1.8)
    part(BLACK, modern ? k * 0.4 : k * 0.16, 0.12, -1.85, 0.3, modern ? 0.34 : 0.18, 0.24, 0.14)
    wheel(part, k * 0.62, r, 0, r, shell ? GREY : OAK, modern ? BLACK : shell ? GREY : BEAM, modern ? 0.2 : 0.13)
  }
  part(BLACK, 0, r, 0, 0, 1.3, 0.1, 0.1) // eje
  if (shell) {
    const h = modern ? 1.2 : 0.9
    for (const k of [-1, 1]) { part(body, k * 0.55, 1, 0.2, 0.12, 0.62, h, 0.08); part(BLACK, k * 0.55, 1 + h * 0.42, 0.25, 0.12, 0.6, 0.05, 0.1) } // escudo partido, con el tubo en medio
    part(body, 0, 1.33, 0.17, 0.12, 0.5, h * 0.3, 0.08); part(SHINE, -0.32, 1.25, -0.1, 0, 0.08, 0.2, 0.12)
  } else { part(HIDE, 0.5, 0.32, -0.75, 0, 0.26, 0.3, 0.26); part(OAK, -0.5, 0.75, -0.55, 0.1, 0.06, 0.06, 1.7); part(BLACK, -0.5, 0.83, 0.3, 0.1, 0.16, 0.16, 0.24) } // cubo y atacador
}
