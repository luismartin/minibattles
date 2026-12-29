/** Medidas del tablero, en metros. Solo hay un tablero a la vez, así que son globales. */
export const BASE = { width: 120, depth: 90 }
export const BOARD = { ...BASE, thickness: 6 }

/** Celda de la cuadrícula que acelera las búsquedas de vecinos. */
export const CELL = 2.5
/** Lado de cada celda del relieve. La vista dibuja exactamente los mismos triángulos. */
export const TILE = 3

export let HALF_X = 0, HALF_Z = 0
export let COLS = 0, ROWS = 0
export let TX = 0, TZ = 0

/** Cambia el tamaño. Hay que crear después un terreno y una simulación nuevos. */
export function setBoard(scale: number) {
  // Múltiplos de TILE para que el relieve encaje con los bordes.
  BOARD.width = Math.round((BASE.width * scale) / TILE) * TILE
  BOARD.depth = Math.round((BASE.depth * scale) / TILE) * TILE
  HALF_X = BOARD.width / 2; HALF_Z = BOARD.depth / 2
  COLS = Math.ceil(BOARD.width / CELL); ROWS = Math.ceil(BOARD.depth / CELL)
  TX = BOARD.width / TILE; TZ = BOARD.depth / TILE
}
setBoard(1)
