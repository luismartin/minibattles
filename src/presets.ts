import type { Squad } from './sim/formation'
import type { TerrainConfig } from './sim/terrain'
import type { WeatherId } from './sim/weather'

export type Row = [team: 0 | 1, weapon: string, count: number, x0: number, z0: number, x1: number, z1: number, extra?: Pick<Squad, 'mount' | 'shield' | 'tight' | 'lead' | 'armor'>]
/** Batallas de ejemplo; si traen terreno, se monta al elegirlas, con su clima. */
export const PRESETS: { name: string; land?: string; weather?: WeatherId; rows: Row[] }[] = [
  { name: 'Choque de espadas', rows: [[0, 'espada', 300, -36, -30, -20, 30, { armor: 'light', lead: true }], [0, 'arco', 100, -50, -30, -42, 30, { lead: true }], [1, 'espada', 300, 20, -30, 36, 30, { armor: 'light', lead: true }], [1, 'arco', 100, 42, -30, 50, 30, { lead: true }]] },
  { name: 'Muro de escudos', rows: [[0, 'espada', 210, -34, -30, -20, 30, { armor: 'heavy', shield: true, tight: true, lead: true }], [0, 'arco', 80, -48, -28, -42, 28, { lead: true }], [1, 'espada', 350, 20, -32, 36, 32, { lead: true }], [1, 'arco', 120, 42, -30, 50, 30, { lead: true }]] },
  { name: 'Mil contra mil', rows: [[0, 'espada', 1000, -56, -42, -14, 42, { lead: true }], [1, 'espada', 1000, 14, -42, 56, 42, { lead: true }]] },
  { name: 'Metralletas contra una turba', rows: [[0, 'metralleta', 26, -52, -30, -46, 30, { armor: 'light' }], [1, 'punos', 1000, 14, -42, 56, 42]] },
  { name: 'Asedio de artillería', rows: [[0, 'canon-bala', 14, -54, -34, -50, 34], [0, 'pica', 268, -40, -32, -34, 32], [1, 'espada', 312, 14, -38, 40, 38], [1, 'lanza', 50, 44, -32, 52, 32]] },
  { name: 'Guerra moderna', rows: [[0, 'canon', 1, -58, -24, -56, 24], [0, 'rifle', 92, -46, -38, -36, 38, { armor: 'light' }], [0, 'bazooka', 12, -54, -30, -51, 30], [1, 'metralleta', 150, 34, -38, 46, 38, { armor: 'light' }], [1, 'granada', 70, 24, -34, 30, 34]] },
  { name: 'Carga de caballería', rows: [[0, 'espada', 200, -52, -34, -30, 34, { armor: 'heavy', mount: 'horse', lead: true }], [1, 'pica', 120, 14, -14, 22, 14, { lead: true }], [1, 'espada', 280, 26, -32, 40, 32, { lead: true }], [1, 'arco', 80, 46, -28, 52, 28, { lead: true }]] },
  { name: 'Elefantes de guerra', rows: [[0, 'arco', 28, -40, -34, -32, 34, { mount: 'elephant' }], [0, 'espada', 290, -56, -32, -46, 32], [1, 'lanza', 60, 14, -32, 22, 32], [1, 'pica', 95, 26, -32, 36, 32], [1, 'espada', 45, 42, -34, 54, 34, { mount: 'horse' }]] },
  { name: 'Asedio con catapultas', rows: [[0, 'catapulta', 7, -54, -36, -50, -2], [0, 'catapulta-fuego', 7, -54, 2, -50, 36], [0, 'espada', 250, -42, -30, -34, 30, { shield: true }], [1, 'espada', 285, 14, -34, 32, 34], [1, 'arco', 80, 40, -30, 48, 30]] },
  { name: 'Escaramuza: treinta contra treinta', land: 'Llanura', rows: [[0, 'espada', 30, -18, -14, -14, 14], [1, 'espada', 30, 14, -14, 18, 14]] },
  { name: 'Carga de las Tierras Altas', land: 'Colinas', rows: [[0, 'espada', 300, -46, -38, -28, 38, { lead: true }], [0, 'garrote', 200, -56, -36, -48, 36, { lead: true }], [1, 'espada', 240, 16, -32, 26, 32, { armor: 'light', shield: true, tight: true, lead: true }], [1, 'arco', 90, 34, -30, 42, 30, { lead: true }]] },
  { name: 'Falange contra espadas', land: 'Llanura', rows: [[0, 'pica', 280, -32, -30, -20, 30, { lead: true }], [0, 'lanza', 100, -42, -28, -38, 28, { lead: true }], [1, 'espada', 255, 18, -36, 38, 36, { lead: true }], [1, 'arco', 30, 44, -28, 50, 28, { lead: true }]] },
  { name: 'Emboscada en el bosque', land: 'Bosque', rows: [[0, 'garrote', 192, -40, -40, -10, -28], [0, 'espada', 158, -40, 28, -10, 40], [0, 'arco', 80, -54, -20, -48, 20], [1, 'espada', 250, 6, -8, 46, 8, { shield: true }], [1, 'lanza', 60, 48, -8, 56, 8]] },
  { name: 'Choque de caballerías', land: 'Llanura', rows: [[0, 'espada', 200, -52, -36, -30, 36, { armor: 'heavy', mount: 'horse' }], [1, 'espada', 200, 30, -36, 52, 36, { armor: 'heavy', mount: 'horse' }]] },
  { name: 'Arqueros a caballo', land: 'Colinas', rows: [[0, 'arco', 115, -54, -36, -38, 36, { mount: 'horse' }], [0, 'espada', 70, -34, -32, -24, 32, { mount: 'horse' }], [1, 'espada', 275, 18, -30, 32, 30, { shield: true }], [1, 'arco', 55, 40, -28, 46, 28]] },
  { name: 'Elefantes contra jinetes', land: 'Llanura', rows: [[0, 'lanza', 16, -40, -34, -32, 34, { mount: 'elephant' }], [0, 'pica', 150, -26, -30, -18, 30], [1, 'espada', 110, 32, -36, 52, 36, { mount: 'horse' }], [1, 'lanza', 90, 18, -32, 26, 32]] },
  { name: 'Aldea en llamas', land: 'Aldea', rows: [[0, 'catapulta-fuego', 14, -56, -32, -52, 32], [0, 'espada', 245, -42, -32, -30, 32], [1, 'espada', 190, 16, -32, 30, 32, { shield: true }], [1, 'arco', 50, 36, -30, 44, 30]] },
  { name: 'Duelo de cañones', land: 'Colinas', rows: [[0, 'canon-bala', 12, -56, -36, -52, 36], [0, 'espada', 230, -42, -32, -30, 32], [1, 'canon-granada', 6, 52, -28, 56, 28], [1, 'espada', 263, 30, -32, 42, 32]] },
  { name: 'Fusileros y caballería', land: 'Colinas', rows: [[0, 'rifle', 110, -44, -36, -36, 36, { lead: true }], [0, 'canon-bala', 6, -56, -24, -52, 24], [1, 'espada', 220, 32, -36, 54, 36, { mount: 'horse', lead: true }], [1, 'rifle', 70, 22, -30, 28, 30, { lead: true }]] },
  { name: 'Combate en la aldea', land: 'Aldea', rows: [[0, 'metralleta', 98, -44, -34, -36, 34, { armor: 'light' }], [0, 'granada', 45, -34, -30, -30, 30], [1, 'rifle', 100, 36, -34, 44, 34, { armor: 'light' }], [1, 'bazooka', 12, 48, -26, 52, 26]] },
  { name: 'Un poco de todo', land: 'Montaña', rows: [[0, 'pica', 80, -26, -30, -20, 30, { lead: true }], [0, 'espada', 120, -36, -30, -30, 30, { armor: 'light', shield: true, lead: true }], [0, 'espada', 50, -36, -42, -22, -34, { armor: 'heavy', mount: 'horse', lead: true }], [0, 'arco', 60, -46, -28, -42, 28, { lead: true }], [0, 'catapulta', 4, -56, -20, -52, 20], [1, 'pica', 80, 20, -30, 26, 30, { lead: true }], [1, 'espada', 120, 30, -30, 36, 30, { armor: 'light', shield: true, lead: true }], [1, 'espada', 50, 22, 34, 36, 42, { armor: 'heavy', mount: 'horse', lead: true }], [1, 'arco', 60, 42, -28, 46, 28, { lead: true }], [1, 'catapulta', 4, 52, -20, 56, 20]] },
  { name: 'Caballeros en el barro', land: 'Llanura', weather: 'mud', rows: [[0, 'espada', 105, -52, -32, -36, 32, { armor: 'heavy', mount: 'horse', lead: true }], [0, 'espada', 170, -32, -30, -24, 30, { armor: 'heavy', lead: true }], [1, 'pica', 105, 14, -30, 18, 30, { lead: true }], [1, 'arco', 200, 24, -34, 36, 34, { lead: true }], [1, 'garrote', 60, 42, -28, 46, 28, { lead: true }]] },
  { name: 'Flechas al viento', land: 'Colinas', weather: 'wind', rows: [[0, 'arco', 180, -46, -34, -36, 34, { lead: true }], [0, 'espada', 170, -30, -32, -22, 32, { lead: true }], [1, 'arco', 180, 36, -34, 46, 34, { lead: true }], [1, 'espada', 170, 22, -32, 30, 32, { lead: true }]] },
  { name: 'Encuentro en la niebla', land: 'Bosque', weather: 'fog', rows: [[0, 'rifle', 58, -44, -34, -38, 34, { lead: true }], [0, 'canon-bala', 3, -54, -20, -50, 20], [1, 'espada', 225, 28, -34, 42, 34, { shield: true, lead: true }], [1, 'arco', 50, 46, -28, 50, 28, { lead: true }]] },
  { name: 'Tormenta sobre la aldea', land: 'Aldea', weather: 'storm', rows: [[0, 'rifle', 60, -46, -32, -40, 32, { lead: true }], [0, 'espada', 130, -36, -32, -28, 32, { lead: true }], [1, 'rifle', 60, 40, -32, 46, 32, { lead: true }], [1, 'espada', 130, 28, -32, 36, 32, { lead: true }]] },
]

export type Land = Omit<TerrainConfig, 'seed' | 'paths'>
/** Cantidades para el tablero normal; al ampliarlo crecen con la superficie. */
export const LANDS: Record<string, Land> = {
  Llanura: { relief: 0, trees: 0, rocks: 0, houses: 0 },
  Colinas: { relief: 0.65, trees: 18, rocks: 8, houses: 0 },
  Bosque: { relief: 0.25, trees: 110, rocks: 6, houses: 0 },
  Pedregal: { relief: 0.45, trees: 4, rocks: 36, houses: 0 },
  Aldea: { relief: 0.15, trees: 16, rocks: 3, houses: 10 },
  Montaña: { relief: 1, trees: 30, rocks: 16, houses: 1 },
}
