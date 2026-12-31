/** Una partida sin dibujo, para medir el equilibrio. La lanza por miles `tools/medir.mjs`. */
import { BOARD, setBoard } from '../src/sim/board'
import { randomLayout, type Squad } from '../src/sim/formation'
import { Sim, St } from '../src/sim/sim'
import { Terrain } from '../src/sim/terrain'
import { KINDS, LIMIT, stage } from '../src/demo'
import type { WeatherId } from '../src/sim/weather'
import { LANDS as GROUNDS, PRESETS } from '../src/presets'

type Troop = [weapon: string, count: number, mount?: 'horse' | 'elephant', shield?: boolean, extra?: Partial<Squad>]
const LED = { lead: true }, LIGHT = { armor: 'light' as const }, HEAVY = { armor: 'heavy' as const }
/** Ejércitos: lo que lleva cada bando, de la primera fila a la última. */
export const ARMIES: Record<string, [Troop[], Troop[]]> = (() => {
  const same = (...t: Troop[]): [Troop[], Troop[]] => [t, t]
  return {
    'ejemplo 300 espadas + 100 arcos': same(['espada', 300], ['arco', 100]),
    'pequeño 60 espadas + 20 arcos': same(['espada', 60], ['arco', 20]),
    'grande 900 espadas + 300 arcos': same(['espada', 900], ['arco', 300]),
    'mitad 200 espadas + 200 arcos': same(['espada', 200], ['arco', 200]),
    'variado 100 picas + 150 espadas + 50 garrotes + 100 arcos': same(['pica', 100], ['espada', 150], ['garrote', 50], ['arco', 100]),
    'con caballos 200 espadas + 80 jinetes + 100 arcos': same(['espada', 200], ['espada', 80, 'horse'], ['arco', 100]),
    'con escudos 300 espadas + 100 arcos': same(['espada', 300, undefined, true], ['arco', 100]),
    'con mando 300 espadas + 100 arcos': same(['espada', 300, undefined, false, LED], ['arco', 100, undefined, false, LED]),
    'mando 200 espadas con / 200 espadas sin': [[['espada', 200, undefined, false, LED]], [['espada', 200]]],
    'mando 200 espadas con / 210 sin': [[['espada', 200, undefined, false, LED]], [['espada', 210]]],
    'mando 200 espadas con / 220 sin': [[['espada', 200, undefined, false, LED]], [['espada', 220]]],
    'mando 100 picas + 150 espadas + 100 arcos con / sin': [[['pica', 100, undefined, false, LED], ['espada', 150, undefined, false, LED], ['arco', 100, undefined, false, LED]], [['pica', 100], ['espada', 150], ['arco', 100]]],
    'táctica muro: 200 escudos / 260 arcos': [[['espada', 200, undefined, true, LED]], [['arco', 260]]],
    'táctica muro: 200 escudos / 280 espadas': [[['espada', 200, undefined, true, LED]], [['espada', 280]]],
    'táctica muro: 200 escudos / 100 jinetes': [[['espada', 200, undefined, true, LED]], [['espada', 100, 'horse']]],
    'táctica muro: 200 escudos / 5 cañones y 120 espadas': [[['espada', 200, undefined, true, LED]], [['canon-granada', 5], ['espada', 120]]],
    'táctica muro: 200 escudos / 30 granaderos y 80 espadas': [[['espada', 200, undefined, true, LED]], [['granada', 30], ['espada', 80]]],
    'táctica muro cerrado: 200 escudos / 280 espadas': [[['espada', 200, undefined, true, { lead: true, tight: true }]], [['espada', 280]]],
    'táctica muro: 200 escudos / 360 espadas': [[['espada', 200, undefined, true, LED]], [['espada', 360]]],
    'táctica muro: 200 escudos / 200 escudos': [[['espada', 200, undefined, true, LED]], [['espada', 200, undefined, true, LED]]],
    'táctica muro: 200 garrotes con escudo / 200 espadas': [[['garrote', 200, undefined, true, LED]], [['espada', 200]]],
    'táctica cuadro: 120 picas / 100 jinetes': [[['pica', 120, undefined, false, LED]], [['espada', 100, 'horse']]],
    'táctica cuadro: 90 picas / 100 jinetes': [[['pica', 90, undefined, false, LED]], [['espada', 100, 'horse']]],
    'táctica cuadro: 150 picas / 60 jinetes y 90 arcos': [[['pica', 150, undefined, false, LED]], [['espada', 60, 'horse'], ['arco', 90]]],
    'táctica retirada: 150 espadas + 100 arcos / 250 espadas': [[['espada', 150, undefined, false, LED], ['arco', 100]], [['espada', 250]]],
    'táctica retirada: 200 espadas / 220 espadas': [[['espada', 200, undefined, false, LED]], [['espada', 220]]],
    'táctica reserva: 150 + 100 espadas / 250 espadas': [[['espada', 150, undefined, false, LED], ['espada', 100, undefined, false, LED]], [['espada', 250, undefined, false, LED]]],
    'táctica reserva: 200 + 80 espadas + 80 arcos, iguales': [[['espada', 200, undefined, false, LED], ['espada', 80, undefined, false, LED], ['arco', 80, undefined, false, LED]], [['espada', 200, undefined, false, LED], ['espada', 80, undefined, false, LED], ['arco', 80, undefined, false, LED]]],
    'táctica mixto con todo': [[['pica', 80, undefined, false, LED], ['espada', 150, undefined, true, LED], ['espada', 60, undefined, false, LED], ['espada', 40, 'horse', false, LED], ['arco', 80, undefined, false, LED]], [['pica', 80, undefined, false, LED], ['espada', 150, undefined, true, LED], ['espada', 60, undefined, false, LED], ['espada', 40, 'horse', false, LED], ['arco', 80, undefined, false, LED]]],
    'armadura 200 espadas con ligera / 200 sin': [[['espada', 200, undefined, false, LIGHT]], [['espada', 200]]],
    'armadura 200 espadas con pesada / 200 sin': [[['espada', 200, undefined, false, HEAVY]], [['espada', 200]]],
    'armadura 200 espadas con ligera / 210 sin': [[['espada', 200, undefined, false, LIGHT]], [['espada', 210]]],
    'armadura 200 espadas con pesada / 210 sin': [[['espada', 200, undefined, false, HEAVY]], [['espada', 210]]],
    'armadura 200 espadas con pesada / 220 sin': [[['espada', 200, undefined, false, HEAVY]], [['espada', 220]]],
    'armadura 200 espadas con ligera / 220 sin': [[['espada', 200, undefined, false, LIGHT]], [['espada', 220]]],
    'armadura 200 espadas con pesada / 260 sin': [[['espada', 200, undefined, false, HEAVY]], [['espada', 260]]],
    'armadura 200 espadas con ligera / 200 arcos': [[['espada', 200, undefined, false, LIGHT]], [['arco', 200]]],
    'armadura 200 espadas con pesada / 200 arcos': [[['espada', 200, undefined, false, HEAVY]], [['arco', 200]]],
    'armadura 200 picas con pesada / 100 jinetes': [[['pica', 200, undefined, false, HEAVY]], [['espada', 100, 'horse']]],
    'armadura 100 jinetes con pesada / 100 jinetes': [[['espada', 100, 'horse', false, HEAVY]], [['espada', 100, 'horse']]],
    'duelo 200 espadas / 200 arcos': [[['espada', 200]], [['arco', 200]]],
    'duelo 200 espadas con escudo / 200 arcos': [[['espada', 200, undefined, true]], [['arco', 200]]],
    'duelo 200 picas / 200 arcos': [[['pica', 200]], [['arco', 200]]],
    'duelo 200 espadas con escudo / 200 espadas': [[['espada', 200, undefined, true]], [['espada', 200]]],
    'duelo 200 espadas / 200 garrotes': [[['espada', 200]], [['garrote', 200]]],
    'duelo 200 espadas / 200 picas': [[['espada', 200]], [['pica', 200]]],
    'carga 100 jinetes / 100 espadas': [[['espada', 100, 'horse']], [['espada', 100]]],
    'carga 100 jinetes / 200 espadas': [[['espada', 100, 'horse']], [['espada', 200]]],
    'carga 100 jinetes / 200 espadas con escudo': [[['espada', 100, 'horse']], [['espada', 200, undefined, true]]],
    'carga 100 jinetes / 200 garrotes': [[['espada', 100, 'horse']], [['garrote', 200]]],
    'carga 100 jinetes / 200 puños': [[['espada', 100, 'horse']], [['punos', 200]]],
    'carga 100 jinetes / 100 picas': [[['espada', 100, 'horse']], [['pica', 100]]],
    'carga 100 jinetes / 200 picas': [[['espada', 100, 'horse']], [['pica', 200]]],
    'clima 60 rifles / 200 espadas': [[['rifle', 60]], [['espada', 200]]],
    'clima 40 metralletas / 40 rifles': [[['metralleta', 40]], [['rifle', 40]]],
    'clima 6 cañones y 150 espadas / 200 espadas': [[['espada', 150], ['canon-bala', 6]], [['espada', 200]]],
    'clima 12 rifles / 12 rifles': [[['rifle', 12]], [['rifle', 12]]],
    'clima 4 catapultas / 4 cañones': [[['catapulta', 4]], [['canon-granada', 4]]],
    'clima 40 lanzas / 40 arcos': [[['lanza', 40]], [['arco', 40]]],
    'duelo 80 jinetes / 200 arcos': [[['espada', 80, 'horse']], [['arco', 200]]],
  }
})()
export const LANDS: Record<string, [number, number, number, number]> = {
  Llanura: [0, 0, 0, 0], Colinas: [0.65, 18, 8, 0], Bosque: [0.25, 110, 6, 0], Pedregal: [0.45, 4, 36, 0], Aldea: [0.15, 16, 3, 10], Montaña: [1, 30, 16, 1],
}

export function play(army: string, land: string, scale: number, seed: number) {
  setBoard(scale)
  const [relief, trees, rocks, houses] = LANDS[land], a = scale * scale
  const terrain = new Terrain({ seed: seed * 17 + 3, relief, trees: Math.round(trees * a), rocks: Math.round(rocks * a), houses: Math.round(houses * a) })
  let id = 0
  let squads = ARMIES[army].flatMap((troops, team) => troops.map(([weapon, count, mount, shield, extra], row): Squad => {
    const x = (20 + row * 11) * scale, s = team ? 1 : -1, d = Math.min(BOARD.depth / 2 - 3, 12 + count / 14)
    return { id: id++, team: team as 0 | 1, weapon, count, mount, shield, ...extra, rect: { x0: Math.min(s * x, s * (x + 8)), x1: Math.max(s * x, s * (x + 8)), z0: -d, z1: d } } as Squad
  }))
  let r = seed
  // La mitad de las partidas, en líneas enfrentadas; la otra mitad, colocadas al azar.
  if (seed % 2) squads = randomLayout(squads, () => (r = (r * 16807) % 2147483647) / 2147483647)
  const s = new Sim({ squads, terrain, tactics: deciding(), weather: process.env.CLIMA as WeatherId, friendlyFire: seed % 4 < 2, fleeRatio: 2, escape: process.env.HUIDA !== 'no', seed, pauses: process.env.ARCO ? { arco: +process.env.ARCO } : undefined })
  // Bajas (dejar de luchar) por proyectil y cuerpo a cuerpo.
  const u = s as unknown as { hurt(...a: unknown[]): void }, hurt = u.hurt.bind(s), downs = { shot: 0, hand: 0 }
  u.hurt = (...h) => { const i = h[0] as number, was = s.state[i]; hurt(...h); if (was < St.Wounded && s.state[i] >= St.Wounded) downs[h[5] ? 'shot' : 'hand']++ }
  while (s.winner < 0 && s.time < 900) { s.step(); s.tracers.length = s.stuck.length = s.blasts.length = s.wrecks.length = 0 }
  const start: Record<string, number> = {}, left: Record<string, number> = {}, gone: Record<string, number> = {}
  for (let i = 0; i < s.n; i++) {
    const q = squads[s.squad[i]], k = q.weapon === 'arco' ? 'arcos' : 'resto'
    start[k] = (start[k] ?? 0) + 1
    if (s.state[i] <= St.Flee) left[k] = (left[k] ?? 0) + 1
    if (s.state[i] === St.Gone) gone[k] = (gone[k] ?? 0) + 1
  }
  return { army, land, scale, seed, winner: s.winner, time: Math.round(s.time), start, left, gone, downs }
}

/** Con TACTICAS=A, B o no, solo deciden tácticas las tropas de ese bando, o ninguna. */
function deciding(): [boolean, boolean] | undefined { const who = process.env.TACTICAS; return who ? [who === 'A', who === 'B'] : undefined }

export const EXAMPLES = PRESETS.map(p => p.name)
/** Una batalla de ejemplo, tal como se elige en el menú. `force`: por cuánto se multiplica el segundo ejército, para igualarla. */
export function playExample(k: number, seed: number, force = 1) {
  setBoard(1)
  const p = PRESETS[k], g = GROUNDS[p.land ?? 'Llanura']
  const s = new Sim({
    squads: p.rows.map(([team, weapon, count, x0, z0, x1, z1, extra], id) => ({ id, team, weapon, count: Math.max(1, Math.round(count * (team ? force : 1))), ...extra, rect: { x0, z0, x1, z1 } })),
    terrain: new Terrain({ seed: seed * 17 + 3, ...g }), weather: p.weather, friendlyFire: true, fleeRatio: 2, seed,
  })
  while (s.winner < 0 && s.time < 600) { s.step(); s.tracers.length = s.stuck.length = s.blasts.length = s.wrecks.length = 0 }
  return { example: p.name, seed, winner: s.winner, time: s.time }
}

export const SHOWS = KINDS.map(k => k.name)
/** Una batalla de la demostración. `margin`: parte del ejército vencedor que sigue en pie; `first`: si gana el primero de su lista. */
export function playShow(kind: number, most: number, seed: number) {
  let r = seed * 7919 + kind * 104729 + 1
  const rnd = () => { r = (r + 0x6d2b79f5) | 0; let t = Math.imul(r ^ (r >>> 15), r | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  const show = stage(KINDS[kind], most, rnd, '', process.env.CLIMA as WeatherId), g = show.ground, a = show.scale ** 2, s = new Sim({ squads: show.squads, terrain: new Terrain({ seed: show.seed, relief: g.relief, trees: Math.round(g.trees * a), rocks: Math.round(g.rocks * a), houses: Math.round(g.houses * a) }), weather: show.weather, ...show.rules, tactics: deciding(), seed })
  while (s.winner < 0 && s.time < LIMIT) { s.step(); s.tracers.length = s.stuck.length = s.blasts.length = s.wrecks.length = 0 }
  const c = s.winner === 0 || s.winner === 1 ? s.counts[s.winner] : null
  return { kind: show.kind, plan: show.plan, land: show.land, scale: show.scale, arms: show.squads.map(q => q.weapon), n: s.n, winner: s.winner, first: s.winner === show.squads[0].team, time: s.time, margin: c ? (c.fight + c.flee) / c.start : 0 }
}
