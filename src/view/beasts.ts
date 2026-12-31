import type * as THREE from 'three'
import type { Beast } from '../sim/mounts'
import { St, type Sim } from '../sim/sim'
import type { Terrain } from '../sim/terrain'

/** Cajas que caben en el buffer: 1200 caballos de 9 piezas y 120 elefantes de 15. */
export const MAX_PARTS = 13000

/**
 * Pieza: centro (derecha, arriba, delante), tamaño (ancho, alto, largo), cabeceo y tono.
 * Tono negativo: la manta, del color del bando. Las patas cuelgan de su cadera.
 */
type Part = [x: number, y: number, z: number, w: number, h: number, l: number, pitch: number, tone: number]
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

/** Ejes del animal: derecha, arriba y delante. */
const R = [0, 0, 0], U = [0, 0, 0], F = [0, 0, 0]

export function drawBeasts(sim: Sim, a: number, T: Terrain, colors: THREE.Color[], m: Float32Array, col: Float32Array): number {
  let n = 0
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
    const shade = (b.dead ? 0.6 : 1) * (0.75 + ((i * 37) % 11) / 18), [tr, tg, tb] = S.tint, team = colors[b.team], dim = b.dead ? 0.55 : 1
    for (const [px, py, pz, w, h, l, pitch, tone] of S.parts)
      if (tone < 0) box(x, y, z, px, py, pz, w, h, l, pitch, team.r * dim, team.g * dim, team.b * dim)
      else box(x, y, z, px, py, pz, w, h, l, pitch, tr * shade * tone, tg * shade * tone, tb * shade * tone)
    for (let k = 0; k < 4; k++) {
      const front = k < 2 ? 1 : -1, side = k % 2 ? 1 : -1
      // Al galope van por pares; el elefante, en diagonal.
      const phase = b.kind.id === 'horse' ? (front > 0 ? 0 : 2.2) + side * 0.35 : front * side > 0 ? 0 : Math.PI
      const swing = Math.sin(b.gait * S.stride + phase) * 0.6 * v
      box(x, y, z, L.x * side, L.h - Math.cos(swing) * L.h / 2, L.z * front - Math.sin(swing) * L.h / 2, L.t, L.h, L.t, swing, tr * shade * 0.8, tg * shade * 0.8, tb * shade * 0.8)
    }
  })
  return n
}
