import type * as THREE from 'three'
import { DT, St, type Sim } from '../sim/sim'
import type { Terrain } from '../sim/terrain'
import { Tactic } from '../sim/tactics'
import { KNIFE, WEAPONS } from '../sim/weapons'
import { dismay, FACES, GAPING, mood, Mood, weariness } from './faces'
import { ARSENAL, SHIELD, type Bit } from './arsenal'
import { EYE, LIPS, MOUTH, STEEL, TEETH, wardrobe, type Piece, type RGB } from './outfits'

/** Piezas por soldado además del tronco, como mucho: cabeza, brazos, piernas y carcaj; y vestidos, manos, calzado, prendas y cara. */
export const DRESSED = 36
/** Con el detalle más alto, piezas articuladas y de armas, y remates pequeños, que no dan sombra. */
export const FINE = 54, TRIMS = 56
/** Objetos en las manos: el arma y, con el arco, la flecha; y el asta de quien lleva el estandarte. */
export const HELD = 3

/** Capa del oficial, y su penacho, sus charreteras y las franjas del estandarte. */
const CAPE: RGB = [0.85, 0.83, 0.78], GOLD: RGB = [0.9, 0.55, 0.08]
/** Rodilleras gastadas y suelas. */
const KNEE: RGB = [0.1, 0.075, 0.05], SOLE: RGB = [0.025, 0.02, 0.018], CORD: RGB = [0.8, 0.76, 0.66]
/** Alto del asta. */
const POLE = 4.8

/** Medidas en metros; en pie suman 1,8. Todo se coloca respecto a la cadera. */
const LEG = 0.78, TRUNK = 0.66, HEAD = 0.36, SHOULDER = 0.56, ARM = 0.66, THICK = 0.3
/** Lado del cuerpo en el eje transversal. */
const RIGHT = -1, LEFT = 1

/** Lo que elige el jugador: una barra, figuras del color del bando, o figuras vestidas. */
export type Level = 'sencillo' | 'figuras' | 'vestidos' | 'detallados'
/** Cuánto se dibuja: `bar`, una barra; `figure`, todo del color del bando; las demás, con ropa, y cada una añade a la anterior prendas pequeñas, expresión y, por último, articulaciones, armas por piezas y remates. */
export type Look = 'bar' | 'figure' | 'plain' | 'full' | 'face' | 'fine'

export interface Buffers {
  /** Un tronco por soldado, en su mismo índice; de lejos, el cuerpo entero menos la cabeza. */
  trunk: Float32Array; trunkColor: Float32Array
  limbs: Float32Array; limbsColor: Float32Array
  held: Float32Array
  shields: Float32Array; shieldsColor: Float32Array
  /** Remates del detalle más alto; sin sitio para ellos, no se dibujan. */
  trims?: Float32Array; trimsColor?: Float32Array
}

/**
 * Ejes del cuerpo y posición de la cadera: transversal (x, z), arriba (x, y, z), delante (x, y, z) y cadera (x, y, z).
 * En una tabla de números porque es bastante más rápido que en variables sueltas, y se usa miles de veces por imagen.
 */
const A = new Float64Array(11)
function stand(yaw: number, lean: number) {
  const sy = Math.sin(yaw), cy = Math.cos(yaw), s = Math.sin(lean), c = Math.cos(lean)
  A[0] = cy; A[1] = -sy
  A[2] = s * sy; A[3] = c; A[4] = s * cy
  A[5] = c * sy; A[6] = -s; A[7] = c * cy
}
/** Escribe una pieza a partir de sus tres ejes ya escalados y su centro, todo en coordenadas del cuerpo. */
function write(m: Float32Array, n: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, x: number, y: number, z: number) {
  const o = n * 16
  m[o] = A[0] * ax + A[2] * ay + A[5] * az; m[o + 1] = A[3] * ay + A[6] * az; m[o + 2] = A[1] * ax + A[4] * ay + A[7] * az; m[o + 3] = 0
  m[o + 4] = A[0] * bx + A[2] * by + A[5] * bz; m[o + 5] = A[3] * by + A[6] * bz; m[o + 6] = A[1] * bx + A[4] * by + A[7] * bz; m[o + 7] = 0
  m[o + 8] = A[0] * cx + A[2] * cy + A[5] * cz; m[o + 9] = A[3] * cy + A[6] * cz; m[o + 10] = A[1] * cx + A[4] * cy + A[7] * cz; m[o + 11] = 0
  m[o + 12] = A[8] + A[0] * x + A[2] * y + A[5] * z; m[o + 13] = A[9] + A[3] * y + A[6] * z; m[o + 14] = A[10] + A[1] * x + A[4] * y + A[7] * z; m[o + 15] = 1
}
/** Bloque girado respecto al cuerpo; el cabeceo positivo baja la punta. */
function block(m: Float32Array, n: number, x: number, y: number, z: number, yaw: number, pitch: number, w: number, h: number, l: number) {
  const sy = Math.sin(yaw), cy = Math.cos(yaw), s = Math.sin(pitch), c = Math.cos(pitch)
  write(m, n, cy * w, 0, -sy * w, s * sy * h, c * h, s * cy * h, c * sy * l, -s * l, c * cy * l, x, y, z)
}
/** Rasgo de la cara: plano, ladeado `roll` y a la altura `y` sobre la barbilla, que está en `chin`; cabecea con la cabeza. */
function mark(m: Float32Array, n: number, chin: number, nod: number, x: number, y: number, z: number, roll: number, w: number, h: number, l: number) {
  const s = Math.sin(roll), c = Math.cos(roll), sn = Math.sin(nod), cn = Math.cos(nod)
  write(m, n, c * w, s * w * cn, s * w * sn, -s * h, c * h * cn, c * h * sn, 0, -sn * l, cn * l, x, chin + y * cn - z * sn, y * sn + z * cn)
}
/** Tramo de brazo o de pierna: desde un punto, en una dirección ya normalizada, y con el largo justo. */
function stub(m: Float32Array, n: number, x: number, y: number, z: number, dx: number, dy: number, dz: number, t: number, l: number) {
  const q = Math.sqrt(Math.max(1e-4, 1 - dx * dx)), ay = (-dx * dy) / q, az = (-dx * dz) / q
  write(m, n, q * t, ay * t, az * t, (dy * az - dz * ay) * t, (dz * q - dx * az) * t, (dx * ay - dy * q) * t, dx * l, dy * l, dz * l, x + (dx * l) / 2, y + (dy * l) / 2, z + (dz * l) / 2)
}
/** Brazo o pierna: sale de una articulación hacia un punto, sin pasar de su largo. */
function limb(m: Float32Array, n: number, x: number, y: number, z: number, tx: number, ty: number, tz: number, t: number, max: number) {
  const dx = tx - x, dy = ty - y, dz = tz - z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1
  stub(m, n, x, y, z, dx / d, dy / d, dz / d, t, Math.min(max, Math.max(0.25, d)))
}

/** Codo o rodilla entre dos puntos, con dos tramos iguales de largo `half`: se dobla hacia (px, py, pz). Queda en `J`, y tras él, hasta dónde llega. */
const J = new Float64Array(6)
function joint(x: number, y: number, z: number, tx: number, ty: number, tz: number, half: number, px: number, py: number, pz: number) {
  let dx = tx - x, dy = ty - y, dz = tz - z
  const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1, l = Math.min(d, half * 2)
  dx /= d; dy /= d; dz /= d
  const k = px * dx + py * dy + pz * dz
  px -= dx * k; py -= dy * k; pz -= dz * k
  const q = Math.sqrt(Math.max(0, half * half - (l * l) / 4)) / (Math.sqrt(px * px + py * py + pz * pz) || 1)
  J[0] = x + (dx * l) / 2 + px * q; J[1] = y + (dy * l) / 2 + py * q; J[2] = z + (dz * l) / 2 + pz * q
  J[3] = x + dx * l; J[4] = y + dy * l; J[5] = z + dz * l
}

const clamp = (v: number) => Math.max(0, Math.min(1, v))

/**
 * Soldados como figuras de bloques articuladas. Solo lee la simulación: los gestos salen de lo que ya pasa en ella.
 * `a`: fracción entre el paso anterior y el actual; `near`: ¿merece ese soldado el detalle, o basta con cabeza y cuerpo?
 * `moods`: caras impuestas, para poder enseñarlas; sin ellas salen de lo que le pasa a cada uno.
 */
export function drawSoldiers(sim: Sim, a: number, T: Terrain, colors: THREE.Color[], near: (x: number, y: number, z: number) => boolean, out: Buffers, max: number, style: Look = 'figure', moods?: ((i: number) => Mood) | null) {
  const n = Math.min(sim.n, max), back = (1 - a) * DT, time = sim.time - back
  const bar = style === 'bar', outfits = bar || style === 'figure' ? null : wardrobe(sim), fine = style === 'fine' && !!out.trims, face = fine || style === 'face', close = face || style === 'full'
  let limbs = 0, held = 0, shields = 0, trims = 0
  for (let i = 0; i < n; i++) {
    if (sim.state[i] === St.Gone) { out.trunk.fill(0, i * 16, i * 16 + 16); continue } // escapó: su sitio queda vacío
    const s = sim.state[i], w = WEAPONS[sim.weapon[i]], b = sim.mount[i], flying = sim.air[i] === 1, fallen = s >= St.Dying && !flying
    const x = sim.px[i] + (sim.x[i] - sim.px[i]) * a, z = sim.pz[i] + (sim.z[i] - sim.pz[i]) * a
    let y = sim.py[i] + (sim.y[i] - sim.py[i]) * a, tilt = sim.ptilt[i] + (sim.tilt[i] - sim.ptilt[i]) * a, yaw = sim.heading[i]
    // `hit`: 1 en el momento del golpe o del disparo, y baja a 0 en un cuarto de segundo.
    const hit = sim.lunge[i] > 0 ? Math.min(1, sim.lunge[i] + back * 4) : 0
    const duel = sim.mate[i] >= 0 && !flying && !fallen, melee = w.kind === 'melee', full = !bar && near(x, y, z)
    const speed = flying || fallen ? 0 : Math.sqrt(sim.vx[i] ** 2 + sim.vz[i] ** 2), v = Math.min(1, speed / 3)
    const weary = weariness(sim, i), shaken = dismay(sim, i), low = sim.crouch(i)
    /** Altura de la cadera: baja si se agacha. */
    const hip = LEG * (1 - 0.45 * low)
    const step = time * (s === St.Wounded ? 4 : 9) + i
    if (fallen) {
      if (s === St.Dying) { tilt += Math.sin(time * 4 + i) * 0.05; yaw += Math.sin(time * 2.3 + i * 1.7) * 0.09 } // estertor leve
    } else if (!flying) {
      if (b) y += Math.abs(Math.sin(b.gait * (b.kind.id === 'horse' ? 0.8 : 0.55))) * 0.14 * v
      else y += Math.abs(Math.cos(step)) * 0.1 * v
      tilt += hit * (duel ? 0.1 : melee ? 0.22 : -0.08)
      // El asustado se echa atrás y tiembla.
      if (shaken) { tilt -= shaken * (duel ? 0.1 : 0.2); yaw += shaken * Math.sin(time * 17 + i * 2.3) * 0.16 }
      tilt += low * 0.4 // agachado bajo el fuego
      // El cansado se encorva y jadea; más aún si está parado.
      if (weary) tilt += weary * ((duel ? 0.18 : 0.42 - v * 0.14) + Math.sin(time * 5.5 + i * 1.9) * 0.05)
    }
    if (!flying && !T.flat && Math.abs(tilt) > 0.8) { // tumbado: se amolda a la cuesta
      const fx = Math.sin(yaw), fz = Math.cos(yaw)
      tilt -= Math.atan((T.height(x + fx, z + fz) - T.height(x - fx, z - fz)) / 2)
    }

    // En pie se inclina de cintura para arriba; al caer o por los aires, el cuerpo va de una pieza.
    const lean = b ? 0 : flying ? tilt : tilt * clamp((Math.abs(tilt) - 0.5) / 0.6)
    A[8] = x; A[10] = z
    // A caballo va sentado sobre el lomo.
    A[9] = y + (b ? (b.kind.id === 'horse' ? 0.78 : 0.4) : Math.abs(Math.cos(lean)) * hip + Math.abs(Math.sin(lean)) * (THICK / 2))

    const base = colors[sim.team[i]], o = i * 3
    // Los caídos se apagan hacia el gris para que se lea quién sigue en pie.
    const k = s === St.Dead ? 0.62 : s === St.Dying ? 0.4 : s === St.Wounded ? 0.2 : 0, q = s === St.Dead ? 0.3 : 0.45
    const r = base.r + (q - base.r) * k, g = base.g + (q - base.g) * k, bl = base.b + (q - base.b) * k
    out.trunkColor[o] = r; out.trunkColor[o + 1] = g; out.trunkColor[o + 2] = bl
    /** Todo el cuerpo es del color del bando; brazos y piernas, un punto más oscuros para que se distingan. */
    const paint = (tone: number) => { const c = limbs * 3; out.limbsColor[c] = r * tone; out.limbsColor[c + 1] = g * tone; out.limbsColor[c + 2] = bl * tone }

    /** Color propio, apagado igual que el del bando si ha caído. */
    const tint = (c: RGB) => { const j = limbs * 3; out.limbsColor[j] = c[0] + (q - c[0]) * k; out.limbsColor[j + 1] = c[1] + (q - c[1]) * k; out.limbsColor[j + 2] = c[2] + (q - c[2]) * k }
    const wear = outfits ? outfits[i] : null
    const rich = fine && full
    /** Remate pequeño: un número es un tono del color del bando. */
    const dye = (c: RGB | number) => {
      const j = trims * 3, m = out.trimsColor!
      if (typeof c === 'number') { m[j] = r * c; m[j + 1] = g * c; m[j + 2] = bl * c }
      else { m[j] = c[0] + (q - c[0]) * k; m[j + 1] = c[1] + (q - c[1]) * k; m[j + 2] = c[2] + (q - c[2]) * k }
    }
    /** Dibuja por piezas un arma o un escudo, colocado como lo haría `block`; `sx` y `sy` lo estiran. */
    const build = (bits: readonly Bit[], x: number, y: number, z: number, yaw: number, pitch: number, sx = 1, sy = 1, small = false) => {
      const a = Math.sin(yaw), c = Math.cos(yaw), s = Math.sin(pitch), d = Math.cos(pitch)
      for (const p of bits) {
        const px = p[0] * sx, py = p[1] * sy, pz = p[2]
        const X = x + c * px + s * a * py + d * a * pz, Y = y + d * py - s * pz, Z = z - a * px + s * c * py + d * c * pz
        if (small) { dye(p[7]); block(out.trims!, trims++, X, Y, Z, yaw, pitch + p[6], p[3] * sx, p[4] * sy, p[5]); continue }
        if (typeof p[7] === 'number') paint(p[7]); else tint(p[7])
        block(out.limbs, limbs++, X, Y, Z, yaw, pitch + p[6], p[3] * sx, p[4] * sy, p[5])
      }
    }
    /** El arma: por piezas con el detalle más alto, o una sola caja. */
    const wield = (id: string, x: number, y: number, z: number, yaw: number, pitch: number, w: number, h: number, l: number) => {
      if (rich && ARSENAL[id]) build(ARSENAL[id], x, y, z, yaw, pitch); else block(out.held, held++, x, y, z, yaw, pitch, w, h, l)
    }

    if (full) {
      stand(yaw, lean)
      const guard = duel && v < 0.6 ? 1 : 0
      for (let side = RIGHT; side <= LEFT; side += 2) {
        let fx = side * 0.14, fy = -LEG, fz = 0
        if (fallen) { // despatarrado, cada uno a su manera
          fx = side * (0.18 + ((i * 7) % 5) * 0.05)
          if (s === St.Dying && side === LEFT) fx += Math.sin(time * 2 + i) * 0.08
        } else if (flying) { fx = side * 0.3; fz = Math.sin(time * 9 + i + side) * 0.35 }
        else if (b?.kind.id === 'horse') { fx = side * 0.42; fz = 0.22 }
        else if (b) { fx = side * 0.24; fy = -0.12; fz = LEG }
        else {
          // El herido arrastra la izquierda; en guardia, una delante y otra detrás.
          const swing = Math.sin(step) * side * v * (s === St.Wounded ? (side === LEFT ? 0.2 : 0.9) : 0.75) * (1 - guard) + guard * side * (0.3 + hit * 0.25)
          fy = -Math.cos(swing) * LEG; fz = Math.sin(swing) * LEG
          if (low) { fy = -hip; fz = side * Math.sqrt(LEG * LEG - hip * hip) } // una rodilla delante y otra detrás
        }
        const hx = b?.kind.id === 'horse' ? side * 0.36 : side * 0.14
        if (!wear) { paint(0.8); limb(out.limbs, limbs++, hx, 0, 0, fx, fy, fz, 0.21, LEG); continue }
        if (rich) { // muslo, espinilla, caña y pie, con la rodilla doblada
          if (!fallen && !flying) {
            if (b?.kind.id === 'horse') { fy = -0.58; fz = 0.16 }
            else if (!b && low) fz *= 0.55
            else if (!b) fy += Math.max(0, Math.cos(step) * side) * v * 0.24 * (1 - guard) + guard * 0.05
          }
          const shin = Math.min(0.34, Math.max(0.1, wear.boot)), foot = wear.shoes ?? wear.skin
          joint(hx, 0, 0, fx, fy, fz, LEG / 2, side * 0.12, 0, 1)
          const kx = J[0], ky = J[1], kz = J[2], ex = J[3], ey = J[4], ez = J[5], h = LEG / 2, ux = (ex - kx) / h, uy = (ey - ky) / h, uz = (ez - kz) / h
          tint(wear.legs); limb(out.limbs, limbs++, hx, 0.03, 0, kx, ky, kz, 0.215, 0.6)
          tint(wear.legs); stub(out.limbs, limbs++, kx, ky, kz, ux, uy, uz, 0.18, h - shin + 0.02)
          tint(foot); stub(out.limbs, limbs++, ex - ux * shin, ey - uy * shin, ez - uz * shin, ux, uy, uz, wear.shoes ? 0.215 : 0.165, shin)
          const tip = -Math.atan2(uz, -uy)
          tint(foot); block(out.limbs, limbs++, ex - ux * 0.06, ey - uy * 0.06 - uz * 0.08, ez - uz * 0.06 - uy * 0.08, 0, tip, 0.2, 0.12, 0.34)
          dye(KNEE); block(out.trims!, trims++, kx, ky, kz, 0, tip * 0.5, 0.2, 0.15, 0.2)
          if (wear.shoes) {
            dye(SOLE); block(out.trims!, trims++, ex - ux * 0.01, ey - uy * 0.01 - uz * 0.08, ez - uz * 0.01 - uy * 0.08, 0, tip, 0.215, 0.035, 0.36)
            dye(SOLE); stub(out.trims!, trims++, ex - ux * (shin + 0.02), ey - uy * (shin + 0.02), ez - uz * (shin + 0.02), ux, uy, uz, 0.235, 0.045)
          }
          continue
        }
        // Pernera, caña y pie.
        const d = Math.sqrt((fx - hx) ** 2 + fy * fy + fz * fz), ux = (fx - hx) / d, uy = fy / d, uz = fz / d, cut = LEG - Math.max(0.1, wear.boot), foot = wear.shoes ?? wear.skin
        tint(wear.legs)
        limb(out.limbs, limbs++, hx, 0, 0, fx, fy, fz, 0.2, cut)
        tint(foot)
        stub(out.limbs, limbs++, hx + ux * cut, uy * cut, uz * cut, ux, uy, uz, wear.shoes ? 0.22 : 0.17, LEG - cut)
        if (close) {
          tint(foot)
          block(out.limbs, limbs++, hx + ux * (LEG - 0.06), uy * (LEG - 0.06) - uz * 0.08, uz * (LEG - 0.06) - uy * 0.08, 0, -Math.atan2(uz, -uy), 0.2, 0.12, 0.34)
        }
      }
    }

    stand(yaw, tilt)
    if (full) block(out.trunk, i, 0, TRUNK / 2, 0, 0, 0, 0.5, TRUNK, THICK)
    else {
      const low = b ? 0 : LEG, top = bar ? TRUNK + HEAD : TRUNK
      block(out.trunk, i, 0, (top - low) / 2, 0, 0, 0, 0.62, top + low, bar ? 0.42 : 0.36)
    }
    const nod = s === St.Wounded ? 0.35 : weary * 0.3
    if (wear) tint(wear.skin); else paint(1)
    if (!bar) block(out.limbs, limbs++, 0, TRUNK + HEAD / 2 + 0.01, nod * 0.2, 0, nod, 0.34, HEAD, 0.34)
    if (full && wear) {
      const put = (p: Piece, y: number, pitch: number) => {
        if (typeof p[7] === 'number') paint(p[7]); else tint(p[7])
        const c = Math.cos(pitch), sn = Math.sin(pitch)
        block(out.limbs, limbs++, p[0], y + p[1] * c - p[2] * sn, p[1] * sn + p[2] * c, 0, p[6] + pitch, p[3], p[4], p[5])
      }
      const many = close ? wear.head.length : wear.bold
      for (let j = 0; j < many; j++) put(wear.head[j], TRUNK + 0.01, nod)
      if (rich) {
        const trim = (p: Piece, y: number, pitch: number) => {
          dye(p[7])
          const c = Math.cos(pitch), sn = Math.sin(pitch)
          block(out.trims!, trims++, p[0], y + p[1] * c - p[2] * sn, p[1] * sn + p[2] * c, 0, p[6] + pitch, p[3], p[4], p[5])
        }
        for (const p of wear.fineHead) trim(p, TRUNK + 0.01, nod)
        for (const p of wear.fineBody) if (!b || p[1] > 0) trim(p, 0, 0)
      }
      if (close) {
        const chin = TRUNK + 0.01, m = out.limbs, kind = !face ? Mood.Calm : moods ? moods(i) : mood(sim, i, hit, speed)
        const f = kind === Mood.Dead && i & 1 ? GAPING : FACES[kind]
        // Parpadea de vez en cuando, cada uno a su ritmo.
        const blink = s < St.Dying && (time * 0.27 + i * 0.381) % 1 < 0.03
        for (let side = RIGHT; side <= LEFT; side += 2) {
          const shut = blink || (f.wink && side === LEFT)
          if (f.stare && !shut) { tint(TEETH); mark(m, limbs++, chin, nod, side * 0.085, 0.2, 0.165, 0, 0.085, f.eye, 0.03) }
          else if (rich && !shut) { dye(TEETH); mark(out.trims!, trims++, chin, nod, side * 0.085, 0.2, 0.163, side * f.slant, 0.1, f.eye + 0.012, 0.03) }
          tint(EYE)
          mark(m, limbs++, chin, nod, side * 0.085, 0.2, 0.172, side * f.slant, f.stare ? 0.035 : 0.07, shut ? 0.014 : f.stare ? 0.04 : f.eye, 0.03)
          if (face) { tint(wear.brows); mark(m, limbs++, chin, nod, side * 0.085, 0.25 + f.brow, 0.175, side * f.frown, 0.095, 0.024, 0.03) }
        }
        if (face) {
          const z = wear.bearded ? 0.2 : 0.17, y = 0.085, lip = wear.bearded ? LIPS : MOUTH
          if (f.open) {
            tint(MOUTH); mark(m, limbs++, chin, nod, 0, y, z, 0, f.wide * 2, f.open, 0.03)
            if (f.teeth) { tint(TEETH); mark(m, limbs++, chin, nod, 0, y + f.open / 2 - 0.012, z + 0.004, 0, f.wide * 1.7, 0.022, 0.03) }
          }
          // Cada comisura es media boca, o el rabillo si está abierta.
          if (!f.open || f.curve) for (let side = RIGHT; side <= LEFT; side += 2) {
            const l = f.open ? 0.05 : f.wide, from = f.open ? f.wide : 0, r = side * f.curve
            tint(lip)
            mark(m, limbs++, chin, nod, side * (from + l / 2), y + (f.open ? Math.sign(f.curve) * f.open * 0.4 : -Math.sin(f.curve) * l / 2) + Math.sin(f.curve) * l / 2, z + 0.002, r, l + 0.012, 0.024, 0.03)
          }
        }
      }
      if (close) for (const p of wear.body) if (!b || p[1] > 0) put(p, 0, 0)
    }
    // Vestido y de cerca, la armadura es parte de la ropa; si no, un casco de acero, y con la pesada también peto.
    if (sim.armor[i] && !(full && wear)) { tint(STEEL); block(out.limbs, limbs++, 0, TRUNK + HEAD * 0.86, 0, 0, nod, bar ? 0.66 : 0.4, 0.2, bar ? 0.46 : 0.4) }
    if (sim.armor[i] === 2 && !(close && full)) { tint(STEEL); block(out.limbs, limbs++, 0, 0.38, 0, 0, 0, full ? 0.54 : 0.65, 0.38, full ? 0.36 : bar ? 0.46 : 0.4) }
    const officer = sim.rank[i] === 1
    if (officer) { // penacho y charreteras doradas y capa clara, que se ven de lejos
      const top = TRUNK + HEAD
      tint(GOLD); block(out.limbs, limbs++, 0, top + (full ? 0.28 : 0.38), -0.04, 0, nod, full ? 0.17 : 0.26, full ? 0.58 : 0.8, full ? 0.6 : 0.85)
      tint(GOLD); block(out.limbs, limbs++, 0, TRUNK - 0.04, 0, 0, 0, bar ? 0.8 : 0.78, 0.13, bar ? 0.46 : 0.38)
      tint(CAPE); block(out.limbs, limbs++, 0, 0.2, -THICK / 2 - 0.12, 0, 0.12 + v * 0.35, 0.66, 1, 0.07)
    } else if (sim.rank[i] === 2) {
      if (fallen) { // el asta, por tierra con su paño
        const oy = A[9]
        stand(0, 0)
        A[8] = x + Math.sin(yaw) * 0.5; A[9] = y + 0.08; A[10] = z + Math.cos(yaw) * 0.5
        block(out.held, held++, 0, 0, 0, yaw + 0.5, 0, 0.09, 0.09, POLE)
        paint(1); block(out.limbs, limbs++, Math.sin(yaw + 0.5) * 1.3, 0, Math.cos(yaw + 0.5) * 1.3, yaw + 0.5, 0, 1, 0.06, 1.1)
        A[8] = x; A[9] = oy; A[10] = z
        stand(yaw, tilt)
      } else { // en alto, con el paño ondeando
        // Con viento, el paño se tiende hacia donde sopla, mire adonde mire quien lo lleva.
        const gale = sim.sky.gale, wave = gale ? Math.atan2(-sim.gustX, -sim.gustZ) - yaw + Math.sin(time * 13 + i) * 0.16 : Math.sin(time * 5 + i) * 0.3, px = LEFT * 0.3, pz = -THICK / 2 - 0.1, high = POLE - 1.35
        block(out.held, held++, px, POLE / 2 - 0.6, pz, 0, 0, 0.09, POLE, 0.09)
        paint(1); block(out.limbs, limbs++, px - Math.sin(wave), high, pz - Math.cos(wave), wave, 0, 0.08, 1.5, 2)
        tint(GOLD); block(out.limbs, limbs++, px - Math.sin(wave), high, pz - Math.cos(wave), wave, 0, 0.1, 0.4, 2)
      }
    }
    if (full && w.id === 'arco') {
      const c = limbs * 3
      out.limbsColor[c] = 0.2; out.limbsColor[c + 1] = 0.12; out.limbsColor[c + 2] = 0.06
      block(out.limbs, limbs++, -0.08, 0.4, -THICK / 2 - 0.08, 0, 0.2, 0.2, 0.62, 0.15)
    }

    // Manos, y el arma en la derecha: hacia dónde apunta y cuánto queda su centro por delante de la mano.
    const size = duel && !melee ? WEAPONS[KNIFE].size : w.size, ww = size[0], wh = size[1], wl = size[2], long = w.id === 'pica'
    const swing = Math.sin(step) * v * 0.35
    let rx = RIGHT * 0.36, ry = -0.04, rz = 0.08 - swing, lx = LEFT * 0.36, ly = -0.04, lz = 0.08 + swing
    let aim = 0, dip = 0, ahead = wl * 0.4, armed = wl > 0 && !w.engine
    if (fallen) {
      rx = RIGHT * 0.75; ry = 0.4 + ((i * 3) % 7) * 0.09; lx = LEFT * 0.7; ly = 0.2 + ((i * 5) % 9) * 0.08; rz = lz = 0
      if (s === St.Dying) ly += Math.sin(time * 2.6 + i) * 0.2
      armed = false
      if (wl > 0 && !w.engine) { // arma caída junto al cuerpo
        const oy = A[9]
        stand(0, 0)
        A[8] = x + Math.cos(yaw) * 0.6; A[9] = y + Math.max(wh, ww) / 2 + 0.05; A[10] = z - Math.sin(yaw) * 0.6
        wield(duel && !melee ? 'cuchillo' : w.id, 0, 0, 0, yaw + (i % 7) * 0.4, wh > wl ? Math.PI / 2 : 0, ww, wh, wl)
        A[8] = x; A[9] = oy; A[10] = z
        stand(yaw, tilt)
      }
    } else if (flying) { // brazos en aspa
      rx = RIGHT * 0.7; lx = LEFT * 0.7; ry = 0.6 + Math.sin(time * 11 + i) * 0.4; ly = 0.6 - Math.sin(time * 11 + i) * 0.4
    } else if (s === St.Wounded) { // una mano en la herida y el arma a rastras
      lx = 0.04; ly = 0.22; lz = 0.24
      dip = wl > 1.5 ? -1 : 0.55
    } else if (s === St.Flee && !sim.cornered[i]) dip = wl > 1.5 ? -1 : 0.5 // corre, sin intención de usarla
    else if (duel && !long) { // esgrima: el arma va de un lado a otro y se cruza con la del rival en cada lance
      const side = sim.bout[i] & 1 ? 1 : -1
      if (wl) {
        rx = RIGHT * 0.2 + side * 0.14; ry = 0.42 + hit * 0.1; rz = 0.38 + hit * 0.2
        aim = side * (0.7 - hit * 0.5) + Math.sin(time * 5 + i) * 0.1; dip = -0.75 + hit * 0.55
        lx = LEFT * 0.42; ly = 0.25; lz = 0.2 // la otra, abierta, equilibra
      } else { // puños: golpea una vez con cada uno
        rx = RIGHT * 0.16; ry = ly = 0.52; lx = LEFT * 0.16
        rz = 0.32 + (side > 0 ? hit * 0.34 : 0); lz = 0.32 + (side < 0 ? hit * 0.34 : 0)
      }
    } else if (long) { // a dos manos si no lleva escudo
      const push = hit * 0.3
      rx = RIGHT * 0.26; ry = 0.3; rz = 0.05 + push; lx = RIGHT * 0.1; ly = 0.32; lz = 0.42 + push
      ahead = duel ? 0.7 : 1
      // En reserva, la pica al hombro; en el cuadro, las filas de dentro la asoman por encima de las de fuera.
      if (!duel && sim.tactics.post[i] === Tactic.Reserve) { dip = -1.45; ry = 0.35; rz = 0.2; ly = 0.6; lz = 0.24 }
      else if (!duel && sim.tactics.post[i] === Tactic.Square) dip = -0.12 - (i % 3) * 0.07
    } else if (melee) {
      if (wl && !hit && sim.tactics.post[i] === Tactic.Retreat) { rx = RIGHT * 0.24; ry = 0.36; rz = 0.42; dip = -0.2 } // retrocede con el arma por delante
      else if (wl && officer && !hit && !duel && s === St.Fight) { rx = RIGHT * 0.34; ry = 1.02 + Math.sin(time * 2 + i) * 0.03; rz = 0.2; dip = -1.3 } // el oficial manda con el arma en alto
      else if (wl) { rx = RIGHT * 0.36; ry = 0.55 - hit * 0.25; rz = 0.3 + hit * 0.3; dip = -0.9 + hit * 1.3 }
      else if (hit) { rx = RIGHT * 0.2; ry = 0.5; rz = 0.3 + hit * 0.35; lx = LEFT * 0.2; ly = 0.45; lz = 0.3 }
    } else if (w.engine) { // manos en la pieza; con el tiro, se tapa los oídos
      rx = RIGHT * (0.3 - hit * 0.08); lx = LEFT * (0.3 - hit * 0.08); ry = ly = 0.2 + hit * 0.62; rz = lz = 0.5 * (1 - hit)
    } else {
      const t = sim.target[i], ready = t >= 0 && speed < 0.4
      if (w.id === 'arco') {
        // Tensa en el último segundo y medio, y apunta más alto cuanto más lejos esté el blanco.
        const draw = ready && !hit ? clamp(1 - sim.cool[i] / 1.5) : 0, far = ready ? clamp(Math.hypot(sim.x[t] - x, sim.z[t] - z) / w.range) : 0
        dip = ready ? -0.1 - far * 0.6 : 0.5
        const c = Math.cos(dip), sn = -Math.sin(dip)
        lx = LEFT * 0.1; ly = 0.5 + sn * 0.6; lz = c * 0.6
        const pull = 0.5 - draw * 0.55
        if (ready) { rx = RIGHT * (0.02 + draw * 0.16); ry = 0.52 + sn * pull; rz = c * pull }
        wield('arco', lx, ly, lz, 0, dip, ww, wh, wl)
        if (rich) for (const end of [0.68, -0.68]) { // la cuerda, de las palas a la mano o recta
          const s = Math.sin(dip), x0 = lx, y0 = ly + Math.cos(dip) * end + s * 0.16, z0 = lz + s * end - Math.cos(dip) * 0.16
          const [nx, ny, nz] = draw > 0.05 ? [rx, ry, rz] : [lx, ly + s * 0.16, lz - Math.cos(dip) * 0.16], dx = nx - x0, dy = ny - y0, dz = nz - z0, d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1
          dye(CORD); stub(out.trims!, trims++, x0, y0, z0, dx / d, dy / d, dz / d, 0.014, d)
        }
        if (full && draw > 0.05) wield('flecha', lx * 0.4 + rx * 0.6, ry + sn * 0.42, rz + c * 0.42, 0, dip, 0.05, 0.05, 0.85)
        armed = false
      } else if (w.id === 'lanza' || w.id === 'granada') { // brazo atrás, y la suelta por encima del hombro
        const cock = ready && !hit ? clamp(1 - sim.cool[i] / 0.8) : 0
        rx = RIGHT * 0.4; ry = 0.3 + cock * 0.55 + hit * 0.35; rz = 0.25 - cock * 0.45 + hit * 0.35
        dip = -0.25 - cock * 0.15; ahead = 0.1
        armed = hit < 0.2 // acaba de soltarla
        if (ready) { ly = 0.5; lz = 0.4 }
      } else { // de fuego, a dos manos: encarada si está quieto, terciada si anda
        const up = w.id === 'bazooka' ? 0.8 : 0.5, kick = hit * 0.1
        rx = RIGHT * 0.2; ry = up - 0.1; rz = 0.22 - kick; lx = RIGHT * 0.02; ly = up - 0.12; lz = 0.52 - kick
        dip = ready ? -hit * 0.06 : 0.3; ahead = w.id === 'bazooka' ? 0 : wl * 0.2
        const c = Math.cos(dip) * ahead
        wield(w.id, RIGHT * 0.2, up, 0.22 - kick + c, 0, dip, ww, wh, wl)
        armed = false
      }
    }
    // Agotado y sin batirse, baja el arma y apoya la otra mano en la rodilla.
    if (weary > 0.5 && !duel && !flying && !b && !hit && armed && melee && s === St.Fight && v < 0.4) {
      const k = (weary - 0.5) * 2
      rx = RIGHT * 0.36; ry += (0.05 - ry) * k; rz += (0.3 - rz) * k; dip += ((long ? -1.1 : 0.7) - dip) * k
      if (!sim.shield[i]) { lx = LEFT * 0.2; ly += (-0.12 - ly) * k; lz += (0.34 - lz) * k }
    }
    if (armed) {
      const c = Math.cos(dip) * ahead
      wield(duel && !melee ? 'cuchillo' : w.id, rx + Math.sin(aim) * c, ry - Math.sin(dip) * ahead, rz + Math.cos(aim) * c, aim, dip, ww, wh, wl)
    }

    if (sim.shield[i]) {
      if (fallen) { // tirado al lado
        const oy = A[9]
        stand(0, 0)
        A[8] = x - Math.cos(yaw) * 0.75; A[9] = y + 0.07; A[10] = z + Math.sin(yaw) * 0.75
        block(out.shields, shields, 0, 0, 0, yaw + (i % 5) * 0.5, Math.PI / 2, 0.6, 0.85, 0.09)
        if (rich) build(SHIELD, 0, 0, 0, yaw + (i % 5) * 0.5, -Math.PI / 2, 0.6, 0.85, true)
        A[8] = x; A[9] = oy; A[10] = z
        stand(yaw, tilt)
      } else { // por delante; en el duelo se cierra y sube a parar
        // En el muro va al frente, en alto y solapado con el del compañero.
        const wall = sim.tactics.post[i] === Tactic.Wall && !duel
        lx = LEFT * (duel ? 0.22 : wall ? 0.12 : 0.3); ly = (wall ? 0.42 : 0.3) + (duel ? hit * 0.14 : 0); lz = wall ? 0.44 : 0.36
        block(out.shields, shields, lx, ly - 0.06, lz + 0.07, wall ? 0.16 : 0, 0, wall ? 0.98 : 0.6, wall ? 1.05 : 0.85, 0.09)
        if (rich) build(SHIELD, lx, ly - 0.06, lz + 0.07, wall ? 0.16 : 0, 0, wall ? 0.98 : 0.6, wall ? 1.05 : 0.85, true)
      }
      const c = shields++ * 3, add = fallen ? 0.12 : 0.3
      out.shieldsColor[c] = r * 0.6 + add; out.shieldsColor[c + 1] = g * 0.6 + add; out.shieldsColor[c + 2] = bl * 0.6 + add
    }
    if (full) {
      for (let side = RIGHT; side <= LEFT; side += 2) {
        const hx = side * 0.33, tx = side < 0 ? rx : lx, ty = side < 0 ? ry : ly, tz = side < 0 ? rz : lz
        if (!wear) { paint(0.9); limb(out.limbs, limbs++, hx, SHOULDER, 0, tx, ty, tz, 0.16, ARM); continue }
        if (rich) { // brazo, antebrazo y mano, con el codo doblado
          joint(hx, SHOULDER, 0, tx, ty, tz, ARM / 2, side * 0.55, -0.8, -0.45)
          const kx = J[0], ky = J[1], kz = J[2], ex = J[3], ey = J[4], ez = J[5], h = ARM / 2, ux = (ex - kx) / h, uy = (ey - ky) / h, uz = (ez - kz) / h, bare = wear.bare > 0.2
          paint(0.9); limb(out.limbs, limbs++, hx, SHOULDER + 0.03, 0, kx, ky, kz, 0.18, 0.6)
          if (bare) tint(wear.skin); else paint(0.84)
          stub(out.limbs, limbs++, kx, ky, kz, ux, uy, uz, bare ? 0.13 : 0.155, h - 0.08)
          tint(wear.skin); stub(out.limbs, limbs++, ex - ux * 0.1, ey - uy * 0.1, ez - uz * 0.1, ux, uy, uz, 0.125, 0.14)
          dye(bare ? 0.7 : 0.55) // puño de la manga, o el remate por encima del codo
          if (bare) limb(out.trims!, trims++, kx + (hx - kx) * 0.2, ky + (SHOULDER - ky) * 0.2, kz * 0.8, kx, ky, kz, 0.2, 0.05); else stub(out.trims!, trims++, ex - ux * 0.13, ey - uy * 0.13, ez - uz * 0.13, ux, uy, uz, 0.175, 0.05)
          dye(wear.skin); stub(out.trims!, trims++, ex - ux * 0.05 - side * 0.07, ey - uy * 0.05 + 0.02, ez - uz * 0.05, ux, uy, uz, 0.045, 0.08) // pulgar
          continue
        }
        // Manga, y lo que asoma de ella: el antebrazo o solo la mano.
        const d = Math.sqrt((tx - hx) ** 2 + (ty - SHOULDER) ** 2 + tz * tz) || 1, l = Math.min(ARM, Math.max(0.4, d)), cut = l - Math.min(wear.bare, l - 0.25)
        const ux = (tx - hx) / d, uy = (ty - SHOULDER) / d, uz = tz / d
        paint(0.9)
        limb(out.limbs, limbs++, hx, SHOULDER, 0, hx + ux * cut, SHOULDER + uy * cut, uz * cut, 0.17, ARM)
        tint(wear.skin)
        stub(out.limbs, limbs++, hx + ux * cut, SHOULDER + uy * cut, uz * cut, ux, uy, uz, 0.14, l - cut)
      }
    }
  }
  return { bodies: n, limbs, held, shields, ...(fine && { trims }) }
}
