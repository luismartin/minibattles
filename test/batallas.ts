/** Batallas enteras de la demostración. Cada archivo juega la mitad de las clases, para repartir el trabajo entre dos procesos. */
import { afterAll, expect, it } from 'vitest'
import { setBoard } from '../src/sim/board'
import { Sim, St } from '../src/sim/sim'
import { Terrain } from '../src/sim/terrain'
import { KINDS, LIMIT, stage } from '../src/demo'

const dice = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), seed | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
afterAll(() => setBoard(1))

export function battles(half: 0 | 1) {
  for (const [k, kind] of KINDS.entries()) if (k % 2 === half) it(`R82 ${kind.name}: reñida, puede ganar cualquiera, y ni se decide en segundos ni se eterniza`, () => {
    const times: number[] = [], wins = [0, 0]
    let left = 0
    // Hasta que haya ganado cada uno alguna vez, con tres partidas como mínimo.
    for (let g = 1; g <= 14 && (g <= 3 || !Math.min(...wins)); g++) {
      const s = stage(kind, 240, dice(g * 977)), a = s.scale ** 2
      const sim = new Sim({ squads: s.squads, weather: s.weather, ...s.rules, seed: g, terrain: new Terrain({ seed: s.seed, relief: s.ground.relief, trees: Math.round(s.ground.trees * a), rocks: Math.round(s.ground.rocks * a), houses: Math.round(s.ground.houses * a) }) })
      while (sim.winner < 0 && sim.time < LIMIT) { sim.step(); sim.tracers.length = sim.stuck.length = sim.blasts.length = sim.wrecks.length = 0 }
      times.push(sim.time)
      if (sim.winner !== 0 && sim.winner !== 1) continue
      wins[sim.winner === s.squads[0].team ? 0 : 1]++
      let up = 0, n = 0
      for (let i = 0; i < sim.n; i++) if (sim.team[i] === sim.winner) { n++; if (sim.state[i] <= St.Flee) up++ }
      left += up / n
    }
    times.sort((a, b) => a - b)
    const mid = times[times.length >> 1]
    expect(times[0]).toBeGreaterThan(8)
    expect(mid).toBeGreaterThan(18); expect(mid).toBeLessThan(LIMIT * 0.75)
    expect(Math.min(...wins), `ganan ${wins}`).toBeGreaterThan(0)
    expect(left / (wins[0] + wins[1]), 'parte del vencedor que queda en pie').toBeLessThan(0.85)
  })
}
