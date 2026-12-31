/** Lo que se dibuja, en un Chrome de verdad: escenas posadas, que no cambian aunque cambie el equilibrio del juego. */
import type { Page } from '@playwright/test'
import { detail, expect, look, open, option, pose, test, type Picture, type Troop } from './juego'
import { matches } from './comparar'

/** Celdas de la imagen que cambian de forma apreciable entre dos capturas. */
const changed = (a: Picture, b: Picture) => { let n = 0; for (let i = 0; i < a.data.length; i += 3) if (Math.max(...[0, 1, 2].map(k => Math.abs(a.data[i + k] - b.data[i + k]))) > 25) n++; return n }

test('R01 el tablero es blanco, tiene grosor y flota en negro', async ({ page }) => {
  await open(page, { still: true })
  await page.selectOption('#land', 'Llanura')
  const p = await look(page), at = (x: number, y: number) => p.data.slice((Math.round(y * p.h) * p.w + Math.round(x * p.w)) * 3, (Math.round(y * p.h) * p.w + Math.round(x * p.w)) * 3 + 3)
  for (const [x, y] of [[0.02, 0.02], [0.98, 0.02], [0.02, 0.97], [0.98, 0.97]]) expect(at(x, y)).toEqual([0, 0, 0])
  expect(Math.min(...at(0.5, 0.5))).toBeGreaterThan(235)
  // De arriba abajo por el centro: vacío, tablero blanco, canto gris y vacío.
  const column = Array.from({ length: p.h }, (_, r) => p.data[(r * p.w + (p.w >> 1)) * 3]), grey = column.filter(v => v > 90 && v < 215).length
  expect(column.filter(v => v > 235).length).toBeGreaterThan(p.h * 0.3)
  expect(grey, 'canto').toBeGreaterThan(2)
})

/** Celdas claramente rojas y claramente azules, los colores de partida de los dos bandos. */
const colours = (p: Picture) => {
  let red = 0, blue = 0
  for (let i = 0; i < p.data.length; i += 3) { const [r, g, b] = p.data.slice(i, i + 3); if (r > b + 35 && r > g + 35) red++; else if (b > r + 35 && b > g + 20) blue++ }
  return [red, blue]
}

for (const level of ['figuras', 'detallados'] as const) test(`R105 con cualquier clima se distingue a los dos bandos, de lejos y de cerca, con el detalle «${level}»`, async ({ page }) => {
  test.slow()
  await open(page, { still: true })
  await detail(page, level)
  for (const zoom of [1, 4]) {
    let clear = [0, 0]
    for (const weather of ['clear', 'rain', 'mud', 'wind', 'fog', 'storm']) {
      await page.selectOption('#weather', weather)
      await pose(page, 'Llanura', [{ team: 0, weapon: 'espada', count: 120, x: -8, z: 0, wide: 24 }, { team: 1, weapon: 'espada', count: 120, x: 8, z: 0, wide: 24 }], { zoom })
      const got = colours(await look(page, 400))
      if (weather === 'clear') { clear = got; expect(Math.min(...clear)).toBeGreaterThan(60) }
      else for (const t of [0, 1]) expect(got[t], `${weather}, zoom ${zoom}, bando ${t}`).toBeGreaterThan(clear[t] * 0.7)
    }
  }
})

test('R105 la lluvia y el viento corren con la batalla, y se paran con la pausa', async ({ page }) => {
  await open(page, { still: true })
  await page.selectOption('#land', 'Llanura')
  for (const weather of ['rain', 'wind']) {
    await page.selectOption('#weather', weather)
    await page.click('#start')
    const seen = () => page.evaluate(w => { const sky = (window.mb.view as unknown as { sky: Record<string, { geometry: { getAttribute(n: string): { array: Float32Array } } }> }).sky; return [...sky[w === 'rain' ? 'rain' : 'gusts'].geometry.getAttribute('position').array.slice(0, 60)] }, weather)
    const a = await seen()
    await page.evaluate(() => window.tick(4)); const b = await seen()
    expect(b).not.toEqual(a)
    await page.keyboard.press('Space'); await page.evaluate(() => window.tick(4)); const c = await seen()
    await page.evaluate(() => window.tick(4)); expect(await seen()).toEqual(c)
    await option(page, '#back')
  }
})

test('R13 R66 en pantalla cada bando es del color elegido, de cerca y de lejos', async ({ page }) => {
  await open(page, { still: true })
  await page.locator('input[type=color]').nth(0).fill('#00c000')
  await page.locator('input[type=color]').nth(1).fill('#e000e0')
  const men: Troop[] = [{ team: 0, weapon: 'punos', count: 8, x: -6, z: 0 }, { team: 1, weapon: 'punos', count: 8, x: 6, z: 0 }]
  for (const zoom of [6, 1]) {
    await pose(page, 'Llanura', men, { zoom })
    const p = await look(page, 400), half = { green: [0, 0], pink: [0, 0], other: 0 }
    for (let i = 0; i < p.data.length; i += 3) {
      const [r, g, b] = p.data.slice(i, i + 3), side = (i / 3) % p.w < p.w / 2 ? 0 : 1
      if (Math.max(r, g, b) - Math.min(r, g, b) < 60) continue
      if (g > r + 40 && g > b + 40) half.green[side]++
      else if (r > g + 40 && b > g + 40) half.pink[side]++
      else half.other++
    }
    const least = zoom > 1 ? 200 : 8
    expect(half.green[0], `verdes, zoom ${zoom}`).toBeGreaterThan(least); expect(half.green[1]).toBe(0)
    expect(half.pink[1], `rosas, zoom ${zoom}`).toBeGreaterThan(least); expect(half.pink[0]).toBe(0)
    expect(half.other).toBe(0)
  }
})

/** Cada cosa que pasa en la simulación tiene que verse: se compara la imagen con ella y sin ella. `least`: zonas que tienen que cambiar, algo más de la mitad de las que cambian hoy. */
const SEEN: [rule: string, what: string, least: number, add: () => void][] = [
  ['R18', 'una flecha en el aire', 14, () => { const { sim } = window.mb; sim.shots = 1; sim.sx[0] = 0; sim.sy[0] = 4; sim.sz[0] = 0; sim.svx[0] = 14; sim.svy[0] = 6; sim.sweapon[0] = 5 }],
  ['R18', 'una flecha clavada', 10, () => { window.mb.sim.stuck.push({ x: 0, y: 0, z: 0, vx: 9, vy: -9, vz: 0, weapon: 5 }) }],
  ['R24', 'una explosión', 800, () => { window.mb.sim.blasts.push({ x: 0, y: 0, z: 0, r: 5 }); window.mb.view.render(window.mb.sim, 1, 0.12) }],
  ['R19', 'la traza de una bala', 60, () => { window.mb.sim.tracers.push({ x: -4, y: 1.4, z: 0, tx: 4, ty: 1.4, tz: 0 }) }],
  ['R58', 'el fuego en el suelo', 200, () => { window.mb.sim.blazes.push({ x: 0, y: 0, z: 0, r: 2.5, prop: null, left: 5, life: 9, hp: 0, team: 0 }) }],
  ['R60', 'una pieza abandonada', 230, () => { window.mb.sim.relics.push({ weapon: 12, x: 0, z: 0, yaw: 1 }) }],
  ['R15', 'el contorno del rectángulo que se dibuja', 160, () => { window.mb.view.setOutline({ x0: -4, z0: -4, x1: 4, z1: 4 }) }],
  ['R07', 'el trazo del camino que se dibuja', 50, () => { window.mb.view.setTrace([{ x: -5, z: 0 }, { x: 5, z: 0 }]) }],
]
for (const [rule, what, least, add] of SEEN) test(`${rule} se ve ${what}`, async ({ page }) => {
  await open(page, { still: true })
  await pose(page, 'Llanura', [{ team: 0, weapon: 'punos', count: 1, x: -50, z: -40 }, { team: 1, weapon: 'punos', count: 1, x: 50, z: 40 }], { zoom: 7 })
  const without = await look(page, 220)
  expect(changed(without, await look(page, 220)), 'sin tocar nada no cambia').toBe(0)
  await page.evaluate(add)
  expect(changed(without, await look(page, 220))).toBeGreaterThanOrEqual(least)
})

test.describe('capturas', () => {
  const put = (page: Page, fn: (s: Window['mb']['sim'], T: Window['mb']['sim']['terrain']) => void) => page.evaluate(`(${fn})(window.mb.sim, window.mb.sim.terrain)`)

  test('R03 R06 R07 R10 una aldea con sus calles y tejados', async ({ page }, info) => {
    await open(page, { still: true })
    await pose(page, 'Aldea', [{ team: 0, weapon: 'espada', count: 40, x: -30, z: 0, wide: 20 }, { team: 1, weapon: 'espada', count: 40, x: 30, z: 0, wide: 20 }], { zoom: 1.5 })
    await matches(page, info, 'aldea')
  })

  test('R05 R58 edificios rotos, en ruinas y ardiendo, y árboles caídos y quemados', async ({ page }, info) => {
    await open(page, { still: true })
    await pose(page, 'Aldea', [{ team: 0, weapon: 'punos', count: 1, x: -55, z: 40 }, { team: 1, weapon: 'punos', count: 1, x: 55, z: 40 }], { zoom: 1.5 })
    await put(page, (s, T) => {
      const houses = T.props.filter(p => p.kind === 'house'), trees = T.props.filter(p => p.kind === 'tree')
      houses.forEach((p, k) => { if (k % 4 === 0) T.damage(p, p.hp * 0.6, 0); if (k % 4 === 1) T.damage(p, Infinity, 0); if (k % 4 === 2) s.ignite(p, 0) })
      trees.forEach((p, k) => { if (k % 3 === 0) T.damage(p, Infinity, k); if (k % 3 === 1) s.ignite(p, 0) })
      for (const b of s.blazes) { b.left = b.life * 0.5; b.prop!.charred = true }
      ;(window.mb.view as unknown as { land: { sync(): void } }).land.sync()
    })
    await matches(page, info, 'destrozos')
  })

  test('R66 R47 R20 R21 los gestos de los soldados, de cerca', async ({ page }, info) => {
    await open(page, { still: true })
    const rows = ['espada', 'espada', 'pica', 'arco', 'rifle', 'lanza', 'bazooka', 'granada', 'garrote']
    await pose(page, 'Llanura', rows.flatMap((weapon, k): Troop[] => [
      { team: 0, weapon, count: 7, x: -1.2, z: 0, shield: k === 1 }, { team: 1, weapon, count: 7, x: 1.2, z: 0, shield: k === 1 },
    ]), { zoom: 6 })
    await put(page, s => {
      s.time = 3.1
      for (let i = 0; i < s.n; i++) {
        const row = Math.floor(i / 14), k = i % 7, team = s.team[i], foe = team ? i - 7 : i + 7
        s.x[i] = s.px[i] = (row - 4) * 3.6 + (team ? 0.8 : -0.8); s.z[i] = s.pz[i] = (k - 3) * 2.6
        s.y[i] = s.py[i] = 0; s.heading[i] = team ? -Math.PI / 2 : Math.PI / 2; s.target[i] = foe; s.cool[i] = k ? 9 : 0
        if (k === 1) s.vx[i] = team ? -3 : 3 // andando
        if (k === 2) { s.mate[i] = foe; s.bout[i] = team; s.lunge[i] = team ? 0 : 1 } // batiéndose
        if (k === 3) { s.state[i] = 2; s.tilt[i] = s.ptilt[i] = 0.5 } // herido
        if (k === 4) { s.state[i] = 1; s.vx[i] = team ? 4 : -4; s.heading[i] *= -1 } // huyendo
        if (k === 5) { s.state[i] = team ? 3 : 4; s.tilt[i] = s.ptilt[i] = Math.PI / 2 } // moribundo y muerto
        if (k === 6) { s.air[i] = 1; s.y[i] = s.py[i] = 1; s.tilt[i] = s.ptilt[i] = 0.9 } // por los aires
      }
    })
    await matches(page, info, 'gestos')
  })

  test('R67 los mismos soldados con el detalle sencillo son barras', async ({ page }, info) => {
    await open(page, { still: true })
    await detail(page, 'sencillo')
    await pose(page, 'Llanura', [
      { team: 0, weapon: 'espada', count: 8, x: -4, z: 0, shield: true }, { team: 1, weapon: 'pica', count: 8, x: 0, z: 0 },
      { team: 0, weapon: 'arco', count: 4, x: 5, z: 0, mount: 'horse' },
    ], { zoom: 7 })
    await matches(page, info, 'sencillo')
  })

  test('R68 la ropa de cada época, de frente', async ({ page }, info) => {
    await open(page, { still: true })
    await detail(page, 'vestidos')
    const eras = [['punos', 'garrote'], ['espada', 'pica', 'lanza', 'arco'], ['canon-bala'], ['rifle', 'canon-granada'], ['metralleta', 'bazooka', 'granada']]
    // Cuatro de cada arma, para que se vea la variedad.
    await pose(page, 'Llanura', eras.flat().flatMap((weapon, k): Troop[] => [{ team: (k % 2) as 0 | 1, weapon, count: 4, x: 0, z: 0 }]), { zoom: 7.5 })
    await put(page, s => {
      window.mb.view.yaw = -0.15; window.mb.view.pitch = 0.5
      const seen: Record<string, number> = {}, order: number[] = []
      for (let i = 0; i < s.n; i++) {
        const w = s.weapon[i]
        if (!order.includes(w)) order.push(w)
        order.sort((a, b) => a - b)
        const k = (seen[w] = (seen[w] ?? -1) + 1)
        s.z[i] = s.pz[i] = k * 1.7; s.vx[i] = s.vz[i] = 0; s.heading[i] = -0.25; s.cool[i] = 9
      }
      for (let i = 0; i < s.n; i++) s.x[i] = s.px[i] = (order.indexOf(s.weapon[i]) - (order.length - 1) / 2) * 1.5
      window.mb.view.look.set(0, 0, 1.5); s.time = 1
    })
    await matches(page, info, 'ropa')
  })

  test('R115 los detallados, de cerca', async ({ page }, info) => {
    await open(page, { still: true })
    await detail(page, 'detallados')
    const arms: [string, Partial<Troop>][] = [['garrote', {}], ['espada', { shield: true, armor: 'heavy' }], ['pica', { armor: 'light' }], ['arco', {}], ['rifle', {}], ['metralleta', { armor: 'light' }], ['bazooka', {}]]
    await pose(page, 'Llanura', arms.map(([weapon, extra], k): Troop => ({ team: (k % 2) as 0 | 1, weapon, count: 3, x: 0, z: 0, ...extra })), { zoom: 13 })
    await put(page, s => {
      window.mb.view.yaw = -0.3; window.mb.view.pitch = 0.45; window.mb.view.look.set(0, 0.5, 0.6)
      s.time = 0.4
      for (let i = 0; i < s.n; i++) {
        const k = i % 3
        s.x[i] = s.px[i] = (s.squad[i] - 3) * 1.6; s.z[i] = s.pz[i] = (k - 1) * 2; s.vx[i] = 0; s.vz[i] = k === 1 ? 2.5 : 0
        s.heading[i] = k ? -0.2 : 2.9; s.cool[i] = 9; s.target[i] = -1 // los de atrás, de espaldas
      }
    })
    await matches(page, info, 'detallados')
  })

  test('R116 animales y artillería con todo el detalle', async ({ page }, info) => {
    await open(page, { still: true })
    await detail(page, 'detallados')
    await pose(page, 'Aldea', [
      { team: 0, weapon: 'lanza', count: 3, x: -5, z: -3, wide: 6, mount: 'horse' }, { team: 1, weapon: 'arco', count: 1, x: 3, z: -3, mount: 'elephant' },
      { team: 0, weapon: 'canon-bala', count: 1, x: -5, z: 5 }, { team: 1, weapon: 'catapulta', count: 1, x: 1, z: 6 }, { team: 0, weapon: 'canon-granada', count: 1, x: 7, z: 5 },
    ], { zoom: 6 })
    await matches(page, info, 'detallados-piezas')
  })

  test('R69 la cara de cada uno según lo que le pasa', async ({ page }, info) => {
    await open(page, { still: true })
    await detail(page, 'vestidos')
    await pose(page, 'Llanura', [{ team: 0, weapon: 'garrote', count: 1, x: 0, z: 0 }, { team: 1, weapon: 'garrote', count: 8, x: 0, z: 0 }, { team: 1, weapon: 'rifle', count: 1, x: 0, z: 0 }], { zoom: 14 })
    await put(page, s => {
      window.mb.view.yaw = -0.2; window.mb.view.pitch = 0.5; window.mb.view.look.set(0, 0.4, 1)
      window.mb.view.zoom = 30 // más cerca de lo que deja el juego: las caras son pequeñas
      s.time = 0.5
      for (let i = 0; i < s.n; i++) { s.x[i] = s.px[i] = (i % 5 - 2) * 1.1; s.z[i] = s.pz[i] = i > 4 ? 2.6 : 0; s.heading[i] = -0.2; s.cool[i] = 9; s.target[i] = -1 }
      s.winner = 0 // el 0, alegre; el 1, tranquilo
      s.mate[2] = 1; s.mate[3] = 1; s.lunge[3] = 0.6 // ira, y ira al golpear
      s.vz[5] = 4 // adrenalina
      s.state[4] = 1; s.state[6] = 2; s.state[7] = 3; s.state[8] = 4 // miedo, dolor, agonía y muerte
      s.tilt[7] = s.ptilt[7] = s.tilt[8] = s.ptilt[8] = -Math.PI / 2
      s.target[9] = 0 // apunta
    })
    await matches(page, info, 'caras')
  })

  test('R78 los agotados, junto a los que están frescos', async ({ page }, info) => {
    await open(page, { still: true })
    await detail(page, 'vestidos')
    const arms = ['espada', 'pica', 'garrote', 'arco', 'espada']
    await pose(page, 'Llanura', arms.flatMap((weapon, k): Troop[] => ([0, 1] as const).map(team => ({ team, weapon, count: 3, x: 0, z: 0, shield: k === 4 }))), { zoom: 11 })
    await put(page, s => {
      window.mb.view.yaw = -0.3; window.mb.view.pitch = 0.5; window.mb.view.look.set(0, 0.4, 0.2)
      s.time = 0.4
      for (let i = 0; i < s.n; i++) {
        const row = s.squad[i] >> 1, k = i % 3, team = s.team[i]
        s.x[i] = s.px[i] = (row - 2) * 2.6 + (team ? 0.6 : -0.6); s.z[i] = s.pz[i] = (k - 1) * 2
        s.heading[i] = -0.2; s.cool[i] = 9; s.target[i] = -1; s.fatigue[i] = team ? 1 : 0 // un bando agotado y el otro no
        if (k === 1) s.vz[i] = 2.2
      }
    })
    await matches(page, info, 'cansancio')
  })

  for (const [level, zoom] of [['figuras', 5], ['vestidos', 7], ['detallados', 9], ['sencillo', 1.6]] as const) test(`R88 el oficial y el estandarte entre su tropa, con el detalle «${level}»`, async ({ page }, info) => {
    await open(page, { still: true })
    await detail(page, level)
    await pose(page, 'Llanura', [
      { team: 0, weapon: 'espada', count: 30, x: -5, z: 0, wide: 7, lead: true }, { team: 1, weapon: 'arco', count: 30, x: 5, z: 0, wide: 7, lead: true },
      { team: 1, weapon: 'espada', count: 8, x: 0, z: -7, mount: 'horse', lead: true },
    ], { zoom })
    await put(page, s => {
      s.time = 0.7
      const k = s.rank.lastIndexOf(2, 29) // el estandarte de los primeros, caído
      s.state[k] = 4; s.tilt[k] = s.ptilt[k] = Math.PI / 2
    })
    await matches(page, info, `mando-${level}`)
  })

  test('R114 el oficial de una tropa grande, en su caballo blanco, tras los suyos', async ({ page }, info) => {
    await open(page, { still: true })
    await detail(page, 'detallados')
    await pose(page, 'Llanura', [{ team: 0, weapon: 'pica', count: 100, x: -20, z: 0, wide: 42, lead: true }, { team: 1, weapon: 'espada', count: 8, x: 40, z: 0, wide: 8 }], { zoom: 9, x: -14 })
    await page.evaluate(() => { for (let k = 0; k < 90; k++) window.mb.sim.step() })
    await put(page, () => {})
    await matches(page, info, 'mando-a-caballo')
  })

  for (const [name, title, troops, seconds, zoom, x] of [
    ['muro', 'R96 el muro de escudos avanza bajo las flechas', [{ team: 0, weapon: 'espada', count: 90, x: -30, z: 0, wide: 30, shield: true, lead: true }, { team: 1, weapon: 'arco', count: 60, x: 25, z: 0, wide: 30 }], 9, 3.4, -16],
    ['cuadro', 'R97 el cuadro de picas espera a la caballería', [{ team: 0, weapon: 'pica', count: 110, x: -10, z: 0, wide: 20, lead: true }, { team: 1, weapon: 'espada', count: 45, x: 42, z: 0, wide: 50, mount: 'horse' }], 4.5, 3.4, -4],
    ['retirada', 'R98 la retirada se hace de cara al enemigo, con el arma por delante', [{ team: 0, weapon: 'espada', count: 150, x: -16, z: 0, wide: 36, lead: true }, { team: 0, weapon: 'arco', count: 80, x: -38, z: 0, wide: 36 }, { team: 1, weapon: 'espada', count: 240, x: 16, z: 0, wide: 46 }], 0, 3, -14],
    ['reserva', 'R99 la reserva aguarda detrás de la línea', [{ team: 0, weapon: 'espada', count: 120, x: -12, z: 0, wide: 45, lead: true }, { team: 0, weapon: 'pica', count: 50, x: -24, z: 0, wide: 22, lead: true }, { team: 1, weapon: 'espada', count: 130, x: 12, z: 0, wide: 45 }], 6, 2.8, -10],
  ] as [string, string, Troop[], number, number, number][]) test(title, async ({ page }, info) => {
    await open(page, { still: true })
    await pose(page, 'Llanura', troops, { zoom, x })
    await page.evaluate(seconds => {
      const s = window.mb.sim
      // La retirada no tiene hora fija: se busca el momento.
      for (let k = 0; k < (seconds || 60) * 30; k++) { s.step(); if (!seconds && s.tactics.orders[0]?.kind === 3 && s.time - s.tactics.orders[0].since > 5) break }
    }, seconds)
    await matches(page, info, `tactica-${name}`)
  })

  for (const [weather, land] of [['rain', 'Colinas'], ['mud', 'Aldea'], ['wind', 'Bosque'], ['fog', 'Montaña'], ['storm', 'Aldea']]) test(`R105 el clima se ve de un vistazo: ${weather}`, async ({ page }, info) => {
    await open(page, { still: true })
    await page.selectOption('#weather', weather)
    await pose(page, land, [
      { team: 0, weapon: 'espada', count: 80, x: -14, z: 0, wide: 26, lead: true }, { team: 1, weapon: 'pica', count: 80, x: 14, z: 0, wide: 26, lead: true },
      { team: 0, weapon: 'espada', count: 10, x: -8, z: 20, mount: 'horse' },
    ], { zoom: 2.2 })
    await matches(page, info, `clima-${weather}`)
  })

  test('R94 sin armadura, con ligera y con pesada, vestidos', async ({ page }, info) => {
    await open(page, { still: true })
    await detail(page, 'vestidos')
    await pose(page, 'Llanura', ['espada', 'garrote', 'rifle', 'metralleta'].flatMap((weapon): Troop[] => (['none', 'light', 'heavy'] as const).map(armor => ({ team: weapon === 'garrote' || weapon === 'rifle' ? 1 : 0, weapon, armor, count: 2, x: 0, z: 0 }))), { zoom: 9 })
    await put(page, s => {
      window.mb.view.yaw = 0.3; window.mb.view.pitch = 0.45; window.mb.view.look.set(0, 0.6, 0)
      s.time = 0.4
      const rows = ['espada', 'garrote', 'rifle', 'metralleta'], seen: Record<number, number> = {}
      for (let i = 0; i < s.n; i++) {
        const q = s.cfg.squads[s.squad[i]], k = seen[s.squad[i]] = (seen[s.squad[i]] ?? -1) + 1
        s.x[i] = s.px[i] = s.armor[i] * 4 - 4 + (k - 0.5) * 1.5; s.z[i] = s.pz[i] = (rows.indexOf(q.weapon) - 1.5) * 2.4
        s.heading[i] = 0.3; s.cool[i] = 9
      }
    })
    await matches(page, info, 'armaduras-vestidos')
  })

  test('R94 sin armadura, con ligera y con pesada, en figuras', async ({ page }, info) => {
    await open(page, { still: true })
    await detail(page, 'figuras')
    await pose(page, 'Llanura', ['espada', 'garrote', 'rifle', 'metralleta'].flatMap((weapon): Troop[] => (['none', 'light', 'heavy'] as const).map(armor => ({ team: weapon === 'garrote' || weapon === 'rifle' ? 1 : 0, weapon, armor, count: 2, x: 0, z: 0 }))), { zoom: 9 })
    await put(page, s => {
      window.mb.view.yaw = 0.3; window.mb.view.pitch = 0.45; window.mb.view.look.set(0, 0.6, 0)
      s.time = 0.4
      const rows = ['espada', 'garrote', 'rifle', 'metralleta'], seen: Record<number, number> = {}
      for (let i = 0; i < s.n; i++) {
        const q = s.cfg.squads[s.squad[i]], k = seen[s.squad[i]] = (seen[s.squad[i]] ?? -1) + 1
        s.x[i] = s.px[i] = s.armor[i] * 4 - 4 + (k - 0.5) * 1.5; s.z[i] = s.pz[i] = (rows.indexOf(q.weapon) - 1.5) * 2.4
        s.heading[i] = 0.3; s.cool[i] = 9
      }
    })
    await matches(page, info, 'armaduras-figuras')
  })

  test('R89 agachados bajo el fuego, junto a los que no lo están', async ({ page }, info) => {
    await open(page, { still: true })
    await detail(page, 'vestidos')
    await pose(page, 'Llanura', ['espada', 'rifle', 'metralleta', 'arco'].flatMap((weapon): Troop[] => ([0, 1] as const).map(team => ({ team, weapon, count: 3, x: 0, z: 0 }))), { zoom: 11 })
    await put(page, s => {
      window.mb.view.yaw = -0.3; window.mb.view.pitch = 0.5; window.mb.view.look.set(0, 0.4, 0.2)
      s.time = 0.4
      for (let i = 0; i < s.n; i++) {
        const row = s.squad[i] >> 1, team = s.team[i]
        s.x[i] = s.px[i] = (row - 1.5) * 3 + (team ? 0.7 : -0.7); s.z[i] = s.pz[i] = (i % 3 - 1) * 2
        s.heading[i] = -0.6; s.cool[i] = 9; s.pinned[i] = team ? 1 : 0
        if (i % 3 === 1) s.vz[i] = 1.2
      }
    })
    await matches(page, info, 'agachados')
  })

  test('R29 jinetes y elefantes, vivos y caídos', async ({ page }, info) => {
    await open(page, { still: true })
    await pose(page, 'Llanura', [
      { team: 0, weapon: 'espada', count: 6, x: -9, z: 0, mount: 'horse' }, { team: 1, weapon: 'pica', count: 6, x: 9, z: 0, mount: 'horse', shield: true },
      { team: 0, weapon: 'arco', count: 3, x: -2, z: 0, mount: 'elephant' }, { team: 1, weapon: 'lanza', count: 3, x: 2, z: 0, mount: 'elephant' },
    ], { zoom: 5 })
    await put(page, s => {
      s.beasts.forEach((b, k) => {
        const small = b.kind.id === 'horse', j = small ? k % 6 : (k - 12) % 3, i = b.rider
        b.x = b.px = (b.team ? 1 : -1) * (small ? 10 : 4); b.z = b.pz = small ? (j - 2.5) * 3 : (j - 1) * 6
        b.heading = b.team ? -Math.PI / 2 : Math.PI / 2; b.gait = j * 0.7; b.vx = j % 2 ? 4 : 0
        s.x[i] = s.px[i] = b.x; s.z[i] = s.pz[i] = b.z; s.heading[i] = b.heading; s.vx[i] = b.vx; s.cool[i] = 9
        if (j === (small ? 5 : 2)) { b.dead = true; b.roll = b.proll = Math.PI / 2; b.rider = -1; s.mount[i] = null; s.seat[i] = 0; s.y[i] = s.py[i] = 0; s.x[i] = s.px[i] = b.x + 2.5 }
      })
    })
    await matches(page, info, 'monturas')
  })

  test('R55 R57 cañones y catapultas, con sus proyectiles', async ({ page }, info) => {
    await open(page, { still: true })
    const guns = ['catapulta', 'catapulta-fuego', 'canon-bala', 'canon-granada', 'canon']
    await pose(page, 'Llanura', guns.flatMap((weapon, k): Troop[] => [0, 1].map(team => ({ team: team as 0 | 1, weapon, count: 1, x: team ? 5 : -5, z: (k - 2) * 5.5 }))), { zoom: 5 })
    await put(page, s => {
      for (let i = 0; i < s.n; i++) {
        s.heading[i] = s.team[i] ? 0.4 : -0.4; s.cool[i] = s.team[i] ? 0 : 9; s.lunge[i] = i % 4 ? 0 : 0.8
        s.sx[i] = s.x[i] + (s.team[i] ? 5 : -5); s.sy[i] = 3; s.sz[i] = s.z[i]; s.svx[i] = 10; s.svy[i] = 5; s.svz[i] = 0; s.sweapon[i] = s.weapon[i]
      }
      s.shots = s.n
    })
    await matches(page, info, 'artilleria')
  })

  test('R39 R66 mil contra mil de lejos, en la montaña', async ({ page }, info) => {
    await open(page, { still: true })
    await page.selectOption('#preset', { label: 'Mil contra mil' })
    await page.selectOption('#land', 'Montaña')
    await matches(page, info, 'multitud')
  })
})
