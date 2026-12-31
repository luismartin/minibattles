/**
 * R39: con miles de soldados, cada paso de la simulación tiene que caber en lo que dura (1/30 s).
 * Un equipo ocupado o lento no es un fallo del juego. Por eso no se mira el reloj, sino el tiempo de procesador que
 * gasta la simulación; y si una tarea fija gasta más de lo normal, el tope se alarga en la misma proporción.
 * Estas pruebas se pasan solas, después de las demás (vitest.config.ts).
 */
import { afterEach, expect, it } from 'vitest'
import { setBoard } from '../src/sim/board'
import type { Squad } from '../src/sim/formation'
import { DT, Sim, type BattleConfig } from '../src/sim/sim'
import { Terrain } from '../src/sim/terrain'

/** Lo que tarda la tarea fija en un equipo normal, y lo que puede tardar un paso en él. */
const NORMAL = 1.1, LIMIT = 33

const N = 4096, ax = new Float32Array(N), az = new Float32Array(N), link = new Int32Array(N)
for (let i = 0; i < N; i++) { ax[i] = Math.sin(i * 7.3) * 60; az[i] = Math.cos(i * 3.1) * 45; link[i] = (i * 1597 + 51) % N }
/** Parecida a la simulación: saltos por listas enlazadas, distancias y ángulos. */
function chore() {
  let sum = 0
  for (let i = 0; i < N; i++) {
    let j = link[i], best = 1e9
    for (let k = 0; k < 6; k++, j = link[j]) { const d = Math.hypot(ax[j] - ax[i], az[j] - az[i]); if (d < best) best = d }
    sum += Math.atan2(best, ax[i])
  }
  return sum
}

/** Milisegundos por paso en los peores momentos (tandas de 20 pasos), descontada la lentitud del equipo. */
function measure(s: Sim, seconds: number) {
  const BATCH = 20, batches: number[] = []
  const spent = (fn: () => void) => { const a = process.cpuUsage(); fn(); const d = process.cpuUsage(a); return (d.user + d.system) / 1000 }
  for (let k = 0; k < 50; k++) chore()
  let fixed = 0
  for (let k = 0; k < seconds / DT / BATCH && s.winner < 0; k++) {
    fixed += spent(() => { chore(); chore() })
    batches.push(spent(() => { for (let n = 0; n < BATCH; n++) { s.step(); s.tracers.length = 0 } }) / BATCH)
  }
  batches.sort((a, b) => a - b)
  const slow = Math.max(1, fixed / batches.length / 2 / NORMAL), worst = batches[Math.floor(batches.length * 0.95)]
  console.log(`${expect.getState().currentTestName}: ${worst.toFixed(1)} ms por paso, tope ${(LIMIT * slow).toFixed(1)}`)
  return worst / slow
}
const battle = (squads: Omit<Squad, 'id'>[], extra: Partial<BattleConfig> = {}) =>
  new Sim({ squads: squads.map((q, id) => ({ ...q, id })), friendlyFire: true, fleeRatio: 2, seed: 7, ...extra })
const A = { x0: -45, z0: -30, x1: -25, z1: 30 }, B = { x0: 25, z0: -30, x1: 45, z1: 30 }

afterEach(() => setBoard(1))

for (const w of ['espada', 'metralleta', 'arco']) {
  it(`R39 1000 contra 1000 en llano (${w})`, () => {
    expect(measure(battle([{ team: 0, weapon: w, count: 1000, rect: A }, { team: 1, weapon: w, count: 1000, rect: B }]), 25)).toBeLessThan(LIMIT)
  })
  it(`R39 1000 contra 1000 en terreno abrupto (${w})`, () => {
    const terrain = new Terrain({ seed: 5, relief: 1, trees: 120, rocks: 40, houses: 12 })
    expect(measure(battle([{ team: 0, weapon: w, count: 1000, rect: A }, { team: 1, weapon: w, count: 1000, rect: B }], { terrain }), 25)).toBeLessThan(LIMIT)
  })
}

it('R39 600 jinetes y 60 elefantes contra 1500 infantes', () => {
  expect(measure(battle([
    { team: 0, weapon: 'espada', count: 600, mount: 'horse', rect: A }, { team: 0, weapon: 'arco', count: 60, mount: 'elephant', rect: A },
    { team: 1, weapon: 'pica', count: 700, rect: B }, { team: 1, weapon: 'espada', count: 800, rect: B },
  ]), 25)).toBeLessThan(LIMIT)
})

for (const w of ['espada', 'rifle']) it(`R12 R39 2000 contra 2000 en el tablero doble y abrupto (${w})`, () => {
  setBoard(2)
  const terrain = new Terrain({ seed: 4, relief: 1, trees: 480, rocks: 160, houses: 48 })
  // Desde los extremos, mientras se buscan de lejos; y ya cerca, para medir la refriega.
  for (const [near, seconds] of [[85, 8], [22, 25]]) {
    const s = battle([{ team: 0, weapon: w, count: 2000, rect: { x0: -near - 33, z0: -85, x1: -near, z1: 85 } }, { team: 1, weapon: w, count: 2000, rect: { x0: near, z0: -85, x1: near + 33, z1: 85 } }], { terrain, seed: 3 })
    expect(measure(s, seconds)).toBeLessThan(LIMIT)
  }
})

it('R39 1000 contra 1000 en plena tormenta, en terreno abrupto y con caminos', () => {
  const terrain = new Terrain({ seed: 5, relief: 1, trees: 120, rocks: 40, houses: 12 })
  expect(measure(battle([{ team: 0, weapon: 'arco', count: 1000, rect: A }, { team: 1, weapon: 'espada', count: 1000, rect: B }], { terrain, weather: 'storm' }), 25)).toBeLessThan(LIMIT)
})

it('R39 R58 un bosque ardiendo con 1000 contra 1000', () => {
  const terrain = new Terrain({ seed: 5, relief: 0.25, trees: 110, rocks: 6, houses: 10 })
  const s = battle([{ team: 0, weapon: 'espada', count: 1000, rect: A }, { team: 1, weapon: 'espada', count: 1000, rect: B }], { terrain })
  for (const p of terrain.props) s.ignite(p, 0)
  expect(measure(s, 12)).toBeLessThan(LIMIT)
})
