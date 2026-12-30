/** Datos puros de las armas: sin lógica ni dependencias, para poder portarlos tal cual. */
export type WeaponKind = 'melee' | 'bullet' | 'arc' | 'blast'

export interface Weapon {
  id: string
  name: string
  kind: WeaponKind
  /** Alcance en metros, comprimido para que quepa en el tablero. */
  range: number
  /** Daño medio; un soldado sano tiene 100 de vida. */
  damage: number
  /** Probabilidad de acertar (solo cuerpo a cuerpo). */
  hit: number
  /** Probabilidad de que un impacto sea mortal de inmediato. */
  lethal: number
  /** Segundos entre ataques. */
  cooldown: number
  /** Velocidad de marcha, m/s. */
  speed: number
  /** Dispersión angular, radianes. */
  spread: number
  /** Munición; al agotarse el soldado pasa al cuchillo. */
  ammo: number
  /** Disparos por ráfaga y segundos entre ellos. */
  burst: number
  burstGap: number
  /** Ángulo de tiro a alcance máximo, radianes. */
  arc: number
  /** Explosivos: radio en metros e impulso en m/s. */
  radius: number
  power: number
  /** Daño a edificios y árboles por impacto directo. */
  siege: number
  /** Multiplicador contra jinetes y monturas. */
  antiMount: number
  /** Eficacia en un duelo cuerpo a cuerpo. */
  duel: number
  /** Deja una mano libre para el escudo. */
  oneHand: boolean
  /** Probabilidad de que un escudo, de frente, pare su impacto. */
  block: number
  /** Caja que representa el arma [ancho, alto, largo]. */
  size: [number, number, number]
}

const base = {
  hit: 1, lethal: 0, cooldown: 1, speed: 2.6, spread: 0, ammo: Infinity,
  burst: 1, burstGap: 0, arc: 0, radius: 0, power: 0, siege: 0, antiMount: 1,
  duel: 0.6, oneHand: false, block: 0,
}

export const WEAPONS: Weapon[] = [
  { ...base, id: 'punos', name: 'Puños', kind: 'melee', range: 1.2, damage: 11, hit: 0.65, cooldown: 0.65, speed: 3, duel: 0.5, oneHand: true, block: 0.75, size: [0, 0, 0] },
  { ...base, id: 'garrote', name: 'Garrote', kind: 'melee', range: 1.5, damage: 27, hit: 0.6, lethal: 0.04, cooldown: 1.05, speed: 2.9, duel: 0.85, oneHand: true, block: 0.6, size: [0.14, 0.14, 0.9] },
  { ...base, id: 'espada', name: 'Espada', kind: 'melee', range: 1.7, damage: 48, hit: 0.55, lethal: 0.1, cooldown: 0.95, duel: 1.15, oneHand: true, block: 0.6, size: [0.07, 0.14, 1.15] },
  { ...base, id: 'pica', name: 'Pica', kind: 'melee', range: 3.2, damage: 50, hit: 0.5, lethal: 0.12, cooldown: 1.4, speed: 2.2, antiMount: 3.5, duel: 0.95, oneHand: true, block: 0.5, size: [0.08, 0.08, 3.2] },
  { ...base, id: 'lanza', name: 'Lanza arrojadiza', kind: 'arc', range: 26, damage: 85, lethal: 0.25, cooldown: 2.8, speed: 2.8, spread: 0.035, ammo: 4, arc: 0.68, oneHand: true, block: 0.55, size: [0.07, 0.07, 1.9] },
  { ...base, id: 'arco', name: 'Arco', kind: 'arc', range: 62, damage: 44, lethal: 0.08, cooldown: 7, spread: 0.045, ammo: 20, arc: 0.78, block: 0.6, size: [0.07, 1.4, 0.12] },
  { ...base, id: 'rifle', name: 'Rifle', kind: 'bullet', range: 95, damage: 88, lethal: 0.35, cooldown: 2.3, spread: 0.012, ammo: 60, block: 0.12, size: [0.1, 0.13, 1.25] },
  { ...base, id: 'metralleta', name: 'Metralleta', kind: 'bullet', range: 70, damage: 58, lethal: 0.2, cooldown: 1.7, spread: 0.032, ammo: 300, burst: 8, burstGap: 0.1, block: 0.2, size: [0.14, 0.2, 0.95] },
  { ...base, id: 'granada', name: 'Granadas', kind: 'blast', range: 28, damage: 150, lethal: 0, cooldown: 4, spread: 0.05, ammo: 5, arc: 0.75, radius: 4.2, power: 11, siege: 18, oneHand: true, size: [0.24, 0.24, 0.24] },
  { ...base, id: 'bazooka', name: 'Bazooka', kind: 'blast', range: 85, damage: 210, lethal: 0, cooldown: 6, speed: 2.2, spread: 0.018, ammo: 8, arc: 0.2, radius: 5, power: 14, siege: 65, size: [0.26, 0.26, 1.7] },
  { ...base, id: 'canon', name: 'Cañón', kind: 'blast', range: 130, damage: 280, lethal: 0, cooldown: 7.5, speed: 0.7, spread: 0.022, ammo: 40, arc: 0.42, radius: 7, power: 18, siege: 110, size: [0.75, 0.75, 2.8] },
  // Arma de reserva: no se ofrece en el editor.
  { ...base, id: 'cuchillo', name: 'Cuchillo', kind: 'melee', range: 1.3, damage: 24, hit: 0.5, lethal: 0.05, cooldown: 0.9, block: 0.7, size: [0.06, 0.08, 0.4] },
]

export const KNIFE = WEAPONS.length - 1
export const weaponIndex = (id: string) => {
  const i = WEAPONS.findIndex(w => w.id === id)
  if (i < 0) throw new Error(`Arma desconocida: ${id}`)
  return i
}
