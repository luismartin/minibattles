import type { Sim } from '../sim/sim'

/** Color lineal, como los que usa la gráfica. */
export type RGB = readonly [number, number, number]
/** Pieza añadida: centro, tamaño, cabeceo y color; un número es un tono del color del bando. */
export type Piece = readonly [x: number, y: number, z: number, w: number, h: number, l: number, pitch: number, color: RGB | number]

export interface Outfit {
  skin: RGB
  legs: RGB
  /** Calzado: color y cuánto sube por la pierna, en metros. Sin color, va descalzo. */
  shoes: RGB | null; boot: number
  /** Cuánto brazo queda al aire, contando la mano. */
  bare: number
  /** Color de las cejas, y si la barba le rodea la boca. */
  brows: RGB; bearded: boolean
  /** Prendas del cuerpo, respecto a la cadera, y de la cabeza, respecto a la barbilla. Las primeras de la cabeza se ven también a media distancia. */
  body: Piece[]; head: Piece[]; bold: number
  /** Lo que solo se ve con el detalle más alto: botones, hebillas, correas, remaches y rasgos. */
  fineBody: Piece[]; fineHead: Piece[]
}

export const rgb = (hex: number): RGB => [16, 8, 0].map(s => { const v = ((hex >> s) & 255) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }) as unknown as RGB
const SKIN = [0xf1c9a5, 0xe0ac80, 0xc98d5e, 0x9a6238, 0x6b4226].map(rgb)
const HAIR = [0x2a1a10, 0x4a2c17, 0x7a4a22, 0xc99a4b, 0xa3431c, 0x8d8a86].map(rgb)
/** Ojos, lo blanco de ojos y dientes, el interior de la boca, y los labios entre la barba. */
export const EYE = rgb(0x17120f), TEETH = rgb(0xf4efe4), MOUTH = rgb(0x5c1d18), LIPS = rgb(0xb5685a)
const LEATHER = rgb(0x5a3820), DARK = rgb(0x1c1a19), IRON = rgb(0x9aa0a8), WHITE = rgb(0xe9e6dc), STRAW = rgb(0xd8b566)
export const STEEL = rgb(0xb4bac2)
const OLIVE = rgb(0x59603a), KHAKI = rgb(0x9a8a62), BRASS = rgb(0xc79a3a), WOOL = rgb(0x6d665c)

// ---------------------------------------------------------------- cabeza (0,34 de lado y 0,36 de alto)

const short = (c: RGB): Piece[] => [[0, 0.37, -0.01, 0.37, 0.1, 0.37, 0, c], [0, 0.25, -0.16, 0.37, 0.24, 0.07, 0, c]]
const mane = (c: RGB): Piece[] => [[0, 0.37, -0.01, 0.38, 0.11, 0.38, 0, c], [0, 0.14, -0.17, 0.4, 0.5, 0.1, 0, c]]
const beard = (c: RGB): Piece[] => [[0, 0.05, 0.16, 0.28, 0.16, 0.08, 0, c]]
const straw: Piece[] = [[0, 0.35, 0, 0.64, 0.05, 0.64, 0, STRAW], [0, 0.42, 0, 0.32, 0.12, 0.32, 0, STRAW], [0, 0.385, 0, 0.34, 0.03, 0.34, 0, 0.8]]
const beanie: Piece[] = [[0, 0.37, -0.01, 0.38, 0.16, 0.38, 0, 0.65]]
const kettle: Piece[] = [[0, 0.33, 0, 0.56, 0.05, 0.56, 0, IRON], [0, 0.41, 0, 0.38, 0.14, 0.38, 0, IRON], [0, 0.5, 0, 0.1, 0.06, 0.34, 0, 1]]
const nasal: Piece[] = [[0, 0.36, -0.01, 0.39, 0.18, 0.39, 0, IRON], [0, 0.48, -0.01, 0.24, 0.08, 0.24, 0, IRON], [0, 0.2, 0.18, 0.06, 0.2, 0.04, 0, IRON], [0, 0.275, 0, 0.4, 0.04, 0.4, 0, 1]]
const hood: Piece[] = [[0, 0.36, -0.03, 0.4, 0.12, 0.4, 0, 0.7], [0, 0.17, -0.15, 0.4, 0.4, 0.14, 0, 0.7], [0.18, 0.15, -0.02, 0.05, 0.36, 0.28, 0, 0.7], [-0.18, 0.15, -0.02, 0.05, 0.36, 0.28, 0, 0.7], [0, -0.01, 0, 0.5, 0.08, 0.38, 0, 0.7]]
const tricorn: Piece[] = [[0, 0.36, -0.02, 0.6, 0.1, 0.5, 0, DARK], [0, 0.44, 0, 0.32, 0.12, 0.32, 0, DARK], [0.2, 0.43, 0.17, 0.08, 0.13, 0.08, 0, 1]]
const shako: Piece[] = [[0, 0.49, 0, 0.36, 0.34, 0.36, 0, DARK], [0, 0.71, 0.1, 0.09, 0.18, 0.09, 0, 1], [0, 0.32, 0.22, 0.32, 0.03, 0.14, 0.2, DARK], [0, 0.48, 0.185, 0.14, 0.14, 0.02, 0, BRASS]]
const queue = (c: RGB): Piece[] => [[0, 0.24, -0.16, 0.37, 0.22, 0.08, 0, c], [0, 0.02, -0.21, 0.09, 0.3, 0.08, 0, c]]
const peaked: Piece[] = [[0, 0.44, 0, 0.44, 0.09, 0.44, 0, KHAKI], [0, 0.36, 0, 0.37, 0.09, 0.37, 0, 1], [0, 0.32, 0.23, 0.32, 0.03, 0.15, 0.25, DARK]]
const brodie: Piece[] = [[0, 0.35, 0, 0.56, 0.05, 0.52, 0, KHAKI], [0, 0.41, 0, 0.38, 0.11, 0.38, 0, KHAKI], [0, 0.375, 0, 0.4, 0.035, 0.4, 0, 1]]
/** Celada con almófar: solo deja la cara al aire. */
const bascinet: Piece[] = [[0, 0.38, -0.01, 0.41, 0.22, 0.41, 0, STEEL], [0, 0.52, -0.02, 0.24, 0.1, 0.24, 0, STEEL], [0, 0.15, -0.17, 0.42, 0.36, 0.08, 0, IRON], [0.19, 0.15, -0.02, 0.05, 0.34, 0.3, 0, IRON], [-0.19, 0.15, -0.02, 0.05, 0.34, 0.3, 0, IRON]]
const cap: Piece[] = [[0, 0.38, 0, 0.38, 0.12, 0.38, 0, OLIVE], [0, 0.34, 0.24, 0.3, 0.03, 0.16, 0.2, OLIVE]]
const m1: Piece[] = [[0, 0.37, 0, 0.42, 0.2, 0.44, 0, OLIVE], [0, 0.49, 0, 0.3, 0.06, 0.3, 0, OLIVE], [0, 0.31, 0, 0.435, 0.05, 0.455, 0, 1]]

// ---------------------------------------------------------------- cuerpo (0,5 de ancho, 0,3 de fondo y 0,66 de alto)

const belt = (c: RGB, y = 0.05): Piece => [0, y, 0, 0.53, 0.08, 0.33, 0, c]
const skirt = (h: number): Piece => [0, -h / 2 + 0.02, 0, 0.52, h, 0.34, 0, 0.92]
const pouches = (c: RGB, y: number): Piece[] => [[0.15, y, 0.19, 0.13, 0.13, 0.08, 0, c], [-0.15, y, 0.19, 0.13, 0.13, 0.08, 0, c]]
const tails: Piece[] = [[0.13, -0.17, -0.13, 0.22, 0.4, 0.06, 0.12, 0.85], [-0.13, -0.17, -0.13, 0.22, 0.4, 0.06, 0.12, 0.85]]
const lapels: Piece[] = [[0, 0.33, 0.155, 0.16, 0.5, 0.02, 0, WHITE], [0, 0.6, 0.02, 0.3, 0.1, 0.3, 0, WHITE]]

/** Coleto: hombros y pecho de cuero, con el color del bando a la vista por debajo. */
const jerkin: Piece[] = [[0, 0.55, 0, 0.55, 0.2, 0.35, 0, LEATHER], [0.12, 0.33, 0.155, 0.08, 0.5, 0.03, 0, LEATHER], [-0.12, 0.33, 0.155, 0.08, 0.5, 0.03, 0, LEATHER]]
/** Peto y hombreras; la espalda y las mangas siguen siendo del color del bando. */
const plates = (c: RGB): Piece[] => [[0, 0.37, 0.165, 0.44, 0.5, 0.07, 0, c], [0.32, 0.6, 0, 0.19, 0.13, 0.32, 0, c], [-0.32, 0.6, 0, 0.19, 0.13, 0.32, 0, c]]

// ---------------------------------------------------------------- detalle más alto

const twice = (x: number, y: number, z: number, w: number, h: number, l: number, pitch: number, c: RGB | number): Piece[] => [[x, y, z, w, h, l, pitch, c], [-x, y, z, w, h, l, pitch, c]]
const buttons = (c: RGB, ...ys: number[]): Piece[] => ys.map((y): Piece => [0, y, 0.16, 0.035, 0.035, 0.03, 0, c])
const buckle: Piece[] = [[0, 0.05, 0.172, 0.11, 0.1, 0.02, 0, BRASS], [0, 0.05, 0.178, 0.05, 0.045, 0.02, 0, DARK]]
const collar: Piece = [0, 0.645, 0, 0.37, 0.06, 0.34, 0, 0.62]
const chinstrap = twice(0.178, 0.14, 0.05, 0.02, 0.3, 0.045, 0, LEATHER)
const canteen: Piece[] = [[-0.29, -0.04, -0.03, 0.09, 0.19, 0.17, 0, OLIVE], [-0.29, 0.075, -0.03, 0.05, 0.05, 0.05, 0, DARK], [-0.29, -0.04, -0.03, 0.1, 0.035, 0.18, 0, LEATHER]]
const straps = (c: RGB) => twice(0.15, 0.36, 0.156, 0.05, 0.56, 0.025, 0, c)
const pockets = twice(0.13, 0.44, 0.156, 0.14, 0.13, 0.025, 0, 0.8).concat(twice(0.13, 0.5, 0.162, 0.15, 0.04, 0.03, 0, 0.65))
const scabbard: Piece[] = [[0.3, -0.16, -0.12, 0.05, 0.09, 0.78, -0.75, LEATHER], [0.3, -0.42, -0.4, 0.06, 0.1, 0.09, -0.75, BRASS]]
/** Las flechas que asoman del carcaj. */
const quiver: Piece[] = [[-0.12, 0.79, -0.3, 0.035, 0.2, 0.035, 0.2, WHITE], [-0.04, 0.77, -0.3, 0.035, 0.2, 0.035, 0.2, WHITE], [-0.09, 0.8, -0.25, 0.035, 0.2, 0.035, 0.2, WHITE], [-0.02, 0.78, -0.26, 0.035, 0.18, 0.035, 0.2, WHITE], [-0.08, 0.67, -0.29, 0.22, 0.05, 0.17, 0.2, BRASS]]
/** Lo que se le añade a cada tocado. */
const HATS = new Map<Piece[], Piece[]>([
  [straw, [[0.27, 0.36, 0.2, 0.2, 0.03, 0.06, 0.1, STRAW], [-0.24, 0.36, -0.26, 0.06, 0.03, 0.2, 0.1, STRAW], [0, 0.49, 0, 0.2, 0.04, 0.2, 0, STRAW]]],
  [beanie, [[0, 0.31, -0.01, 0.4, 0.06, 0.4, 0, 0.45], [0, 0.47, -0.02, 0.24, 0.06, 0.24, 0, 0.65]]],
  [kettle, [...chinstrap, ...twice(0.12, 0.37, 0.195, 0.035, 0.035, 0.02, 0, STEEL), ...twice(0.195, 0.37, 0, 0.02, 0.035, 0.035, 0, STEEL), [0, 0.355, 0, 0.4, 0.03, 0.4, 0, LEATHER]]],
  [nasal, [...chinstrap, [0, 0.4, -0.01, 0.06, 0.19, 0.41, 0, STEEL], [0, 0.4, -0.01, 0.41, 0.19, 0.06, 0, STEEL], ...twice(0.13, 0.3, 0.195, 0.03, 0.03, 0.02, 0, BRASS)]],
  [bascinet, [[0, 0.47, 0.18, 0.34, 0.16, 0.12, -0.5, IRON], [0, 0.485, 0.245, 0.24, 0.025, 0.02, -0.5, DARK], ...twice(0.21, 0.4, 0.08, 0.03, 0.07, 0.07, 0, BRASS), [0, 0.64, -0.06, 0.06, 0.18, 0.32, 0, 1], [0, -0.02, 0, 0.46, 0.05, 0.4, 0, STEEL]]],
  [hood, [[0, 0.4, -0.2, 0.2, 0.16, 0.16, 0.4, 0.6], [0, 0.3, 0.165, 0.34, 0.03, 0.03, 0, 0.5], ...twice(0.04, 0.0, 0.2, 0.02, 0.14, 0.02, 0, WHITE)]],
  [tricorn, [[0, 0.415, -0.02, 0.62, 0.025, 0.52, 0, BRASS], [0.2, 0.43, 0.215, 0.035, 0.05, 0.02, 0, BRASS], [0.22, 0.56, 0.12, 0.04, 0.2, 0.1, -0.3, WHITE]]],
  [shako, [[0, 0.655, 0, 0.385, 0.035, 0.385, 0, BRASS], [0, 0.36, 0, 0.375, 0.035, 0.375, 0, 0.8], [0, 0.57, 0.19, 0.3, 0.025, 0.02, 0, WHITE], ...twice(0.19, 0.5, 0.04, 0.02, 0.16, 0.05, 0, WHITE), ...chinstrap]],
  [peaked, [[0, 0.385, 0.19, 0.07, 0.07, 0.025, 0, BRASS], [0, 0.325, 0.19, 0.34, 0.025, 0.03, 0, LEATHER], [0, 0.49, 0, 0.4, 0.02, 0.4, 0, OLIVE]]],
  [brodie, [...chinstrap, [0, 0.33, 0, 0.57, 0.02, 0.53, 0, OLIVE], [0, 0.475, 0, 0.24, 0.03, 0.24, 0, KHAKI]]],
  [cap, [[0, 0.385, 0.195, 0.08, 0.06, 0.02, 0, BRASS], [0, 0.445, 0, 0.32, 0.02, 0.32, 0, KHAKI], [0, 0.33, 0, 0.385, 0.025, 0.385, 0, DARK]]],
  [m1, [...chinstrap, [0, 0.4, 0.225, 0.3, 0.09, 0.03, 0, DARK], ...twice(0.075, 0.4, 0.235, 0.1, 0.055, 0.03, 0, rgb(0x8fb3bd)), [0.12, 0.45, -0.1, 0.2, 0.05, 0.12, 0, KHAKI], [-0.1, 0.48, 0.02, 0.12, 0.05, 0.16, 0, KHAKI]]],
])
/** Flequillo y patillas de quien va a pelo. */
const fringe = (c: RGB): Piece[] => [[0.09, 0.335, 0.17, 0.14, 0.08, 0.04, 0, c], [-0.07, 0.345, 0.17, 0.12, 0.05, 0.04, 0, c], ...twice(0.175, 0.23, 0.08, 0.03, 0.15, 0.07, 0, c), [0.03, 0.43, -0.03, 0.2, 0.05, 0.22, 0, c]]
/** Nariz y orejas. */
const features = (skin: RGB): Piece[] => { const c = skin.map(v => v * 0.86) as unknown as RGB; return [[0, 0.15, 0.185, 0.06, 0.1, 0.06, 0, c], ...twice(0.18, 0.17, 0, 0.035, 0.1, 0.07, 0, c)] }
/** Remates de la ropa de cada época. */
function finish(weapon: string, armor: number, v: number): Piece[] {
  const plate: Piece[] = armor > 1 ? [[0, 0.37, 0.205, 0.04, 0.5, 0.02, 0, IRON], ...twice(0.18, 0.56, 0.205, 0.035, 0.035, 0.02, 0, BRASS), ...twice(0.18, 0.18, 0.205, 0.035, 0.035, 0.02, 0, BRASS), [0, 0.15, 0.2, 0.45, 0.035, 0.03, 0, IRON], ...twice(0.32, 0.55, 0, 0.2, 0.025, 0.33, 0, IRON)] : []
  const studs = armor === 1 ? [0.16, 0.32, 0.5].flatMap(y => twice(0.12, y, 0.172, 0.03, 0.03, 0.02, 0, IRON)) : []
  switch (weapon) {
    case 'punos': case 'garrote':
      return [...buckle, ...plate, ...studs, [-0.21, -0.04, 0.15, 0.13, 0.15, 0.1, 0, LEATHER], [-0.21, 0, 0.205, 0.13, 0.05, 0.02, 0, DARK], [0, -0.115, 0, 0.53, 0.03, 0.35, 0, 0.6],
        ...(armor ? [] : [[0, 0.57, 0.152, 0.13, 0.18, 0.02, 0, 0.45], [0, 0.6, 0.162, 0.11, 0.02, 0.02, 0, WHITE], [0, 0.54, 0.162, 0.11, 0.02, 0.02, 0, WHITE], ...(v % 2 ? [[0.13, 0.24, 0.153, 0.13, 0.13, 0.02, 0, 0.6] as Piece] : [])] as Piece[])]
    case 'espada': case 'pica': case 'lanza': case 'arco': case 'catapulta': case 'catapulta-fuego':
      return [collar, ...buckle, ...plate, ...studs, [0, -0.265, 0, 0.535, 0.035, 0.355, 0, 0.55], ...(weapon === 'espada' ? scabbard : weapon === 'arco' ? quiver : []),
        [-0.2, -0.05, 0.16, 0.12, 0.14, 0.09, 0, LEATHER], ...(armor ? [] : [[0, 0.38, 0.156, 0.07, 0.36, 0.02, 0, WHITE], [0, 0.44, 0.156, 0.24, 0.07, 0.02, 0, WHITE]] as Piece[])]
    case 'canon-bala':
      return [[0, 0.65, 0, 0.36, 0.06, 0.34, 0, DARK], ...twice(0.28, 0.675, 0, 0.16, 0.05, 0.26, 0, BRASS), ...[0.18, 0.3, 0.42, 0.54].flatMap(y => twice(0.055, y, 0.17, 0.03, 0.03, 0.02, 0, BRASS)), ...twice(0.13, 0.14, 0.155, 0.13, 0.04, 0.02, 0, WHITE), ...twice(0.13, 0.02, -0.17, 0.035, 0.035, 0.02, 0, BRASS), [0, 0.04, 0.172, 0.1, 0.08, 0.02, 0, BRASS], [0.24, -0.1, -0.1, 0.12, 0.17, 0.2, 0, DARK]]
    case 'rifle': case 'canon-granada':
      return [collar, ...buckle, ...plate, ...canteen, ...(armor > 1 ? [] : [...straps(LEATHER), ...pockets, ...buttons(BRASS, 0.2, 0.32, 0.44, 0.56)]), ...twice(0.16, 0.52, -0.23, 0.045, 0.175, 0.175, 0, LEATHER), [0.29, -0.1, 0, 0.045, 0.32, 0.07, 0, DARK], ...twice(0.15, 0.14, 0.235, 0.03, 0.05, 0.02, 0, BRASS)]
    default:
      return [collar, ...plate, ...canteen, [0, 0.05, 0.172, 0.09, 0.07, 0.02, 0, DARK], ...(armor > 1 ? [] : [...straps(OLIVE), ...pockets, ...buttons(DARK, 0.22, 0.34, 0.56), [0.15, 0.32, 0.19, 0.08, 0.1, 0.07, 0, DARK]] as Piece[]),
        [0, 0.64, -0.25, 0.46, 0.13, 0.15, 0, KHAKI], ...twice(0.15, 0.64, -0.25, 0.04, 0.14, 0.16, 0, LEATHER), ...twice(0.1, 0.36, -0.355, 0.13, 0.17, 0.05, 0, OLIVE), [0.29, -0.06, 0.04, 0.08, 0.2, 0.12, 0, LEATHER]]
  }
}

const pick = <T>(l: readonly T[], k: number) => l[k % l.length]
/** Viste a un soldado con ropa de la época de su arma y con la armadura que lleve, ni más ni menos: sin ella no hay cascos. `k` reparte rasgos y prendas entre los de una misma tropa. */
export function dress(weapon: string, k: number, armor = 0): Outfit {
  // Mezcla los bits para que ni los vecinos ni las filas salgan iguales.
  k = Math.imul(k + 1, 0x9e3779b1) >>> 0
  const skin = pick(SKIN, k >>> 3), dark = skin === SKIN[3] || skin === SKIN[4], hair = dark ? pick(HAIR.slice(0, 2), k >>> 7) : pick(HAIR, k >>> 7)
  const hairy = (k >>> 11) % 3 === 0 ? beard(hair) : [], v = k >>> 14
  const wear = (legs: RGB, shoes: RGB | null, boot: number, bare: number, body: Piece[], hat: Piece[], under: Piece[] = []): Outfit =>
    ({ skin, brows: hair, bearded: hairy.length > 0, legs, shoes, boot, bare, body, head: [...hat, ...under, ...hairy], bold: hat.length,
      fineBody: finish(weapon, armor, v), fineHead: [...(HATS.get(hat) ?? (hat.length ? fringe(hair) : [])), ...features(skin)] })
  switch (weapon) {
    case 'punos': case 'garrote': {
      if (armor) return wear(pick([rgb(0x6b5a42), rgb(0x4d4436), WOOL], v >>> 3), LEATHER, 0.1, 0.12, armor > 1 ? [...plates(STEEL), belt(LEATHER), skirt(0.3)] : [...jerkin, belt(LEATHER), skirt(0.14)], armor > 1 ? bascinet : pick([kettle, nasal], v), [short(hair)[1]].slice(armor - 1))
      const hat = pick([short(hair), mane(hair), straw, beanie, short(hair), []], v)
      return wear(pick([rgb(0x6b5a42), rgb(0x4d4436), WOOL], v >>> 3), pick([null, LEATHER, LEATHER], v >>> 5), 0.1, pick([0.36, 0.12, 0.36], v >>> 7), [belt(LEATHER), skirt(0.14)], hat, hat === straw || hat === beanie ? [short(hair)[1]] : [])
    }
    case 'espada': case 'pica': case 'lanza': case 'arco': case 'catapulta': case 'catapulta-fuego': {
      const hat = armor > 1 ? bascinet : pick(armor ? (weapon === 'pica' ? [kettle, kettle, nasal] : [nasal, nasal, kettle]) : [hood, short(hair), beanie, mane(hair)], v)
      return wear(pick([rgb(0x4a4038), rgb(0x6a5b45), rgb(0x39404a)], v >>> 3), LEATHER, 0.28, 0.12, [skirt(0.3), belt(LEATHER), ...(armor > 1 ? plates(STEEL) : armor ? jerkin : [])], hat, hat === nasal || hat === kettle || hat === beanie ? [short(hair)[1]] : [])
    }
    case 'canon-bala':
      return wear(WHITE, DARK, 0.4, 0.1, [...lapels, ...tails, belt(WHITE, 0.04)], pick([tricorn, shako, tricorn], v), queue(pick([WHITE, hair], v >>> 3)))
    case 'rifle': case 'canon-granada':
      return wear(KHAKI, DARK, 0.42, 0.1, [skirt(0.16), belt(LEATHER), ...pouches(LEATHER, 0.14), [0, 0.52, -0.23, 0.56, 0.16, 0.16, 0, KHAKI], ...(armor > 1 ? plates(IRON) : [])], armor ? brodie : peaked, [short(hair)[1]])
    default:
      return wear(OLIVE, DARK, 0.24, pick([0.1, 0.1, 0.34], v >>> 3), [belt(OLIVE), ...pouches(OLIVE, 0.16), [0, 0.38, -0.25, 0.38, 0.42, 0.2, 0, OLIVE], ...(armor > 1 ? plates(KHAKI) : [])], armor ? m1 : pick([cap, cap, short(hair)], v), [short(hair)[1]])
  }
}

const cache = new WeakMap<Sim, Outfit[]>()
/** Ropa de todo el ejército. Se reparte una vez, con las armas de salida: quien saca el cuchillo no se cambia. */
export function wardrobe(sim: Sim): Outfit[] {
  let all = cache.get(sim)
  if (!all) cache.set(sim, all = Array.from({ length: sim.n }, (_, i) => dress(sim.cfg.squads[sim.squad[i]].weapon, i, sim.armor[i])))
  return all
}
