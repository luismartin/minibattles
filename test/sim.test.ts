import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { HALF_X, HALF_Z, setBoard, TX, TZ } from '../src/sim/board'
import { formation, randomLayout, type Squad } from '../src/sim/formation'
import { DT, G, launchSpeed, Sim, St, type BattleConfig } from '../src/sim/sim'
import { inside, Terrain, topAt, type TerrainConfig } from '../src/sim/terrain'
import { Tactic } from '../src/sim/tactics'
import { WEAPONS } from '../src/sim/weapons'

const squad = (team: 0 | 1, weapon: string, count: number, gap = 25): Squad => ({
  id: team, team, weapon, count,
  rect: team ? { x0: gap, z0: -30, x1: gap + 20, z1: 30 } : { x0: -gap - 20, z0: -30, x1: -gap, z1: 30 },
})
const battle = (a: [string, number], b: [string, number], extra: Partial<BattleConfig> = {}, gap?: number) =>
  new Sim({ squads: [squad(0, ...a, gap), squad(1, ...b, gap)], friendlyFire: true, fleeRatio: 2, seed: 7, ...extra })
const run = (s: Sim, seconds: number, each?: () => void) => {
  for (let t = 0; t < seconds && s.winner < 0; t += DT) { s.step(); each?.() }
  return s
}

describe('formación', () => {
  it('R15 coloca a todos dentro del tablero, aunque el rectángulo sea diminuto o se salga', () => {
    for (const rect of [{ x0: 59, z0: 44, x1: 59.5, z1: 44.2 }, { x0: -500, z0: 80, x1: 0, z1: 90 }, { x0: 0, z0: 0, x1: 0, z1: 0 }]) {
      const p = formation(rect, 2000)
      expect(p).toHaveLength(2000)
      expect(p.every(q => Math.abs(q.x) < HALF_X && Math.abs(q.z) < HALF_Z)).toBe(true)
    }
  })
})

describe('reparto al azar', () => {
  it('R16 conserva las tropas, cambia la posición y no mezcla enemigos', () => {
    for (let k = 0; k < 50; k++) {
      const q = [{ ...squad(0, 'arco', 200), id: 1 }, { ...squad(1, 'pica', 300), id: 2 }, { ...squad(1, 'canon', 5), id: 3 }]
      const r = randomLayout(q)
      expect(r.map(a => [a.id, a.weapon, a.count])).toEqual(q.map(a => [a.id, a.weapon, a.count]))
      const [a, b] = [r[0].rect, r[1].rect]
      expect(a.x1 < b.x0 || b.x1 < a.x0 || a.z1 < b.z0 || b.z1 < a.z0).toBe(true)
      for (const { rect } of r) expect(Math.max(Math.abs(rect.x0), Math.abs(rect.x1))).toBeLessThan(HALF_X)
    }
  })
})

describe('balística', () => {
  it('la parábola calculada cae en el blanco', () => {
    const v = launchSpeed(40, -0.7, 0.7), T = 40 / (v * Math.cos(0.7))
    expect(v * Math.sin(0.7) * T - (G * T * T) / 2).toBeCloseTo(-0.7, 5)
  })
  it('R18 las flechas suben y luego bajan', () => {
    const s = battle(['arco', 1], ['punos', 1])
    let top = 0
    run(s, 5, () => { for (let k = 0; k < s.shots; k++) top = Math.max(top, s.sy[k]) })
    expect(top).toBeGreaterThan(5)
  })
  for (const id of ['lanza', 'granada']) it(`R18 también ${id === 'lanza' ? 'las lanzas' : 'las granadas'} describen una curva alta`, () => {
    const s = battle([id, 1], ['punos', 1])
    s.x.set([-12, 12]); s.z.fill(0)
    let top = 0
    run(s, 12, () => { s.timer[1] = 1; for (let k = 0; k < s.shots; k++) top = Math.max(top, s.sy[k]) })
    expect(top).toBeGreaterThan(4)
  })
})

describe('combate', () => {
  for (const w of WEAPONS.slice(0, -1)) it(`R02 R14 R17 ${w.name}: la batalla termina y nadie sale del tablero`, () => {
    const s = battle([w.id, 60], [w.id, 60])
    run(s, 400, () => {
      for (let i = 0; i < s.n; i++)
        if (!(Math.abs(s.x[i]) <= HALF_X && Math.abs(s.z[i]) <= HALF_Z && s.y[i] >= 0)) throw new Error(`soldado ${i} fuera`)
    })
    expect(s.winner).not.toBe(-1)
  })

  it('R19 pasa por heridos, moribundos y muertos', () => {
    const seen = new Set<number>()
    const s = battle(['espada', 100], ['espada', 100], { escape: false })
    run(s, 200, () => s.state.forEach(v => seen.add(v)))
    expect([...seen].sort()).toEqual([St.Fight, St.Flee, St.Wounded, St.Dying, St.Dead])
  })

  it('R22 un moribundo acaba muriendo', () => {
    const s = battle(['punos', 1], ['punos', 1])
    s.state[0] = St.Dying; s.timer[0] = 3
    s.x[1] = 55
    for (let t = 0; t < 4; t += DT) s.step()
    expect(s.state[0]).toBe(St.Dead)
  })

  it('R19 la tecnología se impone: 60 metralletas vencen a 300 puños', () => {
    expect(run(battle(['metralleta', 60], ['punos', 300]), 300).winner).toBe(0)
  })

  it('a igualdad de armas gana el número', () => {
    expect(run(battle(['espada', 300], ['espada', 120]), 300).winner).toBe(0)
  })

  it('R27 quien huye y queda acorralado contra el borde se defiende con su arma, si no hay escapatoria', () => {
    const s = battle(['espada', 1], ['punos', 1], { escape: false })
    s.state[0] = St.Flee
    s.x[0] = -HALF_X + 0.5; s.z[0] = 0
    s.x[1] = -HALF_X + 2; s.z[1] = 0
    let stood = false
    for (let t = 0; t < 15 && s.hp[1] === 100 && s.state[1] === St.Fight; t += DT) { s.step(); stood ||= s.cornered[0] === 1 }
    expect(stood).toBe(true)
    expect(s.hp[1] < 100 || s.state[1] !== St.Fight).toBe(true)
  })

  it('R27 también se defiende si los enemigos le cortan la huida en mitad del tablero', () => {
    const s = battle(['espada', 1], ['punos', 2])
    s.state[0] = St.Flee
    s.x.set([0, 1.8, -2.2]); s.z.fill(0)
    for (let t = 0; t < 0.5 && !s.cornered[0]; t += DT) { s.timer[1] = s.timer[2] = 1; s.step() }
    expect(s.cornered[0]).toBe(1)
  })

  it('quien huye con espacio libre no se para a luchar', () => {
    const s = battle(['espada', 1], ['punos', 1])
    s.state[0] = St.Flee
    s.x[0] = 0; s.z[0] = 0; s.x[1] = 2; s.z[1] = 0
    // Sin moral que lo reagrupe: solo miramos la reacción inmediata.
    for (let t = 0; t < 1; t += DT) s.step()
    expect(s.cornered[0]).toBe(0)
    expect(s.x[0]).toBeLessThan(-1.5)
  })

  /** Un fugitivo a `x` metros del centro, hacia la izquierda, y un enemigo a su derecha. */
  const runaway = (x: number, extra: Partial<BattleConfig> = {}, gap = 10) => {
    const s = battle(['espada', 1], ['punos', 1], extra)
    s.state[0] = St.Flee
    s.x[0] = -x; s.z[0] = 0; s.x[1] = gap - x; s.z[1] = 0
    return s
  }

  it('R74 R75 quien huye y llega al borde escapa: ni sigue huyendo, ni está en pie, ni ha muerto', () => {
    const s = run(runaway(HALF_X - 10), 20)
    expect(s.state[0]).toBe(St.Gone)
    expect(s.counts[0]).toEqual({ start: 1, fight: 0, flee: 0, wounded: 0, dying: 0, dead: 0, gone: 1 })
    expect(s.winner).toBe(1)
    // Ya no está: nada lo alcanza, ni vuelve.
    const at = [s.x[0], s.z[0], s.hp[0]]
    ;(s as unknown as { explode(x: number, y: number, z: number, w: (typeof WEAPONS)[0], t: number): void }).explode(s.x[0], 0, s.z[0], WEAPONS.find(w => w.id === 'canon')!, 1)
    for (let t = 0; t < 3; t += DT) s.step()
    expect([s.x[0], s.z[0], s.hp[0]]).toEqual(at)
    expect(s.state[0]).toBe(St.Gone)
  })

  it('R74 sin escapatoria nadie desaparece, tampoco si se quita a media batalla', () => {
    for (const late of [false, true]) {
      const s = runaway(HALF_X - 10, { escape: late })
      for (let t = 0; t < 1; t += DT) s.step()
      s.cfg.escape = false
      run(s, 20)
      expect(s.counts[0].gone).toBe(0)
    }
  })

  it('R74 quien huye va al borde que le queda a mano, no solo lejos del enemigo', () => {
    const s = battle(['espada', 1], ['punos', 1])
    s.state[0] = St.Flee
    // El borde de arriba está a 12 m, en diagonal; el que queda justo enfrente del enemigo, a 60.
    s.x[0] = 0; s.z[0] = 12 - HALF_Z; s.x[1] = 8; s.z[1] = 20 - HALF_Z
    run(s, 8)
    expect(s.state[0]).toBe(St.Gone)
    expect(HALF_Z - Math.abs(s.z[0])).toBeLessThan(1)
  })

  it('R74 el jinete escapa con su montura, y el herido grave si llega', () => {
    const s = new Sim({ squads: [{ ...squad(0, 'espada', 1), mount: 'horse' }, squad(1, 'punos', 1)], friendlyFire: true, fleeRatio: 2, seed: 7 })
    s.state[0] = St.Flee; s.x[0] = 15 - HALF_X; s.z[0] = 0; s.x[1] = 30 - HALF_X; s.z[1] = 0
    run(s, 20)
    expect(s.state[0]).toBe(St.Gone)
    const b = s.beasts[0], x = b.x
    for (let t = 0; t < 2; t += DT) s.step()
    expect(b.x).toBe(x)
    const hurt = runaway(HALF_X - 3, {}, 30)
    hurt.state[0] = St.Wounded; hurt.hp[0] = 35
    run(hurt, 20)
    expect(hurt.state[0]).toBe(St.Gone)
  })

  it('R27 aunque se pueda escapar, el rodeado por enemigos lejos del borde se defiende', () => {
    const s = battle(['espada', 1], ['punos', 6])
    s.state[0] = St.Flee; s.x[0] = s.z[0] = 0
    for (let k = 0; k < 6; k++) { s.x[k + 1] = Math.cos(k * Math.PI / 3) * 2.2; s.z[k + 1] = Math.sin(k * Math.PI / 3) * 2.2 }
    let stood = false
    for (let t = 0; t < 3; t += DT) { s.step(); stood ||= s.cornered[0] === 1 }
    expect(stood).toBe(true)
  })

  it('R36 con el borde más cerca que el refugio, no se para a esconderse', () => {
    let tried = 0, hid = 0
    for (let seed = 1; seed <= 12; seed++) {
      const terrain = new Terrain({ seed, relief: 0, trees: 0, rocks: 40, houses: 0 }), p = terrain.props.find(p => p.r > 1.3 && HALF_X - Math.abs(p.x) > 4 && HALF_X - Math.abs(p.x) < 10 && Math.abs(p.z) < 20)
      if (!p) continue
      tried++
      // A 5 m del borde, con la roca más lejos, de lado, y el enemigo en diagonal.
      for (const escape of [true, false]) {
        const side = Math.sign(p.x), s = battle(['espada', 1], ['punos', 1], { terrain, escape })
        s.state[0] = St.Flee; s.x[0] = side * (HALF_X - 5); s.z[0] = p.z - 12; s.x[1] = side * (HALF_X - 15); s.z[1] = p.z - 24
        let hidden = false
        run(s, 6, () => { hidden ||= !!s.cover[0] })
        if (!escape) hid += +hidden
        else { expect(hidden).toBe(false); expect(s.state[0]).toBe(St.Gone) }
      }
    }
    expect(tried).toBeGreaterThan(2)
    expect(hid).toBeGreaterThan(0)
  })

  it('R74 R75 en una batalla de verdad escapan unos cuantos, y las cuentas cuadran', () => {
    let gone = 0
    for (const seed of [1, 2, 3]) {
      const s = run(battle(['espada', 300], ['espada', 120], { fleeRatio: 1.2, seed }), 300), c = s.counts[1]
      expect(s.winner).toBe(0)
      expect(c.fight + c.flee + c.wounded + c.dying + c.dead + c.gone).toBe(120)
      gone += c.gone
    }
    expect(gone).toBeGreaterThan(5)
  })

  it('R26 un bando que se derrumba huye', () => {
    let fled = 0
    const s = battle(['espada', 300], ['espada', 120])
    run(s, 300, () => { fled = Math.max(fled, s.counts[1].flee) })
    expect(fled).toBeGreaterThan(5)
  })
})

describe('explosiones', () => {
  const hitOwn = (friendlyFire: boolean) => {
    const s = battle(['canon', 4], ['punos', 200], { friendlyFire }, 12)
    // El bando B mezclado consigo mismo: medimos bajas propias con un enemigo inmóvil entre cañones.
    s.x[4] = s.x[0] + 1; s.z[4] = s.z[0]
    const e = s as unknown as { explode(x: number, y: number, z: number, w: (typeof WEAPONS)[0], t: number): void }
    e.explode(s.x[0], 0, s.z[0], WEAPONS.find(w => w.id === 'canon')!, 0)
    return s
  }
  it('R24 lanzan por los aires', () => {
    const s = hitOwn(true)
    let top = 0
    for (let t = 0; t < 2; t += DT) { s.step(); top = Math.max(top, s.y[4]) }
    expect(top).toBeGreaterThan(3)
  })
  it('R25 respetan la opción de daño amigo', () => {
    expect(hitOwn(true).hp[0]).toBeLessThan(100)
    expect(hitOwn(false).hp[0]).toBe(100)
  })
})

describe('daño amigo', () => {
  /** Un tirador, un compañero en medio y un enemigo detrás, quietos y en línea. */
  const lineUp = (weapon: string, friendlyFire: boolean, attack: (s: Sim, k: number) => void) => {
    const s = battle([weapon, 2], ['punos', 1], { friendlyFire })
    s.cool.fill(99)
    for (let k = 0; k < 40; k++) {
      s.x.set([-20, 0, 3]); s.z.fill(0); s.y.fill(0); s.vx.fill(0); s.vz.fill(0); s.air.fill(0); s.tilt.fill(0)
      s.hp.forEach((h, i) => { if (s.state[i] === St.Fight) s.timer[i] = 1; else s.state[i] = St.Fight; s.hp[i] = Math.min(h, 100) })
      s.step() // los coloca en la cuadrícula de búsqueda
      attack(s, k)
      for (let t = 0; t < 0.2; t += DT) s.step()
      if (s.hp[2] < 100 && (!friendlyFire || s.hp[1] < 100)) break
    }
    return { friend: s.hp[1], foe: s.hp[2] }
  }
  const throwAt = (s: Sim) => { s.shots = 1; s.sx[0] = -4; s.sy[0] = 1; s.sz[0] = 0; s.svx[0] = 40; s.svy[0] = 0.8; s.svz[0] = 0; s.sage[0] = 1; (s as unknown as { slast: Int32Array }).slast[0] = -1; s.steam[0] = 0; s.sweapon[0] = s.weapon[0] }
  const cases: [string, string, (s: Sim, k: number) => void][] = [
    ['las balas', 'rifle', s => (s as unknown as { shoot(i: number, t: number, w: object, d: number): void }).shoot(0, 2, WEAPONS.find(w => w.id === 'rifle')!, 23)],
    ['las flechas', 'arco', throwAt],
    ['las balas de cañón', 'canon-bala', throwAt],
    ['las llamas', 'catapulta-fuego', s => { s.blazes.splice(0, 9, { x: 1.5, y: 0, z: 0, r: 2.4, prop: null, left: 9, life: 9, hp: 0, team: 0 }) }],
  ]
  for (const [what, weapon, attack] of cases) it(`R25 ${what} hieren al compañero que pillan en medio solo con el daño amigo activado`, () => {
    const off = lineUp(weapon, false, attack)
    expect(off.friend, 'compañero, sin daño amigo').toBe(100)
    expect(off.foe, 'enemigo, sin daño amigo').toBeLessThan(100)
    expect(lineUp(weapon, true, attack).friend, 'compañero, con daño amigo').toBeLessThan(100)
  })
})

describe('terreno', () => {
  const rough: TerrainConfig = { seed: 5, relief: 1, trees: 120, rocks: 40, houses: 12 }

  it('R03 es reproducible y respeta los límites', () => {
    const a = new Terrain(rough), b = new Terrain(rough)
    expect(a.props).toEqual(b.props)
    expect(a.heights).toHaveLength((TX + 1) * (TZ + 1))
    expect(Math.min(...a.heights)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...a.heights)).toBeGreaterThan(4)
    expect(a.props.filter(p => p.kind === 'house').length).toBeGreaterThan(6)
  })

  it('nadie empieza dentro de un obstáculo ni encima de otro', () => {
    const terrain = new Terrain(rough)
    const s = battle(['espada', 800], ['espada', 800], { terrain }, 8)
    const at = new Set<string>()
    for (let i = 0; i < s.n; i++) {
      expect(terrain.props.some(p => inside(p, s.x[i], s.z[i], 0.3))).toBe(false)
      at.add(`${s.x[i].toFixed(2)},${s.z[i].toFixed(2)}`)
    }
    expect(at.size).toBe(s.n)
  })

  it('un soldado rodea un edificio que le corta el paso', () => {
    for (const off of [0, 0.5, -2]) {
      const terrain = new Terrain({ seed: 3, relief: 0, trees: 0, rocks: 0, houses: 1 })
      const h = terrain.props[0]
      const s = battle(['punos', 1], ['punos', 1], { terrain })
      s.x[0] = h.x - h.hw - 3; s.z[0] = h.z + off
      s.x[1] = h.x + h.hw + 3; s.z[1] = h.z
      s.state[1] = St.Wounded; s.timer[1] = 1e6 // blanco quieto
      let t = 0
      while (s.state[1] === St.Wounded && s.hp[1] === 100 && t < 20) { s.step(); t += DT }
      expect(t).toBeLessThan(17) // al paso: hasta verlo no corre
    }
  })

  it('una pared para las balas, pero no el tiro curvo', () => {
    const terrain = new Terrain({ seed: 3, relief: 0, trees: 0, rocks: 0, houses: 1 }), h = terrain.props[0]
    expect(terrain.ray(h.x - h.hw - 5, 1.4, h.z, 1, 0, 0, 50)).toBeCloseTo(5)
    expect(terrain.ray(h.x - h.hw - 5, h.h + 1, h.z, 1, 0, 0, 50)).toBe(50)
  })

  it('una colina tapa la línea de tiro', () => {
    const terrain = new Terrain({ ...rough, trees: 0, rocks: 0, houses: 0 })
    let tested = 0
    for (let z = -40; z <= 40; z += 2) {
      // Del punto más bajo a un lado de la cima al más bajo del otro lado.
      let top = -54
      for (let x = -54; x <= 54; x += 3) if (terrain.height(x, z) > terrain.height(top, z)) top = x
      const low = (from: number, to: number) => {
        let b = from
        for (let x = from; x <= to; x += 3) if (terrain.height(x, z) < terrain.height(b, z)) b = x
        return b
      }
      if (top < -45 || top > 45) continue
      const a = low(-54, top), b = low(top, 54), ha = terrain.height(a, z) + 1.4, hb = terrain.height(b, z) + 1.1
      if (Math.max(ha, hb) > terrain.height(top, z) - 1) continue
      tested++
      expect(terrain.ray(a, ha, z, 1, 0, (hb - ha) / (b - a), b - a)).toBeLessThan(b - a - 1)
    }
    expect(tested).toBeGreaterThan(5)
  })

  for (const w of WEAPONS.slice(0, -1)) it(`R02 R03 ${w.name}: termina en terreno abrupto sin atravesar nada`, () => {
    for (const seed of [1, 2, 3]) {
      const terrain = new Terrain({ ...rough, seed })
      const s = battle([w.id, 60], [w.id, 60], { terrain, seed })
      run(s, 500, () => {
        for (let i = 0; i < s.n; i++) {
          if (!(Math.abs(s.x[i]) <= HALF_X && Math.abs(s.z[i]) <= HALF_Z && s.y[i] >= -0.01)) throw new Error(`soldado ${i} fuera`)
          if (s.state[i] < St.Dying && !s.air[i] && terrain.props.some(p => p.kind === 'house' && !p.down && inside(p, s.x[i], s.z[i], 0))) throw new Error(`soldado ${i} dentro de un edificio`)
        }
      })
      expect(s.winner, `semilla ${seed}`).not.toBe(-1)
    }
  })
})

describe('destrucción', () => {
  const town = () => new Terrain({ seed: 3, relief: 0, trees: 0, rocks: 0, houses: 1 })
  const boom = (s: Sim, id: string, x: number, z: number, y = 1) =>
    (s as unknown as { explode(x: number, y: number, z: number, w: object, t: number): void }).explode(x, y, z, WEAPONS.find(w => w.id === id)!, 0)
  const shotsToFell = (id: string) => {
    const terrain = town(), s = battle(['punos', 1], ['punos', 1], { terrain }), h = terrain.props[0]
    let n = 0
    while (!h.down && n < 200) { boom(s, id, h.x - h.hw - 0.3, h.z); n++ }
    return { n, s, h, terrain }
  }

  it('R05 el edificio se rompe por fases y resiste según el arma', () => {
    const terrain = town(), s = battle(['punos', 1], ['punos', 1], { terrain }), h = terrain.props[0], tall = h.h
    while (!h.broken) boom(s, 'canon', h.x - h.hw - 0.3, h.z)
    expect(h.down).toBe(false)
    expect(h.h).toBeLessThan(tall)
    while (!h.down) boom(s, 'canon', h.x - h.hw - 0.3, h.z)
    expect(s.wrecks.map(w => w.what)).toEqual(['broken', 'down'])
    const c = shotsToFell('canon').n, b = shotsToFell('bazooka').n, g = shotsToFell('granada').n
    expect(c).toBeGreaterThanOrEqual(2); expect(c).toBeLessThan(9)
    expect(b).toBeGreaterThan(c); expect(g).toBeGreaterThan(b)
  })

  it('R05 derrumbado, deja pasar balas y soldados', () => {
    const { h, terrain } = shotsToFell('canon')
    expect(terrain.solidAt(h.x, 0.1, h.z)).toBeUndefined()
    expect(terrain.ray(h.x - h.hw - 5, 1.4, h.z, 1, 0, 0, 50)).toBe(50)
    expect(terrain.rubble).toEqual([h])
  })

  it('aplasta a quien está pegado a la pared', () => {
    const terrain = town(), h = terrain.props[0], s = battle(['punos', 1], ['punos', 1], { terrain })
    s.x[1] = h.x + h.hw + 0.6; s.z[1] = h.z // al otro lado, a salvo de la onda expansiva
    while (!h.down) boom(s, 'canon', h.x - h.hw - 0.3, h.z)
    expect(s.hp[1]).toBeLessThan(100)
  })

  it('un cuerpo en el tejado cae al suelo con él', () => {
    const terrain = town(), h = terrain.props[0], s = battle(['punos', 1], ['punos', 1], { terrain })
    s.state[1] = St.Dead; s.x[1] = h.x; s.z[1] = h.z; s.y[1] = h.y + h.h
    while (!h.down) boom(s, 'canon', h.x - h.hw - 0.3, h.z)
    for (let t = 0; t < 4; t += DT) s.step()
    expect(s.y[1]).toBeCloseTo(0)
  })

  it('una batalla nueva empieza con todo en pie', () => {
    const { terrain } = shotsToFell('canon'), fresh = town()
    battle(['punos', 1], ['punos', 1], { terrain })
    expect(terrain.props[0].down).toBe(false)
    expect(terrain.props[0].h).toBeCloseTo(fresh.props[0].h)
    expect(terrain.solidAt(fresh.props[0].x, 0.1, fresh.props[0].z)).toBeDefined()
    expect(terrain.rubble).toEqual([])
  })

  for (const id of ['canon', 'bazooka']) it(`${id}: abre brecha si un edificio tapa al enemigo`, () => {
    const terrain = town(), h = terrain.props[0], s = battle([id, 1], ['punos', 1], { terrain })
    const side = h.x > 0 ? -1 : 1
    s.x[0] = h.x + side * (h.hw + 20); s.z[0] = h.z
    s.x[1] = h.x - side * (h.hw + 3); s.z[1] = h.z
    s.state[1] = St.Wounded; s.timer[1] = 1e6
    const hp = h.hp
    for (let t = 0; t < 15 && h.hp === hp; t += DT) s.step()
    expect(h.hp).toBeLessThan(hp)
  })

  it('las explosiones tumban árboles', () => {
    const terrain = new Terrain({ seed: 3, relief: 0, trees: 5, rocks: 0, houses: 0 }), p = terrain.props[0]
    const s = battle(['punos', 1], ['punos', 1], { terrain })
    boom(s, 'canon', p.x - 1.5, p.z)
    expect(p.down).toBe(true)
    expect(Math.sin(p.dir)).toBeGreaterThan(0.9) // cae alejándose de la explosión
  })
})

describe('cadencia de los arcos', () => {
  const arrows = (bowPause?: number) => {
    const s = battle(['arco', 1], ['punos', 1], { pauses: bowPause ? { arco: bowPause } : undefined })
    s.x[1] = s.x[0] + 40; s.z[1] = s.z[0]; s.px.set(s.x)
    let n = 0, prev = s.ammo[0]
    for (let t = 0; t < 60; t += DT) {
      s.step(); s.hp[1] = 1e9; s.state[1] = St.Wounded; s.timer[1] = 9
      if (s.ammo[0] < prev) n++
      prev = s.ammo[0]
    }
    return n
  }
  it('R28 por defecto es pausada y se puede regular', () => {
    expect(arrows()).toBeGreaterThanOrEqual(6); expect(arrows()).toBeLessThanOrEqual(11)
    expect(arrows(3)).toBeGreaterThan(15)
    expect(arrows(15)).toBeLessThan(6)
  })

  for (const w of WEAPONS.filter(w => w.kind !== 'melee')) it(`R41 ${w.name}: el doble de pausa, cerca de la mitad de disparos`, () => {
    const shots = (pause: number) => {
      const s = battle([w.id, 1], ['punos', 1], { pauses: { [w.id]: pause } })
      s.x[1] = s.x[0] + Math.min(18, w.range * 0.8); s.z[1] = s.z[0]
      let n = 0, prev = (s.ammo[0] = 1e6)
      for (let t = 0; t < 40 * w.cooldown; t += DT) {
        s.step(); s.hp[1] = 1e9; s.state[1] = St.Wounded; s.timer[1] = 9; s.air[1] = 0; s.x[1] = s.x[0] + Math.min(18, w.range * 0.8); s.z[1] = s.z[0]; s.winner = -1
        if (s.ammo[0] < prev) n++
        prev = s.ammo[0]
      }
      return n
    }
    const fast = shots(w.cooldown), slow = shots(w.cooldown * 2)
    expect(fast).toBeGreaterThan(20)
    expect(slow / fast).toBeGreaterThan(0.4); expect(slow / fast).toBeLessThan(0.65)
  })
})

describe('monturas', () => {
  type Side = [string, number, ('horse' | 'elephant')?]
  const ride = (a: Side, b: Side, extra: Partial<BattleConfig> = {}) =>
    new Sim({ squads: [{ ...squad(0, a[0], a[1]), mount: a[2] }, { ...squad(1, b[0], b[1]), mount: b[2] }], friendlyFire: true, fleeRatio: 2, seed: 7, ...extra })
  const wins = (a: Side, b: Side) => [1, 2, 3, 4, 5].filter(seed => run(ride(a, b, { seed }), 400).winner === 0).length

  it('la caballería arrolla a la espada, pero se estrella contra las picas', () => {
    expect(wins(['espada', 80, 'horse'], ['espada', 120])).toBeGreaterThanOrEqual(4)
    expect(wins(['espada', 80, 'horse'], ['pica', 120])).toBeLessThanOrEqual(1)
  })

  it('un elefante vale por muchos soldados, no por infinitos', () => {
    expect(wins(['espada', 10, 'elephant'], ['espada', 80])).toBeGreaterThanOrEqual(4)
    expect(wins(['espada', 10, 'elephant'], ['pica', 400])).toBeLessThanOrEqual(1)
  })

  it('R32 el jinete caído queda a pie y su montura suelta', () => {
    const s = ride(['espada', 60, 'horse'], ['pica', 60])
    let onFoot = 0
    run(s, 300, () => {
      for (let i = 0; i < 60; i++) {
        const b = s.mount[i]
        if (b && (b.dead || b.rider !== i || (s.state[i] >= St.Wounded && s.state[i] !== St.Gone))) // quien huye a caballo se va con él
          throw new Error(`jinete ${i} incoherente`)
        if (!b && s.state[i] === St.Fight) onFoot++
      }
    })
    expect(onFoot).toBeGreaterThan(0)
    expect(s.beasts.some(b => b.dead)).toBe(true)
    expect(s.beasts.some(b => !b.dead && b.rider < 0)).toBe(true)
  })

  it('R30 el elefante malherido tira al jinete y arrolla también a los suyos', () => {
    const s = ride(['espada', 1, 'elephant'], ['punos', 1])
    const b = s.beasts[0]
    ;(s as unknown as { hurtBeast(b: object, d: number): void }).hurtBeast(b, b.kind.hp * 0.8)
    expect(b.rider).toBe(-1)
    expect(b.dead).toBe(false)
    expect(b.panic).toBeGreaterThan(5)
  })

  for (const m of ['horse', 'elephant'] as const) it(`R40 ${m} sin jinete: ni tiembla ni gira como una peonza`, () => {
    for (let seed = 1; seed <= 12; seed++) {
      const terrain = new Terrain({ seed, relief: 0.4, trees: 40, rocks: 20, houses: 8 })
      const s = ride(['punos', 8, m], ['punos', 1], { terrain, seed })
      // Sueltos cerca de los bordes, las esquinas y los edificios.
      s.beasts.forEach((b, i) => {
        ;(s as unknown as { unseat(i: number): void }).unseat(b.rider)
        b.x = [55, -55, 0, 0, 57, -57, 20, -20][i]; b.z = [40, -40, 42, -42, 0, 0, 10, -10][i]
        const out = terrain.pushOut(b.x, b.z, 1.2); if (out) { b.x = out.x; b.z = out.z }
        b.heading = b.aim = Math.atan2(b.x, b.z)
      })
      const last = s.beasts.map(b => b.heading), rate = last.map(() => 0), flips = last.map(() => 0), turned = last.map(() => 0)
      for (let t = 0; t < 16; t += DT) {
        s.step()
        s.beasts.forEach((b, i) => {
          const d = b.heading - last[i]
          if (Math.abs(d) > b.kind.turn * DT + 1e-6) throw new Error(`giro brusco: ${d}`)
          if (Math.abs(d) > 0.003 && d * rate[i] < 0) flips[i]++
          if (Math.abs(d) > 0.003) rate[i] = d
          turned[i] += d; last[i] = b.heading
          if (Math.abs(turned[i]) > Math.PI * 3) throw new Error(`peonza, semilla ${seed}`)
        })
      }
      // Zigzaguear alguna vez es natural; temblar serían decenas de cambios.
      expect(Math.max(...flips), `semilla ${seed}`).toBeLessThan(16)
      for (const b of s.beasts) if (!b.bolt) expect(Math.hypot(b.vx, b.vz)).toBeLessThan(0.3)
      expect(s.beasts.some(b => !b.bolt)).toBe(true)
    }
  })

  it('R52 los elefantes derriban árboles a su paso', () => {
    const terrain = new Terrain({ seed: 2, relief: 0, trees: 120, rocks: 0, houses: 0 })
    run(ride(['espada', 20, 'elephant'], ['espada', 150], { terrain }), 60)
    expect(terrain.props.filter(p => p.down).length).toBeGreaterThan(3)
  })

  for (const m of ['horse', 'elephant'] as const) for (const w of ['pica', 'arco', 'bazooka']) it(`R02 R29 ${m} con ${w}: termina en terreno abrupto y nadie se sale`, () => {
    for (const seed of [1, 2]) {
      const terrain = new Terrain({ seed, relief: 1, trees: 80, rocks: 30, houses: 10 })
      const s = ride([w, 30, m], [w, 30, m], { terrain, seed })
      run(s, 600, () => {
        for (let i = 0; i < s.n; i++) if (!(Math.abs(s.x[i]) <= HALF_X && Math.abs(s.z[i]) <= HALF_Z && s.y[i] >= -0.01)) throw new Error(`soldado ${i} fuera`)
        for (const b of s.beasts) if (!(Math.abs(b.x) <= HALF_X && Math.abs(b.z) <= HALF_Z && b.y >= -0.01)) throw new Error('animal fuera')
      })
      expect(s.winner, `semilla ${seed}`).not.toBe(-1)
    }
  })
})

describe('vista y táctica', () => {
  type Inner = { look(i: number, t: number): boolean }
  const wall = () => { const terrain = new Terrain({ seed: 3, relief: 0, trees: 0, rocks: 0, houses: 1 }); return { terrain, h: terrain.props[0] } }

  it('R33 un edificio impide verse; un árbol no', () => {
    const { terrain, h } = wall(), s = battle(['arco', 1], ['arco', 1], { terrain })
    s.x[0] = h.x - h.hw - 6; s.x[1] = h.x + h.hw + 6; s.z[0] = s.z[1] = h.z
    expect((s as unknown as Inner).look(0, 1)).toBe(false)
    s.z[0] = s.z[1] = h.z + h.hd + 2
    expect((s as unknown as Inner).look(0, 1)).toBe(true)
    const woods = new Terrain({ seed: 3, relief: 0, trees: 1, rocks: 0, houses: 0 }), p = woods.props[0]
    const u = battle(['arco', 1], ['arco', 1], { terrain: woods })
    u.x[0] = p.x - 6; u.x[1] = p.x + 6; u.z[0] = u.z[1] = p.z
    expect((u as unknown as Inner).look(0, 1)).toBe(true)
  })

  it('R33 no se dispara una flecha a quien nadie ha visto', () => {
    const { terrain, h } = wall(), s = battle(['arco', 1], ['punos', 1], { terrain, pauses: { arco: 1 } })
    s.x[0] = h.x - h.hw - 12; s.x[1] = h.x + h.hw + 1.2; s.z[0] = s.z[1] = h.z
    let blind = 0, known = false
    for (let t = 0; t < 20 && s.state[1] === St.Fight; t += DT) {
      s.state[1] = St.Fight; s.timer[1] = 1 // clavado tras el edificio
      const before = s.ammo[0]
      known ||= (s as unknown as Inner).look(0, 1)
      s.step()
      known ||= (s as unknown as Inner).look(0, 1)
      if (s.ammo[0] < before && !known) blind++
    }
    expect(blind).toBe(0)
  })

  it('R34 los tiradores usan rocas y edificios para cubrirse', () => {
    const terrain = new Terrain({ seed: 6, relief: 0, trees: 0, rocks: 40, houses: 6 })
    const s = battle(['rifle', 60], ['rifle', 60], { terrain })
    let most = 0
    run(s, 60, () => { most = Math.max(most, s.cover.filter(Boolean).length) })
    expect(most).toBeGreaterThan(8)
  })

  it('R35 hay emboscadas y se golpea por sorpresa', () => {
    let lurking = 0, surprises = 0
    for (const seed of [1, 2, 3]) {
      const terrain = new Terrain({ seed, relief: 0, trees: 0, rocks: 40, houses: 8 })
      const s = battle(['espada', 80], ['espada', 80], { terrain, seed })
      run(s, 200, () => { for (let i = 0; i < s.n; i++) if (s.cover[i] && s.state[i] === St.Fight) lurking++ })
      surprises += s.surprises
    }
    expect(lurking).toBeGreaterThan(100)
    expect(surprises).toBeGreaterThan(5)
  })

  it('R35 el primer golpe desde un escondite no falla; de frente y a la vista, a veces sí', () => {
    const blows = (ambush: number) => {
      let hit = 0, surprises = 0
      for (let seed = 1; seed <= 40; seed++) {
        const s = battle(['espada', 1], ['espada', 1], { seed })
        s.x[0] = 0; s.x[1] = 1.5; s.z.fill(0); s.heading[0] = Math.PI / 2; s.heading[1] = -Math.PI / 2
        s.ambush[0] = ambush
        ;(s as unknown as { strike(i: number, t: number, w: object, nx: number, nz: number): void }).strike(0, 1, WEAPONS.find(w => w.id === 'espada')!, 1, 0)
        if (s.hp[1] < 100) hit++
        surprises += s.surprises
        expect(s.ambush[0]).toBe(0) // solo vale para el primero
      }
      return { hit, surprises }
    }
    expect(blows(1)).toEqual({ hit: 40, surprises: 40 })
    const open = blows(0)
    expect(open.surprises).toBe(0); expect(open.hit).toBeLessThan(35)
  })

  it('R36 quien huye se esconde si tiene dónde', () => {
    const { terrain, h } = wall(), s = battle(['espada', 1], ['punos', 1], { terrain })
    const side = h.x > 0 ? 1 : -1 // el enemigo, del lado del centro
    s.state[0] = St.Flee
    s.x[0] = h.x - side * (h.hw + 2); s.z[0] = h.z + h.hd + 1
    s.x[1] = s.x[0] - side * 14; s.z[1] = h.z
    let hidden = false
    for (let t = 0; t < 8 && !hidden; t += DT) {
      s.step()
      s.state[0] = St.Flee; s.x[1] = h.x - side * (h.hw + 16); s.z[1] = h.z // perseguidor quieto
      hidden = !(s as unknown as Inner).look(1, 0)
    }
    expect(hidden).toBe(true)
  })

  it('R31 los de a pie hieren sobre todo a la montura; las flechas, al jinete', () => {
    const s = new Sim({ squads: [{ ...squad(0, 'espada', 300), mount: 'horse' }, squad(1, 'punos', 1)], friendlyFire: true, fleeRatio: 2, seed: 7 })
    const u = s as unknown as { hurt(i: number, d: number, l: number, x: number, z: number, p?: string): void }
    for (let i = 0; i < 150; i++) u.hurt(i, 10, 0, 1, 0)
    for (let i = 150; i < 300; i++) u.hurt(i, 10, 0, 1, 0, 'rider')
    const riders = (a: number, b: number) => Array.from(s.hp.slice(a, b)).filter(h => h < 100).length
    expect(riders(0, 150)).toBeLessThan(50)
    expect(riders(150, 300)).toBe(150)
  })

  it('R32 derribado de un caballo malherido, se levanta y lucha a pie', () => {
    const s = new Sim({ squads: [{ ...squad(0, 'espada', 1), mount: 'horse' }, squad(1, 'punos', 1)], friendlyFire: true, fleeRatio: 2, seed: 7 })
    const b = s.beasts[0]
    ;(s as unknown as { hurtBeast(b: object, d: number): void }).hurtBeast(b, b.kind.hp * 0.9)
    expect(b.dead).toBe(false)
    expect(s.mount[0]).toBeNull()
    let down = false
    for (let t = 0; t < 5; t += DT) { s.step(); down ||= s.timer[0] > 0 }
    expect(down).toBe(true)
    expect(s.state[0]).toBe(St.Fight)
    expect(s.air[0]).toBe(0)
    expect(Math.hypot(s.vx[0], s.vz[0])).toBeGreaterThan(1)
  })
})

describe('heridas y muerte', () => {
  type Hurt = { hurt(i: number, d: number, l: number, x: number, z: number, p?: 'beast' | 'rider'): void }
  it('R19 el mismo impacto mata a unos y a otros no', () => {
    const s = battle(['arco', 300], ['punos', 300]), arco = WEAPONS.find(w => w.id === 'arco')!
    for (let i = 300; i < 600; i++) (s as unknown as Hurt).hurt(i, arco.damage, arco.lethal, 1, 0)
    const n = [0, 0, 0, 0, 0]
    for (let i = 300; i < 600; i++) n[s.state[i]]++
    expect(n[St.Fight]).toBeGreaterThan(60)
    expect(n[St.Wounded]).toBeGreaterThan(5)
    expect(n[St.Dead]).toBeGreaterThan(15)
  })

  it('R20 el herido grave se aleja del enemigo, despacio y sin atacar', () => {
    const s = battle(['punos', 1], ['espada', 1])
    s.x[0] = 0; s.x[1] = 20; s.z[0] = s.z[1] = 0; s.state[0] = St.Wounded; s.timer[0] = 0; s.hp[0] = 30
    for (let t = 0; t < 4; t += DT) { s.step(); s.x[1] = 20; s.z[1] = 0; expect(s.lunge[0]).toBe(0) }
    expect(s.x[0]).toBeLessThan(-0.5)
    expect(s.x[0]).toBeGreaterThan(-4)
  })

  it('R21 los muertos quedan tumbados y no se mueven del sitio', () => {
    const s = battle(['espada', 60], ['espada', 60]), at = new Map<number, [number, number]>()
    run(s, 300, () => {
      for (let i = 0; i < s.n; i++) {
        if (s.state[i] !== St.Dead || s.air[i]) continue
        const p = at.get(i)
        if (p && Math.hypot(p[0] - s.x[i], p[1] - s.z[i]) > 0.01) throw new Error(`el muerto ${i} se mueve`)
        if (!p) at.set(i, [s.x[i], s.z[i]])
      }
    })
    for (let t = 0; t < 2; t += DT) s.step()
    expect(at.size).toBeGreaterThan(50)
    for (const i of at.keys()) expect(Math.abs(s.tilt[i])).toBeGreaterThan(1.3)
  })

  it('R23 un enemigo remata al moribundo antes de que expire', () => {
    const s = battle(['espada', 1], ['punos', 1])
    s.x[0] = 0; s.x[1] = 1.2; s.z[0] = s.z[1] = 0; s.state[1] = St.Dying; s.timer[1] = 1e6; s.cool[0] = 0
    s.counts[1].fight = 1
    for (let t = 0; t < 6; t += DT) { s.winner = -1; s.step() }
    expect(s.state[1]).toBe(St.Dead)
  })

  it('R26 no huyen todos a la vez, y a quién le toca cambia con la batalla', () => {
    const first = (seed: number) => {
      const s = battle(['espada', 60], ['espada', 400], { seed })
      for (let t = 0; t < 200; t += DT) {
        s.step()
        const f = [...Array(60).keys()].filter(i => s.state[i] === St.Flee)
        if (f.length) return { f, up: s.counts[0].fight }
      }
      throw new Error('nadie huye')
    }
    const a = first(1), b = first(2)
    expect(a.f.length).toBeLessThan(30)
    expect(a.f).not.toEqual(b.f)
    const even = battle(['espada', 100], ['espada', 100])
    for (let t = 0; t < 3; t += DT) even.step()
    expect(even.counts[0].flee + even.counts[1].flee).toBe(0)
  })

  it('R31 en combate real, las flechas alcanzan al jinete y las espadas al animal', () => {
    const share = (w: string) => {
      const s = new Sim({ squads: [{ ...squad(0, 'punos', 60), mount: 'horse' }, squad(1, w, 150)], friendlyFire: false, fleeRatio: 9, seed: 7 })
      const u = s as unknown as Hurt & { hurtBeast(b: object, d: number): void }
      let beast = 0, all = 0
      const hb = u.hurtBeast.bind(s), h = u.hurt.bind(s)
      u.hurtBeast = (b, d) => { beast++; hb(b, d) }
      u.hurt = (i, ...r) => { if (s.mount[i]) all++; h(i, ...r) }
      run(s, 60)
      return 1 - beast / all
    }
    expect(share('espada')).toBeLessThan(0.35)
    expect(share('arco')).toBeGreaterThan(0.6)
  })
})

describe('cuerpo a cuerpo', () => {
  /** Muchos duelos a la vez, separados entre sí para que nadie se meta en el de otro. */
  const duels = (a: string, b: string, extra: Partial<Squad> = {}, prepare: (s: Sim) => void = () => {}, terrain?: Terrain) => {
    let won = 0, lost = 0, time = 0
    for (let seed = 1; seed <= 150; seed++) {
      const s = new Sim({ squads: [{ ...squad(0, a, 1), ...extra }, squad(1, b, 1)], friendlyFire: true, fleeRatio: 9, seed, terrain })
      s.x[0] = -1.4; s.x[1] = 1.4; s.z[0] = s.z[1] = 0
      prepare(s)
      while (s.state[0] < St.Wounded && s.state[1] < St.Wounded && s.time < 120) s.step()
      if (s.state[1] >= St.Wounded) won++; else lost++
      time += s.time
    }
    return { rate: won / (won + lost), time: time / 150 }
  }

  it('R44 dos espadas se baten a distancia de arma, sin tocarse, durante varios lances', () => {
    let clashes = 0, together = 0, close = 0
    for (let seed = 1; seed <= 20; seed++) {
      const s = battle(['espada', 1], ['espada', 1], { seed })
      s.x[0] = -3; s.x[1] = 3; s.z[0] = s.z[1] = 0
      while (s.state[0] === St.Fight && s.state[1] === St.Fight) {
        s.step()
        if (s.mate[0] !== 1) continue
        expect(s.mate[1]).toBe(0)
        const d = Math.hypot(s.x[0] - s.x[1], s.z[0] - s.z[1])
        together++
        if (d < 1.25) close++
        expect(d).toBeGreaterThan(0.9)
      }
      clashes += s.bout[0]
    }
    expect(clashes / 20).toBeGreaterThan(4)
    expect((together * DT) / 20).toBeGreaterThan(4)
    expect(close / together).toBeLessThan(0.05)
  })

  it('R45 deciden el arma, el terreno, la moral y las heridas, sin que nada sea seguro', () => {
    const even = duels('espada', 'espada').rate
    expect(even).toBeGreaterThan(0.38); expect(even).toBeLessThan(0.62)
    const club = duels('espada', 'garrote').rate
    expect(club).toBeGreaterThan(0.65); expect(club).toBeLessThan(1)
    expect(duels('espada', 'punos').rate).toBeGreaterThan(club)
    const brave = duels('espada', 'espada', {}, s => { s.brave[0] = 1.6; s.brave[1] = 0.4 }).rate
    expect(brave).toBeGreaterThan(even + 0.1)
    expect(duels('espada', 'espada', {}, s => { s.hp[1] = 45 }).rate).toBeGreaterThan(even + 0.1)
    // En una cuesta, el de arriba.
    const hill = new Terrain({ seed: 5, relief: 1, trees: 0, rocks: 0, houses: 0 }), s = battle(['espada', 1], ['espada', 1], { terrain: hill })
    let steep = 0
    for (let x = -50; x < 50; x++) {
      s.x[0] = x; s.x[1] = x + 1.6; s.z[0] = s.z[1] = 0; s.brave.fill(1)
      const dh = hill.height(x, 0) - hill.height(x + 1.6, 0)
      if (Math.abs(dh) < 0.3) continue
      steep++
      expect(s.prowess(0, 1) > s.prowess(1, 0)).toBe(dh > 0)
    }
    expect(steep).toBeGreaterThan(5)
  })

  it('R46 en una refriega grande no se amontonan ni se ensañan muchos con uno', () => {
    const s = battle(['espada', 300], ['espada', 300], {}, 10)
    let near = 0, seen = 0, pairs = 0, most = 0
    // Quiénes van de verdad a por él: la cuenta que lleva la simulación aún incluye un instante a los que acaban de dejarlo.
    const second = (s as unknown as { second: Int32Array }).second, on = (i: number) => { let n = 0; for (let j = 0; j < s.n; j++) if (s.state[j] < St.Dying && (s.mate[j] === i || second[j] === i)) n++; return n }
    run(s, 30, () => {
      if (s.time < 6 || s.tick % 15) return
      for (let i = 0; i < s.n; i++) {
        if (s.state[i] !== St.Fight || s.mate[i] < 0) continue
        pairs++; most = Math.max(most, on(i))
        for (let j = 0; j < s.n; j++) {
          if (j === i || s.state[j] !== St.Fight) continue
          const d = Math.hypot(s.x[i] - s.x[j], s.z[i] - s.z[j])
          if (d < 0.95) { near++; break }
        }
        seen++
      }
    })
    expect(pairs).toBeGreaterThan(500)
    expect(most).toBeLessThanOrEqual(2)
    expect(near / seen).toBeLessThan(0.12)
  })

  /** Cuánto se solapan los dos ejércitos, en metros, y distancia media de cada pareja a la más próxima. */
  const melee = (tight: boolean) => {
    let overlap = 0, gap = 0, pairs = 0
    for (let seed = 1; seed <= 3; seed++) {
      const s = new Sim({ squads: [{ ...squad(0, 'espada', 300, 10), tight }, { ...squad(1, 'espada', 300, 10), tight }], friendlyFire: true, fleeRatio: 2, seed })
      while (s.time < 10) s.step() // trabadas las líneas, y antes de que empiece la desbandada
      const xs = [0, 1].map(t => [...s.x].filter((_, i) => s.team[i] === t && s.state[i] === St.Fight).sort((a, b) => a - b))
      overlap += (xs[0][Math.floor(xs[0].length * 0.9)] - xs[1][Math.floor(xs[1].length * 0.1)]) / 3
      const mid = [...s.mate].flatMap((m, i) => (m > i ? [[(s.x[i] + s.x[m]) / 2, (s.z[i] + s.z[m]) / 2]] : []))
      for (const p of mid) { gap += Math.min(...mid.filter(q => q !== p).map(q => Math.hypot(p[0] - q[0], p[1] - q[1]))); pairs++ }
    }
    return { overlap, gap: gap / pairs }
  }

  it('R61 en orden abierto las líneas se mezclan y las parejas luchan con hueco alrededor', () => {
    const m = melee(false)
    expect(m.overlap).toBeGreaterThan(5)
    expect(m.gap).toBeGreaterThan(2.5)
  })

  it('R62 en formación cerrada se mantiene la línea; las picas, por defecto', () => {
    const m = melee(true)
    expect(m.overlap).toBeLessThan(1)
    expect(m.gap).toBeLessThan(2)
    const s = new Sim({ squads: [squad(0, 'pica', 2), { ...squad(1, 'pica', 2), tight: false }, squad(0, 'espada', 2), { ...squad(1, 'arco', 2), tight: true }, { ...squad(0, 'espada', 2), tight: true, mount: 'horse' }], friendlyFire: true, fleeRatio: 2, seed: 1 })
    expect([...s.tight]).toEqual([1, 1, 0, 0, 0, 0, 0, 0, 0, 0])
  })

  it('R64 los que sobran alrededor de unos pocos acuden a una lucha cercana mayor', () => {
    /** 80 espadas rodean a 6 enemigos; a 35 m, 30 compañeros se baten con `rivals`. Nadie muere. */
    const helpers = (rivals: number, tight: boolean) => {
      const s = new Sim({ squads: [{ ...squad(0, 'espada', 80), id: 1, tight }, { ...squad(1, 'espada', 6), id: 2 }, { ...squad(0, 'espada', 30), id: 3 }, { ...squad(1, 'espada', rivals), id: 4 }], friendlyFire: true, fleeRatio: 99, seed: 4 })
      const put = (from: number, count: number, x: number, z: number, wide: number) => { for (let k = 0; k < count; k++) { s.x[from + k] = x + Math.floor(k / wide) * Math.sign(x) * 1.2; s.z[from + k] = z + (k % wide - wide / 2) * 1.2 } }
      put(0, 80, -2, -20, 10); put(80, 6, 1, -20, 6); put(86, 30, -2, 15, 15); put(116, rivals, 1, 15, 15)
      for (let t = 0; t < 25; t += DT) { s.step(); s.hp.fill(100); s.guard.fill(1) }
      const at = (z: number, r: number) => [...Array(80).keys()].filter(i => Math.hypot(s.x[i], s.z[i] - z) < r).length
      // A medio camino no cuenta: ahí se encuentran con los enemigos que vienen de la otra lucha.
      return { went: at(15, 12), stayed: at(-20, 16) }
    }
    const big = helpers(70, false)
    expect(big.went).toBeGreaterThan(25)
    expect(big.stayed).toBeGreaterThanOrEqual(10)
    expect(helpers(6, false).went, 'la otra lucha no es mayor').toBe(0)
    expect(helpers(70, true).went, 'formación cerrada').toBe(0)
  })

  it('R63 la infantería que espera su turno no es retaguardia', () => {
    const s = new Sim({ squads: [{ ...squad(0, 'arco', 20), id: 1 }, { ...squad(1, 'espada', 20), id: 2 }], friendlyFire: true, fleeRatio: 9, seed: 4 })
    const find = (s as unknown as { findClear(i: number, w: object): number }).findClear.bind(s)
    expect(find(0, WEAPONS[s.weapon[0]])).toBe(-1)
    s.weapon[25] = WEAPONS.findIndex(w => w.id === 'arco')
    s.step() // reparte a los soldados por zonas
    expect(find(0, WEAPONS[s.weapon[0]])).toBe(25)
  })

  it('R47 el escudo mejora mucho la defensa: en duelo, ante flechas de frente y no por la espalda', () => {
    const bare = duels('espada', 'espada'), guarded = duels('espada', 'espada', { shield: true })
    expect(guarded.rate).toBeGreaterThan(0.78)
    expect(guarded.time).toBeGreaterThan(bare.time * 1.1)
    const hits = (shield: boolean, back: boolean) => {
      const s = new Sim({ squads: [squad(0, 'arco', 1), { ...squad(1, 'espada', 1), shield }], friendlyFire: true, fleeRatio: 9, seed: 3 })
      const u = s as unknown as { blocks(i: number, c: number, x: number, z: number): boolean }, arco = WEAPONS.find(w => w.id === 'arco')!
      s.heading[1] = back ? Math.PI / 2 : -Math.PI / 2 // la flecha viaja hacia +x
      let n = 0
      for (let k = 0; k < 400; k++) if (!u.blocks(1, arco.block, 1, 0)) n++
      return n / 400
    }
    expect(hits(true, false)).toBeLessThan(0.55)
    expect(hits(true, true)).toBe(1)
    expect(hits(false, false)).toBe(1)
    const two = new Sim({ squads: [{ ...squad(0, 'arco', 5), shield: true }, squad(1, 'espada', 5)], friendlyFire: true, fleeRatio: 2, seed: 1 })
    expect(two.shield[0]).toBe(0) // el arco pide las dos manos
  })
})

describe('cansancio', () => {
  it('R76 batirse y correr cansan, y quieto se recupera el aliento', () => {
    const s = battle(['espada', 1], ['espada', 1])
    s.x[0] = -1; s.x[1] = 1; s.z.fill(0)
    for (let t = 0; t < 20; t += DT) { s.step(); s.hp.fill(100); s.guard.fill(1) }
    expect(s.mate[0]).toBe(1)
    expect(s.fatigue[0]).toBeGreaterThan(0.15); expect(s.fatigue[1]).toBeGreaterThan(0.15)
    const r = battle(['espada', 1], ['punos', 1], { fleeRatio: 9 })
    r.state[0] = St.Flee; r.x[0] = 40; r.x[1] = 55; r.z.fill(0)
    for (let t = 0; t < 12; t += DT) r.step()
    expect(r.fatigue[0]).toBeGreaterThan(0.1)
    const rest = battle(['espada', 1], ['punos', 1])
    rest.fatigue.fill(0.8)
    for (let t = 0; t < 15; t += DT) { rest.timer.fill(1); rest.step() }
    expect(rest.fatigue[0]).toBeLessThan(0.6)
    for (let t = 0; t < 40; t += DT) { rest.timer.fill(1); rest.step() }
    expect(rest.fatigue[0]).toBe(0)
  })

  it('R76 huir cansa aunque no se vaya deprisa', () => {
    const s = battle(['espada', 1], ['punos', 1], { fleeRatio: 9, escape: false })
    s.state[0] = St.Flee; s.x[0] = 0; s.x[1] = 12; s.z.fill(0)
    for (let t = 0; t < 14; t += DT) { s.fatigue[1] = 1; s.brave[0] = 1; s.vx[0] = Math.max(-2.5, Math.min(2.5, s.vx[0])); s.vz[0] = Math.max(-2.5, Math.min(2.5, s.vz[0])); s.step() }
    expect(s.state[0]).toBe(St.Flee); expect(s.fatigue[0]).toBeGreaterThan(0.2)
  })

  it('R76 el caballo al galope también se cansa', () => {
    const s = new Sim({ squads: [{ ...squad(0, 'espada', 1, 40), mount: 'horse' }, squad(1, 'punos', 1, 40)], friendlyFire: true, fleeRatio: 9, seed: 2 })
    s.z.fill(0)
    let most = 0
    for (let t = 0; t < 14; t += DT) { s.step(); most = Math.max(most, s.fatigue[0]) }
    expect(most).toBeGreaterThan(0.02)
  })

  it('R76 el agotado va más despacio y huye antes', () => {
    const far = (fatigue: number) => {
      const s = battle(['espada', 1], ['espada', 1], {}, 35)
      const x = s.x[0]
      for (let t = 0; t < 6; t += DT) { s.fatigue[0] = fatigue; s.timer[1] = 1; s.step() }
      return s.x[0] - x
    }
    expect(far(1)).toBeLessThan(far(0) * 0.85)
    const fled = (fatigue: number) => {
      let k = 0
      for (let seed = 1; seed <= 10; seed++) {
        const s = battle(['espada', 100], ['espada', 200], { seed, fleeRatio: 1 })
        for (let i = 0; i < 40; i++) s.state[i] = St.Dead
        s.brave.fill(1)
        for (let t = 0; t < 3; t += DT) { s.fatigue.fill(fatigue); s.timer.fill(1); s.step() }
        k += s.counts[0].flee
      }
      return k
    }
    expect(fled(1)).toBeGreaterThan(fled(0) * 1.5)
  }, 30000)

  it('R76 unas tropas de refresco vencen a otras iguales pero agotadas', () => {
    let won = 0
    for (let seed = 1; seed <= 8; seed++) {
      const s = battle(['espada', 80], ['espada', 80], { seed }, 10)
      for (let i = 80; i < 160; i++) s.fatigue[i] = 1
      if (run(s, 400).winner === 0) won++
    }
    expect(won).toBeGreaterThanOrEqual(7)
  }, 30000)

  it('R76 los que se baten se cansan, y los que esperan detrás siguen frescos', () => {
    const s = battle(['espada', 200], ['espada', 200], { fleeRatio: 9 }, 10)
    let front = 0, back = 0
    run(s, 40, () => {
      if (s.time < 25 || s.tick % 30) return
      for (let i = 0; i < s.n; i++) if (s.state[i] === St.Fight) { if (s.mate[i] >= 0) front = Math.max(front, s.fatigue[i]); else back += s.fatigue[i] < 0.1 ? 1 : 0 }
    })
    expect(front).toBeGreaterThan(0.25); expect(back).toBeGreaterThan(5)
  })
})

describe('flancos y retaguardia', () => {
  /** Media de lo que hacen muchos golpes iguales, según hacia dónde mire quien los recibe; el atacante golpea hacia +x. */
  const blow = (heading: number, shield = false) => {
    let harm = 0, dread = 0, blocked = 0
    const s = new Sim({ squads: [squad(0, 'espada', 1), { ...squad(1, 'espada', 1), shield }], friendlyFire: true, fleeRatio: 9, seed: 5 }), espada = WEAPONS.find(w => w.id === 'espada')!
    const u = s as unknown as { hurt(i: number, d: number): void; foil(i: number, t: number, x: number, z: number): void; blocks(i: number, c: number, x: number, z: number): boolean }
    u.hurt = (_i, d) => { harm += d }
    s.heading[1] = heading
    for (let k = 0; k < 3000; k++) { s.dread[1] = 0; u.foil(0, 1, 1, 0); dread += s.dread[1]; if (u.blocks(1, espada.block, 1, 0)) blocked++ }
    return { harm: harm / 3000, dread: dread / 3000, blocked: blocked / 3000 }
  }
  it('R77 por el flanco hiere y asusta más que de frente, y por la espalda todavía más', () => {
    const front = blow(-Math.PI / 2), flank = blow(0), other = blow(Math.PI), back = blow(Math.PI / 2)
    for (const f of [flank, other]) {
      expect(f.harm).toBeGreaterThan(front.harm * 1.3); expect(back.harm).toBeGreaterThan(f.harm * 1.1)
      expect(f.dread).toBeGreaterThan(front.dread + 0.1); expect(back.dread).toBeGreaterThan(f.dread + 0.1)
    }
  })
  it('R47 R77 el escudo solo protege de frente, también en la refriega', () => {
    const bare = blow(0), flank = blow(0, true), front = blow(-Math.PI / 2, true)
    expect(flank.harm).toBeCloseTo(bare.harm, 0)
    expect(front.harm).toBeLessThan(blow(-Math.PI / 2).harm * 0.6)
    expect(front.blocked).toBeGreaterThan(0.4); expect(flank.blocked).toBe(0); expect(blow(Math.PI / 2, true).blocked).toBe(0)
  })
  it('R77 un golpe suelto y el arrollón de un caballo también cuentan por dónde llegan', () => {
    const s = battle(['espada', 1], ['punos', 1]), got: number[] = []
    const u = s as unknown as { hurt(i: number, d: number): void; strike(i: number, t: number, w: unknown, x: number, z: number): void }
    u.hurt = (_i, d) => { got.push(d) }
    const mean = (h: number) => { got.length = 0; s.heading[1] = h; for (let k = 0; k < 2000; k++) u.strike(0, 1, WEAPONS[s.weapon[0]], 1, 0); return got.reduce((a, b) => a + b, 0) / 2000 }
    const front = mean(-Math.PI / 2), flank = mean(0), back = mean(Math.PI / 2)
    expect(flank).toBeGreaterThan(front * 1.3); expect(back).toBeGreaterThan(flank * 1.1)
    const crush = (h: number) => {
      const s = new Sim({ squads: [{ ...squad(0, 'espada', 1), mount: 'horse' }, squad(1, 'punos', 1)], friendlyFire: true, fleeRatio: 9, seed: 5 }), b = s.beasts[0]
      const v = s as unknown as { hurt(i: number, d: number): void; trample(b: unknown, v: number): void }
      let harm = 0
      v.hurt = (_i, d) => { harm = d }
      s.x[0] = b.x = 0; s.z[0] = b.z = 0; s.x[1] = 1.2; s.z[1] = 0; s.step()
      b.x = 0; b.z = 0; b.heading = Math.PI / 2; s.x[1] = 1.2; s.z[1] = 0; s.heading[1] = h; s.timer[1] = 0
      v.trample(b, 8)
      return harm
    }
    expect(crush(-Math.PI / 2)).toBeGreaterThan(0)
    expect(crush(0)).toBeGreaterThan(crush(-Math.PI / 2) * 1.1); expect(crush(Math.PI / 2)).toBeGreaterThan(crush(0) * 1.1)
  })
  it('R77 el susto hace huir antes, y se pasa', () => {
    const fled = (dread: number) => {
      let k = 0
      for (let seed = 1; seed <= 10; seed++) {
        const s = battle(['espada', 100], ['espada', 200], { seed, fleeRatio: 1 })
        for (let i = 0; i < 40; i++) s.state[i] = St.Dead
        s.brave.fill(1)
        for (let t = 0; t < 3; t += DT) { s.dread.fill(dread); s.timer.fill(1); s.step() }
        k += s.counts[0].flee
      }
      return k
    }
    expect(fled(1)).toBeGreaterThan(fled(0) * 1.5)
    const s = battle(['espada', 1], ['espada', 1])
    s.dread[0] = 1
    for (let t = 0; t < 20; t += DT) { s.timer.fill(1); s.step() }
    expect(s.dread[0]).toBe(0)
  })
  it('R77 quien acosa a uno que ya se bate lo rodea hasta darle por el flanco o por la espalda', () => {
    let round = 0
    for (let seed = 1; seed <= 20; seed++) {
      const s = battle(['espada', 2], ['espada', 1], { seed, fleeRatio: 9 })
      s.x.set([-0.8, -1.2, 0.8]); s.z.set([0, 0.9, 0])
      for (let t = 0; t < 12; t += DT) {
        s.step(); s.hp.fill(100); s.guard.fill(1)
        const i = s.mate[2] === 0 ? 1 : 0, dx = s.x[2] - s.x[i], dz = s.z[2] - s.z[i], d = Math.hypot(dx, dz)
        if (s.mate[2] >= 0 && d < 2.2 && (Math.sin(s.heading[2]) * dx + Math.cos(s.heading[2]) * dz) / d > 0.3) { round++; break }
      }
    }
    expect(round).toBeGreaterThan(15)
  })
})

describe('moral por contagio', () => {
  /** Dos filas de 41 cara a cara, de 80 m; nadie da golpes y solo cuenta el ánimo. `foes` por cada soldado del bando 0. */
  const line = (seed = 1, foes = 1, fleeRatio = 2) => {
    const s = battle(['espada', 41], ['espada', 41 * foes], { seed, fleeRatio })
    for (let i = 0; i < s.n; i++) { const a = i < 41; s.x[i] = a ? -2.5 : 2.5 + Math.floor((i - 41) / 41); s.z[i] = ((a ? i : (i - 41) % 41) - 20) * 2 }
    s.brave.fill(1)
    return s
  }
  /** Pasa el tiempo sin que nadie se mueva del sitio. */
  const hold = (s: Sim, seconds: number) => {
    const u = s as unknown as { spread(dt: number): void }
    for (let t = 0; t < seconds; t += 1 / 3) { u.spread(1 / 3) }
  }
  it('R79 el pánico empieza junto a los que huyen y no alcanza a los que están lejos', () => {
    const s = line()
    for (let i = 0; i < 5; i++) s.state[i] = St.Flee
    hold(s, 1)
    const far = Array.from({ length: 25 }, (_, k) => s.dread[k + 16])
    expect(s.dread[5]).toBeGreaterThan(0.2)
    expect(Math.max(...far)).toBe(0)
  })
  it('R79 la línea se rompe por un punto y se va abriendo desde él', () => {
    let gap = 0, wide = 0, far = 0
    for (let seed = 1; seed <= 20; seed++) {
      const s = line(seed, 2)
      for (let i = 0; i < 5; i++) s.state[i] = St.Flee
      hold(s, 4)
      const early = [...s.state.slice(5, 41)].filter(v => v === St.Flee).length
      far += [...s.state.slice(25, 41)].filter(v => v === St.Flee).length
      hold(s, 14)
      gap += early; wide += [...s.state.slice(5, 41)].filter(v => v === St.Flee).length
    }
    expect(far).toBe(0) // al principio, los del otro extremo ni se enteran
    expect(gap).toBeGreaterThan(10); expect(wide).toBeGreaterThan(gap * 1.5)
  })
  it('R79 donde se lucha en ventaja no cunde el pánico', () => {
    const fled = (foes: number) => { let k = 0; for (let seed = 1; seed <= 10; seed++) { const s = line(seed, foes); if (foes < 2) for (let i = 41; i < 82; i++) if (i % 5) s.state[i] = St.Dead; for (let i = 0; i < 5; i++) s.state[i] = St.Flee; hold(s, 10); k += [...s.state.slice(5, 41)].filter(v => v === St.Flee).length } return k }
    expect(fled(1)).toBe(0); expect(fled(2)).toBeGreaterThan(10)
  })
  it('R79 quien ve huir al enemigo se crece, y lucha mejor', () => {
    const s = line(), before = s.prowess(5, 46)
    for (let i = 41; i < 61; i++) s.state[i] = St.Flee
    for (let i = 41; i < 61; i++) s.brave[i] = 1
    s.timer.fill(0)
    hold(s, 2)
    expect(s.dread[5]).toBeLessThan(-0.2); expect(s.dread[38]).toBe(0)
    expect(s.prowess(5, 46)).toBeGreaterThan(before)
  })
  it('R79 quien huye y se encuentra arropado por los suyos vuelve a la lucha; solo, no', () => {
    const back = (friends: boolean) => {
      const s = battle(['espada', 20], ['espada', 20], { seed: 3 })
      s.x.fill(friends ? -30 : -50, 0, 20); s.x.fill(50, 20)
      for (let i = 0; i < 20; i++) s.z[i] = i * 0.5
      s.x[0] = -30; s.state[0] = St.Flee; s.timer[0] = 5
      hold(s, 15)
      return s.state[0]
    }
    expect(back(true)).toBe(St.Fight); expect(back(false)).toBe(St.Flee)
  })
  it('R79 en una batalla de verdad los que huyen lo hacen cerca unos de otros, y el pánico no la acaba en segundos', () => {
    let time = 0, most = 0, late = 0, flights = 0, joined = 0, typical = 0
    for (let seed = 1; seed <= 6; seed++) {
      const s = battle(['espada', 200], ['espada', 200], { seed }, 8), was = new Uint8Array(s.n)
      let peak = 0, start = 0
      /** ¿Tiene cerca a un compañero que ya huía? */
      const beside = (i: number) => { for (let j = 0; j < s.n; j++) if (j !== i && was[j] === St.Flee && s.team[j] === s.team[i] && Math.hypot(s.x[j] - s.x[i], s.z[j] - s.z[i]) < 6) return 1; return 0 }
      run(s, 400, () => {
        peak = Math.max(peak, s.counts[0].flee, s.counts[1].flee)
        if (!start && s.mate.some(m => m >= 0)) start = s.time
        for (let i = 0; i < s.n; i++) if (s.state[i] === St.Flee && was[i] === St.Fight) {
          flights++; joined += beside(i)
          // Se compara con un compañero cualquiera que sigue luchando en ese momento.
          for (let k = 1; k < s.n; k++) { const j = (i + k * 37) % s.n; if (s.team[j] === s.team[i] && s.state[j] === St.Fight) { typical += beside(j); break } }
        }
        was.set(s.state)
      })
      time += s.time - start; if (peak > 25) most++
      if (s.time - start > 25) late++
    }
    expect(flights).toBeGreaterThan(200); expect(joined).toBeGreaterThan(typical * 1.4)
    expect(most).toBeGreaterThanOrEqual(5) // se ve una desbandada
    expect(late).toBe(6); expect(time / 6).toBeGreaterThan(30)
  }, 30000)
})

describe('armaduras', () => {
  type Inner = { hurt(i: number, damage: number, lethal: number, dx: number, dz: number, part?: 'beast' | 'rider', pierce?: number): void }
  const KINDS = ['none', 'light', 'heavy'] as const
  /** Uno de cada bando, y el segundo con esa armadura. */
  const pair = (armor: typeof KINDS[number], weapon = 'espada', extra: Partial<Squad> = {}, seed = 1) => new Sim({ squads: [squad(0, weapon, 1), { ...squad(1, 'espada', 1), armor, ...extra }], friendlyFire: true, fleeRatio: 9, seed })
  /** Vida que quita de media un golpe de 40. */
  const harm = (armor: typeof KINDS[number], pierce: number) => {
    const s = pair(armor), u = s as unknown as Inner
    let sum = 0
    for (let k = 0; k < 400; k++) { s.hp[1] = 1000; u.hurt(1, 40, 0, 1, 0, undefined, pierce); sum += 1000 - s.hp[1] }
    return sum / 400
  }
  it('R91 protege más la pesada que la ligera, y menos cuanto más la atraviesa el arma', () => {
    const [bare, light, heavy] = KINDS.map(a => harm(a, 0))
    expect(light).toBeLessThan(bare * 0.88); expect(heavy).toBeLessThan(light * 0.85)
    expect(harm('heavy', 0.9)).toBeGreaterThan(bare * 0.9)
    const pierce = (id: string) => WEAPONS.find(w => w.id === id)!.pierce
    for (const id of ['espada', 'arco', 'pica']) for (const gun of ['rifle', 'metralleta', 'canon-bala']) expect(pierce(id), `${id} y ${gun}`).toBeLessThan(pierce(gun))
  })
  it('R91 cuenta con cada clase de arma: en duelo, a flechazos, a tiros, con bombas y con balas de cañón', () => {
    for (const weapon of ['espada', 'arco', 'metralleta', 'granada', 'canon-bala']) {
      const got = new Set<number>(), s = pair('heavy', weapon, { count: weapon === 'espada' ? 1 : 40 }), u = s as unknown as Inner, hurt = u.hurt.bind(s)
      u.hurt = (...a) => { if (s.team[a[0]] === 1 && a[1] && a[6] !== undefined) got.add(a[6]); hurt(...a) }
      if (weapon === 'espada') { s.x[0] = -1; s.z[0] = 0; s.x[1] = 0.5; s.z[1] = 0 } else for (let i = 1; i < s.n; i++) { s.x[i] = 8 + (i % 5); s.z[i] = i - 20 }
      s.x[0] = weapon === 'espada' ? -1 : -10; s.z[0] = 0
      run(s, 25, () => { if (s.state[0] !== St.Fight) { s.state[0] = St.Fight; s.mate[0] = -1 } s.hp[0] = 100; if (weapon === 'espada') s.guard[0] = 1 })
      expect([...got], weapon).toContain(WEAPONS.find(w => w.id === weapon)!.pierce)
    }
  })
  it('R91 no protege de las caídas ni del fuego, ni al caballo', () => {
    const s = pair('heavy', 'espada', { mount: 'horse' }), b = s.beasts[0], u = s as unknown as Inner
    const before = b.hp; u.hurt(1, 40, 0, 1, 0, 'beast', 0)
    expect(before - b.hp).toBeGreaterThanOrEqual(20)
    const t = pair('heavy'); t.hp[1] = 1000; (t as unknown as Inner).hurt(1, 40, 0, 0, 0)
    expect(1000 - t.hp[1]).toBeGreaterThanOrEqual(20)
  })
  it('R92 pesa: se anda más despacio y se cansa uno antes, más con la pesada', () => {
    const [bare, light, heavy] = KINDS.map(a => {
      const s = pair(a), from = s.x[1]
      s.x[0] = -50
      for (let t = 0; t < 5; t += DT) { s.fatigue[1] = 0; s.step() }
      const gone = from - s.x[1]
      s.mate[0] = 1; s.mate[1] = 0; s.fatigue[1] = 0
      for (let k = 0; k < 60; k++) (s as unknown as { tire(i: number): void }).tire(1)
      return { gone, tired: s.fatigue[1] }
    })
    expect(light.gone).toBeLessThan(bare.gone * 0.98); expect(heavy.gone).toBeLessThan(light.gone * 0.93)
    expect(light.tired).toBeGreaterThan(bare.tired * 1.1); expect(heavy.tired).toBeGreaterThan(light.tired * 1.2)
  })
  it('R91 R92 la pesada gana a igual número, pero no compensa la mitad más de enemigos; y los artilleros no la llevan', () => {
    const wins = (foes: number) => { let k = 0; for (let seed = 1; seed <= 10; seed++) if (run(new Sim({ squads: [{ ...squad(0, 'espada', 80, 8), armor: 'heavy' }, squad(1, 'espada', foes, 8)], friendlyFire: true, fleeRatio: 2, seed }), 300).winner === 0) k++; return k }
    expect(wins(80)).toBeGreaterThan(6); expect(wins(120)).toBeLessThan(5)
    expect(new Sim({ squads: [{ ...squad(0, 'canon', 3), armor: 'heavy' }, squad(1, 'espada', 3)], friendlyFire: true, fleeRatio: 2 }).armor.some(Boolean)).toBe(false)
  }, 30000)
})

describe('fuego de supresión', () => {
  type Inner = { shoot(i: number, t: number, w: object, d: number): void; explode(x: number, y: number, z: number, w: object, team: number): void; daunt(i: number, a: number): void }
  const arm = (id: string) => WEAPONS.find(w => w.id === id)!
  /** Un tirador en el centro y enemigos a 30 m, separados `z` metros de su línea de tiro. */
  const range = (weapon: string, z: number[], extra: Partial<Squad> = {}) => {
    const s = new Sim({ squads: [squad(0, weapon, 1), { ...squad(1, 'espada', z.length), ...extra }], friendlyFire: true, fleeRatio: 9, seed: 5 })
    s.x[0] = 0; s.z[0] = 0
    z.forEach((v, k) => { s.x[k + 1] = 30; s.z[k + 1] = v })
    s.y.fill(0)
    ;(s as unknown as { buildGrid(): void }).buildGrid()
    return s
  }
  it('R89 las balas que pasan cerca agachan aunque no den; las que pasan lejos, no, y a los suyos tampoco', () => {
    const aim = { ...arm('metralleta'), spread: 0 }
    const s = range('metralleta', [1.2, 0]); s.x[2] = 45; (s as unknown as { buildGrid(): void }).buildGrid()
    ;(s as unknown as Inner).shoot(0, 2, aim, 45) // dispara al de detrás, y pasa rozando al primero
    expect(s.pinned[1]).toBeCloseTo(aim.daunt); expect(s.hp[1]).toBe(100)
    const far = range('metralleta', [3, 0]), v = far as unknown as Inner
    far.x[2] = 45; (far as unknown as { buildGrid(): void }).buildGrid()
    v.shoot(0, 2, aim, 45)
    expect(far.pinned[1]).toBe(0)
    const own = range('metralleta', [1.2, 0]); own.team[1] = 0; own.x[2] = 45
    ;(own as unknown as { buildGrid(): void }).buildGrid(); (own as unknown as Inner).shoot(0, 2, aim, 45)
    expect(own.pinned[1]).toBe(0)
  })
  it('R89 una explosión agacha más allá de lo que hiere, y una bala de cañón, a los que pasa rozando', () => {
    const s = range('canon', [0, 11, 40]), u = s as unknown as Inner
    u.explode(30, 0, 0, arm('canon'), 0)
    expect(s.pinned[2]).toBeGreaterThan(0.5); expect(s.hp[2]).toBe(100); expect(s.pinned[3]).toBe(0)
    const b = range('canon-bala', [1.8, 9])
    b.shots = 1; b.sx[0] = 10; b.sy[0] = 1; b.svx[0] = 45; b.svy[0] = 1; b.sweapon[0] = WEAPONS.indexOf(arm('canon-bala')); b.sage[0] = 1
    let most = 0
    for (let k = 0; k < 30; k++) { b.x[1] = 30; b.z[1] = 1.8; b.x[2] = 30; b.z[2] = 9; b.cool.fill(9); b.step(); most = Math.max(most, b.pinned[1]); expect(b.pinned[2]).toBe(0) }
    expect(most).toBeGreaterThan(0.2); expect(b.hp[1]).toBe(100)
  })
  it('R89 agachados avanzan mucho menos, y se rehacen en unos segundos', () => {
    const walk = (pinned: number) => {
      const s = battle(['espada', 1], ['espada', 1]), from = s.x[0]
      for (let t = 0; t < 3; t += DT) { if (pinned) s.pinned[0] = pinned; s.step() }
      return s.x[0] - from
    }
    expect(walk(1)).toBeLessThan(walk(0) * 0.5); expect(walk(1)).toBeGreaterThan(0)
    const s = battle(['espada', 1], ['espada', 1]); s.pinned[0] = 1
    run(s, 1); expect(s.crouch(0)).toBeGreaterThan(0.5); run(s, 3.5); expect(s.crouch(0)).toBe(0)
  })
  it('R89 metralletas y cañones agachan a una turba que avanza; flechas y espadas, no', () => {
    const low = (weapon: string, count: number) => {
      const s = battle([weapon, count], ['garrote', 200], { seed: 2 }, 22)
      let most = 0
      run(s, 14, () => { let k = 0; for (let i = count; i < s.n; i++) if (s.crouch(i) > 0.3) k++; most = Math.max(most, k) })
      return most
    }
    expect(low('metralleta', 25)).toBeGreaterThan(15); expect(low('canon', 4)).toBeGreaterThan(15)
    expect(low('arco', 60)).toBe(0); expect(low('espada', 60)).toBe(0)
  })
  it('R90 agachado se ofrece menos blanco', () => {
    const hits = (pinned: number) => {
      const s = range('metralleta', [0]), u = s as unknown as Inner
      let n = 0
      for (let k = 0; k < 600; k++) { s.hp[1] = 100; s.state[1] = St.Fight; s.timer[1] = 0; s.pinned[1] = pinned; u.shoot(0, 1, arm('metralleta'), 30); if (s.hp[1] < 100 || s.state[1] !== St.Fight) n++ }
      return n
    }
    expect(hits(1)).toBeLessThan(hits(0) * 0.85); expect(hits(1)).toBeGreaterThan(30)
  })
  it('R90 ni los jinetes ni quienes se baten ni quienes huyen se agachan', () => {
    const rider = range('metralleta', [0], { mount: 'horse' }); (rider as unknown as Inner).daunt(1, 1)
    expect(rider.pinned[1]).toBe(0)
    const s = battle(['espada', 2], ['espada', 2]); s.pinned.fill(1)
    expect(s.crouch(0)).toBe(1)
    s.mate[0] = 2; s.mate[2] = 0; expect(s.crouch(0)).toBe(0)
    s.state[1] = St.Flee; expect(s.crouch(1)).toBe(0)
  })
})

describe('oficiales y estandartes', () => {
  type Inner = { spread(dt: number): void; command(): void; morale(): void }
  const led = (count = 40, lead = true, seed = 1, weapon = 'espada') => new Sim({ squads: [{ ...squad(0, weapon, count), lead }, squad(1, 'espada', 120)], friendlyFire: true, fleeRatio: 2, seed })
  const chief = (s: Sim, r: number) => s.rank.indexOf(r)
  it('R85 cada tropa que los lleva tiene un oficial y un estandarte por cada 150, en el centro de la formación', () => {
    const count = (s: Sim, r: number) => [...s.rank].filter(v => v === r).length
    for (const [n, pairs] of [[5, 0], [6, 1], [40, 1], [300, 2], [900, 6]]) { const s = led(n); expect([count(s, 1), count(s, 2)], `${n}`).toEqual([pairs, pairs]) }
    expect(led(40, false).rank.some(Boolean)).toBe(false)
    expect(new Sim({ squads: [{ ...squad(0, 'canon', 8), lead: true }, squad(1, 'espada', 5)], friendlyFire: true, fleeRatio: 2 }).rank.some(Boolean)).toBe(false)
    const s = led(40), o = chief(s, 1), mid = (a: Float32Array) => a.slice(0, 40).reduce((p, v) => p + v, 0) / 40
    expect(Math.hypot(s.x[o] - mid(s.x), s.z[o] - mid(s.z))).toBeLessThan(6)
  })
  it('R85 a la vista del oficial y del estandarte se asustan menos; lejos o de otra tropa, no', () => {
    const s = led(40), u = s as unknown as Inner & { scare(i: number, a: number): void }
    s.x.fill(0, 0, 40); for (let i = 0; i < 40; i++) s.z[i] = 0
    s.x[0] = 50
    u.command()
    expect(s.led[0]).toBe(0); expect(s.led[1]).toBe(1); expect(s.led[60]).toBe(0)
    u.scare(0, 0.4); u.scare(1, 0.4)
    expect(s.dread[1]).toBeLessThan(s.dread[0] * 0.6)
    s.state[chief(s, 2)] = St.Dead; u.command()
    const officer = s.led[1] // solo queda el oficial
    s.state[chief(s, 2)] = St.Fight; s.state[chief(s, 1)] = St.Dead; u.command()
    expect(s.led[1]).toBeGreaterThan(0.1); expect(officer).toBeGreaterThan(s.led[1] * 1.8) // o solo el estandarte, que anima bastante menos
  })
  it('R85 con ellos aguantan más antes de huir, en inferioridad y ante el pánico', () => {
    const fled = (lead: boolean, how: 'morale' | 'spread') => {
      let k = 0
      for (let seed = 1; seed <= 30; seed++) {
        const s = led(40, lead, seed), u = s as unknown as Inner
        for (let i = 0; i < 40; i++) { s.x[i] = (i % 8) * 0.5; s.z[i] = Math.floor(i / 8) }
        for (let i = 40; i < 160; i++) { s.x[i] = 5 + (i % 4); s.z[i] = (i % 5) }
        u.command()
        s.counts[0].start = 100; s.counts[0].fight = 40; s.counts[1].start = 120; s.counts[1].fight = 120
        for (let t = 0; t < 3; t += how === 'morale' ? DT : 1 / 3) { s.dread.fill(0.7); u[how](1 / 3) }
        for (let i = 0; i < 40; i++) if (!s.rank[i] && s.state[i] === St.Flee) k++
      }
      return k
    }
    for (const how of ['morale', 'spread'] as const) { const bare = fled(false, how); expect(bare, how).toBeGreaterThan(100); expect(fled(true, how), how).toBeLessThan(bare * 0.8) }
  })
  it('R85 quien huye se rehace antes junto a los suyos si hay un oficial', () => {
    const back = (lead: boolean) => {
      let k = 0
      for (let seed = 1; seed <= 20; seed++) {
        const s = led(12, lead, seed), u = s as unknown as Inner
        s.x.fill(-30, 0, 12); s.z.fill(0, 0, 12); s.x.fill(50, 12)
        s.x[12] = s.x[13] = s.x[14] = s.x[15] = s.x[16] = -30; s.z.fill(0, 12, 17) // cinco enemigos cerca: sin mando son demasiados
        const i = [...s.rank].findIndex((r, j) => j < 12 && !r)
        s.state[i] = St.Flee; s.timer[i] = 5
        for (let t = 0; t < 12; t += 1 / 3) u.spread(1 / 3)
        if (s.state[i] === St.Fight) k++
      }
      return k
    }
    expect(back(false)).toBe(0); expect(back(true)).toBeGreaterThan(10)
  })
  it('R86 si caen o huyen, los de su tropa que los veían vacilan, una sola vez', () => {
    for (const end of [St.Dead, St.Wounded, St.Flee]) for (const r of [1, 2]) {
      const s = led(40), u = s as unknown as Inner
      s.x.fill(0, 0, 40); s.z.fill(0, 0, 40); s.x[0] = 50
      const before = s.prowess(1, 60)
      s.state[chief(s, r)] = end
      u.command()
      expect(s.dread[1]).toBeGreaterThan(r === 1 ? 0.5 : 0.2); expect(s.dread[1]).toBeLessThan(r === 1 ? 0.8 : 0.4); expect(s.dread[0]).toBe(0); expect(s.dread[60]).toBe(0)
      expect(s.prowess(1, 60)).toBeLessThan(before)
      s.dread.fill(0); u.command()
      expect(s.dread[1]).toBe(0)
    }
  })
  it('R85 R86 en una batalla igualada, la tropa con mando gana casi siempre; si lo pierde nada más empezar, ya no', () => {
    const wins = (lost: boolean) => {
      let k = 0
      for (let seed = 1; seed <= 16; seed++) {
        const t = (seed % 2) as 0 | 1, s = new Sim({ squads: [{ ...squad(0, 'espada', 100, 8), lead: t === 0 }, { ...squad(1, 'espada', 100, 8), lead: t === 1 }], friendlyFire: true, fleeRatio: 2, seed })
        if (lost) for (let i = 0; i < s.n; i++) if (s.rank[i]) s.state[i] = St.Dead
        if (run(s, 300).winner === t) k++
      }
      return k
    }
    const kept = wins(false), lost = wins(true)
    expect(kept).toBeGreaterThan(8); expect(lost).toBeLessThan(kept)
  }, 30000)
  it('R87 con mando, los arqueros sin blanco limpio no se lanzan al cuerpo a cuerpo; sin él, algunos sí', () => {
    const knives = (lead: boolean, lost = 0) => {
      const s = new Sim({ squads: [{ ...squad(0, 'arco', 20), id: 1, lead }, { ...squad(0, 'espada', 6), id: 2 }, { ...squad(1, 'espada', 6), id: 3 }], friendlyFire: true, fleeRatio: 9, seed: 4 })
      for (let i = 0; i < 20; i++) { s.x[i] = -30; s.z[i] = i - 10; s.cool[i] = 1; if (lost && s.rank[i] === lost) s.state[i] = St.Dead }
      for (let k = 0; k < 6; k++) { s.x[20 + k] = -0.8; s.x[26 + k] = 0.8; s.z[20 + k] = s.z[26 + k] = k * 3 - 7.5 }
      let moved = 0
      for (let t = 0; t < 40; t += DT) {
        s.step()
        for (let i = 20; i < 32; i++) { s.hp[i] = 100; s.guard[i] = 1 }
        for (let i = 0; i < 20; i++) moved = Math.max(moved, s.x[i] + 30)
      }
      return { drawn: [...s.weapon.slice(0, 20)].filter(w => w !== WEAPONS.findIndex(a => a.id === 'arco')).length, moved }
    }
    expect(knives(false).drawn).toBeGreaterThan(3)
    const kept = knives(true)
    expect(kept.drawn).toBe(0); expect(kept.moved).toBeLessThan(4) // y siguen en su sitio
    expect(knives(true, 2).drawn).toBe(0); expect(knives(true, 1).drawn).toBeGreaterThan(3) // quien los retiene es el oficial, no el estandarte
  })
  it('R87 si asoma una retaguardia expuesta, el oficial los lleva a todos juntos a por ella', () => {
    const together = (lead: boolean) => {
      const s = new Sim({ squads: [{ ...squad(0, 'arco', 20), id: 1, lead }, { ...squad(0, 'espada', 6), id: 2 }, { ...squad(1, 'espada', 6), id: 3 }, { ...squad(1, 'catapulta', 3), id: 4 }], friendlyFire: true, fleeRatio: 9, seed: 4 })
      // Cada arquero dispararía en un momento distinto: sin mando, cada cual se da cuenta por su cuenta.
      for (let i = 0; i < 20; i++) { s.x[i] = -30; s.z[i] = i - 10; s.brave[i] = 1; s.cool[i] = 1 + i * 0.6 }
      for (let k = 0; k < 6; k++) { s.x[20 + k] = -0.8; s.x[26 + k] = 0.8; s.z[20 + k] = s.z[26 + k] = k * 3 - 7.5 }
      for (let k = 0; k < 3; k++) { s.x[32 + k] = 50; s.z[32 + k] = k * 4 - 4 }
      for (let t = 0; t < 60; t += DT) {
        s.step()
        for (let i = 32; i < 35; i++) s.cool[i] = 9
        for (let i = 20; i < 32; i++) { s.hp[i] = 100; s.guard[i] = 1 }
        const going = [...s.quarry.slice(0, 20)].filter(q => q >= 32).length
        if (going) return going
      }
      return 0
    }
    expect(together(false)).toBeLessThan(6); expect(together(true)).toBeGreaterThan(14)
  })
})

describe('formación, oficial a caballo y persecución', () => {
  type Inner = { spread(dt: number): void; command(): void; hunt(): void; muster(): void }
  const troop = (id: number, team: 0 | 1, weapon: string, count: number, x: number, more: Partial<Squad> = {}): Squad => ({ id, team, weapon, count, rect: { x0: x, z0: -count / 12, x1: x + 6, z1: count / 12 }, ...more })

  it('R113 sin oficial a la vista, en formación cerrada van dejando su sitio, aunque ondee el estandarte; con él, no', () => {
    const strays = (lost: number) => {
      const s = new Sim({ squads: [troop(0, 0, 'pica', 90, -10, { lead: true }), troop(1, 1, 'espada', 5, 50)], friendlyFire: true, fleeRatio: 99, seed: 3 }), u = s as unknown as Inner
      for (let i = 0; i < 90; i++) if (s.rank[i] === lost) s.state[i] = St.Dead
      const loose = () => [...s.tight.slice(0, 90)].filter(v => !v).length
      u.command(); s.dread.fill(0) // pasado el susto de perderlo
      for (let t = 0; t < 30; t += 1 / 3) u.spread(1 / 3)
      const calm = loose()
      for (let t = 0; t < 10; t += 1 / 3) { s.dread.fill(0.5); u.spread(1 / 3) }
      return { calm, scared: loose(), s, u, loose }
    }
    expect(strays(0).scared).toBe(0); expect(strays(2).scared).toBe(0)
    const bare = strays(1)
    expect(bare.calm).toBeLessThan(5) // en calma nadie se mueve de su sitio
    expect(bare.scared).toBeGreaterThan(30); expect(bare.scared).toBeLessThan(90)
    bare.s.state[bare.s.rank.indexOf(1)] = St.Fight; bare.u.spread(1 / 3) // llega otro oficial
    expect(bare.loose()).toBe(0)
  })
  it('R113 en marcha, las filas se abren antes de chocar si no hay oficial', () => {
    const ragged = (lost: number) => {
      const s = new Sim({ squads: [troop(0, 0, 'espada', 60, -20, { lead: true }), troop(1, 1, 'espada', 60, 24)], friendlyFire: true, fleeRatio: 9, seed: 2, tactics: [false, false] })
      const x0 = s.x.slice(0, 60)
      for (let i = 0; i < 60; i++) if (s.rank[i] === lost) s.state[i] = St.Dead
      while (s.time < 20) { s.x.fill(24, 60); s.vx.fill(0, 60); s.step(); if (Math.max(...s.x.slice(0, 60)) > 6) break }
      const go = [...x0].map((x, i) => s.x[i] - x).filter((_, i) => s.state[i] === St.Fight)
      return Math.max(...go) - Math.min(...go)
    }
    const led = ragged(2), bare = ragged(1)
    expect(led).toBeGreaterThanOrEqual(0); expect(bare).toBeGreaterThan(led + 0.5)
  })
  it('R113 R95 la tropa que pierde al oficial deja el muro aunque conserve el estandarte; si pierde el estandarte, lo mantiene', () => {
    const wall = (lost: number) => {
      const s = new Sim({ squads: [troop(0, 0, 'espada', 80, -30, { lead: true, shield: true }), troop(1, 1, 'arco', 80, 25)], friendlyFire: true, fleeRatio: 9, seed: 2 })
      while (s.time < 20 && !s.tactics.post.some(Boolean)) s.step()
      expect(s.tactics.post.some(Boolean)).toBe(true)
      for (let i = 0; i < 80; i++) if (s.rank[i] === lost) s.state[i] = St.Dead
      for (let t = 0; t < 2; t += DT) s.step()
      return s.tactics.post.some(Boolean)
    }
    expect(wall(2)).toBe(true); expect(wall(1)).toBe(false)
  })

  it('R114 en las tropas grandes de línea el oficial va a caballo; en las pequeñas, las de tiradores y las turbas, a pie', () => {
    const riders = (weapon: string, count: number, more: Partial<Squad> = { lead: true }) => { const s = new Sim({ squads: [troop(0, 0, weapon, count, -10, more), troop(1, 1, 'espada', 5, 30)], friendlyFire: true, fleeRatio: 9 }); return [...s.guide.keys()].filter(i => s.guide[i]).map(i => [s.rank[i], !!s.mount[i], !!s.mount[i]?.pale]) }
    for (const w of ['espada', 'pica', 'rifle']) { expect(riders(w, 100), w).toEqual([[1, true, true]]); expect(riders(w, 99), w).toEqual([]); expect(riders(w, 100, {}), w).toEqual([]) }
    expect(riders('espada', 600)).toHaveLength(1) // uno por tropa, aunque haya más oficiales
    for (const w of ['arco', 'garrote', 'metralleta']) expect(riders(w, 200), w).toEqual([])
    expect(riders('espada', 100, { lead: true, mount: 'horse' })).toEqual([])
  })
  it('R114 el oficial a caballo no se adelanta: va con los suyos, por detrás de la primera línea, y se lo ve de más lejos', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const s = new Sim({ squads: [troop(0, 0, 'espada', 140, -45, { lead: true }), troop(1, 1, 'espada', 140, 39)], friendlyFire: true, fleeRatio: 2, seed }), o = s.guide.indexOf(1), u = s as unknown as Inner
      let far = 0, ahead = -99
      while (s.time < 25 && s.mount[o] && s.state[o] === St.Fight) {
        s.step()
        if (s.tick % 30) continue
        const men = [...Array(140).keys()].filter(i => i !== o && s.state[i] === St.Fight), mx = men.reduce((a, i) => a + s.x[i], 0) / men.length, mz = men.reduce((a, i) => a + s.z[i], 0) / men.length
        far = Math.max(far, Math.hypot(s.x[o] - mx, s.z[o] - mz)); ahead = Math.max(ahead, s.x[o] - Math.max(...men.map(i => s.x[i])))
      }
      expect(s.time, `${seed}`).toBeGreaterThan(8)
      expect(far, `${seed}`).toBeLessThan(12); expect(ahead, `${seed}`).toBeLessThan(0)
      // A 25 m todavía lo ven; a pie, ya no.
      const i = o ? 0 : 1
      s.state[o] = s.state[i] = St.Fight
      if (!s.mount[o]) continue
      s.x[i] = s.x[o] - 25; s.z[i] = s.z[o]; u.command(); expect(s.ordered[i]).toBe(1)
      s.mount[o] = null; u.command(); expect(s.ordered[i]).toBe(0)
    }
  })
  it('R114 si pierde el caballo, el oficial sigue mandando a pie', () => {
    const s = new Sim({ squads: [troop(0, 0, 'pica', 120, -20, { lead: true }), troop(1, 1, 'espada', 5, 50)], friendlyFire: true, fleeRatio: 9, seed: 5 }), o = s.guide.indexOf(1), u = s as unknown as Inner & { hurtBeast(b: object, d: number): void }
    u.hurtBeast(s.mount[o]!, 9999)
    for (let t = 0; t < 3; t += DT) s.step()
    expect(s.mount[o]).toBeNull(); expect(s.rank[o]).toBe(1)
    if (s.state[o] !== St.Fight) { s.state[o] = St.Fight; s.hp[o] = 100 } // la caída puede herirlo
    u.command()
    expect([...s.ordered.slice(0, 120)].filter(Boolean).length).toBeGreaterThan(60)
  })
  it('R114 el oficial a caballo se defiende de quien lo alcanza', () => {
    const s = new Sim({ squads: [troop(0, 0, 'espada', 120, -20, { lead: true }), troop(1, 1, 'punos', 1, 50)], friendlyFire: false, fleeRatio: 9, seed: 5 }), o = s.guide.indexOf(1)
    let struck = 0
    for (let t = 0; t < 8; t += DT) {
      for (let i = 0; i < 120; i++) if (i !== o) { s.x[i] = -40; s.cool[i] = 9 }
      s.x[120] = s.x[o] + 1.6; s.z[120] = s.z[o]; s.hp[120] = 100; s.state[120] = St.Fight; s.hp[o] = 100; s.cool[120] = 9
      s.step(); if (s.lunge[o]) struck++
    }
    expect(struck).toBeGreaterThan(0)
  })

  /** Sesenta amigos en fila, cada vez más lejos, y dos enemigos que huyen junto al primero. */
  const chase = (weapon: string, foes = 2, state = St.Flee) => {
    const s = new Sim({ squads: [troop(0, 0, weapon, 60, -40), troop(1, 1, 'espada', foes, 40)], friendlyFire: false, fleeRatio: 9, seed: 3, escape: false })
    for (let i = 0; i < 60; i++) { s.x[i] = 20 - i; s.z[i] = (i % 3) * 2 - 2 }
    for (let j = 60; j < s.n; j++) { s.x[j] = 25; s.z[j] = (j - 60) * 2; s.state[j] = state }
    return s
  }
  it('R112 con pocos enemigos huyendo y muchos amigos, solo persiguen los que están cerca; los demás se paran', () => {
    const s = chase('espada')
    for (let i = 0; i < 12; i++) { s.x[i] = 21 - i * 0.4; s.z[i] = (i % 4) * 1.5 - 1.5 } // doce a su lado: más de los seis que se encargan de ellos
    const x0 = s.x.slice()
    let near = 0, far = 0
    for (let t = 0; t < 4; t += DT) { s.step(); for (let j = 60; j < 62; j++) s.state[j] = St.Flee }
    for (let i = 0; i < 60; i++) { const went = Math.abs(s.x[i] - x0[i]) > 2; if (i < 12 && went) near++; if (i > 20 && went) far++ }
    expect(s.hunting[0]).toBe(true)
    expect(near).toBeGreaterThan(8); expect(far).toBe(0)
  })
  it('R112 si aún son bastantes, o siguen luchando, van todos a por ellos', () => {
    for (const s of [chase('espada', 16), chase('espada', 2, St.Fight)]) {
      const x0 = s.x.slice()
      for (let t = 0; t < 3; t += DT) { s.step(); if (s.n > 62) s.state.fill(St.Flee, 60) }
      expect(s.hunting[0]).toBe(false)
      let far = 0
      for (let i = 21; i < 60; i++) if (s.x[i] - x0[i] > 2) far++
      expect(far).toBeGreaterThan(30)
    }
  })
  it('R112 los que los tienen a tiro disparan sin moverse', () => {
    const s = chase('arco'), x0 = s.x.slice(), ammo = s.ammo.slice()
    for (let t = 0; t < 6; t += DT) { s.step(); for (let j = 60; j < 62; j++) { s.state[j] = St.Flee; s.hp[j] = 100; s.air[j] = 0; s.x[j] = 25 } }
    let shot = 0
    for (let i = 21; i < 60; i++) if (Math.abs(s.x[i] - x0[i]) < 1.5 && s.ammo[i] < ammo[i]) shot++
    expect(shot).toBeGreaterThan(8)
  })
  it('R112 por lejos que estén, de cada uno se encarga alguien, y la batalla acaba aunque no se pueda escapar', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const s = new Sim({ squads: [troop(0, 0, 'espada', 60, -50), troop(1, 1, 'espada', 3, 50)], friendlyFire: true, fleeRatio: 9, seed, escape: false, terrain: new Terrain({ seed, relief: 0.2, trees: 40, rocks: 10, houses: 4 }) })
      s.state.fill(St.Flee, 60)
      for (let t = 0; t < 1; t += DT) s.step()
      expect([60, 61, 62].map(j => [...s.prey].filter(p => p === j).length)).toEqual([3, 3, 3])
      expect(run(s, 240).winner, `${seed}`).toBe(0)
    }
  }, 30000)
})

describe('arqueros', () => {
  it('R48 en ejércitos mixtos no suelen quedar solo arqueros, y de lejos la flecha hiere menos', () => {
    let only = 0
    const games = 12
    for (let seed = 1; seed <= games; seed++) {
      const row = (id: number, team: 0 | 1, weapon: string, count: number, x: number): Squad => ({ id, team, weapon, count, rect: { x0: x, z0: -30, x1: x + 8, z1: 30 } })
      const s = new Sim({ squads: [row(1, 0, 'espada', 150, -30), row(2, 0, 'arco', 50, -45), row(3, 1, 'espada', 150, 22), row(4, 1, 'arco', 50, 37)], friendlyFire: seed % 2 === 0, fleeRatio: 2, seed })
      run(s, 600)
      expect(s.winner).not.toBe(-1)
      const up = [...Array(s.n).keys()].filter(i => s.state[i] <= St.Flee)
      if (up.length && up.every(i => s.squad[i] % 2)) only++
    }
    expect(only / games).toBeLessThanOrEqual(0.5) // antes de equilibrarlo, casi todas
    const wound = (d: number) => {
      const s = battle(['arco', 1], ['punos', 1], { pauses: { arco: 0.5 } }), u = s as unknown as { hurt(i: number, d: number, ...r: unknown[]): void }
      s.ammo[0] = 1e6
      const got: number[] = []
      u.hurt = (_i, dmg) => { got.push(dmg) }
      for (let t = 0; t < 120; t += DT) { s.x[0] = 0; s.x[1] = d; s.z[0] = s.z[1] = 0; s.vx[1] = s.vz[1] = 0; s.timer[1] = 9; s.step() }
      expect(got.length).toBeGreaterThan(3)
      return got.reduce((a, b) => a + b) / got.length
    }
    expect(wound(50)).toBeLessThan(wound(8) * 0.8)
  }, 30000)

  it('R49 no tiran a quien se bate con un compañero, y acaban acudiendo con el cuchillo', () => {
    const s = new Sim({ squads: [{ ...squad(0, 'arco', 20), id: 1 }, { ...squad(0, 'espada', 1), id: 2 }, { ...squad(1, 'espada', 1), id: 3 }], friendlyFire: true, fleeRatio: 9, seed: 4, pauses: { arco: 1 } })
    for (let i = 0; i < 20; i++) { s.x[i] = -20; s.z[i] = i - 10; s.brave[i] = i < 10 ? 1.2 : 0.5 }
    s.x[20] = -0.8; s.x[21] = 0.8; s.z[20] = s.z[21] = 0
    let shot = 0
    const arrows = () => s.ammo.slice(0, 20).reduce((a, b) => a + b, 0)
    for (let t = 0; t < 14; t += DT) {
      const before = arrows(), locked = s.mate[21] === 20
      s.step()
      s.hp[20] = s.hp[21] = 100; s.guard[20] = s.guard[21] = 1 // el duelo no termina
      if (locked && s.mate[21] === 20) shot += before - arrows()
      if ([...Array(20).keys()].some(i => s.weapon[i] === WEAPONS.length - 1)) break
    }
    expect(shot).toBe(0)
    for (let t = 0; t < 1.5; t += DT) { s.step(); s.hp[20] = s.hp[21] = 100; s.guard[20] = s.guard[21] = 1 }
    const knives = [...Array(20).keys()].filter(i => s.weapon[i] === WEAPONS.length - 1)
    expect(knives.length).toBeGreaterThan(5)
    expect(knives.every(i => i < 10)).toBe(true)
  })

  it('R63 sin blanco limpio, rodean la refriega y neutralizan la retaguardia despejada', () => {
    for (const weapon of ['arco', 'rifle']) {
      const s = new Sim({ squads: [{ ...squad(0, weapon, 20), id: 1 }, { ...squad(0, 'espada', 6), id: 2 }, { ...squad(1, 'espada', 6), id: 3 }, { ...squad(1, 'catapulta', 3), id: 4 }], friendlyFire: true, fleeRatio: 9, seed: 4 })
      const lone = WEAPONS.find(w => w.id === weapon)!.range * 0.9
      for (let i = 0; i < 20; i++) { s.x[i] = -30; s.z[i] = i - 10; s.brave[i] = 1; s.cool[i] = 1 }
      for (let k = 0; k < 6; k++) { s.x[20 + k] = -0.8; s.x[26 + k] = 0.8; s.z[20 + k] = s.z[26 + k] = k * 3 - 7.5 }
      for (let k = 0; k < 3; k++) { s.x[32 + k] = lone; s.z[32 + k] = k * 4 - 4 }
      const guns = [32, 33, 34]
      let hurt = 0, through = 0
      for (let t = 0; t < 150 && guns.some(i => s.state[i] < St.Wounded); t += DT) {
        s.step()
        for (const i of guns) s.cool[i] = 9 // las catapultas no disparan
        for (let i = 20; i < 32; i++) { s.hp[i] = 100; s.guard[i] = 1 } // los duelos no terminan
        for (let i = 0; i < 20; i++) if (Math.abs(s.x[i]) < 1 && Math.abs(s.z[i]) < 7) through++
        hurt = Math.max(hurt, [...s.quarry].filter(q => q >= 32).length)
      }
      expect(hurt, weapon).toBeGreaterThan(8)
      expect(guns.every(i => s.state[i] >= St.Wounded), weapon).toBe(true)
      expect(through, weapon).toBe(0)
      expect([20, 21, 22, 23, 24, 25].every(i => s.state[i] === St.Fight), weapon).toBe(true)
    }
  })
})

describe('caballería e infantería', () => {
  const charge = (weapon: string, count: number, seed: number, shield = false) => new Sim({
    squads: [{ ...squad(0, 'espada', 60), mount: 'horse' }, { ...squad(1, weapon, count), shield }], friendlyFire: true, fleeRatio: 2, seed,
  })
  it('R50 la carga derriba a muchos infantes en el primer choque', () => {
    const shock = (weapon: string, shield = false) => {
      let hit = 0
      for (let seed = 1; seed <= 12; seed++) {
        const s = charge(weapon, 120, seed, shield), down = new Set<number>()
        let first = -1
        run(s, 40, () => {
          for (let i = 60; i < s.n; i++) if (s.state[i] >= St.Wounded || (s.state[i] === St.Fight && s.timer[i] > 0)) down.add(i)
          if (first < 0 && down.size) first = s.time
          if (first >= 0 && s.time > first + 2) s.winner = 2
        })
        hit += down.size
      }
      return hit / 12
    }
    const open = shock('espada')
    expect(open).toBeGreaterThan(35) // más de uno de cada cuatro
    expect(shock('espada', true)).toBeLessThan(open - 4)
  })

  /** Un jinete contra un infante, sin que nadie dé golpes: solo cuenta el encontronazo. */
  const crash = (weapon: string, shield = false) => {
    let hurt = 0, thrown = 0, stopped = 0, speared = 0
    for (let seed = 1; seed <= 40; seed++) {
      const s = new Sim({ squads: [{ ...squad(0, 'espada', 1), mount: 'horse' }, { ...squad(1, weapon, 1), shield }], friendlyFire: false, fleeRatio: 9, seed }), b = s.beasts[0]
      s.x[0] = b.x = -14; s.z[0] = b.z = 0; s.x[1] = 4; s.z[1] = 0
      const hp = b.hp
      for (let t = 0; t < 6 && s.hp[1] === 100 && !s.lunge[1]; t += DT) { s.cool.fill(9); s.step() }
      if (s.hp[1] < 100) hurt++
      if (s.air[1] || s.timer[1] > 0) thrown++
      if (s.lunge[1] && s.hp[1] === 100) stopped++
      if (b.hp < hp) speared++
    }
    return { hurt, thrown, stopped, speared }
  }
  it('R50 el caballo, por sí solo, hiere y tira al suelo a quien arrolla', () => {
    const c = crash('punos')
    expect(c.hurt).toBeGreaterThan(30); expect(c.thrown).toBeGreaterThan(10)
    expect(c.stopped).toBe(0); expect(c.speared).toBe(0)
  })
  it('R51 el caballo se ensarta en la pica bien plantada, y el escudo a veces aguanta el encontronazo', () => {
    expect(crash('pica').speared).toBeGreaterThan(25)
    const c = crash('punos', true)
    expect(c.stopped).toBeGreaterThan(5); expect(c.stopped).toBeLessThan(25)
    expect(c.speared).toBe(0)
  })

  it('R51 el jinete gana casi siempre a un infante, y a muchos más; las picas lo frenan', () => {
    let won = 0
    for (let seed = 1; seed <= 40; seed++) {
      const s = new Sim({ squads: [{ ...squad(0, 'espada', 1), mount: 'horse' }, squad(1, 'espada', 1)], friendlyFire: true, fleeRatio: 9, seed })
      s.z[0] = s.z[1] = 0
      if (run(s, 200).winner === 0) won++
    }
    expect(won).toBeGreaterThan(33)
    const wins = (w: string, n: number, shield = false) => [1, 2, 3, 4, 5].filter(seed => run(charge(w, n, seed, shield), 400).winner === 0).length
    expect(wins('espada', 120)).toBe(5)
    expect(wins('pica', 120)).toBeLessThanOrEqual(1)
  }, 20000)

  it('R52 los elefantes rodean las rocas sin pisarlas y las rocas siguen en pie', () => {
    for (const seed of [1, 2, 3]) {
      const terrain = new Terrain({ seed, relief: 0, trees: 20, rocks: 40, houses: 0 }), rocks = terrain.props.filter(p => p.kind === 'rock')
      const s = new Sim({ squads: [{ ...squad(0, 'espada', 15), mount: 'elephant' }, squad(1, 'espada', 120)], friendlyFire: true, fleeRatio: 2, seed, terrain })
      run(s, 200, () => {
        for (const b of s.beasts) if (!b.dead) for (const p of rocks) if (Math.hypot(b.x - p.x, b.z - p.z) < p.r + b.kind.radius - 0.1) throw new Error('elefante sobre una roca')
      })
      expect(s.winner).not.toBe(-1)
      expect(rocks.every(p => !p.down && p.hp === Infinity)).toBe(true)
    }
  })
})

describe('escondites', () => {
  /** Un fugitivo tras una casa y un enemigo inmóvil al otro lado. */
  const hide = (escape = false) => {
    const terrain = new Terrain({ seed: 3, relief: 0, trees: 0, rocks: 0, houses: 1 }), h = terrain.props[0]
    const s = battle(['espada', 1], ['punos', 1], { terrain, escape }), side = h.x > 0 ? 1 : -1
    s.state[0] = St.Flee
    s.x[0] = h.x; s.z[0] = h.z + h.hd + 1; s.x[1] = h.x - side * (h.hw + 14); s.z[1] = h.z
    const foe = { x: s.x[1], z: s.z[1], vx: 0, vz: 0 }
    const step = () => { s.x[1] = foe.x; s.z[1] = foe.z; s.vx[1] = foe.vx; s.vz[1] = foe.vz; s.state[0] = St.Flee; s.winner = -1; s.step(); s.x[1] = foe.x; s.z[1] = foe.z }
    for (let t = 0; t < 8; t += DT) step()
    expect(s.settled[0]).toBe(1)
    return { s, h, side, foe, step }
  }
  const visible = (s: Sim) => (s as unknown as { look(i: number, t: number): boolean }).look(1, 0)

  it('R36 R53 si se puede escapar, el escondido espera con el enemigo cerca, y sin él sigue hasta el borde', () => {
    const near = hide(), x = near.s.x[0], z = near.s.z[0]
    near.s.cfg.escape = true
    // El enemigo, a 14 m y justo al otro lado de la casa: cerca, pero sin verlo.
    const c = Math.hypot(near.h.x - x, near.h.z - z), k = (14 - c) / c
    near.foe.x = near.h.x + (near.h.x - x) * k; near.foe.z = near.h.z + (near.h.z - z) * k
    for (let t = 0; t < 10; t += DT) near.step()
    expect(Math.hypot(near.s.x[0] - x, near.s.z[0] - z)).toBeLessThan(0.05)
    const { s, foe, step, h } = hide()
    s.cfg.escape = true
    foe.x = h.x > 0 ? -50 : 50
    for (let t = 0; t < 40 && s.counts[0].gone === 0; t += DT) { s.state[0] === St.Gone || step() }
    expect(s.counts[0].gone).toBe(1)
  })

  it('R53 el escondido no se mueve mientras nadie lo amenace', () => {
    const { s, foe, step } = hide(), x = s.x[0], z = s.z[0]
    for (let t = 0; t < 20; t += DT) { foe.z += Math.sin(t) * 0.02; step() } // el enemigo va y viene lejos
    expect(Math.hypot(s.x[0] - x, s.z[0] - z)).toBeLessThan(0.05)
  })

  it('R53 R54 si intuye que el enemigo dobla la esquina, rodea el edificio y sigue oculto', () => {
    const { s, h, side, foe, step } = hide(), x = s.x[0], z = s.z[0]
    // El enemigo rodea la casa a paso lento por un lado.
    let seen = 0, n = 0
    for (let t = 0; t < 12; t += DT) {
      if (Math.abs(foe.z - h.z) < h.hd + 5 && (foe.x - h.x) * side < 0) { foe.vz = 2; foe.vx = 0 } else { foe.vz = 0; foe.vx = side * 2 }
      foe.x += foe.vx * DT; foe.z += foe.vz * DT
      if ((foe.x - h.x) * side > h.hw) break
      step(); n++
      if (visible(s)) seen++
    }
    expect(Math.hypot(s.x[0] - x, s.z[0] - z)).toBeGreaterThan(2)
    expect(s.cover[0]).toBe(h)
    expect(seen / n).toBeLessThan(0.35)
  })

  it('R54 descubierto tras una roca, sale huyendo', () => {
    const terrain = new Terrain({ seed: 6, relief: 0, trees: 0, rocks: 40, houses: 0 }), p = terrain.props.find(p => p.r > 1.6 && Math.abs(p.x) < 30 && Math.abs(p.z) < 25)!
    const s = battle(['espada', 1], ['punos', 1], { terrain, escape: false })
    s.state[0] = St.Flee
    s.x[0] = p.x; s.z[0] = p.z + p.r + 1; s.x[1] = p.x - 14; s.z[1] = p.z
    const hold = (x: number, z: number) => { s.x[1] = x; s.z[1] = z; s.state[0] = St.Flee; s.winner = -1; s.step() }
    for (let t = 0; t < 6; t += DT) hold(p.x - 14, p.z)
    expect(s.cover[0]).toBe(p)
    const x = s.x[0] + 4, z = s.z[0] // aparece a su lado
    let left = false
    for (let t = 0; t < 2; t += DT) { hold(x, z); left ||= !s.cover[0] }
    expect(left).toBe(true)
    expect(Math.hypot(s.x[0] - x, s.z[0] - z)).toBeGreaterThan(6)
  })

  it('R54 quien acechaba y es descubierto sin otro sitio donde meterse sale a luchar', () => {
    const terrain = new Terrain({ seed: 6, relief: 0, trees: 0, rocks: 40, houses: 0 }), p = terrain.props.find(p => p.r > 1.6 && Math.abs(p.x) < 30 && Math.abs(p.z) < 25)!
    const lurk = (foeX: number, foeZ: number) => {
      const s = battle(['espada', 1], ['punos', 1], { terrain })
      s.x[0] = s.denX[0] = p.x; s.z[0] = s.denZ[0] = p.z + p.r + 1
      s.cover[0] = p; s.settled[0] = 1; Object.assign(s, { lurk: s.hp.slice().fill(99), shifts: s.team.slice().fill(4) })
      for (let t = 0; t < 1.5; t += DT) { s.x[1] = foeX; s.z[1] = foeZ; s.step() }
      return s
    }
    expect(lurk(p.x, p.z - p.r - 9).cover[0], 'la roca lo tapa: sigue al acecho').toBe(p)
    const s = lurk(p.x + 10, p.z + p.r + 1)
    expect(s.cover[0], 'a la vista').toBe(null)
    expect(s.x[0]).toBeGreaterThan(p.x + 0.5); expect(s.state[0]).toBe(St.Fight)
  })
})

describe('caminos y aldeas', () => {
  const flat = { seed: 3, relief: 0, trees: 0, rocks: 0, houses: 0 }
  const line = (z: number) => [{ x: -HALF_X, z }, { x: HALF_X, z }]
  const march = (paths: { x: number; z: number }[][], count: number, rect: { x0: number; z0: number; x1: number; z1: number }) => {
    const s = new Sim({ squads: [{ ...squad(0, 'espada', count), rect }, squad(1, 'punos', 1)], friendlyFire: true, fleeRatio: 9, seed: 7, terrain: new Terrain({ ...flat, paths }) })
    s.x[count] = 55; s.z[count] = 0
    const x0 = Array.from(s.x.slice(0, count))
    for (let t = 0; t < 8; t += DT) { s.step(); s.x[count] = 55; s.z[count] = 0 }
    expect(s.loose[0]).toBe(0)
    return Array.from(s.x.slice(0, count)).map((x, i) => x - x0[i])
  }
  const mean = (a: number[]) => a.reduce((x, y) => x + y) / a.length

  it('R08 una columna por el camino llega antes', () => {
    const rect = { x0: -50, z0: -1, x1: -42, z1: 1 }
    expect(mean(march([line(0)], 16, rect))).toBeGreaterThan(mean(march([], 16, rect)) * 1.25)
  })

  it('R08 quien huye por un camino corre más', () => {
    const run1 = (paths: { x: number; z: number }[][]) => {
      const s = battle(['punos', 1], ['punos', 1], { terrain: new Terrain({ ...flat, paths }) })
      s.x[0] = 20; s.x[1] = 30; s.z[0] = s.z[1] = 0; s.state[0] = St.Flee
      for (let t = 0; t < 5; t += DT) { s.step(); s.state[0] = St.Flee; s.x[1] = 30; s.z[1] = 0 }
      return 20 - s.x[0]
    }
    expect(run1([line(0)])).toBeGreaterThan(run1([]) * 1.2)
  })

  it('R09 con media tropa en el camino nadie se adelanta; por él o sin él, las filas aguantan', () => {
    const rect = { x0: -50, z0: -10, x1: -42, z1: 10 }
    const plain = march([], 100, rect), half = march([line(5)], 100, rect)
    const spread = (a: number[]) => Math.max(...a) - Math.min(...a)
    expect(spread(half)).toBeLessThan(spread(plain) + 0.3)
    const col = march([line(0)], 16, { x0: -50, z0: -1, x1: -42, z1: 1 })
    expect(spread(col)).toBeLessThan(1)
  })

  it('R10 R11 las casas bordean los caminos y las apartadas tienen el suyo', () => {
    let far = 0
    for (let seed = 1; seed <= 25; seed++) {
      const t = new Terrain({ seed, relief: 0.4, trees: 30, rocks: 10, houses: 10 }), houses = t.props.filter(p => p.kind === 'house')
      expect(houses.length, `semilla ${seed}`).toBeGreaterThanOrEqual(8)
      for (const h of houses) {
        let near = Infinity
        for (let x = -HALF_X; x < HALF_X; x += 0.5) for (let z = Math.max(-HALF_Z, h.z - h.hd - 4); z < Math.min(HALF_Z, h.z + h.hd + 4); z += 0.5)
          if (Math.abs(x - h.x) < h.hw + 4 && t.onRoad(x, z)) near = Math.min(near, Math.hypot(Math.max(0, Math.abs(x - h.x) - h.hw), Math.max(0, Math.abs(z - h.z) - h.hd)))
        expect(near, `casa sin camino, semilla ${seed}`).toBeLessThan(3)
      }
      const lanes = t.roads.filter(r => r.w < 3)
      far += lanes.length
      // Cada ramal desemboca en una calle.
      for (const l of lanes) {
        const e = l.pts[l.pts.length - 1]
        const d = Math.min(...t.roads.filter(r => r.w > 3).flatMap(r => r.pts.slice(1).map((b, i) => {
          const a = r.pts[i], ux = b.x - a.x, uz = b.z - a.z, k = Math.max(0, Math.min(1, ((e.x - a.x) * ux + (e.z - a.z) * uz) / (ux * ux + uz * uz)))
          return Math.hypot(a.x + ux * k - e.x, a.z + uz * k - e.z)
        })))
        expect(d).toBeLessThan(0.1)
      }
      for (const p of t.props) if (p.kind !== 'house') expect(t.onRoad(p.x, p.z)).toBe(false)
    }
    expect(far).toBeGreaterThan(25)
  })

  it('R10 si el usuario dibuja un camino, la aldea crece junto a él', () => {
    const path = [{ x: -40, z: -30 }, { x: 40, z: 30 }], t = new Terrain({ ...flat, houses: 8, paths: [path] })
    expect(t.roads.filter(r => r.w > 3)).toHaveLength(1)
    expect(t.props.length).toBeGreaterThanOrEqual(6)
    expect(t.props.filter(p => Math.abs(p.x * 0.6 - p.z * 0.8) < 10).length).toBeGreaterThanOrEqual(5)
  })

  it('R06 casi todos los tejados son a dos aguas, más bajos en el alero', () => {
    const houses = [1, 2, 3, 4].flatMap(seed => new Terrain({ ...flat, seed, houses: 12 }).props), g = houses.filter(p => p.gable > 0)
    expect(g.length / houses.length).toBeGreaterThan(0.8)
    for (const p of g) {
      expect(topAt(p, p.x, p.z)).toBeCloseTo(p.h)
      expect(topAt(p, p.x + p.hw, p.z + p.hd)).toBeCloseTo(p.h - p.gable)
    }
  })
})

describe('tablero ampliado al doble', () => {
  beforeAll(() => setBoard(2))
  afterAll(() => setBoard(1))

  it('R04 mide el doble y las formaciones llegan a sus bordes', () => {
    expect([HALF_X, HALF_Z]).toEqual([120, 90])
    expect(Math.max(...formation({ x0: 90, z0: -90, x1: 120, z1: 90 }, 300).map(p => p.x))).toBeGreaterThan(110)
  })

  it('R12 2000 contra 2000 en terreno abrupto: la batalla termina', () => {
    const terrain = new Terrain({ seed: 4, relief: 1, trees: 480, rocks: 160, houses: 48 })
    const s = new Sim({
      squads: [{ id: 1, team: 0, weapon: 'rifle', count: 2000, rect: { x0: -118, z0: -85, x1: -85, z1: 85 } }, { id: 2, team: 1, weapon: 'rifle', count: 2000, rect: { x0: 85, z0: -85, x1: 118, z1: 85 } }],
      friendlyFire: true, fleeRatio: 2, seed: 3, terrain,
    })
    run(s, 600, () => { s.tracers.length = 0 })
    expect(s.winner).not.toBe(-1)
  })
})

describe('artillería y fuego', () => {
  const W = (id: string) => WEAPONS.find(w => w.id === id)!
  type Guts = { explode(x: number, y: number, z: number, w: object, t: number): void; ignite(p: object, t: number): void }
  const guts = (s: Sim) => s as unknown as Guts
  /** Tiradores quietos y blancos que no se mueven ni responden. */
  const range = (id: string, guns: number, foes: number, seconds: number, extra: Partial<BattleConfig> = {}) => {
    const s = battle([id, guns], ['punos', foes], { friendlyFire: false, ...extra }, 20)
    for (let t = 0; t < seconds && s.winner < 0; t += DT) { for (let i = guns; i < s.n; i++) if (s.state[i] === St.Fight && !s.air[i]) s.timer[i] = 1; s.step() }
    return s
  }

  it('R55 tres niveles de cañón: cada uno causa más bajas y más destrozos que el anterior', () => {
    const down = (id: string) => [1, 2, 3].reduce((n, seed) => { const c = range(id, 8, 300, 40, { seed }).counts[1]; return n + c.start - c.fight - c.flee }, 0)
    const kills = ['canon-bala', 'canon-granada', 'canon'].map(down)
    console.log('bajas por nivel de cañón', kills)
    expect(kills[0]).toBeGreaterThan(15)
    expect(kills[1]).toBeGreaterThan(kills[0] * 1.3)
    expect(kills[2]).toBeGreaterThan(kills[1] * 1.3)
    const siege = ['canon-bala', 'canon-granada', 'canon'].map(id => W(id).siege)
    expect(siege).toEqual([...siege].sort((a, b) => a - b))
  })

  /** Un solo disparo de cañón de bala a lo largo de una fila. */
  const volley = (setup?: (s: Sim) => void, terrain?: Terrain) => {
    const s = battle(['canon-bala', 1], ['punos', 8], { friendlyFire: false, terrain })
    s.x[0] = -30; s.z[0] = 0
    for (let i = 1; i < s.n; i++) { s.x[i] = i * 1.5; s.z[i] = 0 }
    s.cool[0] = 0; s.ammo[0] = 1
    setup?.(s)
    let blasts = 0, bounces = 0, prev = 0
    for (let t = 0; t < 12; t += DT) {
      for (let i = 1; i < s.n; i++) s.timer[i] = 1
      s.step(); blasts += s.blasts.length; s.blasts.length = 0
      if (s.shots) { if (prev < 0 && s.svy[0] > 0) bounces++; prev = s.svy[0] }
    }
    return { s, blasts, bounces }
  }

  it('R56 la bala arrolla a varios en línea, rebota y se para, sin explotar', () => {
    let hit = 0
    for (let k = 0; k < 6; k++) {
      const { s, blasts, bounces } = volley(s => { for (let j = 0; j < k; j++) s.rnd() })
      hit = Math.max(hit, [...s.hp].slice(1).filter(h => h < 100).length)
      expect(blasts).toBe(0)
      expect(bounces).toBeGreaterThan(0)
      expect(s.shots).toBe(0)
      expect(s.stuck.length).toBe(1)
    }
    expect(hit).toBeGreaterThanOrEqual(3)
  })

  it('R56 un edificio detiene la bala, que lo daña', () => {
    const terrain = new Terrain({ seed: 3, relief: 0, trees: 0, rocks: 0, houses: 1 }), h = terrain.props[0], hp = h.hp
    const side = h.x > 0 ? -1 : 1, s = battle(['canon-bala', 1], ['punos', 1], { terrain })
    s.x[0] = h.x + side * (h.hw + 18); s.z[0] = s.z[1] = h.z; s.x[1] = h.x - side * (h.hw + 3)
    s.cool[0] = 0; s.ammo[0] = 1
    for (let t = 0; t < 10; t += DT) { s.timer[1] = 1; s.step(); expect(s.blasts.length).toBe(0) }
    expect(h.hp).toBeLessThan(hp)
    expect(s.hp[1]).toBe(100)
    expect((s.stuck[0].x - h.x) * side).toBeGreaterThan(0)
  })

  it('R57 las catapultas lanzan rocas macizas y fuego, con tiro alto', () => {
    for (const id of ['catapulta', 'catapulta-fuego']) {
      const s = battle([id, 6], ['punos', 200], { friendlyFire: false }, 20)
      let top = 0, blazes = 0, blasts = 0
      run(s, 30, () => { for (let k = 0; k < s.shots; k++) top = Math.max(top, s.sy[k]); blazes = Math.max(blazes, s.blazes.length); blasts += s.blasts.length; s.blasts.length = 0; for (let i = 6; i < s.n; i++) if (s.state[i] === St.Fight && !s.air[i]) s.timer[i] = 1 })
      expect(top).toBeGreaterThan(8)
      expect(s.counts[1].fight).toBeLessThan(195)
      if (id === 'catapulta') { expect(blasts).toBe(0); expect(blazes).toBe(0); expect(s.stuck.length).toBeGreaterThan(0) } else expect(blazes).toBeGreaterThan(0)
    }
  })

  it('R58 casas y árboles alcanzados por el fuego arden, se tiznan y caen; con una explosión normal no', () => {
    let caught = 0
    for (const what of ['house', 'tree'] as const) for (let seed = 1; seed <= 10; seed++) {
      const terrain = new Terrain({ seed: 3, relief: 0, trees: what === 'tree' ? 1 : 0, rocks: 0, houses: what === 'house' ? 1 : 0 }), p = terrain.props[0]
      const s = battle(['punos', 1], ['punos', 1], { terrain, seed })
      guts(s).explode(p.x - p.hw - 0.4, 0.5, p.z, W('granada'), 0)
      expect(p.burning).toBe(false)
      if (p.down) terrain.restore()
      guts(s).explode(p.x - p.hw - 0.4, 0.5, p.z, W('catapulta-fuego'), 0)
      if (!p.burning) continue
      caught++
      let charred = false
      for (let t = 0; t < 60; t += DT) { s.x[0] = s.x[1] = -50; s.hp.fill(1e6); s.step(); if (p.charred && !p.down) charred = true }
      expect(charred).toBe(true); expect(p.down).toBe(true)
      expect(s.blazes.length).toBe(0); expect(p.burning).toBe(false)
      terrain.restore()
      expect(p.charred || p.down).toBe(false)
    }
    expect(caught).toBeGreaterThan(10)
  })

  it('R58 el fuego puede saltar a lo que está muy cerca, y nunca a las rocas', () => {
    let spread = 0
    for (let seed = 1; seed <= 6; seed++) {
      const terrain = new Terrain({ seed: 5, relief: 0, trees: 120, rocks: 20, houses: 0 }), s = battle(['punos', 1], ['punos', 1], { terrain, seed })
      const first = terrain.props.find(p => p.kind === 'tree' && terrain.props.some(q => q !== p && q.kind === 'tree' && Math.hypot(q.x - p.x, q.z - p.z) < 3))!
      guts(s).ignite(first, 0)
      for (let t = 0; t < 60; t += DT) { s.hp.fill(1e6); s.step() }
      if (terrain.props.some(p => p !== first && p.charred)) spread++
      expect(terrain.props.filter(p => p.kind === 'rock').every(p => !p.charred && !p.burning && !p.down)).toBe(true)
    }
    expect(spread).toBeGreaterThan(0)
  })
  it('R58 el fuego no salta a lo que está lejos', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const terrain = new Terrain({ seed: 5, relief: 0, trees: 60, rocks: 0, houses: 8 }), s = battle(['punos', 1], ['punos', 1], { terrain, seed }), all = terrain.props
      const gap = (p: (typeof all)[0], q: (typeof all)[0]) => Math.hypot(Math.max(0, Math.abs(q.x - p.x) - q.hw - p.hw), Math.max(0, Math.abs(q.z - p.z) - q.hd - p.hd))
      const alone = all.find(p => all.every(q => q === p || gap(p, q) > 4))!
      s.ignite(alone, 0)
      for (let t = 0; t < 60; t += DT) { s.hp.fill(1e6); s.step() }
      expect(alone.charred).toBe(true)
      expect(all.filter(p => p !== alone && (p.charred || p.burning))).toEqual([])
    }
  })

  it('R59 el fuego quema a quien está dentro, y los demás lo rodean', () => {
    const s = battle(['punos', 1], ['punos', 1])
    s.x[0] = -12; s.z[0] = 0; s.x[1] = 20; s.z[1] = 0
    guts(s).explode(0, 0, 0, W('catapulta-fuego'), 1)
    let near = Infinity
    for (let t = 0; t < 8; t += DT) { s.timer[1] = 1; s.step(); near = Math.min(near, Math.hypot(s.x[0], s.z[0])) }
    expect(s.hp[0]).toBe(100)
    expect(near).toBeGreaterThan(1.5)
    expect(s.x[0]).toBeGreaterThan(3) // lo ha rodeado y sigue su camino
    const q = battle(['punos', 1], ['punos', 1])
    q.x[0] = 0; q.z[0] = 0; q.x[1] = 40
    guts(q).explode(0.3, 5, 0, W('catapulta-fuego'), 1) // en el aire: no arde nada
    expect(q.blazes.length).toBe(0)
    q.hp[0] = 100
    q.blazes.push({ x: 0.2, y: 0, z: 0, r: 2.4, prop: null, left: 9, life: 9, hp: 0, team: 1 })
    for (let t = 0; t < 2; t += DT) q.step()
    expect(q.hp[0]).toBeLessThan(97)
    expect(Math.hypot(q.x[0], q.z[0])).toBeGreaterThan(2.3)
  })

  it('R57 un árbol pegado a la catapulta no le estorba ni se prende', () => {
    const terrain = new Terrain({ seed: 3, relief: 0, trees: 1, rocks: 0, houses: 0 }), p = terrain.props[0], side = p.x > 0 ? -1 : 1
    const s = battle(['catapulta-fuego', 1], ['punos', 1], { terrain })
    s.x[0] = p.x - side * 2; s.z[0] = s.z[1] = p.z; s.x[1] = p.x + side * 40
    s.cool[0] = 0; s.ammo[0] = 1
    for (let t = 0; t < 8; t += DT) { s.timer[1] = 1; s.step() }
    expect(s.relics).toHaveLength(1) // ha gastado el tiro
    expect(p.burning || p.charred).toBe(false)
  })

  it('R60 la pieza sin artillero se queda en su sitio', () => {
    const s = battle(['canon-bala', 1], ['punos', 1])
    s.step()
    const x = s.x[0], z = s.z[0]
    s.state[0] = St.Flee
    for (let t = 0; t < 5; t += DT) s.step()
    expect(s.relics).toHaveLength(1)
    expect(Math.hypot(s.relics[0].x - x, s.relics[0].z - z)).toBeLessThan(0.3)
    expect(WEAPONS[s.weapon[0]].id).toBe('cuchillo')
  })
})

describe('tácticas de grupo', () => {
  type Extra = Partial<Squad>
  const at = (id: number, team: 0 | 1, weapon: string, count: number, x: number, wide: number, extra: Extra = {}): Squad => ({ id, team, weapon, count, rect: { x0: x - 4, x1: x + 4, z0: -wide / 2, z1: wide / 2 }, ...extra })
  const field = (squads: Squad[], seed = 1, extra: Partial<BattleConfig> = {}) => new Sim({ squads, friendlyFire: true, fleeRatio: 2, seed, ...extra })
  const kind = (s: Sim, k = 0) => s.tactics.orders[k]?.kind ?? Tactic.None
  const until = (s: Sim, seconds: number, done: () => boolean) => { for (let t = 0; t < seconds && !done() && s.winner < 0; t += DT) s.step(); return done() }
  const walk = (s: Sim, seconds: number) => { for (let t = 0; t < seconds; t += DT) s.step() }
  const men = (s: Sim, k: number, w: Tactic) => [...s.squad.keys()].filter(i => s.squad[i] === k && s.tactics.post[i] === w && s.state[i] === St.Fight)
  const mean = (list: number[], f: (i: number) => number) => list.reduce((a, i) => a + f(i), 0) / list.length
  const led = { lead: true }, wall = { lead: true, shield: true }
  const archers = () => at(1, 1, 'arco', 60, 40, 40), riders = (n = 45) => at(1, 1, 'espada', n, 48, 50, { mount: 'horse' })
  const withdrawal = (seed = 1) => field([at(0, 0, 'espada', 150, -16, 40, led), at(1, 1, 'espada', 250, 16, 46), at(2, 0, 'arco', 100, -39, 40)], seed)

  it('R95 con un oficial a la vista cada tropa elige según lo que tiene delante; sin él, o si cae, ninguna', () => {
    const cases: [Squad, Squad, Tactic][] = [
      [at(0, 0, 'espada', 90, -30, 30, wall), archers(), Tactic.Wall],
      [at(0, 0, 'pica', 100, -10, 24, led), riders(), Tactic.Square],
      [at(0, 0, 'espada', 90, -30, 30, led), archers(), Tactic.None], // sin escudos no hay muro
      [at(0, 0, 'pica', 100, -10, 24, led), at(1, 1, 'espada', 60, 48, 50), Tactic.None], // ni cuadro sin caballería
    ]
    for (const [a, b, want] of cases) {
      const s = field([a, b]); walk(s, 3)
      expect(kind(s), `${a.weapon} contra ${b.weapon}`).toBe(want)
      const alone = field([{ ...a, lead: false }, b]); walk(alone, 3)
      expect(kind(alone)).toBe(Tactic.None); expect(alone.tactics.post.some(Boolean)).toBe(false)
    }
    const s = field([at(0, 0, 'espada', 90, -30, 30, wall), archers()]); walk(s, 3)
    expect(men(s, 0, Tactic.Wall).length).toBeGreaterThan(70)
    for (let i = 0; i < s.n; i++) if (s.rank[i]) s.state[i] = St.Dead
    walk(s, 1.5)
    expect(kind(s)).toBe(Tactic.None); expect(s.tactics.post.some(Boolean)).toBe(false)
  })
  it('R95 quien no ve al oficial no obedece', () => {
    const s = field([at(0, 0, 'espada', 90, -30, 30, wall), archers()])
    const far = [...s.squad.keys()].filter(i => !s.squad[i] && !s.rank[i]).slice(0, 5)
    for (const i of far) { s.x[i] = -50; s.z[i] = 42 }
    walk(s, 3)
    expect(kind(s)).toBe(Tactic.Wall)
    for (const i of far) expect(s.tactics.post[i]).toBe(Tactic.None)
  })
  it('R95 ninguna táctica dura un suspiro ni se repite sin parar, y nadie se queda formando', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const side = (team: 0 | 1, s: number, id: number) => [at(id, team, 'pica', 50, s * 20, 40, led), at(id + 1, team, 'espada', 90, s * 31, 44, wall), at(id + 2, team, 'espada', 30, s * 42, 44, { ...led, mount: 'horse' }), at(id + 3, team, 'arco', 50, s * 52, 40, led)]
      const s = field([...side(0, -1, 0), ...side(1, 1, 4)], seed), changes = s.cfg.squads.map(() => 0), last = s.cfg.squads.map(() => 0)
      while (s.winner < 0 && s.time < 300) { s.step(); s.cfg.squads.forEach((_, k) => { if (kind(s, k) !== last[k]) { changes[k]++; last[k] = kind(s, k) } }) }
      expect(s.winner, `semilla ${seed}`).toBeGreaterThanOrEqual(0)
      expect(Math.max(...changes)).toBeLessThan(11)
    }
  }, 60000)
  it('R96 el muro cierra filas de cara al enemigo y avanza sin deshacerse', () => {
    const s = field([at(0, 0, 'espada', 90, -30, 30, wall), archers()]), x0 = mean([...Array(90).keys()], i => s.x[i])
    walk(s, 9)
    const all = men(s, 0, Tactic.Wall)
    expect(all.length).toBeGreaterThan(60)
    expect(mean(all, i => Math.sin(s.heading[i]))).toBeGreaterThan(0.95)
    expect(mean(all, i => { const [x, z] = s.tactics.spot(i); return Math.hypot(x - s.x[i], z - s.z[i]) })).toBeLessThan(0.8)
    expect(mean(all, i => Math.min(...all.filter(j => j !== i).map(j => Math.hypot(s.x[i] - s.x[j], s.z[i] - s.z[j]))))).toBeLessThan(0.95)
    expect(mean(all, i => s.x[i])).toBeGreaterThan(x0 + 8)
  })
  it('R96 los escudos solapados paran más, también por el flanco, pero no por la espalda; y aguantan mejor a un caballo', () => {
    const s = field([at(0, 0, 'espada', 20, -30, 10, wall), archers()]), u = s as unknown as { blocks(i: number, c: number, dx: number, dz: number): boolean; trample(b: unknown, v: number): void }
    s.heading[0] = 0
    const rate = (post: Tactic, dx: number, dz: number) => { s.tactics.post[0] = post; let k = 0; for (let j = 0; j < 4000; j++) if (u.blocks(0, 0.5, dx, dz)) k++; return k / 4000 }
    expect(rate(Tactic.None, 0, -1)).toBeCloseTo(0.5, 1)
    expect(rate(Tactic.Wall, 0, -1)).toBeGreaterThan(0.7)
    expect(rate(Tactic.None, 1, 0)).toBe(0); expect(rate(Tactic.Wall, 1, 0)).toBeGreaterThan(0.7)
    expect(rate(Tactic.Wall, 0, 1)).toBe(0)
  })
  it('R96 el muro sirve contra flechas y espadas, pero las bombas hacen estragos en él', () => {
    // Los que siguen en pie tras una misma explosión, según estén en el muro o sueltos.
    const standing = (post: boolean) => {
      let k = 0
      for (let seed = 1; seed <= 8; seed++) {
        const s = field([at(0, 0, 'espada', 90, -30, 40, wall), archers()], seed, { tactics: [post, true] }); walk(s, 6)
        const own = [...Array(90).keys()], x = mean(own, i => s.x[i]), z = mean(own, i => s.z[i])
        const before = own.filter(i => s.state[i] === St.Fight && !s.air[i]).length
        ;(s as unknown as { explode(x: number, y: number, z: number, w: unknown, team: number): void }).explode(x, 0, z, WEAPONS.find(w => w.id === 'canon-granada')!, 1)
        k += before - own.filter(i => s.state[i] === St.Fight && !s.air[i]).length
      }
      return k
    }
    expect(standing(true)).toBeGreaterThan(standing(false) * 1.2)
    const wins = (tactics: [boolean, boolean]) => { let k = 0; for (let seed = 1; seed <= 8; seed++) if (run(field([at(0, 0, 'espada', 100, -20, 30, wall), at(1, 1, 'espada', 140, 20, 36)], seed, { tactics }), 200).winner === 0) k++; return k }
    expect(wins([true, true])).toBeGreaterThan(wins([false, false]) + 2)
  }, 60000)
  it('R97 el cuadro mira hacia fuera por los cuatro lados, con las picas alrededor y los jefes en medio', () => {
    const s = field([at(0, 0, 'pica', 110, -10, 24, led), riders()]); walk(s, 4.5)
    const all = men(s, 0, Tactic.Square), o = s.tactics.orders[0]!
    expect(all.length).toBeGreaterThan(95)
    const out = (i: number) => { const dx = s.x[i] - o.x, dz = s.z[i] - o.z, d = Math.hypot(dx, dz) || 1; return (Math.sin(s.heading[i]) * dx + Math.cos(s.heading[i]) * dz) / d }
    const rest = all.filter(i => !s.rank[i])
    expect(mean(rest, out)).toBeGreaterThan(0.5) // en un cuadro perfecto de tres filas, 0,8
    for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) expect(rest.filter(i => Math.sin(s.heading[i]) * sx + Math.cos(s.heading[i]) * sz > 0.8).length, `${sx} ${sz}`).toBeGreaterThan(15)
    for (const i of all.filter(i => s.rank[i])) expect(Math.hypot(s.x[i] - o.x, s.z[i] - o.z)).toBeLessThan(2.5)
  })
  it('R97 la caballería se estrella contra el cuadro, y arrolla a los mismos piqueros sin mando; si no se acerca, lo deshacen', () => {
    const wins = (tactics: [boolean, boolean]) => { let k = 0; for (let seed = 1; seed <= 10; seed++) if (run(field([at(0, 0, 'pica', 90, -20, 30, led), at(1, 1, 'espada', 100, 30, 40, { mount: 'horse' })], seed, { tactics }), 200).winner === 0) k++; return k }
    expect(wins([true, true])).toBeGreaterThan(wins([false, false]) + 2)
    const s = field([at(0, 0, 'pica', 100, -10, 24, led), riders()])
    const still = () => { for (let i = 100; i < s.n; i++) { s.x[i] = 45; s.z[i] = (i - 122) * 1.5; if (s.mount[i]) { s.mount[i]!.x = s.x[i]; s.mount[i]!.z = s.z[i] } } }
    for (let t = 0; t < 4; t += DT) { still(); s.step() }
    expect(kind(s)).toBe(Tactic.Square)
    for (let t = 0; t < 24; t += DT) { still(); s.step() }
    expect(kind(s)).not.toBe(Tactic.Square)
  }, 60000)
  it('R98 en apuros retrocede de cara al enemigo, hacia los suyos, y no cuenta como huida', () => {
    const s = withdrawal()
    expect(until(s, 40, () => kind(s) === Tactic.Retreat)).toBe(true)
    expect(s.counts[0].fight).toBeLessThan(250) // antes ha perdido gente
    walk(s, 2)
    const all = men(s, 0, Tactic.Retreat), x0 = s.tactics.orders[0]!.x, fled = s.counts[0].flee
    expect(all.length).toBeGreaterThan(60)
    const loose = all.filter(i => s.mate[i] < 0)
    expect(mean(loose, i => Math.sin(s.heading[i]))).toBeGreaterThan(0.6)
    walk(s, 5)
    expect(s.tactics.orders[0]!.x).toBeLessThan(x0 - 4)
    expect(mean(men(s, 0, Tactic.Retreat), i => s.x[i])).toBeLessThan(x0 - 2)
    expect(s.counts[0].flee - fled).toBeLessThan(15)
    for (const i of men(s, 0, Tactic.Retreat)) expect(s.state[i]).toBe(St.Fight)
  })
  it('R98 ceder terreno desgasta menos, pero no dura siempre ni se intenta contra jinetes', () => {
    const s = withdrawal(), u = s as unknown as { wear(i: number, a: number, side?: number): void }
    s.guard[0] = s.guard[1] = 1; s.tactics.post[1] = Tactic.Retreat
    u.wear(0, 0.4); u.wear(1, 0.4)
    expect(1 - s.guard[1]).toBeLessThan((1 - s.guard[0]) * 0.9)
    s.tactics.post[1] = Tactic.None
    until(s, 40, () => kind(s) === Tactic.Retreat)
    expect(until(s, 18, () => kind(s) !== Tactic.Retreat)).toBe(true)
    const h = field([at(0, 0, 'espada', 120, -20, 40, led), at(1, 1, 'espada', 100, 30, 50, { mount: 'horse' })])
    expect(until(h, 60, () => kind(h) === Tactic.Retreat)).toBe(false)
  })
  const line = (seed = 1, back: Extra = led) => field([at(0, 0, 'espada', 120, -12, 44), at(1, 1, 'espada', 150, 12, 44), at(2, 0, 'espada', 60, -28, 26, back)], seed)
  it('R99 la tropa que tiene otra delante espera detrás sin pelear, y acude entera cuando la línea se abre', () => {
    const s = line(), own = [...s.squad.keys()].filter(i => s.squad[i] === 2)
    expect(kind(s, 2)).toBe(Tactic.Reserve)
    walk(s, 5)
    const front = [...Array(120).keys()].filter(i => s.state[i] === St.Fight)
    expect(front.filter(i => s.mate[i] >= 0).length).toBeGreaterThan(20)
    expect(kind(s, 2)).toBe(Tactic.Reserve); expect(own.filter(i => s.mate[i] >= 0)).toHaveLength(0)
    expect(mean(front, i => s.x[i]) - mean(own, i => s.x[i])).toBeGreaterThan(9)
    // Se abre un hueco en un extremo de la línea: acude por él mucho antes de que falte un tercio de los de delante.
    for (const i of front) if (s.z[i] > 15) s.state[i] = St.Dead
    expect(until(s, 4, () => kind(s, 2) !== Tactic.Reserve)).toBe(true)
    expect(front.filter(i => s.state[i] === St.Fight).length).toBeGreaterThan(120 * 0.7)
    walk(s, 2)
    expect(own.filter(i => s.errand[i] >= 0 || s.mate[i] >= 0).length).toBeGreaterThan(15)
    walk(s, 5)
    expect(mean(own.filter(i => s.state[i] === St.Fight), i => s.z[i])).toBeGreaterThan(4)
  })
  it('R99 sin mando nadie guarda reserva, y con él nunca se queda mirando hasta el final', () => {
    expect(kind(line(1, {}), 2)).toBe(Tactic.None)
    for (let seed = 1; seed <= 6; seed++) { const s = line(seed); expect(until(s, 45, () => kind(s, 2) !== Tactic.Reserve), `semilla ${seed}`).toBe(true) }
  })
})

describe('caballeros y caballos desbocados', () => {
  type Inner = { hurt(i: number, d: number, l: number, x: number, z: number, p?: string): void; unseat(i: number): void; stampede(b: object): void; din(x: number, z: number): number }
  const inner = (s: Sim) => s as unknown as Inner
  const horsemen = (team: 0 | 1, count: number, x: number, extra: Partial<Squad> = {}): Squad => ({ id: team, team, weapon: 'espada', count, mount: 'horse', rect: { x0: x - 8, z0: -25, x1: x + 8, z1: 25 }, ...extra })
  const foot = (team: 0 | 1, weapon: string, count: number, x: number, wide = 25, extra: Partial<Squad> = {}): Squad => ({ id: 5 + team, team, weapon, count, rect: { x0: x - 5, z0: -wide, x1: x + 5, z1: wide }, ...extra })
  const make = (squads: Squad[], extra: Partial<BattleConfig> = {}) => new Sim({ squads, friendlyFire: true, fleeRatio: 2, seed: 7, ...extra })
  /** Un caballo ya desbocado que corre hacia +x desde `x`, con quien haga falta delante. */
  const loose = (men: Squad[], x = -30, extra: Partial<BattleConfig> = {}) => {
    const s = make([horsemen(0, 1, x), ...men], extra), b = s.beasts[0]
    inner(s).unseat(0)
    s.state[0] = St.Dead; s.x[0] = -50; s.z[0] = -40
    b.x = x; b.z = 0; b.heading = Math.PI / 2; b.vx = 9; b.vz = 0
    inner(s).stampede(b)
    b.gx = HALF_X; b.gz = 0
    return { s, b }
  }

  it('R106 malherido, el jinete sigue en la silla y se retira a caballo; solo cae si muere o agoniza', () => {
    const s = make([horsemen(0, 200, -30), foot(1, 'punos', 5, 40)])
    for (let i = 0; i < 200; i++) { s.hp[i] = 60; inner(s).hurt(i, 35, 0, 1, 0, 'rider') }
    let held = 0
    for (let i = 0; i < 200; i++) {
      if (s.state[i] === St.Wounded) throw new Error('jinete malherido descabalgado')
      if (s.state[i] >= St.Dying) expect(s.mount[i]).toBeNull()
      else { expect(s.mount[i]).not.toBeNull(); if (s.state[i] === St.Flee) held++ }
    }
    expect(held).toBeGreaterThan(60)
    // Y esos se alejan al galope, montados.
    const who = s.state.findIndex(v => v === St.Flee), x = s.x[who]
    for (let t = 0; t < 2; t += DT) s.step()
    expect(x - s.x[who]).toBeGreaterThan(5)
  })

  it('R106 en una batalla mixta no acaban casi todos los caballos sin jinete', () => {
    let stray = 0, all = 0
    for (let seed = 1; seed <= 4; seed++) {
      const side = (t: 0 | 1): Squad[] => { const s = t ? 1 : -1; return [foot(t, 'espada', 120, s * 18), horsemen(t, 50, s * 34), foot(t, 'arco', 60, s * 48)] }
      const s = run(make([...side(0), ...side(1)], { seed, friendlyFire: false }), 300)
      stray += s.beasts.filter(b => b.rider < 0 && !b.dead && !b.gone).length; all += s.beasts.length
    }
    expect(stray / all).toBeLessThan(0.4)
  }, 30000)

  it('R107 los primeros en chocar salen despedidos, con suerte dispar; al paso, no', () => {
    const shock = (v: number, armor: Squad['armor'] = 'none') => {
      const fate = [0, 0, 0, 0, 0, 0]
      let far = 0, high = 0
      for (let seed = 1; seed <= 900; seed++) {
        const s = make([horsemen(0, 1, -20), foot(1, 'punos', 1, 5, 25, { armor })], { seed }), b = s.beasts[0]
        s.x[1] = 0; s.z[1] = 0; s.heading[1] = -Math.PI / 2; s.x[0] = b.x = -1.2; s.z[0] = b.z = 0
        b.heading = Math.PI / 2
        ;(s as unknown as { buildGrid(): void }).buildGrid()
        ;(s as unknown as { trample(b: object, v: number): void }).trample(b, v)
        fate[s.state[1]]++
        if (!s.air[1]) continue
        s.x[0] = -40; s.cool.fill(99); if (s.mount[0]) b.x = -40
        for (let t = 0; t < 2 && s.air[1]; t += DT) { s.step(); high = Math.max(high, s.y[1]) }
        far += s.x[1] / 900
      }
      return { fate, far, high }
    }
    const gallop = shock(9), walk = shock(4)
    expect(gallop.fate[St.Dead]).toBeGreaterThan(120); expect(gallop.fate[St.Dying]).toBeGreaterThan(105)
    expect(gallop.fate[St.Wounded]).toBeGreaterThan(150); expect(gallop.fate[St.Fight]).toBeGreaterThan(120)
    expect(gallop.far).toBeGreaterThan(1.2); expect(gallop.far).toBeLessThan(6); expect(gallop.high).toBeGreaterThan(0.4)
    expect(walk.far).toBe(0); expect(walk.fate[St.Dead] + walk.fate[St.Dying]).toBeLessThan(135)
    const plate = shock(9, 'heavy').fate
    expect(plate[St.Dead] + plate[St.Dying]).toBeLessThan((gallop.fate[St.Dead] + gallop.fate[St.Dying]) * 0.85)
  })

  it('R108 cuanto mayor es el fragor, más caballos sueltos se desbocan; lejos de la lucha, ninguno', () => {
    const bolted = (men: number) => {
      let k = 0
      for (let seed = 1; seed <= 6; seed++) {
        const s = make([horsemen(0, 20, 0), foot(1, 'punos', Math.max(1, men), men ? 0 : 55, 10)], { seed })
        for (let i = 0; i < 20; i++) { inner(s).unseat(i); s.state[i] = St.Dead; s.beasts[i].x = (i % 5) * 2 - 4; s.beasts[i].z = Math.floor(i / 5) * 2 - 4 }
        for (let t = 0; t < 1.5; t += DT) { for (let i = 20; i < s.n; i++) { s.cool[i] = 9; s.timer[i] = 1 } s.step() }
        k += s.beasts.filter(b => b.bolt).length
      }
      return k / 120
    }
    const calm = bolted(0), few = bolted(8), many = bolted(80)
    expect(calm).toBe(0)
    expect(few).toBeGreaterThan(0); expect(many).toBeGreaterThan(few + 0.15); expect(many).toBeLessThan(1)
  })
  it('R108 una explosión cercana puede desbocarlo; ni al montado ni al que ya se ha calmado', () => {
    const s = make([horsemen(0, 60, 0), foot(1, 'punos', 1, 55)])
    for (let i = 0; i < 40; i++) inner(s).unseat(i)
    s.beasts.forEach((b, i) => { b.x = 8 + (i % 3) * 0.1; b.z = 0; if (i >= 20) b.panic = 0 })
    ;(s as unknown as { explode(x: number, y: number, z: number, w: unknown, t: number): void }).explode(0, 0, 0, WEAPONS.find(w => w.id === 'canon-granada'), 1)
    const n = s.beasts.slice(0, 20).filter(b => b.bolt).length
    expect(n).toBeGreaterThan(3); expect(n).toBeLessThan(18)
    expect(s.beasts.slice(20).some(b => b.bolt)).toBe(false)
  })

  it('R109 derriba a todos a su paso, de los dos bandos, aun sin daño amigo', () => {
    const felled = [0, 0]
    for (let seed = 1; seed <= 10; seed++) {
      const { s, b } = loose([foot(0, 'punos', 6, 0), foot(1, 'punos', 6, 10)], -20, { friendlyFire: false, seed })
      for (let i = 1; i < s.n; i++) { s.x[i] = i <= 6 ? i * 1.5 : i * 1.5 + 3; s.z[i] = (i % 3 - 1) * 0.4; s.cool[i] = 99 }
      const down = new Set<number>()
      for (let t = 0; t < 5 && !b.gone; t += DT) {
        for (let i = 1; i < s.n; i++) if (!down.has(i)) { s.x[i] = i <= 6 ? i * 1.5 : i * 1.5 + 3; s.z[i] = (i % 3 - 1) * 0.4; s.cool[i] = 99; s.mate[i] = -1 }
        s.step()
        for (let i = 1; i < s.n; i++) if (s.air[i] || s.timer[i] > 0 || s.state[i] >= St.Wounded) down.add(i)
      }
      for (const i of down) felled[s.team[i]]++
    }
    expect(felled[0]).toBeGreaterThan(40); expect(felled[1]).toBeGreaterThan(40)
  })

  it('R110 quien lo tiene de cara lo golpea; al pasar de largo lo deja ir y nadie lo persigue', () => {
    const face = (side: number, weapon = 'espada') => {
      let harm = 0
      for (let seed = 1; seed <= 20; seed++) {
        const { s, b } = loose([foot(1, weapon, 1, 0)], 0, { seed })
        s.x[1] = side * 1.8; s.z[1] = 0; s.cool[1] = 0; b.cool = 9
        ;(s as unknown as { buildGrid(): void }).buildGrid()
        for (let k = 0; k < 20; k++) { s.lunge[1] = 0; (s as unknown as { fend(b: object): void }).fend(b) }
        harm += b.kind.hp - b.hp
      }
      return harm
    }
    expect(face(1)).toBeGreaterThan(300); expect(face(1, 'arco')).toBeGreaterThan(100)
    expect(face(-1)).toBe(0)
    // También en plena batalla, sin que nadie se lo mande.
    let met = 0
    for (let seed = 1; seed <= 10; seed++) {
      const { s, b } = loose([foot(1, 'pica', 6, 0, 2)], -14, { seed })
      for (let t = 0; t < 3 && !b.dead; t += DT) { b.cool = 9; for (let i = 1; i < s.n; i++) s.cool[i] = Math.min(s.cool[i], 0.2); s.step() }
      if (b.hp < b.kind.hp) met++
    }
    expect(met).toBeGreaterThan(5)
    // Los que quedan atrás no corren tras él: siguen hacia su enemigo.
    const { s, b } = loose([foot(1, 'espada', 10, -10), foot(0, 'punos', 10, -45)], 0)
    for (let i = 1; i <= 10; i++) s.x[i] = -4
    for (let t = 0; t < 4; t += DT) s.step()
    expect(b.x).toBeGreaterThan(25)
    for (let i = 1; i <= 10; i++) expect(s.x[i]).toBeLessThan(0)
  })

  for (const escape of [true, false]) it(`R111 R02 siempre sale del escenario ${escape ? '' : 'aunque no se pueda escapar '}y no cuenta como huido`, () => {
    for (let seed = 1; seed <= 12; seed++) {
      const terrain = new Terrain({ seed, relief: 0.6, trees: 110, rocks: 36, houses: 10 })
      const s = make([horsemen(0, 12, 0), foot(1, 'punos', 1, 50)], { seed, terrain, escape })
      for (let i = 0; i < 12; i++) { inner(s).unseat(i); s.state[i] = St.Dead; const b = s.beasts[i]; b.heading = i * 0.5; inner(s).stampede(b) }
      s.winner = 1 // también después de acabar
      for (let t = 0; t < 40; t += DT) {
        s.step()
        for (const b of s.beasts) if (Math.abs(b.x) > HALF_X || Math.abs(b.z) > HALF_Z) throw new Error('fuera sin haber salido por el borde')
      }
      expect(s.beasts.every(b => b.gone || b.dead), `semilla ${seed}`).toBe(true)
      expect(s.beasts.filter(b => b.gone).length).toBe(12)
      expect(s.counts[0].gone).toBe(0)
    }
  }, 20000)
  it('R111 un caballo desbocado no retrasa el final', () => {
    const { s, b } = loose([foot(1, 'espada', 3, 0), foot(0, 'punos', 1, 45)])
    s.state[4] = St.Dead
    s.step()
    expect(b.gone).toBe(false); expect(s.winner).toBe(1)
  })
})
