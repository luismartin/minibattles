/** Datos puros de las monturas, para equilibrarlas igual que las armas. */
export type MountId = 'foot' | 'horse' | 'elephant'

export interface Mount {
  id: MountId
  name: string
  hp: number
  /** Marcha y carga, m/s. */
  speed: number
  charge: number
  /** Respuesta a los cambios de velocidad (0..1 por paso): cuanto menor, más inercia. */
  agility: number
  /** Giro máximo cuando va suelto, en radianes por segundo. */
  turn: number
  /** Radio del cuerpo y altura a la que van los pies del jinete. */
  radius: number
  seat: number
  mass: number
  /** Parte de los golpes cuerpo a cuerpo que se lleva el animal: el jinete va en alto y protegido. */
  cover: number
  /** Atropello: velocidad mínima y daño. */
  trampleSpeed: number
  trample: number
  /** Vida (fracción) por debajo de la cual, malherido, tira al jinete. */
  panic: number
  /** Separación en formación y máximo por bando. */
  gap: number
  max: number
}

export const MOUNTS: Record<Exclude<MountId, 'foot'>, Mount> = {
  horse: {
    id: 'horse', name: 'A caballo', hp: 250, speed: 4.2, charge: 9.5, agility: 0.06, turn: 2.4, radius: 0.75, seat: 0.75, mass: 5,
    cover: 0.82, trampleSpeed: 3.2, trample: 52, panic: 0.12, gap: 2.1, max: 600,
  },
  elephant: {
    id: 'elephant', name: 'En elefante', hp: 1500, speed: 2, charge: 4.4, agility: 0.04, turn: 1.1, radius: 1.6, seat: 2.7, mass: 40,
    cover: 0.95, trampleSpeed: 1, trample: 95, panic: 0.3, gap: 4.4, max: 60,
  },
}
export const FOOT = { name: 'A pie', gap: 0.85, max: 2000 }
export const mountInfo = (m: MountId | undefined) => (!m || m === 'foot' ? FOOT : MOUNTS[m])

/** Animal del tablero: con jinete va pegado a él; sin jinete, va por su cuenta. */
export interface Beast {
  kind: Mount
  team: 0 | 1
  /** Soldado que lo monta, o -1. */
  rider: number
  x: number; y: number; z: number
  px: number; py: number; pz: number
  vx: number; vy: number; vz: number
  heading: number
  /** Rumbo que busca cuando va suelto. */
  aim: number
  hp: number
  dead: boolean
  /** Blanco: el del oficial de una tropa de infantería. */
  pale?: boolean
  /** Vuelco al caer muerto, y hacia qué lado. */
  roll: number; proll: number; side: number
  /** Distancia recorrida: marca el paso de las patas. */
  gait: number
  cool: number
  /** Segundos que le quedan huyendo sin jinete. */
  panic: number
  /** Desbocado: no se calma, arrolla a quien pille y no para hasta salir del tablero por (gx, gz); `gone`, ya ha salido. */
  bolt: boolean; gone: boolean
  gx: number; gz: number
  /** Segundos hasta mirar si avanza hacia la salida, y lo que le quedaba la última vez. */
  check: number; left: number
  /** Caballería atascada en la refriega: se aparta y vuelve a cargar. */
  stall: number; wheel: number
}
