/** El clima en la batalla: qué cambia con cada uno, y que despejado no cambia nada. */
import { describe, expect, it } from 'vitest'
import type { Squad } from '../src/sim/formation'
import { Sim, St, type BattleConfig } from '../src/sim/sim'
import { Terrain } from '../src/sim/terrain'
import { WEAPONS, weaponIndex } from '../src/sim/weapons'
import { DRIFT, WEATHER, type WeatherId } from '../src/sim/weather'

type Extra = Partial<Omit<Squad, 'id' | 'team' | 'rect'>>
const troop = (team: 0 | 1, weapon: string, count: number, x: number, wide: number, extra: Extra = {}): Omit<Squad, 'id'> => ({ team, weapon, count, rect: { x0: x - 2, x1: x + 2, z0: -wide / 2, z1: wide / 2 }, ...extra })
const field = (weather: WeatherId | undefined, squads: Omit<Squad, 'id'>[], extra: Partial<BattleConfig> = {}) => new Sim({ squads: squads.map((q, id) => ({ ...q, id })), friendlyFire: true, fleeRatio: 2, seed: 5, weather, ...extra })
const walk = (s: Sim, seconds: number, each?: () => void) => { for (let t = 0; t < seconds * 30 && s.winner < 0; t++) { s.step(); each?.() } return s }
const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length
const ids = (s: Sim, squad: number) => [...s.squad.keys()].filter(i => s.squad[i] === squad)

describe('despejado', () => {
  it('R100 sin elegir clima, o despejado, la batalla es la misma; con cualquier otro cambia', () => {
    const play = (w?: WeatherId) => {
      const s = field(w, [troop(0, 'espada', 40, -20, 40), troop(0, 'arco', 30, -30, 40), troop(1, 'rifle', 15, 30, 40), troop(1, 'espada', 40, 20, 40, { mount: 'horse' })])
      walk(s, 12)
      return [...s.x, ...s.z, ...s.hp, ...s.fatigue].reduce((h, v, i) => (h * 31 + v * (i + 1)) % 1e9, 7)
    }
    const calm = play()
    expect(play('clear')).toBe(calm)
    for (const w of WEATHER.slice(1)) expect(play(w.id), w.name).not.toBe(calm)
  })
})

describe('barro', () => {
  /** Lo que avanza y lo que se cansa una tropa sola en 8 segundos, lejos del enemigo. */
  const trek = (w: WeatherId, extra: Extra = {}, weapon = 'espada', road = false) => {
    const terrain = new Terrain({ seed: 1, relief: 0, trees: 0, rocks: 0, houses: 0, paths: road ? [[{ x: -60, z: 0 }, { x: 60, z: 0 }]] : [] })
    const s = field(w, [troop(0, weapon, 4, -50, 3, extra), troop(1, 'punos', 1, 55, 1)], { terrain }), own = ids(s, 0), from = mean(own.map(i => s.x[i]))
    walk(s, 8)
    return { gone: mean(own.map(i => s.x[i])) - from, tired: mean(own.map(i => s.fatigue[i])) }
  }
  const drag = (w: WeatherId, extra?: Extra, weapon?: string) => trek(w, extra, weapon).gone / trek('clear', extra, weapon).gone

  it('R101 el barro frena: más a los caballos y a las armaduras pesadas que a quien va a pie y ligero; la lluvia, menos', () => {
    const foot = drag('mud'), horse = drag('mud', { mount: 'horse' }), heavy = drag('mud', { armor: 'heavy' })
    expect(foot).toBeGreaterThan(0.78); expect(foot).toBeLessThan(0.92)
    expect(horse).toBeLessThan(foot - 0.07); expect(heavy).toBeLessThan(foot - 0.07)
    expect(drag('mud', { mount: 'horse', armor: 'heavy' })).toBeLessThan(horse - 0.03)
    const wet = drag('rain')
    expect(wet).toBeGreaterThan(foot + 0.03); expect(wet).toBeLessThan(0.97)
    expect(drag('storm')).toBeLessThan(wet - 0.01)
    for (const w of ['wind', 'fog'] as const) expect(drag(w), w).toBeCloseTo(1, 2)
  })

  it('R101 el barro cansa, y más a caballo y con armadura pesada', () => {
    const toll = (extra: Extra) => {
      const spent = (w: WeatherId) => {
        // Diez segundos corriendo sin parar, todos al mismo paso: el que se lleva en el barro cuando se corre a 4 m/s en firme.
        const s = field(w, [troop(0, 'espada', 30, -45, 40, extra), troop(1, 'punos', 30, 45, 40)]), own = ids(s, 0), guts = s as unknown as { tire(i: number): void; footing(i: number): number }
        for (let t = 0; t < 300; t++) for (const i of own) { s.vx[i] = (extra.mount ? 8 : 4) * guts.footing(i); s.vz[i] = 0; guts.tire(i) }
        return mean(own.map(i => s.fatigue[i]))
      }
      return spent('mud') / spent('clear') - 1
    }
    const foot = toll({}), heavy = toll({ armor: 'heavy' }), horse = toll({ mount: 'horse' })
    expect(foot).toBeGreaterThan(0.2)
    expect(heavy).toBeGreaterThan(foot * 1.2); expect(horse).toBeGreaterThan(foot * 1.2)
  })

  it('R101 los caminos siguen firmes', () => {
    expect(trek('mud', {}, 'espada', true).gone).toBeGreaterThan(trek('clear', {}, 'espada', true).gone * 0.98)
    expect(trek('mud', {}, 'espada', true).gone).toBeGreaterThan(trek('mud').gone * 1.2)
  })
})

/** Un tirador contra un blanco quieto al que no se puede matar: disparos hechos y daño que causan. */
function range(weather: WeatherId, weapon: string, far: number, seconds: number, extra: Partial<BattleConfig> = {}) {
  const s = field(weather, [troop(0, weapon, 12, -far / 2, 36), troop(1, 'punos', 12, far / 2, 36)], { tactics: [false, false], ...extra })
  let shots = 0, hurt = 0
  const x = [...s.x], z = [...s.z], was = [...s.ammo]
  walk(s, seconds, () => {
    s.stuck.length = 0
    for (let i = 0; i < s.n; i++) {
      s.x[i] = x[i]; s.z[i] = z[i]; s.vx[i] = s.vz[i] = 0; s.dread[i] = 0
      if (s.ammo[i] < was[i]) { shots += was[i] - s.ammo[i]; was[i] = s.ammo[i] }
      if (s.hp[i] < 100) { hurt += 100 - s.hp[i]; s.hp[i] = 100 }
      if (s.state[i] !== St.Fight) { s.state[i] = St.Fight; s.tilt[i] = 0 }
    }
  })
  return { shots, hurt }
}

describe('lluvia', () => {
  it('R102 los arcos mojados hacen menos daño por flecha', () => {
    const dry = range('clear', 'arco', 24, 60), wet = range('rain', 'arco', 24, 60)
    expect(dry.shots).toBeGreaterThan(50); expect(wet.shots).toBeGreaterThan(50)
    expect(wet.hurt / wet.shots).toBeLessThan((dry.hurt / dry.shots) * 0.8)
  })

  it('R102 la pólvora mojada falla algunos disparos; los arcos y las lanzas no fallan ninguno', () => {
    const rate = (w: string) => range('rain', w, 20, 50).shots / range('clear', w, 20, 50).shots
    const rifle = rate('rifle')
    expect(rifle).toBeLessThan(0.9); expect(rifle).toBeGreaterThan(0.55)
    expect(rate('canon-bala')).toBeLessThan(0.95)
    expect(rate('arco')).toBeGreaterThan(0.93)
    for (const w of WEAPONS) expect(w.damp, w.id).toBeLessThan(0.5)
  })

  const wood = (weather: WeatherId, bearing = 0) => {
    const terrain = new Terrain({ seed: 5, relief: 0, trees: 110, rocks: 0, houses: 0 }), trees = terrain.props.filter(p => p.kind === 'tree')
    const s = field(weather, [troop(0, 'punos', 1, -58, 1), troop(1, 'punos', 1, 58, 1)], { terrain, bearing })
    const mid = trees.reduce((a, b) => (Math.hypot(a.x, a.z) < Math.hypot(b.x, b.z) ? a : b))
    return { s, trees, mid }
  }
  it('R102 con lluvia el fuego se propaga mucho menos y se apaga antes en el suelo', () => {
    const burnt = (w: WeatherId) => {
      let n = 0
      for (let seed = 1; seed <= 6; seed++) {
        const { s, trees } = wood(w)
        s.cfg.seed = seed
        for (const t of trees.filter((_, i) => i % 8 === seed)) s.ignite(t, 0)
        const lit = s.blazes.length
        for (let k = 0; k < 40 * 30; k++) { s.step(); s.x[0] = -58; s.x[1] = 58 }
        n += trees.filter(t => t.charred || s.blazes.some(b => b.prop === t)).length - lit
      }
      return n
    }
    const dry = burnt('clear')
    expect(dry).toBeGreaterThan(8); expect(burnt('rain')).toBeLessThan(dry * 0.6)
    const life = (w: WeatherId) => {
      const { s } = wood(w)
      const fire = WEAPONS[weaponIndex('catapulta-fuego')]
      ;(s as unknown as { explode(x: number, y: number, z: number, w: object, t: number): void }).explode(0, 0, 0, fire, 0)
      return s.blazes.find(b => !b.prop)!.life
    }
    expect(life('rain')).toBeLessThan(life('clear') * 0.7)
  })

  it('R103 el viento lleva el fuego hacia donde sopla', () => {
    let down = 0, up = 0
    for (let k = 0; k < 8; k++) {
      const bearing = (k * Math.PI) / 4, { s, trees, mid } = wood('wind', bearing)
      s.ignite(mid, 0)
      for (let t = 0; t < 60 * 30; t++) { s.step(); s.x[0] = -58; s.x[1] = 58 }
      for (const t of trees) if (t !== mid && (t.charred || s.blazes.some(b => b.prop === t))) ((t.x - mid.x) * Math.sin(bearing) + (t.z - mid.z) * Math.cos(bearing) > 0 ? down++ : up++)
    }
    expect(down).toBeGreaterThan(6); expect(down).toBeGreaterThan(up * 2)
  })
})

describe('viento', () => {
  /** Desvío medio, hacia donde sopla (de lado), de lo que cae al suelo. */
  const drift = (weather: WeatherId, weapon: string, bearing: number) => {
    const s = field(weather, [troop(0, weapon, 12, -20, 36), troop(1, 'punos', 12, 20, 36)], { bearing }), w = weaponIndex(weapon)
    const flown: number[] = []
    s.step()
    // Se lanza siempre recto hacia +x, sin nadie que apunte, para medir solo el viento.
    for (let k = 0; k < 20; k++) {
      s.shots = 1; s.sx[0] = -20; s.sy[0] = 1.5; s.sz[0] = 0; s.svx[0] = 14; s.svy[0] = 12; s.svz[0] = 0; s.sage[0] = 0; s.steam[0] = 0; s.sweapon[0] = w
      let last = 0
      for (let t = 0; t < 90 && s.shots; t++) { (s as unknown as { moveShots(): void }).moveShots(); if (s.shots) last = s.sz[0] }
      flown.push(last)
    }
    return mean(flown)
  }
  it('R103 el viento desvía lo que vuela hacia donde sopla: mucho las flechas, algo las granadas y casi nada las balas de cañón', () => {
    expect(drift('clear', 'arco', 0)).toBeCloseTo(0)
    const arrow = drift('wind', 'arco', 0)
    expect(arrow).toBeGreaterThan(2); expect(drift('wind', 'arco', Math.PI)).toBeCloseTo(-arrow, 3)
    const bomb = drift('wind', 'granada', 0)
    expect(bomb).toBeGreaterThan(0.3); expect(bomb).toBeLessThan(arrow * 0.5)
    expect(drift('wind', 'canon-bala', 0)).toBeLessThan(arrow * 0.15)
    expect(drift('storm', 'arco', 0)).toBeGreaterThan(1)
  })

  it('R103 los arqueros corrigen la puntería solo en parte: el viento de lado aparta sus flechas, pero mucho menos que si no contaran con él', () => {
    /** Por flecha, lo que cae a un lado del blanco, y lo que la habría apartado el viento sin corregir. */
    const off = (weather: WeatherId) => {
      const side: number[] = [], raw: number[] = []
      for (let seed = 1; seed <= 12; seed++) {
        const s = field(weather, [troop(0, 'arco', 1, -17, 1), troop(1, 'punos', 1, 17, 1)], { bearing: 0, seed })
        let z = 0, age = 0
        walk(s, 60, () => {
          s.x[0] = -17; s.x[1] = 17; s.z[0] = s.z[1] = 0; s.vx[1] = s.vz[1] = 0; s.hp[1] = 100; s.state[0] = s.state[1] = St.Fight
          if (s.shots) { z = s.sz[0]; age = s.sage[0] } else if (age) { side.push(z); raw.push((DRIFT * age * age) / 2); age = 0 }
        })
      }
      return { n: side.length, side: mean(side), raw: mean(raw), spread: mean(side.map(v => Math.abs(v))) }
    }
    const calm = off('clear'), gale = off('wind')
    expect(gale.n).toBeGreaterThan(60); expect(Math.abs(calm.side)).toBeLessThan(0.4)
    expect(gale.side).toBeGreaterThan(gale.raw * 0.25); expect(gale.side).toBeLessThan(gale.raw * 0.65)
    expect(gale.spread).toBeGreaterThan(calm.spread * 1.2)
  })
})

describe('niebla', () => {
  it('R104 con niebla solo se dispara de cerca, y quien no ve al enemigo avanza hasta verlo', () => {
    const first = (weather: WeatherId, weapon: string) => {
      const s = field(weather, [troop(0, weapon, 20, -28, 30), troop(1, 'punos', 20, 28, 30)])
      let far = 0
      for (let t = 0; t < 60 * 30 && !far; t++) {
        s.step()
        const i = ids(s, 0).find(i => s.lunge[i] > 0.9)
        if (i !== undefined) far = Math.min(...ids(s, 1).map(j => Math.hypot(s.x[j] - s.x[i], s.z[j] - s.z[i])))
      }
      return far
    }
    for (const w of ['rifle', 'arco']) {
      const far = first('fog', w)
      expect(far, w).toBeGreaterThan(10); expect(far, w).toBeLessThan(28)
      expect(first('clear', w), w).toBeGreaterThan(far + 5)
    }
  })

  it('R104 en la niebla nadie se queda perdido: todas las batallas se acaban', () => {
    const armies: [string, string][] = [['rifle', 'rifle'], ['arco', 'arco'], ['espada', 'arco'], ['canon-bala', 'espada'], ['catapulta', 'catapulta'], ['metralleta', 'canon']]
    for (const [k, [a, b]] of armies.entries()) for (const relief of [0, 1]) {
      const n = (w: string) => (WEAPONS[weaponIndex(w)].engine ? 4 : 30)
      const s = field('fog', [troop(0, a, n(a), -40, 50), troop(1, b, n(b), 40, 50)], { terrain: new Terrain({ seed: k + 3, relief, trees: 60, rocks: 10, houses: 4 }), seed: k + 1 })
      walk(s, 240)
      expect(s.winner, `${a} contra ${b}, relieve ${relief}`).toBeGreaterThanOrEqual(0)
    }
  })
})
