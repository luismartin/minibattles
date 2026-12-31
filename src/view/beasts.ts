import type * as THREE from 'three'
import type { Beast } from '../sim/mounts'
import { St, type Sim } from '../sim/sim'
import type { Terrain } from '../sim/terrain'
import { rgb, type RGB } from './outfits'

/** Cajas que caben en el buffer: de sobra para 1200 caballos de 9 piezas y 120 elefantes de 15, o para unos 900 animales con el detalle más alto. */
export const MAX_PARTS = 40000

/**
 * Pieza: centro (derecha, arriba, delante), tamaño (ancho, alto, largo), cabeceo y tono.
 * Tono negativo: la manta, del color del bando; o un color propio, como el del cuero. Las patas cuelgan de su cadera.
 */
type Part = [x: number, y: number, z: number, w: number, h: number, l: number, pitch: number, tone: number | RGB]
interface Shape { parts: Part[]; legs: { x: number; z: number; h: number; t: number }; tint: [number, number, number]; stride: number }

export const SHAPES: Record<'horse' | 'elephant', Shape> = {
  horse: {
    parts: [
      [0, 1.22, 0, 0.56, 0.6, 1.75, 0, 1], // cuerpo
      [0, 1.72, 0.98, 0.26, 0.85, 0.36, 0.55, 1], // cuello
      [0, 2.08, 1.36, 0.24, 0.27, 0.62, 0.35, 0.9], // cabeza
      [0, 1.2, -0.98, 0.12, 0.7, 0.12, 0.25, 0.5], // cola
      [0, 1.3, -0.05, 0.62, 0.5, 0.75, 0, -1], // manta
    ],
    legs: { x: 0.19, z: 0.7, h: 0.95, t: 0.15 }, tint: [0.3, 0.2, 0.14], stride: 1.6,
  },
  elephant: {
    parts: [
      [0, 2.1, 0, 1.75, 1.75, 3.1, 0, 1],
      [0, 2.45, 1.95, 1.1, 1.15, 0.95, 0, 1.05], // cabeza
      [0.8, 2.5, 1.75, 0.7, 1, 0.1, 0, 0.88], [-0.8, 2.5, 1.75, 0.7, 1, 0.1, 0, 0.88], // orejas
      [0, 1.65, 2.5, 0.32, 1.1, 0.32, -0.2, 1], [0, 0.85, 2.72, 0.24, 0.8, 0.24, -0.35, 0.95], // trompa
      [0.36, 1.85, 2.65, 0.12, 0.12, 0.95, -0.25, 2.1], [-0.36, 1.85, 2.65, 0.12, 0.12, 0.95, -0.25, 2.1], // colmillos
      [0, 1.95, -1.6, 0.1, 1, 0.1, 0.12, 0.7], // cola
      [0, 2.45, -0.1, 1.85, 1.15, 1.5, 0, -1], // manta
    ],
    legs: { x: 0.58, z: 1.1, h: 1.3, t: 0.42 }, tint: [0.4, 0.41, 0.44], stride: 1.1,
  },
}

/** El caballo del oficial de infantería, blanco: se lo busca con la vista y se lo encuentra. */
const PALE: RGB = [0.88, 0.86, 0.82]
const HIDE = rgb(0x5a3820), DARK = rgb(0x17120f), IVORY = rgb(0xf1e8d2), GOLD = rgb(0xc79a3a), PINK = rgb(0xa98a86), PLANK = rgb(0x7b5230), HOOF = rgb(0x2b2520)
const both = (x: number, ...p: [number, number, number, number, number, number, number | RGB]): Part[] => [[x, ...p], [-x, ...p]]
/** Las mismas monturas con el detalle más alto: cuerpo modelado, crin, ojos, arreos y patas con rodilla y pezuña. */
const FINE: Record<'horse' | 'elephant', { parts: Part[]; toe: RGB }> = {
  horse: {
    parts: [
      [0, 1.2, 0.5, 0.54, 0.62, 0.78, 0, 1], [0, 1.24, -0.48, 0.57, 0.6, 0.8, 0, 1], [0, 1.15, 0, 0.5, 0.5, 0.6, 0, 0.92], // pecho, grupa y vientre
      [0, 1.68, 0.95, 0.27, 0.86, 0.38, 0.55, 1], [0, 1.86, 0.83, 0.08, 0.86, 0.2, 0.55, 0.35], // cuello y crin
      [0, 2.13, 1.22, 0.25, 0.3, 0.36, 0.35, 0.95], [0, 1.98, 1.5, 0.19, 0.2, 0.36, 0.35, 0.8], [0, 1.915, 1.67, 0.2, 0.15, 0.05, 0.35, 0.4], [0, 2.24, 1.36, 0.09, 0.05, 0.2, 0.5, 0.35], // cabeza, hocico y flequillo
      ...both(0.08, 2.34, 1.1, 0.06, 0.17, 0.07, 0.1, 0.9), ...both(0.125, 2.15, 1.28, 0.02, 0.06, 0.07, 0.35, DARK), // orejas y ojos
      [0, 1.4, -0.96, 0.11, 0.32, 0.16, 0.5, 0.45], [0, 1.02, -1.07, 0.16, 0.6, 0.15, 0.12, 0.35], // cola
      [0, 1.3, -0.05, 0.62, 0.5, 0.75, 0, -1], [0, 1.07, -0.05, 0.635, 0.05, 0.77, 0, GOLD], // manta y ribete
      [0, 1.57, -0.1, 0.42, 0.08, 0.62, 0, HIDE], [0, 1.64, 0.2, 0.28, 0.14, 0.07, 0, HIDE], [0, 1.65, -0.41, 0.34, 0.16, 0.07, 0, HIDE], // silla
      [0, 1.2, 0.37, 0.585, 0.65, 0.06, 0, HIDE], [0, 1.36, 0.9, 0.5, 0.07, 0.05, 0, HIDE], // cincha y petral
      [0, 1.99, 1.46, 0.205, 0.215, 0.05, 0.35, HIDE], ...both(0.13, 2.05, 1.33, 0.02, 0.04, 0.36, 0.35, HIDE), ...both(0.15, 1.8, 0.85, 0.02, 0.03, 1, -0.2, HIDE), // cabezada y riendas
      ...both(0.4, 0.76, 0.18, 0.05, 0.04, 0.16, 0, GOLD), ...both(0.36, 1.05, 0.14, 0.02, 0.56, 0.04, 0, HIDE), // estribos
    ],
    toe: HOOF,
  },
  elephant: {
    parts: [
      [0, 2.1, 0, 1.75, 1.65, 2.7, 0, 1], [0, 2.02, -1.35, 1.5, 1.45, 0.6, 0, 0.95], [0, 2.95, -0.2, 1.15, 0.25, 2.1, 0, 1.02], [0, 1.3, 0, 1.4, 0.2, 2.2, 0, 0.88], // cuerpo, grupa, lomo y vientre
      [0, 2.45, 1.95, 1.1, 1.1, 0.95, 0, 1.05], [0, 3, 1.88, 0.8, 0.26, 0.6, 0, 1.08], [0, 1.95, 2.2, 0.6, 0.25, 0.5, 0, 0.9], // cabeza, frente y quijada
      ...both(0.82, 2.55, 1.75, 0.72, 0.85, 0.09, 0, 0.88), ...both(0.86, 2.05, 1.74, 0.46, 0.32, 0.08, 0, 0.84), ...both(0.86, 2.5, 1.8, 0.5, 0.6, 0.03, 0, PINK), // orejas
      ...both(0.555, 2.55, 2.18, 0.03, 0.09, 0.11, 0, DARK), ...both(0.55, 2.63, 2.18, 0.05, 0.05, 0.17, 0, 0.9), // ojos
      [0, 2.02, 2.5, 0.38, 0.55, 0.36, -0.12, 1], [0, 1.54, 2.57, 0.32, 0.52, 0.31, -0.2, 0.96], [0, 1.08, 2.69, 0.27, 0.5, 0.26, -0.3, 0.92], [0, 0.68, 2.86, 0.22, 0.42, 0.21, -0.55, 0.88], [0, 0.5, 3, 0.18, 0.16, 0.2, -0.9, PINK], // trompa
      ...both(0.36, 1.85, 2.62, 0.13, 0.13, 0.85, -0.25, IVORY), ...both(0.36, 2.04, 3.14, 0.09, 0.09, 0.34, -0.6, IVORY), ...both(0.36, 1.78, 2.4, 0.17, 0.17, 0.1, -0.25, GOLD), // colmillos
      [0, 2, -1.68, 0.09, 0.9, 0.09, 0.12, 0.7], [0, 1.5, -1.74, 0.15, 0.22, 0.13, 0.12, DARK], // cola
      [0, 2.45, -0.1, 1.85, 1.15, 1.5, 0, -1], [0, 1.92, -0.1, 1.87, 0.09, 1.52, 0, GOLD], [0, 2.45, 0.62, 1.865, 1.165, 0.06, 0, GOLD], [0, 2.45, -0.82, 1.865, 1.165, 0.06, 0, GOLD], // manta y ribetes
      [0, 3.16, 2.02, 0.62, 0.06, 0.5, 0, -1], [0, 2.8, 2.45, 0.5, 0.55, 0.04, 0, -1], [0, 2.52, 2.46, 0.5, 0.06, 0.05, 0, GOLD], [0, 2.82, 2.475, 0.14, 0.14, 0.03, 0, GOLD], // testera
      [0, 3.08, -0.1, 1.3, 0.09, 1.35, 0, PLANK], ...both(0.64, 3.3, -0.1, 0.07, 0.34, 1.35, 0, PLANK), [0, 3.35, -0.76, 1.3, 0.44, 0.07, 0, PLANK], ...both(0.68, 3.3, -0.1, 0.02, 0.2, 0.5, 0, -1), // castillete
      [0, 2.1, 0.95, 1.77, 1.67, 0.07, 0, HIDE],
    ],
    toe: rgb(0x6f7176),
  },
}
/** Piezas de un animal con el detalle más alto, contando las patas. */
export const FINE_BEAST = { horse: FINE.horse.parts.length + 12, elephant: FINE.elephant.parts.length + 24 }

/** Ejes del animal: derecha, arriba y delante. */
const R = [0, 0, 0], U = [0, 0, 0], F = [0, 0, 0]

export function drawBeasts(sim: Sim, a: number, T: Terrain, colors: THREE.Color[], m: Float32Array, col: Float32Array, near?: (x: number, y: number, z: number) => boolean): number {
  let n = 0
  // O todos con detalle, o ninguno: que no dependa del orden en que se dibujan.
  const fine = near && sim.beasts.reduce((s, b) => s + (near(b.x, b.y, b.z) ? FINE_BEAST[b.kind.id as 'horse' | 'elephant'] : 15), 0) <= MAX_PARTS ? near : null
  const box = (x: number, y: number, z: number, lx: number, ly: number, lz: number, w: number, h: number, l: number, pitch: number, r: number, g: number, b: number) => {
    if (n >= MAX_PARTS) return
    const o = n * 16, c = Math.cos(pitch), s = Math.sin(pitch)
    for (let k = 0; k < 3; k++) {
      m[o + k] = R[k] * w
      m[o + 4 + k] = (U[k] * c + F[k] * s) * h
      m[o + 8 + k] = (F[k] * c - U[k] * s) * l
    }
    m[o + 3] = m[o + 7] = m[o + 11] = 0; m[o + 15] = 1
    m[o + 12] = x + R[0] * lx + U[0] * ly + F[0] * lz
    m[o + 13] = y + R[1] * lx + U[1] * ly + F[1] * lz
    m[o + 14] = z + R[2] * lx + U[2] * ly + F[2] * lz
    col[n * 3] = r; col[n * 3 + 1] = g; col[n * 3 + 2] = b
    n++
  }
  sim.beasts.forEach((b: Beast, i) => {
    if (b.rider >= 0 && sim.state[b.rider] === St.Gone) return // escapó con su jinete
    if (b.gone) return // salió desbocado del tablero
    const S = SHAPES[b.kind.id as 'horse' | 'elephant'], L = S.legs
    const x = b.px + (b.x - b.px) * a, z = b.pz + (b.z - b.pz) * a, roll = b.proll + (b.roll - b.proll) * a
    const sy = Math.sin(b.heading), cy = Math.cos(b.heading), reach = L.z
    const slope = T.flat ? 0 : Math.atan((T.height(x + sy * reach, z + cy * reach) - T.height(x - sy * reach, z - cy * reach)) / (2 * reach)) + (b.bolt && !b.dead ? Math.sin(b.gait * 0.9) * 0.2 : 0) // desbocado, corcovea
    const cp = Math.cos(slope), sp = Math.sin(slope), cr = Math.cos(roll), sr = Math.sin(roll)
    F[0] = sy * cp; F[1] = sp; F[2] = cy * cp
    const ux = -sy * sp, uz = -cy * sp
    // Vuelco alrededor del eje de avance.
    R[0] = cy * cr - ux * sr; R[1] = -cp * sr; R[2] = -sy * cr - uz * sr
    U[0] = ux * cr + cy * sr; U[1] = cp * cr; U[2] = uz * cr - sy * sr
    const v = b.dead ? 0 : Math.min(1, Math.hypot(b.vx, b.vz) / 2.5), bob = Math.abs(Math.sin(b.gait * S.stride * 0.5)) * 0.14 * v
    const y = b.py + (b.y - b.py) * a + bob + Math.abs(sr) * S.parts[0][3] / 2
    // Cada animal, un pelaje algo distinto; muerto, se apaga.
    const shade = (b.dead ? 0.6 : 1) * (0.75 + ((i * 37) % 11) / 18), [tr, tg, tb] = b.pale ? PALE : S.tint, team = colors[b.team], dim = b.dead ? 0.55 : 1
    const rich = fine?.(x, y, z) ? FINE[b.kind.id as 'horse' | 'elephant'] : null
    for (const [px, py, pz, w, h, l, pitch, tone] of rich?.parts ?? S.parts)
      if (typeof tone !== 'number') box(x, y, z, px, py, pz, w, h, l, pitch, tone[0] * dim, tone[1] * dim, tone[2] * dim)
      else if (tone < 0) box(x, y, z, px, py, pz, w, h, l, pitch, team.r * dim, team.g * dim, team.b * dim)
      else box(x, y, z, px, py, pz, w, h, l, pitch, tr * shade * tone, tg * shade * tone, tb * shade * tone)
    for (let k = 0; k < 4; k++) {
      const front = k < 2 ? 1 : -1, side = k % 2 ? 1 : -1
      // Al galope van por pares; el elefante, en diagonal.
      const phase = b.kind.id === 'horse' ? (front > 0 ? 0 : 2.2) + side * 0.35 : front * side > 0 ? 0 : Math.PI
      const swing = Math.sin(b.gait * S.stride + phase) * 0.6 * v
      if (rich) { // muslo, caña y pezuña: al adelantarse, la pata se recoge
        const fold = Math.max(0, Math.cos(b.gait * S.stride + phase)) * (S === SHAPES.horse ? 1.1 : 0.5) * v, up = L.h * 0.52, low = L.h * 0.4, a2 = swing + fold
        const ky = L.h - Math.cos(swing) * up, kz = L.z * front - Math.sin(swing) * up, c = shade * 0.85, [t0, t1, t2] = rich.toe
        box(x, y, z, L.x * side, (L.h + ky) / 2, (L.z * front + kz) / 2, L.t * 1.3, up + 0.08, L.t * 1.45, swing, tr * c, tg * c, tb * c)
        box(x, y, z, L.x * side, ky - Math.cos(a2) * low / 2, kz - Math.sin(a2) * low / 2, L.t * 0.9, low + 0.06, L.t * 0.9, a2, tr * c * 0.85, tg * c * 0.85, tb * c * 0.85)
        box(x, y, z, L.x * side, ky - Math.cos(a2) * (low + 0.04), kz - Math.sin(a2) * (low + 0.04) + 0.02, L.t * 1.1, L.h * 0.08, L.t * 1.2, a2, t0 * dim, t1 * dim, t2 * dim)
        if (S === SHAPES.elephant) for (const u of [-0.13, 0, 0.13]) box(x, y, z, L.x * side + u, ky - Math.cos(a2) * (low + 0.04), kz - Math.sin(a2) * (low + 0.04) + 0.02 + L.t * 0.6, 0.09, 0.09, 0.05, a2, IVORY[0] * dim, IVORY[1] * dim, IVORY[2] * dim)
        continue
      }
      box(x, y, z, L.x * side, L.h - Math.cos(swing) * L.h / 2, L.z * front - Math.sin(swing) * L.h / 2, L.t, L.h, L.t, swing, tr * shade * 0.8, tg * shade * 0.8, tb * shade * 0.8)
    }
  })
  return n
}
