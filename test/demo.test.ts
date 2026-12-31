import { afterEach, describe, expect, it } from 'vitest'
import { HALF_X, HALF_Z, setBoard } from '../src/sim/board'
import { formation, gapOf } from '../src/sim/formation'
import { MOUNTS } from '../src/sim/mounts'
import { KINDS, programme, stage, type Show } from '../src/demo'

const dice = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), seed | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const size = (s: Show) => s.squads.reduce((n, q) => n + q.count, 0)
afterEach(() => setBoard(1))

describe('batallas de la demostración', () => {
  it('R81 pasan todas las clases antes de repetir una, y nunca hay dos seguidas iguales ni en el mismo terreno', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const next = programme(dice(seed)), shows = Array.from({ length: KINDS.length * 3 }, () => next(1100))
      for (let k = 0; k < 3; k++) expect(new Set(shows.slice(k * KINDS.length, (k + 1) * KINDS.length).map(s => s.kind)).size).toBe(KINDS.length)
      shows.slice(1).forEach((s, i) => { expect(s.kind).not.toBe(shows[i].kind); expect(s.land).not.toBe(shows[i].land) })
    }
  })

  it('R81 R100 varía todo: armas, monturas, artillería, escudos, número, terreno, tablero, colocación, bandos y reglas', () => {
    const next = programme(dice(3)), shows = Array.from({ length: KINDS.length * 6 }, () => next(1100)), all = shows.flatMap(s => s.squads)
    const kinds = (f: (s: Show) => unknown) => new Set(shows.map(f)).size
    expect(new Set(all.map(q => q.weapon)).size).toBeGreaterThanOrEqual(14)
    expect(new Set(all.map(q => q.mount))).toEqual(new Set(['foot', 'horse', 'elephant']))
    expect(new Set(all.map(q => !!q.shield)).size).toBe(2)
    expect(new Set(shows.map(s => [0, 1].map(t => s.squads.some(q => q.team === t && q.lead)).join())).size).toBe(4) // con mando los dos, uno o ninguno
    expect(new Set(shows.flatMap(s => s.squads.map(q => q.armor ?? 'none'))).size).toBe(3)
    // El clima también cambia, pero lo más frecuente es que esté despejado.
    expect(kinds(s => s.weather)).toBe(6); expect(shows.filter(s => s.weather === 'clear').length / shows.length).toBeGreaterThan(0.3)
    expect([kinds(s => s.land), kinds(s => s.scale), kinds(s => s.plan)]).toEqual([6, 2, 4])
    expect(kinds(s => JSON.stringify(s.ground))).toBeGreaterThan(40)
    expect(kinds(s => s.seed)).toBe(shows.length)
    const n = shows.map(size)
    expect(Math.min(...n)).toBeLessThan(130); expect(Math.max(...n)).toBeGreaterThan(800)
    for (const f of [(s: Show) => s.rules.friendlyFire, (s: Show) => s.rules.escape]) expect(kinds(f)).toBe(2)
    expect(kinds(s => s.rules.fleeRatio)).toBeGreaterThan(8); expect(kinds(s => s.rules.pauses.arco)).toBeGreaterThan(8)
    // La misma clase tampoco sale dos veces igual, y sus ejércitos cambian de bando.
    for (const k of KINDS) {
      const same = shows.filter(s => s.kind === k.name)
      expect(new Set(same.map(s => JSON.stringify(s.squads))).size, k.name).toBe(6)
    }
    expect(new Set(shows.filter(s => s.kind === 'Carga de caballería').map(s => s.squads.find(q => q.mount === 'horse')!.team)).size).toBe(2)
  })

  it('R81 las tropas caben en el tablero, los enemigos no empiezan mezclados y no se pasa del máximo de soldados', () => {
    for (const most of [450, 1100]) for (const [k, kind] of KINDS.entries()) for (let seed = 1; seed <= 25; seed++) {
      const s = stage(kind, most, dice(seed * 100 + k)), where = `${s.kind}, ${s.plan}, semilla ${seed}`
      expect(size(s), where).toBeLessThanOrEqual(most + 6) // por el redondeo de cada tropa
      const men = s.squads.map(q => formation(q.rect, q.count, gapOf(q))), side = (t: number) => men.filter((_, i) => s.squads[i].team === t).flat()
      expect(Math.min(side(0).length, side(1).length), where).toBeGreaterThan(5)
      for (const p of men.flat()) if (Math.abs(p.x) > HALF_X || Math.abs(p.z) > HALF_Z) expect.fail(`${where}: soldado fuera`)
      const foes = side(1)
      let near = Infinity
      for (const a of side(0)) for (const b of foes) near = Math.min(near, Math.hypot(a.x - b.x, a.z - b.z))
      expect(near, where).toBeGreaterThan(8)
      for (const t of [0, 1]) for (const m of Object.values(MOUNTS)) expect(s.squads.reduce((n, q) => n + (q.team === t && q.mount === m.id ? q.count : 0), 0), where).toBeLessThanOrEqual(m.max)
    }
  })
})
