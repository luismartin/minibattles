import type { Terrain } from '../sim/terrain'
import type { Weapon } from '../sim/weapons'

/** Bloques para todas las piezas de artillería; las que no quepan no se dibujan. */
export const MAX_ENGINE_PARTS = 6000

type Put = (a: Float32Array, i: number, x: number, y: number, z: number, yaw: number, pitch: number, w: number, h: number, l: number) => void
const WOOD = 0.32, IRON = 0.02, STEEL = 0.14

/**
 * Cañones y catapultas con bloques, delante de quien los sirve. `kick`: retroceso, de 1 a 0;
 * `cool`: segundos hasta el próximo tiro. Devuelve cuántos bloques van ya.
 */
export function drawEngine(m: Float32Array, col: Float32Array, n: number, w: Weapon, x: number, z: number, yaw: number, kick: number, cool: number, land: Terrain, put: Put): number {
  if (n + 10 > MAX_ENGINE_PARTS) return n
  const s = Math.sin(yaw), c = Math.cos(yaw), sling = w.arc > 0.6, f = 1.9 - (sling ? 0 : kick * 0.5)
  const y = land.height(x + s * f, z + c * f)
  /** Bloque en coordenadas de la pieza: a la derecha, arriba y hacia delante. */
  const part = (tone: number, rx: number, up: number, fw: number, pitch: number, sx: number, sy: number, sz: number) => {
    col.fill(tone, n * 3, n * 3 + 3)
    put(m, n++, x + c * rx + s * (f + fw), y + up, z - s * rx + c * (f + fw), yaw, pitch, sx, sy, sz)
  }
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
