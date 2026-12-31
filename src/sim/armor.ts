/** Datos puros de las armaduras. Cada arma dice en `pierce` cuánto las atraviesa. */
export type ArmorId = 'none' | 'light' | 'heavy'

export interface Armor {
  id: ArmorId
  name: string
  /** Parte del daño que detiene si el arma no la atraviesa. */
  stop: number
  /** Cuánto frena a quien la lleva, la mitad si va montado, y cuánto más lo cansa. */
  speed: number
  tire: number
}

export const ARMOR: Armor[] = [
  { id: 'none', name: 'Sin armadura', stop: 0, speed: 1, tire: 1 },
  { id: 'light', name: 'Armadura ligera', stop: 0.25, speed: 0.95, tire: 1.2 },
  { id: 'heavy', name: 'Armadura pesada', stop: 0.45, speed: 0.85, tire: 1.5 },
]
