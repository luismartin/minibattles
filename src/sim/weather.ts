/** Datos puros del clima. Es el mismo para los dos bandos y no cambia durante la batalla. */
export type WeatherId = 'clear' | 'rain' | 'mud' | 'wind' | 'fog' | 'storm'

export interface Weather {
  id: WeatherId
  name: string
  /** Lo que hace, para la preparación. */
  note: string
  /** De 0 a 1: cuánto llueve, cuánto barro hay y cuánto sopla el viento. */
  rain: number
  mud: number
  gale: number
  /** Metros a los que se distingue a alguien. */
  view: number
}

const calm = { rain: 0, mud: 0, gale: 0, view: Infinity }
export const WEATHER: Weather[] = [
  { ...calm, id: 'clear', name: 'Despejado', note: 'No influye en la batalla.' },
  { ...calm, id: 'rain', name: 'Lluvia', note: 'Algo de barro. Los arcos pierden fuerza, la pólvora falla a veces y el fuego prende mal.', rain: 1, mud: 0.5 },
  { ...calm, id: 'mud', name: 'Barro', note: 'Frena y cansa, sobre todo a los caballos y a las armaduras pesadas. Los caminos siguen firmes.', mud: 1 },
  { ...calm, id: 'wind', name: 'Viento', note: 'Desvía las flechas y todo lo que se lanza por el aire, y lleva el fuego más lejos.', gale: 1 },
  { ...calm, id: 'fog', name: 'Niebla', note: 'Solo se ve de cerca, así que se dispara de cerca.', view: 26 },
  { ...calm, id: 'storm', name: 'Tormenta', note: 'Lluvia, barro y viento a la vez.', rain: 1, mud: 0.7, gale: 0.8 },
]
export const weatherOf = (id: WeatherId | undefined) => WEATHER.find(w => w.id === id) ?? WEATHER[0]

/** Lo que frena el barro: a pie, a caballo, en elefante y al empujar una pieza; y lo que añade cada armadura. */
export const BOG = { foot: 0.15, horse: 0.28, elephant: 0.18, engine: 0.4, armor: [0, 0.04, 0.12] }
/** Cuánto más cansa: a pie, montado, y lo que añade cada armadura. */
export const SLOG = { foot: 0.35, mount: 0.6, armor: [0, 0.12, 0.35] }
/** Lo que empuja el viento a una flecha, en m/s cada segundo, y la parte que sabe corregir quien dispara. */
export const DRIFT = 1.5
export const ALLOW = 0.55
