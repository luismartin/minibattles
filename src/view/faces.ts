import { St, type Sim } from '../sim/sim'
import { WEAPONS } from '../sim/weapons'

export const enum Mood { Calm, Focus, Anger, Shout, Thrill, Joy, Fear, Hurt, Dying, Dead, Weary }

export interface Face {
  /** Alto de los ojos, y cuánto se inclinan: positivo, hacia dentro (ira); negativo, hacia fuera (pena). */
  eye: number; slant: number
  /** Cuánto se levantan las cejas, y su inclinación, con el mismo signo que la de los ojos. */
  brow: number; frown: number
  /** Boca: medio ancho, cuánto se abre, y comisuras hacia arriba (positivo) o hacia abajo. */
  wide: number; open: number; curve: number
  teeth?: boolean
  /** Ojos como platos, con el blanco a la vista. */
  stare?: boolean
  /** Guiña el izquierdo para apuntar. */
  wink?: boolean
}

export const FACES: Record<Mood, Face> = {
  [Mood.Calm]: { eye: 0.055, slant: 0, brow: 0, frown: 0, wide: 0.06, open: 0, curve: 0 },
  [Mood.Focus]: { eye: 0.045, slant: 0.1, brow: -0.01, frown: 0.2, wide: 0.05, open: 0, curve: -0.1, wink: true },
  [Mood.Anger]: { eye: 0.035, slant: 0.4, brow: -0.012, frown: 0.5, wide: 0.08, open: 0, curve: -0.5 },
  [Mood.Shout]: { eye: 0.035, slant: 0.4, brow: -0.012, frown: 0.5, wide: 0.07, open: 0.085, curve: -0.7, teeth: true },
  [Mood.Thrill]: { eye: 0.05, slant: 0.2, brow: 0, frown: 0.35, wide: 0.09, open: 0, curve: 0.45 },
  [Mood.Joy]: { eye: 0.03, slant: -0.2, brow: 0.02, frown: -0.15, wide: 0.08, open: 0.07, curve: 0.7, teeth: true },
  [Mood.Fear]: { eye: 0.085, slant: 0, brow: 0.03, frown: -0.35, wide: 0.04, open: 0.08, curve: 0, stare: true },
  [Mood.Weary]: { eye: 0.028, slant: -0.15, brow: 0.015, frown: -0.3, wide: 0.05, open: 0.075, curve: 0 },
  [Mood.Hurt]: { eye: 0.035, slant: -0.4, brow: 0.01, frown: -0.5, wide: 0.075, open: 0, curve: -0.45 },
  [Mood.Dying]: { eye: 0.022, slant: -0.2, brow: 0.01, frown: -0.35, wide: 0.06, open: 0, curve: -0.35 },
  [Mood.Dead]: { eye: 0.014, slant: 0, brow: 0, frown: 0, wide: 0.05, open: 0, curve: 0 },
}
/** La mitad de los muertos se queda con la boca abierta. */
export const GAPING: Face = { ...FACES[Mood.Dead], wide: 0.045, open: 0.06 }

/** Cuánto se le nota el cansancio, de 0 a 1: nada hasta ir por la mitad. */
export const weariness = (sim: Sim, i: number) => sim.state[i] > St.Flee || sim.air[i] ? 0 : Math.max(0, Math.min(1, (sim.fatigue[i] - 0.45) / 0.3))

/** Cuánto le tiemblan las piernas a quien sigue en su puesto pero está a punto de huir, de 0 a 1. */
export const dismay = (sim: Sim, i: number) => sim.state[i] !== St.Fight || sim.air[i] ? 0 : Math.max(0, Math.min(1, (sim.dread[i] - 0.35) / 0.4))

/** Cara de cada soldado, deducida de lo que le está pasando; `hit` baja de 1 a 0 tras cada golpe o disparo. */
export function mood(sim: Sim, i: number, hit: number, speed: number): Mood {
  const s = sim.state[i]
  if (s === St.Dead) return Mood.Dead
  if (sim.air[i]) return Mood.Fear
  if (s === St.Dying) return Mood.Dying
  if (s === St.Wounded) return Mood.Hurt
  if (s === St.Flee && !sim.cornered[i]) return Mood.Fear
  if (sim.winner === sim.team[i]) return Mood.Joy
  if (dismay(sim, i) > 0.5 && hit <= 0.2) return Mood.Fear
  const melee = WEAPONS[sim.weapon[i]].kind === 'melee'
  const spent = weariness(sim, i) > 0.6
  // Agotado, jadea; en el duelo aún grita al golpear.
  if (sim.mate[i] >= 0 || sim.cornered[i]) return hit > 0.2 ? Mood.Shout : spent ? Mood.Weary : Mood.Anger
  if (spent) return Mood.Weary
  if (!melee && sim.target[i] >= 0 && speed < 0.4) return Mood.Focus
  // A la carrera hacia el enemigo, a unos les puede la adrenalina y a otros la rabia.
  if (speed > 2.2) return i % 5 < 2 ? Mood.Thrill : melee && i % 5 === 2 ? Mood.Shout : Mood.Anger
  return Mood.Calm
}
