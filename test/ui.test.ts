// @vitest-environment happy-dom
import * as THREE from 'three'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import html from '../index.html?raw'
import css from '../src/style.css?raw'
import { BOARD, HALF_X, HALF_Z } from '../src/sim/board'
import { Sim, St } from '../src/sim/sim'
import type { Squad } from '../src/sim/formation'
import { FLAT, Terrain } from '../src/sim/terrain'
import { WEAPONS } from '../src/sim/weapons'
import { WEATHER } from '../src/sim/weather'
import { LANDS, PRESETS } from '../src/presets'
import { LIMIT } from '../src/demo'
import type { View } from '../src/view/scene'
import { FACES, Mood, mood, weariness } from '../src/view/faces'
import { dress } from '../src/view/outfits'
import { drawBeasts, FINE_BEAST } from '../src/view/beasts'
import { drawEngine, FINE_ENGINE, MAX_ENGINE_PARTS } from '../src/view/engines'
import { DRESSED, drawSoldiers, FINE, HELD, TRIMS, type Look } from '../src/view/soldiers'

// La aplicación de verdad, salvo la tarjeta gráfica.
vi.mock('three', async original => {
  class WebGLRenderer {
    domElement = document.createElement('canvas')
    shadowMap = {}
    setPixelRatio() {} setSize() {} render() {}
  }
  return { ...(await original<typeof THREE>()), WebGLRenderer }
})

let W = 1200, H = 800
let mb: { view: View; sim: Sim; squads: Squad[] }
let tick: (ms: number) => void
let resized: () => void
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const all = <T extends HTMLElement>(sel: string) => [...document.querySelectorAll<T>(sel)]
const set = (e: HTMLInputElement | HTMLSelectElement, v: string, type = 'change') => { e.value = v; e.dispatchEvent(new Event(type)) }
const scene = () => (mb.view as unknown as { scene: THREE.Scene }).scene
const mesh = (name: string) => (mb.view as unknown as Record<string, THREE.InstancedMesh>)[name]
const pointer = (type: string, x: number, y: number, id = 1, button = 0) =>
  mb.view.renderer.domElement.dispatchEvent(Object.assign(new Event(type), { clientX: x, clientY: y, pointerId: id, button, shiftKey: false }))
const drag = (...pts: [number, number][]) => {
  pointer('pointerdown', ...pts[0])
  for (const p of pts.slice(1)) pointer('pointermove', ...p)
  pointer('pointerup', ...pts[pts.length - 1])
}

beforeAll(async () => {
  // El mismo azar en todas las pasadas: si algo falla, falla siempre.
  let seed = 7
  vi.spyOn(Math, 'random').mockImplementation(() => { seed = (Math.imul(seed, 48271) >>> 0) % 2147483647; return seed / 2147483647 })
  document.body.innerHTML = html.match(/<body[^>]*>([\s\S]*)<\/body>/)![1].replace(/<script[\s\S]*?<\/script>/g, '')
  document.head.append(Object.assign(document.createElement('style'), { textContent: css }))
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { get: () => W })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { get: () => H })
  HTMLElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: W, height: H, right: W, bottom: H, x: 0, y: 0, toJSON() {} })
  HTMLElement.prototype.setPointerCapture = () => {}
  vi.stubGlobal('ResizeObserver', class { constructor(f: () => void) { resized = f } observe() {} })
  let now = performance.now(), next: FrameRequestCallback = () => {}
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => { next = f; return 1 })
  tick = ms => { now += ms; next(now) }
  await import('../src/main')
  mb = (window as unknown as { mb: typeof mb }).mb
  tick(16)
}, 30000)

describe('interfaz', () => {
  it('R01 tablero blanco y con grosor sobre un vacío negro', () => {
    set($<HTMLSelectElement>('land'), 'Llanura')
    expect((scene().background as THREE.Color).getHex()).toBe(0)
    const land = (mb.view as unknown as { land: { group: THREE.Group } }).land, board = land.group.children[0] as THREE.Mesh
    for (const m of board.material as THREE.MeshLambertMaterial[]) expect(m.color.getHex()).toBe(0xffffff)
    const box = new THREE.Box3().setFromObject(board)
    expect(box.max.x - box.min.x).toBe(BOARD.width)
    expect(box.max.y - box.min.y).toBe(BOARD.thickness)
  })

  it('R70 al abrir sale el menú principal, que lleva a la preparación y a los ajustes', () => {
    const visible = () => ['menu', 'panel'].map(id => getComputedStyle($(id)).display !== 'none')
    expect(document.body.dataset.mode).toBe('menu')
    expect(visible()).toEqual([true, false])
    expect($('play').textContent).toBe('Iniciar batalla')
    const gear = document.querySelector<HTMLButtonElement>('#menu .gear')!
    expect(gear.textContent).toBe('Ajustes'); expect(gear.querySelector('svg')).toBeTruthy()
    gear.click(); expect($('settings').hidden).toBe(false)
    $('closeSettings').click(); expect($('settings').hidden).toBe(true)
    $('play').click()
    expect(document.body.dataset.mode).toBe('setup'); expect(visible()).toEqual([false, true])
    document.querySelector<HTMLButtonElement>('#panel .home')!.click()
    expect(visible()).toEqual([true, false])
    $('play').click()
  })

  it('R71 la preparación solo tiene lo de esa batalla; lo general está en los ajustes', () => {
    for (const id of ['preset', 'size', 'land', 'road', 'teams', 'random', 'start']) expect($(id).closest('#panel'), id).toBeTruthy()
    for (const id of ['level', 'ff', 'flee', 'escape', 'pauses']) { expect($(id).closest('#settings'), id).toBeTruthy(); expect($(id).closest('#panel'), id).toBeNull() }
  })

  it('R71 los ajustes vuelven a sus valores de partida', () => {
    const arco = document.querySelector<HTMLInputElement>('#pauses input[data-w=arco]')!, ff = $<HTMLInputElement>('ff'), rules = () => [mb.sim.cfg.friendlyFire, mb.sim.cfg.fleeRatio, mb.sim.cfg.pauses!.arco]
    set(arco, '10', 'input'); set($<HTMLInputElement>('flee'), '4', 'input'); ff.checked = false; ff.dispatchEvent(new Event('change'))
    expect(rules()).toEqual([false, 4, 10])
    $('defaults').click()
    expect(rules()).toEqual([true, 2, 7])
  })

  it('R74 R75 escapar es un ajuste, activado de partida, que manda en la batalla en marcha y en sus contadores', () => {
    const box = $<HTMLInputElement>('escape'), score = () => $('score').textContent!.replaceAll('\u00a0', ' '), flip = (on: boolean) => { box.checked = on; box.dispatchEvent(new Event('change')) }
    expect(box.checked).toBe(true); expect(mb.sim.cfg.escape).toBe(true)
    $('start').click()
    const s = mb.sim
    expect(score()).toContain('0 huyendo, 0 huidos')
    flip(false)
    expect(mb.sim).toBe(s); expect(s.cfg.escape).toBe(false)
    expect(score()).toContain('0 huyendo'); expect(score()).not.toMatch(/huidos?/)
    flip(true)
    // Uno del bando A, junto al borde y huyendo: pasa de un contador al otro.
    s.state[0] = St.Flee; s.x[0] = 1 - HALF_X; s.counts[0].flee = 1
    for (let k = 0; k < 20 && s.state[0] !== St.Gone; k++) tick(50)
    expect(s.state[0]).toBe(St.Gone)
    expect(score()).toContain('0 huyendo, 1 huido,')
    // Todos los de B escapan: pierden, y el mensaje lo cuenta.
    for (let i = 0; i < s.n; i++) if (s.team[i]) s.state[i] = St.Gone
    tick(50)
    const b = s.counts[1].gone
    expect($('result').textContent).toContain('Gana el Bando A')
    expect($('result').textContent).toContain(`Huidos: 1 del Bando A y ${b} del Bando B`)
    $('back').click()
    flip(false); expect(mb.sim.cfg.escape).toBe(false)
    $('defaults').click(); expect(mb.sim.cfg.escape).toBe(true)
  })

  it('R72 en batalla todo está tras el botón de menú, que se abre y se cierra', () => {
    $('start').click()
    const bar = $('bar'), burger = $('burger'), key = (k: string) => dispatchEvent(Object.assign(new Event('keydown'), { key: k }))
    const shown = () => all<HTMLButtonElement>('body button, body select, body input').filter(e => { for (let p: HTMLElement | null = e; p; p = p.parentElement) if (p.hidden || getComputedStyle(p).display === 'none') return false; return true })
    expect(shown()).toEqual([burger])
    burger.click()
    expect(bar.hidden).toBe(false); expect(burger.getAttribute('aria-expanded')).toBe('true')
    for (const id of ['pause', 'speed', 'center', 'back']) expect(bar.contains($(id)), id).toBe(true)
    for (const c of ['.full', '.home', '.gear svg']) expect(bar.querySelector(c), c).toBeTruthy()
    burger.click(); expect(shown()).toEqual([burger])
    key('Escape'); expect(bar.hidden).toBe(false)
    bar.querySelector<HTMLButtonElement>('.gear')!.click()
    expect(bar.hidden).toBe(true); expect($('settings').hidden).toBe(false)
    key('Escape'); expect($('settings').hidden).toBe(true); expect(bar.hidden).toBe(true)
    // En pausa y con el menú cerrado, se ve que está parada y cómo seguir.
    key(' '); expect(shown()).toContain($('resume'))
    $('resume').click(); expect(shown()).toEqual([burger])
    burger.click(); bar.querySelector<HTMLButtonElement>('.home')!.click()
    expect(document.body.dataset.mode).toBe('menu'); expect(bar.hidden).toBe(true)
    $('play').click()
  })

  it('R73 los ajustes cambiados en plena batalla se aplican a esa misma batalla', () => {
    $('start').click()
    const s = mb.sim, ff = $<HTMLInputElement>('ff'), arco = document.querySelector<HTMLInputElement>('#pauses input[data-w=arco]')!
    for (let k = 0; k < 10; k++) tick(50)
    const time = s.time, archer = s.weapon.indexOf(WEAPONS.findIndex(w => w.id === 'arco')), other = s.weapon.indexOf(WEAPONS.findIndex(w => w.id !== 'arco' && s.weapon.includes(WEAPONS.indexOf(w))))
    s.cool[archer] = 6; s.cool[other] = 6
    set(arco, '3.5', 'input')
    expect(s.cool[archer]).toBeCloseTo(3); expect(s.cool[other]).toBe(6)
    ff.checked = false; ff.dispatchEvent(new Event('change')); set($<HTMLInputElement>('flee'), '3', 'input')
    expect([s.cfg.pauses!.arco, s.cfg.friendlyFire, s.cfg.fleeRatio]).toEqual([3.5, false, 3])
    expect(mb.sim).toBe(s); expect(s.time).toBe(time)
    $('back').click(); $('defaults').click()
  })

  it('R12 se elige cuántos soldados hay, hasta miles por bando', () => {
    const n = all<HTMLInputElement>('.team[data-t="0"] .squad input')[0]
    set(n, '1500', 'input')
    expect(mb.sim.counts[0].start).toBe(1600)
    set(n, '99999')
    expect(mb.sim.counts[0].start).toBe(2000)
    set(all<HTMLInputElement>('.team[data-t="0"] .squad input')[0], '30')
    expect(mb.sim.counts[0].start).toBe(130)
  })

  it('R12 con dos mil por bando se dibujan los cuatro mil', () => {
    set($<HTMLSelectElement>('size'), '2')
    for (const t of [0, 1]) set(all<HTMLInputElement>(`.team[data-t="${t}"] .squad input[type=number]`)[0], '99999')
    expect(mb.sim.n).toBe(4000)
    tick(16)
    expect(mesh('bodies').count).toBe(4000)
    set($<HTMLSelectElement>('size'), '1'); set($<HTMLSelectElement>('preset'), '0')
    set(all<HTMLInputElement>('.team[data-t="0"] .squad input')[0], '30')
  })

  it('R13 el color elegido es el de los soldados', () => {
    set(all<HTMLInputElement>('.team[data-t="1"] input[type=color]')[0], '#00ff00', 'input')
    tick(16)
    const c = mesh('bodies').instanceColor!.array, i = mb.sim.team.indexOf(1) * 3
    expect([c[i], c[i + 1], c[i + 2]]).toEqual([0, 1, 0])
  })

  it('R14 cada tropa lleva el arma elegida, de los puños al cañón', () => {
    const pick = () => all<HTMLSelectElement>('.team[data-t="0"] .squad select[aria-label=Arma]')[0] ?? all<HTMLSelectElement>('.team[data-t="0"] .squad select')[0]
    const names = [...pick().options].map(o => o.value)
    for (const id of ['punos', 'espada', 'lanza', 'arco', 'rifle', 'metralleta', 'bazooka', 'catapulta', 'catapulta-fuego', 'canon-bala', 'canon-granada', 'canon']) expect(names).toContain(id)
    set(pick(), 'rifle')
    expect(mb.squads[0].weapon).toBe('rifle')
    const before = mb.squads.length
    document.querySelector<HTMLButtonElement>('.team[data-t="0"] .add')!.click()
    expect(mb.squads.length).toBe(before + 1)
    document.dispatchEvent(new Event('x')); dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }))
  })

  it('R15 el rectángulo dibujado coloca ahí a la tropa', () => {
    all<HTMLButtonElement>('.team[data-t="0"] .squad button')[0].click()
    const a = mb.view.pick(450, 400), b = mb.view.pick(560, 330)
    drag([450, 400], [500, 360], [560, 330])
    const r = mb.squads[0].rect
    expect(r.x0).toBeCloseTo(Math.min(a.x, b.x)); expect(r.x1).toBeCloseTo(Math.max(a.x, b.x))
    expect(r.z0).toBeCloseTo(Math.min(a.z, b.z)); expect(r.z1).toBeCloseTo(Math.max(a.z, b.z))
    for (let i = 0; i < mb.squads[0].count; i++) {
      expect(mb.sim.x[i]).toBeGreaterThan(r.x0 - 1); expect(mb.sim.x[i]).toBeLessThan(r.x1 + 1)
    }
    expect($('hint').hidden).toBe(true)
  })

  it('R16 el botón al azar recoloca a los dos bandos sin tocar las tropas', () => {
    const before = mb.squads.map(q => ({ ...q }))
    $('random').click()
    expect(mb.squads.map(q => [q.weapon, q.count])).toEqual(before.map(q => [q.weapon, q.count]))
    for (const [i, q] of mb.squads.entries()) expect(q.rect).not.toEqual(before[i].rect)
  })

  it('R47 el escudo se elige en el panel, salvo con armas de dos manos, y se dibuja', () => {
    const weapon = () => all<HTMLSelectElement>('.team[data-t="0"] .squad select')[0], box = () => all<HTMLInputElement>('.team[data-t="0"] .squad input[type=checkbox]')[0]
    set(weapon(), 'espada')
    box().checked = true; box().dispatchEvent(new Event('change'))
    tick(16)
    const n = mb.squads[0].count
    expect(mb.sim.shield.reduce((a, b) => a + b, 0)).toBe(n)
    expect(mesh('shields').count).toBe(n)
    set(weapon(), 'rifle')
    expect(box().disabled).toBe(true)
    tick(16)
    expect(mesh('shields').count).toBe(0)
  })

  it('R100 el clima se elige junto al terreno, dice lo que hace y se aplica; de partida, despejado', () => {
    const pick = $<HTMLSelectElement>('weather')
    expect(pick.closest('section, .land')).toBe($('land').closest('section, .land'))
    expect([...pick.options].map(o => o.textContent)).toEqual(['Despejado', 'Lluvia', 'Barro', 'Viento', 'Niebla', 'Tormenta'])
    expect(pick.value).toBe('clear'); expect(mb.sim.sky.id).toBe('clear')
    const said = new Set<string>()
    for (const w of WEATHER) {
      set(pick, w.id)
      expect(mb.sim.sky.id).toBe(w.id); said.add($('weatherNote').textContent!)
      // El viento sopla igual al volver a desplegar: solo cambia con otro terreno.
      const blows = [mb.sim.gustX, mb.sim.gustZ]
      $('ff').dispatchEvent(new Event('change'))
      expect([mb.sim.gustX, mb.sim.gustZ]).toEqual(blows); expect(Math.hypot(...blows)).toBeCloseTo(w.gale)
    }
    expect(said.size).toBe(WEATHER.length)
    set(pick, 'clear')
  })

  it('R100 hay ejemplos con cada clase de clima, que se monta al elegirlos y se quita al elegir otro', () => {
    const pick = $<HTMLSelectElement>('preset')
    for (const w of ['mud', 'wind', 'fog', 'storm']) {
      const k = PRESETS.findIndex(p => p.weather === w)
      expect(k, w).toBeGreaterThan(-1)
      set(pick, String(k)); expect($<HTMLSelectElement>('weather').value).toBe(w); expect(mb.sim.sky.id).toBe(w)
    }
    set(pick, String(PRESETS.findIndex(p => p.land && !p.weather))); expect(mb.sim.sky.id).toBe('clear')
    set(pick, '0')
  })

  it('R105 el suelo, la luz, la lluvia y la niebla cambian con el clima, y con el despejado vuelven a estar como siempre', () => {
    const v = mb.view as unknown as { sun: THREE.Light; dome: THREE.Light; sky: { rain: THREE.Object3D; gusts: THREE.Object3D; banks: THREE.Object3D[]; group: THREE.Group }; land: { mat: { top: THREE.MeshLambertMaterial } } }
    const now = () => ({ rain: v.sky.rain.visible, wind: v.sky.gusts.visible, fog: v.sky.banks.some(b => b.parent), dim: v.sun.intensity < 1.5, white: v.land.mat.top.color.getHex() === 0xffffff })
    const pick = $<HTMLSelectElement>('weather')
    const want = { rain: { rain: true, wind: false, fog: false, dim: true, white: false }, mud: { rain: false, wind: false, fog: false, dim: false, white: true }, wind: { rain: false, wind: true, fog: false, dim: false, white: true }, fog: { rain: false, wind: false, fog: true, dim: true, white: false }, storm: { rain: true, wind: true, fog: false, dim: true, white: false }, clear: { rain: false, wind: false, fog: false, dim: false, white: true } }
    for (const [w, seen] of Object.entries(want)) { set(pick, w); expect(now(), w).toEqual(seen) }
    expect([v.sun.intensity, v.dome.intensity]).toEqual([2.45, 1.15])
  })

  it('R65 los ejemplos caben en el tablero, traen los dos bandos y montan su terreno', () => {
    const pick = $<HTMLSelectElement>('preset'), before = $<HTMLSelectElement>('land').value
    expect(new Set(PRESETS.map(p => p.name)).size).toBe(PRESETS.length)
    PRESETS.forEach((p, k) => {
      set(pick, String(k))
      expect(mb.squads.map(q => q.count), p.name).toEqual(p.rows.map(r => r[2]))
      expect(mb.sim.n, p.name).toBe(p.rows.reduce((n, r) => n + r[2], 0))
      expect(new Set(p.rows.map(r => r[0])).size, p.name).toBe(2)
      expect(p.rows.every(r => WEAPONS.some(w => w.id === r[1])), p.name).toBe(true)
      for (const t of [0, 1]) expect(p.rows.filter(r => r[0] === t).reduce((n, r) => n + r[2], 0), p.name).toBeLessThanOrEqual(2000)
      for (let i = 0; i < mb.sim.n; i++) if (Math.abs(mb.sim.x[i]) > HALF_X || Math.abs(mb.sim.z[i]) > HALF_Z) throw new Error(`${p.name}: soldado ${i} fuera`)
      if (!p.land) return
      const props = () => mb.sim.terrain.props.map(q => [q.kind, q.x, q.z]), pickLand = $<HTMLSelectElement>('land')
      set(pickLand, Object.keys(LANDS).find(n => n !== p.land)!); set(pick, String(k))
      expect(pickLand.value, p.name).toBe(p.land)
      const got = props(), relief = mb.sim.terrain.cfg.relief
      set(pickLand, p.land)
      expect(got, p.name).toEqual(props()); expect(relief, p.name).toBe(LANDS[p.land].relief)
    })
    set($<HTMLSelectElement>('land'), before); set(pick, '0')
  })

  it('R85 los oficiales y estandartes se eligen en el panel, para cualquier tropa menos la artillería', () => {
    const row = () => all('.team[data-t="0"] .squad')[0], weapon = () => row().querySelector<HTMLSelectElement>('select')!
    const box = () => [...row().querySelectorAll('label')].find(l => l.textContent === 'Con oficiales y estandartes')?.querySelector('input')
    for (const w of ['espada', 'arco', 'rifle']) {
      set(weapon(), w)
      const on = !box()!.checked
      box()!.checked = on; box()!.dispatchEvent(new Event('change'))
      const team = mb.sim.rank.slice(0, mb.squads[0].count)
      expect([team.includes(1), team.includes(2)], w).toEqual([on, on])
    }
    set(weapon(), 'canon')
    expect(box()).toBeUndefined()
  })

  it('R93 la armadura de cada tropa se elige en el panel; los artilleros no llevan', () => {
    const row = () => all('.team[data-t="0"] .squad')[0], weapon = () => row().querySelector<HTMLSelectElement>('select')!, plate = () => row().querySelectorAll<HTMLSelectElement>('select')[2]
    set(weapon(), 'espada')
    expect([...plate().options].map(o => o.textContent)).toEqual(['Sin armadura', 'Armadura ligera', 'Armadura pesada'])
    for (const [id, k] of [['heavy', 2], ['light', 1], ['none', 0], ['heavy', 2]] as const) { set(plate(), id); expect(mb.sim.armor[0], id).toBe(k); expect(mb.sim.armor[mb.sim.n - 1]).toBe(0) }
    set(weapon(), 'canon')
    expect(plate().disabled).toBe(true); expect(plate().value).toBe('none'); expect(mb.sim.armor[0]).toBe(0)
    set(weapon(), 'espada'); set(plate(), 'none')
  })

  it('R62 la formación cerrada se elige en el panel, solo a pie y cuerpo a cuerpo', () => {
    const weapon = () => all<HTMLSelectElement>('.team[data-t="0"] .squad select')[0], row = () => all('.team[data-t="0"] .squad')[0]
    const box = () => [...row().querySelectorAll('label')].find(l => l.textContent === 'En formación cerrada')?.querySelector('input')!
    set(weapon(), 'espada')
    expect(box().checked).toBe(false); expect(mb.sim.tight[0]).toBe(0)
    box().checked = true; box().dispatchEvent(new Event('change'))
    expect(mb.sim.tight[0]).toBe(1)
    set(weapon(), 'pica')
    expect(box().checked).toBe(true); expect(mb.sim.tight[0]).toBe(1)
    set(weapon(), 'rifle')
    expect(box()).toBeUndefined()
  })

  it('R25 R28 R41 daño amigo y cadencia de cada arma se eligen en los ajustes', () => {
    expect(mb.sim.cfg.pauses!.arco).toBe(7)
    for (const id of ['lanza', 'arco', 'rifle', 'metralleta', 'granada', 'bazooka', 'catapulta', 'catapulta-fuego', 'canon-bala', 'canon-granada', 'canon']) {
      const r = document.querySelector<HTMLInputElement>(`#pauses input[data-w=${id}]`)!
      set(r, r.max, 'input')
      expect(mb.sim.cfg.pauses![id]).toBe(+r.max)
    }
    const ff = $<HTMLInputElement>('ff')
    ff.checked = false; ff.dispatchEvent(new Event('change'))
    expect(mb.sim.cfg.friendlyFire).toBe(false)
    ff.checked = true; ff.dispatchEvent(new Event('change'))
    expect(mb.sim.cfg.friendlyFire).toBe(true)
  })

  it('R03 R04 se ajustan terreno y tamaño', () => {
    set($<HTMLSelectElement>('land'), 'Montaña')
    expect(mb.sim.terrain.flat).toBe(false)
    for (const k of ['tree', 'rock', 'house']) expect(mb.sim.terrain.props.some(p => p.kind === k)).toBe(true)
    set($<HTMLSelectElement>('size'), '2')
    expect(BOARD.width).toBe(240)
    set($<HTMLSelectElement>('size'), '1')
    expect(BOARD.width).toBe(120)
    set($<HTMLSelectElement>('land'), 'Llanura')
  })

  it('R03 los mandos de «Ajustar terreno» cambian el relieve, los árboles, las rocas y los edificios', () => {
    set($<HTMLSelectElement>('land'), 'Montaña')
    const T = () => mb.sim.terrain, many = (kind: string) => T().props.filter(p => p.kind === kind).length
    for (const [id, kind] of [['trees', 'tree'], ['rocks', 'rock'], ['houses', 'house']]) {
      const r = $<HTMLInputElement>(id)
      set(r, '0', 'input'); expect(many(kind), id).toBe(0)
      set(r, r.max, 'input'); expect(many(kind), id).toBeGreaterThan(1)
      set(r, '0', 'input')
    }
    expect(T().flat).toBe(false)
    set($<HTMLInputElement>('relief'), '0', 'input'); expect(T().flat).toBe(true)
    set($<HTMLSelectElement>('land'), 'Llanura')
  })

  it('R26 el mando de la inferioridad se aplica a la batalla', () => {
    const f = $<HTMLInputElement>('flee'), was = f.value
    for (const v of [f.min, f.max]) { set(f, v, 'input'); expect(mb.sim.cfg.fleeRatio).toBe(+v) }
    expect(+f.min).toBeLessThan(+f.max)
    set(f, was, 'input')
  })

  it('R07 se dibujan caminos a mano, en gris claro, y se pueden borrar', async () => {
    $('road').click()
    drag([400, 400], [450, 400], [500, 410], [560, 420], [640, 420])
    expect(mb.sim.terrain.roads).toHaveLength(1)
    const p = mb.view.pick(500, 410)
    expect(mb.sim.terrain.onRoad(p.x, p.z)).toBe(true)
    $('road').click()
    const yaw = mb.view.yaw
    drag([400, 300], [500, 300])
    expect(mb.view.yaw).not.toBe(yaw) // al terminar, arrastrar vuelve a girar
    expect(mb.sim.terrain.roads).toHaveLength(1)
    $('unroad').click()
    expect(mb.sim.terrain.roads).toHaveLength(0)
    const { ROAD_COLOR } = await import('../src/view/land'), c = new THREE.Color(ROAD_COLOR), hsl = c.getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace)
    expect(hsl.s).toBeLessThan(0.12)
    expect(hsl.l).toBeGreaterThan(0.65); expect(hsl.l).toBeLessThan(0.88)
  })

  it('R29 caballos y elefantes se eligen en el panel y llevan cuatro patas delgadas', () => {
    mb.squads.forEach(q => { q.lead = false }) // sin el caballo del oficial de infantería
    const pick = () => all<HTMLSelectElement>('.team[data-t="0"] .squad select')[1]
    for (const [id, parts] of [['horse', 9], ['elephant', 14]] as const) {
      set(pick(), id)
      const n = mb.squads[0].count
      expect(mb.sim.beasts).toHaveLength(n)
      tick(16)
      expect(mesh('beasts').count).toBe(n * parts)
      const m = new THREE.Matrix4(), size = (k: number) => { mesh('beasts').getMatrixAt(k, m); return new THREE.Vector3().setFromMatrixScale(m) }
      const body = size(0)
      for (let k = parts - 4; k < parts; k++) {
        expect(size(k).x).toBeLessThan(body.x / 2)
        expect(size(k).y).toBeGreaterThan(size(k).x * 2)
      }
    }
    set(pick(), 'foot')
  })

  it('R37 el zoom con la rueda y pellizcando tiene tope por ambos lados', () => {
    const wheel = (d: number) => mb.view.renderer.domElement.dispatchEvent(Object.assign(new Event('wheel', { cancelable: true }), { deltaY: d, deltaMode: 0 }))
    for (let i = 0; i < 100; i++) wheel(-200)
    const near = mb.view.zoom
    for (let i = 0; i < 100; i++) wheel(200)
    const far = mb.view.zoom
    expect(near).toBeGreaterThan(3); expect(near).toBeLessThan(10)
    expect(far).toBeGreaterThan(0.7); expect(far).toBeLessThanOrEqual(1)
    // Vestidos deja acercarse el doble; al volver a las figuras, la cámara retrocede a su tope.
    const level = $<HTMLSelectElement>('level')
    set(level, 'vestidos')
    for (let i = 0; i < 100; i++) wheel(-200)
    expect(mb.view.zoom).toBeCloseTo(near * 2, 5)
    set(level, 'detallados')
    for (let i = 0; i < 100; i++) wheel(-200)
    expect(mb.view.zoom).toBeCloseTo(near * 3, 5)
    set(level, 'figuras')
    expect(mb.view.zoom).toBeCloseTo(near, 5)
    for (let i = 0; i < 100; i++) wheel(200)
    pointer('pointerdown', 500, 400, 1); pointer('pointerdown', 600, 400, 2)
    pointer('pointermove', 700, 400, 2)
    expect(mb.view.zoom).toBeCloseTo(far * 2, 1)
    pointer('pointerup', 500, 400, 1); pointer('pointerup', 700, 400, 2)
  })

  it('R38 arrastrar gira el tablero', () => {
    const y = mb.view.yaw
    drag([400, 400], [600, 400])
    expect(Math.abs(mb.view.yaw - y)).toBeGreaterThan(0.5)
  })

  it('R38 al girar dos dedos, el tablero gira con ellos, no al revés', () => {
    /** Ángulo en pantalla de una línea del tablero, vista desde el centro. */
    const angle = (x: number, z: number) => {
      mb.view.updateCamera()
      const p = new THREE.Vector3(x, 0, z).project(mb.view.camera), o = new THREE.Vector3().project(mb.view.camera)
      return Math.atan2(-(p.y - o.y) * H, (p.x - o.x) * W)
    }
    for (const turn of [0.4, -0.4]) {
      const before = angle(20, 0), at = (a: number): [number, number] => [600 + 100 * Math.cos(a), 400 + 100 * Math.sin(a)]
      pointer('pointerdown', 600, 400, 1); pointer('pointerdown', ...at(0), 2)
      for (let k = 1; k <= 4; k++) pointer('pointermove', ...at((turn * k) / 4), 2)
      pointer('pointerup', 600, 400, 1); pointer('pointerup', ...at(turn), 2)
      const d = angle(20, 0) - before, moved = Math.atan2(Math.sin(d), Math.cos(d))
      expect(moved * Math.sign(turn)).toBeGreaterThan(0.15)
    }
  })

  it('R22 los moribundos se agitan un poco; los muertos, nada', () => {
    const s = mb.sim, m = mesh('bodies')
    $('start').click()
    const t = mb.sim
    for (const i of [0, 1]) { t.tilt[i] = t.ptilt[i] = Math.PI / 2; t.timer[i] = 1e6; t.x[i] = t.px[i] = -50; t.z[i] = t.pz[i] = i * 3 - 40 }
    t.state[0] = St.Dying; t.state[1] = St.Dead
    const shot = (i: number) => Array.from(m.instanceMatrix.array.slice(i * 16, i * 16 + 16))
    tick(100); const a = [shot(0), shot(1)]
    tick(100); tick(100); const b = [shot(0), shot(1)]
    const move = (i: number) => Math.max(...a[i].map((v, k) => Math.abs(v - b[i][k])))
    expect(move(0)).toBeGreaterThan(0.001); expect(move(0)).toBeLessThan(0.4)
    expect(move(1)).toBeLessThan(1e-6)
    expect(s).not.toBe(t)
    $('back').click()
  })

  it('R42 al empezar en el tablero enorme, los ejércitos llenan la pantalla y caben enteros', () => {
    set($<HTMLSelectElement>('preset'), '0')
    set($<HTMLSelectElement>('size'), '2')
    mb.view.yaw = Math.PI / 4; mb.view.pitch = Math.atan(1 / Math.SQRT2)
    mb.view.look.set(0, 0, 0); mb.view.setZoom(1)
    $('start').click()
    const s = mb.sim, v = new THREE.Vector3()
    const box = () => {
      let x = 0, y = 0
      mb.view.updateCamera()
      for (let i = 0; i < s.n; i++) { v.set(s.x[i], s.y[i], s.z[i]).project(mb.view.camera); x = Math.max(x, Math.abs(v.x)); y = Math.max(y, Math.abs(v.y)) }
      return Math.max(x, y)
    }
    $('pause').click()
    const before = box()
    for (let k = 0; k < 120; k++) tick(16)
    expect(box()).toBeGreaterThan(Math.max(0.7, before * 1.2)); expect(box()).toBeLessThan(1)
    // Un gesto del usuario manda sobre el encuadre automático.
    $('center').click(); mb.view.setZoom(4); tick(16)
    expect(mb.view.zoom).toBe(4)
    $('back').click()
    for (let k = 0; k < 120; k++) tick(16)
    expect(mb.view.zoom).toBeCloseTo(1, 1)
    set($<HTMLSelectElement>('size'), '1')
  })

  describe('en batalla el escenario llena la ventana, sea cual sea su forma', () => {
    const windowTo = (w: number, h: number) => { W = w; H = h; resized() }
    const settle = () => { for (let k = 0; k < 150; k++) tick(16) }
    /** Parte de la ventana cubierta por el tablero, no por el vacío. */
    const cover = () => {
      const cam = mb.view.camera, ray = new THREE.Raycaster(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0)), p = new THREE.Vector3()
      let hit = 0
      mb.view.updateCamera()
      for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) {
        ray.setFromCamera(new THREE.Vector2((i + 0.5) / 20 - 1, (j + 0.5) / 20 - 1), cam)
        if (ray.ray.intersectPlane(ground, p) && Math.abs(p.x) <= HALF_X && Math.abs(p.z) <= HALF_Z) hit++
      }
      return hit / 1600
    }
    const reach = () => {
      const s = mb.sim, v = new THREE.Vector3()
      let r = 0
      for (let i = 0; i < s.n; i++) if (s.state[i] <= St.Flee) { v.set(s.x[i], s.y[i], s.z[i]).project(mb.view.camera); r = Math.max(r, Math.abs(v.x), Math.abs(v.y)) }
      return r
    }
    const begin = (preset: string, size: string) => {
      set($<HTMLSelectElement>('size'), size)
      set($<HTMLSelectElement>('preset'), preset)
      mb.view.yaw = Math.PI / 4; mb.view.pitch = Math.atan(1 / Math.SQRT2)
      mb.view.look.set(0, 0, 0); mb.view.setZoom(1)
      $('start').click(); $('pause').click()
      settle()
    }
    const end = () => { $('back').click(); settle(); set($<HTMLSelectElement>('size'), '1'); windowTo(1200, 800) }

    // Con los ejércitos ocupando todo el tablero, o en un móvil en vertical, no se puede llenar más sin dejar soldados fuera.
    it.each([[1920, 950, 0.85], [2560, 1080, 0.85], [1280, 600, 0.85], [1000, 900, 0.85], [900, 1300, 0.8], [390, 844, 0.5]])('ventana de %i × %i', (w, h, min) => {
      windowTo(w, h)
      for (const size of ['1', '1.5', '2']) for (const preset of ['0', '1', '4']) {
        begin(preset, size)
        expect(cover(), `tablero ${size}, batalla ${preset}`).toBeGreaterThan(min)
        expect(reach(), `tablero ${size}, batalla ${preset}`).toBeLessThan(1)
        $('back').click()
      }
      end()
    })

    it('R43 la batalla llena la ventana y se reajusta si la ventana cambia, salvo que el usuario haya movido la cámara', () => {
      windowTo(1920, 950)
      begin('0', '1')
      windowTo(900, 1300); settle()
      expect(cover()).toBeGreaterThan(0.85); expect(reach()).toBeLessThan(1)
      drag([400, 400], [500, 400])
      const yaw = mb.view.yaw, zoom = mb.view.zoom
      windowTo(1920, 950); settle()
      expect([mb.view.yaw, mb.view.zoom]).toEqual([yaw, zoom])
      end()
    })

    it('R43 lo que una extensión del navegador añada a la página no le quita sitio', () => {
      // Aquí no hay maquetación: se comprueba que solo las filas declaradas reciben altura.
      const rules = [...css.matchAll(/^\s*body(?:\[[^\]]*\])? \{([^}]*)\}/gm)].map(m => m[1])
      expect(rules[0]).toMatch(/grid-template-rows: minmax\(0, 1fr\)/)
      expect(rules[0]).toMatch(/grid-auto-rows: 0/)
      expect(rules.slice(1).join()).not.toMatch(/grid-auto-rows/)
      expect(css).toMatch(/#stage \{[^}]*grid-area: 1 \/ 1/)
    })

    it('al volver a preparar recupera el ángulo que había', () => {
      begin('0', '1')
      $('back').click(); settle()
      expect(mb.view.yaw).toBeCloseTo(Math.PI / 4, 2); expect(mb.view.zoom).toBeCloseTo(1, 1)
      end()
    })
  })

  it('R17 tras empezar, la batalla se resuelve sola y anuncia al ganador', () => {
    for (const n of all<HTMLInputElement>('.squad input')) { n.value = '12'; n.dispatchEvent(new Event('input')) }
    $('start').click()
    all<HTMLButtonElement>('#speed button').at(-1)!.click()
    for (let k = 0; k < 6000 && $('result').hidden; k++) tick(100)
    expect($('result').hidden).toBe(false)
    expect($('result').textContent).toMatch(/Gana el Bando|Nadie queda/)
    for (let i = 0; i < mb.sim.n; i++) expect(Math.abs(mb.sim.x[i]) <= HALF_X && Math.abs(mb.sim.z[i]) <= HALF_Z).toBe(true)
  }, 60000)
})

describe('figuras de los soldados', () => {
  const team = [new THREE.Color(1, 0.2, 0.1), new THREE.Color(0.1, 0.3, 1)]
  /** Dos soldados en llano, uno por bando y cara a cara, y sus piezas ya dibujadas. */
  const pair = (weapon = 'espada', extra: Partial<Squad> = {}) => {
    const squads: Squad[] = ([0, 1] as const).map(t => ({ id: t, team: t, weapon, count: 1, rect: { x0: t * 10 - 5, x1: t * 10 - 5, z0: 0, z1: 0 }, ...extra }))
    return new Sim({ squads, terrain: new Terrain(FLAT), friendlyFire: false, fleeRatio: 3, seed: 1 })
  }
  const draw = (sim: Sim, near = true, look: Look = 'figure') => {
    const f = (k: number) => new Float32Array(sim.n * k)
    const out = { trunk: f(16), trunkColor: f(3), limbs: f(16 * FINE), limbsColor: f(3 * FINE), held: f(16 * HELD), shields: f(16), shieldsColor: f(3), trims: f(16 * TRIMS), trimsColor: f(3 * TRIMS) }
    const n = drawSoldiers(sim, 1, sim.terrain, team, () => near, out, sim.n, look)
    const box = (m: Float32Array, i: number) => new THREE.Box3(new THREE.Vector3(-0.5, -0.5, -0.5), new THREE.Vector3(0.5, 0.5, 0.5)).applyMatrix4(new THREE.Matrix4().fromArray(m, i * 16))
    // Piezas por soldado con detalle: pierna derecha, pierna izquierda, cabeza, brazo derecho y brazo izquierdo.
    const each = n.limbs / sim.n, parts = (i: number) => Array.from({ length: each }, (_, k) => box(out.limbs, i * each + k))
    const whole = (i: number) => parts(i).reduce((a, b) => a.union(b), box(out.trunk, i))
    return { ...out, n, box, parts, whole }
  }

  it('R66 llevan cabeza, dos brazos y dos piernas, y de pie miden lo de siempre', () => {
    const d = draw(pair())
    expect(d.n).toEqual({ bodies: 2, limbs: 10, held: 2, shields: 0 })
    const { min, max } = d.whole(0)
    expect(min.y).toBeCloseTo(0, 1); expect(max.y).toBeCloseTo(1.8, 1)
    // Ninguna pieza sale del revés ni deformada.
    for (let k = 0; k < 10; k++) expect(new THREE.Matrix4().fromArray(d.limbs, k * 16).determinant()).toBeGreaterThan(0)
  })

  it('R74 quien ha escapado deja de dibujarse, y su montura también', () => {
    const s = pair('espada', { mount: 'horse' })
    const beasts = () => drawBeasts(s, 1, s.terrain, team, new Float32Array(16 * 99), new Float32Array(3 * 99))
    const two = beasts()
    s.state[0] = St.Gone
    expect(beasts()).toBe(two / 2)
    const d = draw(s)
    expect(d.n.limbs).toBe(5); expect(d.n.held).toBe(1)
    expect([...d.trunk.slice(0, 16)].every(v => v === 0)).toBe(true)
    expect(d.trunk[31]).toBe(1)
  })

  it('R111 el caballo desbocado que ha salido del escenario deja de dibujarse', () => {
    const s = pair('espada', { mount: 'horse' })
    const beasts = () => drawBeasts(s, 1, s.terrain, team, new Float32Array(16 * 99), new Float32Array(3 * 99))
    const two = beasts()
    s.beasts[0].gone = true
    expect(beasts()).toBe(two / 2)
  })

  it('R66 todo el cuerpo es del color del bando, sin petos', () => {
    const d = draw(pair())
    for (let i = 0; i < 2; i++) {
      const c = team[i]
      expect([...d.trunkColor.slice(i * 3, i * 3 + 3)].map(v => +v.toFixed(3))).toEqual([c.r, c.g, c.b])
      for (let k = i * 5; k < i * 5 + 5; k++) {
        const tone = d.limbsColor[k * 3] / c.r
        expect(tone).toBeGreaterThan(0.7); expect(tone).toBeLessThanOrEqual(1.001)
        expect(d.limbsColor[k * 3 + 1] / c.g).toBeCloseTo(tone, 3); expect(d.limbsColor[k * 3 + 2] / c.b).toBeCloseTo(tone, 3)
      }
    }
  })

  it('R66 los gestos siguen a la simulación: andar, batirse, tensar el arco, cojear y caer', () => {
    const [LEG_R, LEG_L, , ARM_R, ARM_L] = [0, 1, 2, 3, 4]
    const mid = (b: THREE.Box3) => b.getCenter(new THREE.Vector3())
    const s = pair(), still = draw(s).parts(0)
    s.vx[0] = 3; s.time = 0.17
    const walk = draw(s).parts(0)
    expect(Math.abs(mid(walk[LEG_R]).x - mid(walk[LEG_L]).x)).toBeGreaterThan(0.3)
    expect(Math.abs(mid(still[LEG_R]).x - mid(still[LEG_L]).x)).toBeLessThan(0.05)
    // En el lance, el brazo del arma se lanza hacia el rival.
    s.vx[0] = 0; s.mate[0] = 1; s.mate[1] = 0; s.heading[0] = Math.PI / 2
    const guard = draw(s).parts(0); s.lunge[0] = 1
    expect(mid(draw(s).parts(0)[ARM_R]).x).toBeGreaterThan(mid(guard[ARM_R]).x + 0.05)
    // El herido se dobla; el muerto queda tendido.
    const w = pair(); w.state[0] = St.Wounded; w.tilt[0] = w.ptilt[0] = 0.5
    expect(draw(w).whole(0).max.y).toBeLessThan(1.75)
    w.state[0] = St.Dead; w.tilt[0] = w.ptilt[0] = Math.PI / 2
    expect(draw(w).whole(0).max.y).toBeLessThan(0.6)
    // El arco se sostiene con la izquierda; la derecha retrocede al tensar y aparece la flecha.
    const a = pair('arco'); a.heading[0] = Math.PI / 2; a.target[0] = 1; a.target[1] = 0; a.cool.fill(3)
    const loose = draw(a); a.cool.fill(0)
    const drawn = draw(a), right = 4 // el carcaj va antes que los brazos
    expect(drawn.n.held).toBe(loose.n.held + 2)
    expect(mid(drawn.parts(0)[right]).x).toBeLessThan(mid(loose.parts(0)[right]).x - 0.1)
    expect(ARM_L).toBe(4)
  })

  it('R89 se ve quién está agachado, con cualquier detalle, y sigue pisando el suelo', () => {
    for (const look of ['bar', 'figure', 'full', 'fine'] as Look[]) {
      const s = pair('rifle'), up = draw(s, true, look); s.pinned[0] = 1
      const low = draw(s, true, look), top = (d: typeof up) => d.whole(0).max.y
      expect(top(low), look).toBeLessThan(top(up) - 0.25)
      expect(top(low), look).toBeGreaterThan(0.9)
      if (look !== 'bar') { expect(low.whole(0).min.y, look).toBeGreaterThan(-0.25); expect(low.whole(0).min.y, look).toBeLessThan(0.1) }
    }
  })
  it('R88 el oficial y el estandarte se distinguen con cualquier detalle, también de lejos', () => {
    for (const look of ['bar', 'figure', 'full', 'fine'] as Look[]) for (const detail of [true, false]) {
      const s = pair(), plain = draw(s, detail, look)
      s.rank[0] = 1; const officer = draw(s, detail, look)
      s.rank[0] = 2; const banner = draw(s, detail, look)
      const top = (d: typeof plain) => { let y = 0; for (let k = 0; k < d.n.limbs; k++) y = Math.max(y, d.box(d.limbs, k).max.y); return y }
      expect(officer.n.limbs, `${look} ${detail}`).toBe(plain.n.limbs + 3)
      expect(top(officer)).toBeGreaterThan(2.1)
      expect(banner.n.limbs).toBe(plain.n.limbs + 2); expect(banner.n.held).toBe(plain.n.held + 1)
      expect(top(banner)).toBeGreaterThan(3)
      s.state[0] = St.Dead; s.tilt[0] = s.ptilt[0] = Math.PI / 2
      expect(top(draw(s, detail, look))).toBeLessThan(Math.max(2.1, top(plain) + 0.01)) // al caer, el estandarte va al suelo
    }
  })
  it('R114 el caballo del oficial es blanco, y él se ve por encima de su tropa', () => {
    const s = new Sim({ squads: [{ id: 1, team: 0, weapon: 'espada', count: 120, lead: true, rect: { x0: -10, x1: -4, z0: -10, z1: 10 } }, { id: 2, team: 1, weapon: 'espada', count: 4, mount: 'horse', rect: { x0: 10, x1: 14, z0: -8, z1: 8 } }], terrain: new Terrain(FLAT), friendlyFire: true, fleeRatio: 2, seed: 1 })
    const m = new Float32Array(16 * 99), c = new Float32Array(3 * 99), n = drawBeasts(s, 1, s.terrain, [new THREE.Color(1, 0, 0), new THREE.Color(0, 0, 1)], m, c)
    expect(n).toBe(5 * 9)
    const bright = (k: number) => c[k * 27] + c[k * 27 + 1] + c[k * 27 + 2]
    for (let k = 1; k < 5; k++) expect(bright(0)).toBeGreaterThan(bright(k) * 1.8)
  })
  it('R47 R66 el escudo va por delante, en el brazo contrario al del arma', () => {
    const s = pair('espada', { shield: true }); s.heading[0] = Math.PI / 2
    const d = draw(s), c = d.box(d.shields, 0).getCenter(new THREE.Vector3()), arms = d.parts(0).slice(3).map(b => b.getCenter(new THREE.Vector3()))
    expect(d.n.shields).toBe(2)
    expect(c.x).toBeGreaterThan(s.x[0] + 0.2)
    expect(c.distanceTo(arms[1])).toBeLessThan(c.distanceTo(arms[0]))
  })

  it('R29 R66 los jinetes van sentados sobre el lomo, con las piernas a los lados', () => {
    const s = pair('espada', { mount: 'horse' }), d = draw(s), [r, l] = d.parts(0), lomo = 1.5
    expect(d.box(d.trunk, 0).min.y).toBeGreaterThan(lomo - 0.1)
    expect(r.min.y).toBeLessThan(lomo - 0.3); expect(r.min.y).toBeGreaterThan(0.3)
    expect(r.getCenter(new THREE.Vector3()).distanceTo(l.getCenter(new THREE.Vector3()))).toBeGreaterThan(0.6)
  })

  /** Lo que llevan de más, con cualquier detalle, oficiales (penacho, charreteras y capa), estandartes (paño y franja) y armaduras (casco, y con la pesada también peto). */
  const badges = () => mb.sim.rank.reduce((s, r) => s + [0, 3, 2][r], 0) + mb.sim.armor.reduce((s, a) => s + a, 0)
  it('R39 R66 de lejos se quedan en cabeza y cuerpo, y de cerca solo llevan detalle los que se ven', () => {
    set($<HTMLSelectElement>('size'), '1'); set($<HTMLSelectElement>('preset'), '2')
    mb.view.unframe(); (mb.view as unknown as { goal: null }).goal = null
    mb.view.look.set(0, 0, 0)
    const n = mb.sim.n, count = (zoom: number) => { mb.view.setZoom(zoom); tick(16); return mesh('limbs').count }
    expect(count(1)).toBe(n + badges())
    const all = count(1.5), close = count(7)
    expect(all).toBeGreaterThan(n * 4)
    expect(close).toBeGreaterThan(n); expect(close).toBeLessThan(all * 0.6)
  })

  it('R17 R66 R67 dibujar, con el detalle que sea, no cambia la batalla', () => {
    const run = (look: boolean) => {
      const squads: Squad[] = ([0, 1] as const).map(t => ({ id: t, team: t, weapon: t ? 'espada' : 'arco', count: 60, rect: { x0: t * 24 - 14, x1: t * 24 - 10, z0: -12, z1: 12 } }))
      const s = new Sim({ squads, terrain: new Terrain(FLAT), friendlyFire: true, fleeRatio: 3, seed: 7 })
      for (let k = 0; k < 600; k++) { s.step(); if (look) draw(s, k % 2 === 0, (['bar', 'figure', 'plain', 'full', 'face', 'fine'] as const)[(k >> 1) % 6]) }
      return [s.counts, [...s.x], [...s.hp], [...s.tilt]]
    }
    expect(run(true)).toEqual(run(false))
  })

  it('R105 nada más empezar, la barra espaciadora ya pausa la batalla y su clima', () => {
    const start = $('start'); start.focus(); start.click()
    ;(document.activeElement ?? document.body).dispatchEvent(Object.assign(new Event('keydown', { bubbles: true, cancelable: true }), { key: ' ' }))
    expect($('resume').hidden).toBe(false)
    $('back').click()
  })

  it('R67 el detalle se elige en los ajustes, también en plena batalla, y se recuerda', () => {
    const level = $<HTMLSelectElement>('level')
    expect([...level.options].map(o => o.textContent)).toEqual(['Sencillo', 'Figuras', 'Vestidos', 'Detallados'])
    expect(level.value).toBe('figuras')
    mb.view.look.set(0, 0, 0); mb.view.setZoom(1.5)
    const pieces = (v: string) => { set(level, v); tick(16); expect(localStorage.getItem('detalle')).toBe(v); return mesh('limbs').count }
    const plain = pieces('figuras')
    $('start').click()
    const sim = mb.sim
    expect(pieces('sencillo')).toBe(badges())
    expect(mesh('bodies').count).toBe(sim.n)
    expect(mb.sim).toBe(sim) // la batalla sigue siendo la misma
    $('back').click(); (mb.view as unknown as { goal: null }).goal = null
    mb.view.look.set(0, 0, 0); mb.view.setZoom(1.5)
    expect(pieces('vestidos')).toBeGreaterThan(plain * 1.3)
    expect(pieces('detallados')).toBeGreaterThan(plain * 1.3)
    pieces('figuras')
  })

  it('R115 los detallados tienen más piezas que los vestidos, miden lo mismo y caben en lo reservado, con cualquier arma', () => {
    for (const w of WEAPONS) for (const mount of ['foot', 'horse', 'elephant'] as const) for (const armor of ['none', 'heavy'] as const) {
      const name = `${w.id} ${mount} ${armor}`, s = pair(w.id, { mount, armor, shield: true })
      s.cool.fill(0); s.target[0] = 1; s.target[1] = 0
      const face = draw(s, true, 'face'), fine = draw(s, true, 'fine')
      expect(fine.n.limbs + fine.n.trims!, name).toBeGreaterThan((face.n.limbs + face.n.held) * 1.5)
      expect(fine.n.limbs / 2, name).toBeLessThanOrEqual(FINE); expect(fine.n.trims! / 2, name).toBeLessThanOrEqual(TRIMS)
      for (const [m, n] of [[fine.limbs, fine.n.limbs], [fine.trims, fine.n.trims!]] as const) for (let k = 0; k < n; k++)
        expect(new THREE.Matrix4().fromArray(m, k * 16).determinant(), `${name}, pieza ${k}`).toBeGreaterThan(0)
      expect([...fine.trunkColor.slice(0, 6)], name).toEqual([...face.trunkColor.slice(0, 6)])
    }
    const { min, max } = draw(pair('punos'), true, 'fine').whole(0)
    expect(min.y).toBeCloseTo(0, 1); expect(max.y).toBeGreaterThan(1.75); expect(max.y).toBeLessThan(2.1)
  })

  it('R115 el arma de los detallados tiene partes de distinto color', () => {
    const tones = (look: Look, weapon: string) => { const d = draw(pair(weapon), true, look); return new Set(Array.from({ length: d.n.limbs }, (_, k) => [...d.limbsColor.slice(k * 3, k * 3 + 3)].join())).size + (d.n.held ? 1 : 0) }
    for (const w of ['garrote', 'espada', 'pica', 'arco', 'rifle', 'metralleta', 'bazooka']) expect(tones('fine', w), w).toBeGreaterThan(tones('face', w))
  })

  it('R116 con «Detallados» también ganan piezas los animales, la artillería, los disparos y el escenario; con los demás todo queda como estaba', () => {
    const land = (mb.view as unknown as { land: { group: THREE.Group } }).land, level = $<HTMLSelectElement>('level')
    set($<HTMLSelectElement>('size'), '1'); set($<HTMLSelectElement>('land'), 'Aldea')
    const solid = () => { let n = 0; land.group.traverse(o => { n += (o as THREE.InstancedMesh).count ?? 0 }); return n }
    const troop = all<HTMLSelectElement>('.team[data-t="0"] .squad select')
    set(troop[1], 'horse')
    mb.view.unframe(); (mb.view as unknown as { goal: null }).goal = null
    mb.view.look.set(0, 0, 0)
    const count = (v: string) => { set(level, v); mb.view.setZoom(1.5); tick(16); return [mesh('beasts').count, solid()] }
    const before = count('vestidos'), rich = count('detallados'), herd = mb.sim.beasts.length
    expect(rich[0]).toBeGreaterThan(before[0]); expect(rich[0]).toBeLessThanOrEqual(herd * FINE_BEAST.horse)
    expect(rich[1]).toBeGreaterThan(before[1] * 2)
    expect(count('vestidos')).toEqual(before)
    // Un disparo de cañón en vuelo y una explosión.
    const sparks = (v: string) => {
      set(level, v); tick(16)
      const s = mb.sim
      s.shots = 1; s.sx[0] = s.sz[0] = 0; s.sy[0] = 3; s.svx[0] = 20; s.svy[0] = s.svz[0] = 0; s.sweapon[0] = WEAPONS.findIndex(w => w.id === 'canon-bala')
      s.blasts.push({ x: 0, y: 0, z: 0, r: 3 } as (typeof s.blasts)[number])
      mb.view.render(s, 1, 0.016)
      const got = [mesh('shots').count, mesh('munitions').count, mesh('glows').count, mesh('trims').count]
      s.shots = 0
      return got
    }
    const [, ball, glow] = sparks('detallados'); expect(ball).toBeGreaterThan(1); expect(glow).toBeGreaterThan(0)
    for (const v of ['vestidos', 'figuras', 'sencillo']) expect(sparks(v), v).toEqual([1, 0, 0, 0])
    set(level, 'figuras'); set(troop[1], 'foot'); set($<HTMLSelectElement>('land'), 'Llanura')
  })

  it('R116 cada pieza de artillería detallada tiene más bloques, y caben en lo reservado', () => {
    for (const w of WEAPONS.filter(w => w.engine)) for (const [kick, cool] of [[0, 0], [1, 5]]) {
      const n = (fine: boolean) => drawEngine(new Float32Array(16 * FINE_ENGINE), new Float32Array(3 * FINE_ENGINE), 0, w, 0, 0, 0, kick, cool, new Terrain(FLAT), () => {}, fine)
      expect(n(true), w.id).toBeGreaterThan(n(false) * 2); expect(n(true), w.id).toBeLessThanOrEqual(FINE_ENGINE)
      expect(drawEngine(new Float32Array(0), new Float32Array(0), MAX_ENGINE_PARTS - 5, w, 0, 0, 0, kick, cool, new Terrain(FLAT), () => {}, true), w.id).toBe(MAX_ENGINE_PARTS - 5)
    }
  })

  it('R117 si se ven demasiados a la vez, los detallados bajan un escalón, todos por igual', () => {
    set($<HTMLSelectElement>('size'), '1'); set($<HTMLSelectElement>('preset'), '2')
    set($<HTMLSelectElement>('level'), 'detallados')
    // Al centro de la primera tropa.
    const own = [...mb.sim.squad].flatMap((q, i) => q === 0 ? [i] : []), sum = (k: 'x' | 'z') => own.reduce((a, i) => a + mb.sim[k][i], 0) / own.length
    mb.view.unframe(); (mb.view as unknown as { goal: null }).goal = null
    mb.view.look.set(...([sum('x'), 0, sum('z')] as [number, number, number])); mb.view.setZoom(4)
    const usual = mb.view.crowd, seen = (crowd: number) => { mb.view.crowd = crowd; tick(16); return { trims: mesh('trims').count, limbs: mesh('limbs').count } }
    const rich = seen(1e6), poor = seen(5)
    expect(rich.trims).toBeGreaterThan(300)
    expect(poor.trims).toBe(0); expect(poor.limbs).toBeGreaterThan(mb.sim.n); expect(poor.limbs).toBeLessThan(rich.limbs)
    expect(seen(1e6)).toEqual(rich) // y al acercarse, o al quedar menos, vuelven
    mb.view.crowd = usual
    set($<HTMLSelectElement>('level'), 'figuras')
  })

  it('R67 la barra mide lo mismo que la figura', () => {
    const { min, max } = draw(pair(), true, 'bar').box(draw(pair(), true, 'bar').trunk, 0)
    expect(min.y).toBeCloseTo(0, 1); expect(max.y).toBeCloseTo(1.8, 1)
  })

  it('R68 el torso es del color del bando y la cabeza, de piel', () => {
    const d = draw(pair(), true, 'face')
    for (let i = 0; i < 2; i++) {
      expect([...d.trunkColor.slice(i * 3, i * 3 + 3)].map(v => +v.toFixed(3))).toEqual([team[i].r, team[i].g, team[i].b])
      const far = draw(pair(), false, 'plain'), skin = dress('espada', i).skin
      skin.forEach((v, k) => expect(far.limbsColor[i * 3 + k]).toBeCloseTo(v, 5))
    }
  })

  it('R68 cada época tiene su ropa, y dentro de una tropa hay variedad', () => {
    const kinds = (w: string) => Array.from({ length: 60 }, (_, k) => dress(w, k))
    const boots = (w: string) => JSON.stringify([kinds(w)[0].boot, kinds(w)[0].body])
    expect(new Set(['garrote', 'espada', 'canon-bala', 'rifle', 'metralleta'].map(boots)).size).toBe(5)
    for (const w of WEAPONS) {
      const o = kinds(w.id)
      expect(new Set(o.map(v => v.skin)).size, w.id).toBeGreaterThan(3)
      expect(new Set(o.map(v => JSON.stringify(v.head))).size, w.id).toBeGreaterThan(3)
      expect(dress(w.id, 7)).toEqual(dress(w.id, 7))
    }
  })

  it('R94 vestidos, solo lleva casco quien lleva armadura, y peto quien la lleva pesada, según la época', () => {
    // Metal o casco de campaña: grises claros sin tono, latón, caqui u oliva en la cabeza.
    const steel = (c: unknown) => Array.isArray(c) && Math.max(...c) - Math.min(...c) < 0.1 && Math.min(...c) > 0.25 && Math.max(...c) < 0.6
    for (const w of ['garrote', 'espada', 'pica', 'arco', 'rifle', 'metralleta']) {
      const [bare, light, heavy] = [0, 1, 2].map(a => Array.from({ length: 200 }, (_, k) => dress(w, k, a)))
      const looks = (l: typeof bare) => new Set(l.map(o => JSON.stringify(o.head.slice(0, o.bold))))
      const none = looks(bare), some = looks(light)
      expect([...some].every(h => !none.has(h)), `${w}: el casco solo lo lleva quien tiene armadura`).toBe(true)
      if (['garrote', 'espada', 'pica', 'arco'].includes(w)) {
        expect(bare.every(o => !o.head.slice(0, o.bold).some(p => steel(p[7]) && p[3] > 0.45)), w).toBe(true)
        expect(light.every(o => o.head.some(p => steel(p[7]))), w).toBe(true)
      }
      expect(heavy[0].body.length, w).toBeGreaterThan(bare[0].body.length + 2)
      expect(JSON.stringify(heavy[0].body), w).not.toBe(JSON.stringify(light[0].body))
    }
  })
  it('R94 con cualquier detalle, y de lejos, se distingue quién lleva armadura y cuál', () => {
    for (const look of ['bar', 'figure', 'plain'] as Look[]) for (const near of [true, false]) {
      const n = (['none', 'light', 'heavy'] as const).map(armor => { const s = pair('garrote', { armor }); return JSON.stringify([...draw(s, near, look).limbsColor]) })
      expect(new Set(n).size, `${look} ${near}`).toBe(3)
    }
  })

  it('R68 quien saca el cuchillo no se cambia de ropa, aunque se vista a media batalla', () => {
    const before = draw(pair('arco'), false, 'plain'), s = pair('arco')
    s.weapon.fill(WEAPONS.findIndex(w => w.id === 'cuchillo'))
    const legs = (sim: Sim) => [...draw(sim, true, 'plain').limbsColor.slice(0, 12)]
    expect(legs(s)).toEqual(legs(pair('arco')))
    expect(draw(s, false, 'plain').limbsColor).toEqual(before.limbsColor)
  })

  it('R39 R68 ningún soldado vestido pasa de las piezas previstas', () => {
    const face = Math.max(...Object.values(FACES).map(f => 4 + (f.stare ? 2 : 0) + (f.open ? 1 + (f.teeth ? 1 : 0) + (f.curve ? 2 : 0) : 2)))
    for (const w of WEAPONS) for (const armor of [0, 1, 2]) for (let k = 0; k < 2000; k++) {
      const o = dress(w.id, k, armor)
      // Piernas con pie, cabeza y brazos con mano; aparte, prendas, cara y carcaj.
      // Los oficiales suman penacho y capa; los estandartes, paño y franja.
      expect(2 + 6 + 1 + 4 + o.head.length + o.body.length + face + (w.id === 'arco' ? 1 : 0)).toBeLessThanOrEqual(DRESSED)
    }
  })

  it('R69 la cara dice lo que le pasa a cada uno', () => {
    const s = pair(), of = (hit = 0, speed = 0) => mood(s, 0, hit, speed)
    expect(of()).toBe(Mood.Calm)
    expect(of(0, 4)).toBe(Mood.Thrill)
    s.mate[0] = 1; expect(of()).toBe(Mood.Anger); expect(of(1)).toBe(Mood.Shout)
    s.mate[0] = -1; s.state[0] = St.Flee; expect(of()).toBe(Mood.Fear)
    s.cornered[0] = 1; expect(of()).toBe(Mood.Anger)
    s.cornered[0] = 0; s.state[0] = St.Wounded; expect(of()).toBe(Mood.Hurt)
    s.state[0] = St.Dying; expect(of()).toBe(Mood.Dying)
    s.state[0] = St.Dead; expect(of()).toBe(Mood.Dead)
    s.state[0] = St.Fight; s.winner = 0; expect(of()).toBe(Mood.Joy)
    const a = pair('arco'); a.target[0] = 1; expect(mood(a, 0, 0, 0)).toBe(Mood.Focus)
    // Ira hacia dentro, dolor hacia fuera, y la boca hacia abajo salvo con adrenalina o alegría.
    expect(FACES[Mood.Anger].slant).toBeGreaterThan(0); expect(FACES[Mood.Hurt].slant).toBeLessThan(0)
    for (const m of [Mood.Anger, Mood.Hurt, Mood.Dying]) expect(FACES[m].curve).toBeLessThan(0)
    for (const m of [Mood.Thrill, Mood.Joy]) expect(FACES[m].curve).toBeGreaterThan(0)
  })

  it('R78 el agotado se encorva y jadea con cualquier detalle, baja el arma y se le nota en la cara', () => {
    for (const look of ['bar', 'figure', 'face'] as const) {
      const fresh = pair(), spent = pair(); spent.fatigue.fill(1)
      /** Cuánto se inclina hacia delante, en radianes. */
      const stoop = (s: Sim) => { const t = draw(s, true, look).trunk; return Math.acos(t[5] / Math.hypot(t[4], t[5], t[6])) }
      expect(stoop(fresh), look).toBeLessThan(0.01); expect(stoop(spent), look).toBeGreaterThan(0.2)
      const breath = [0, 0.3, 0.6].map(t => { spent.time = t; return stoop(spent) })
      expect(Math.max(...breath) - Math.min(...breath), look).toBeGreaterThan(0.02)
      const mild = pair(); mild.fatigue.fill(0.3) // un poco cansado no se nota
      expect(draw(mild, true, look).trunk).toEqual(draw(fresh, true, look).trunk)
    }
    const s = pair('garrote'), tip = () => { const d = draw(s); return d.box(d.held, 0).max.y }, ready = tip()
    s.fatigue.fill(1); expect(tip()).toBeLessThan(ready - 0.5)
    expect(mood(s, 0, 0, 0)).toBe(Mood.Weary)
    s.mate[0] = 1; expect(mood(s, 0, 0, 0)).toBe(Mood.Weary); expect(mood(s, 0, 1, 0)).toBe(Mood.Shout)
    s.mate[0] = -1; s.state[0] = St.Flee; expect(mood(s, 0, 0, 0)).toBe(Mood.Fear)
  })

  it('R78 en una batalla corriente se acaba viendo a muchos cansados, pero no a todos', () => {
    const line = (team: 0 | 1): Squad => ({ id: team, team, weapon: 'espada', count: 400, rect: team ? { x0: 15, z0: -30, x1: 25, z1: 30 } : { x0: -25, z0: -30, x1: -15, z1: 30 } })
    const s = new Sim({ squads: [line(0), line(1)], friendlyFire: true, fleeRatio: 2, seed: 1 })
    while (s.time < 45) s.step()
    const up = [...Array(s.n).keys()].filter(i => s.state[i] === St.Fight), tired = up.filter(i => weariness(s, i) > 0).length / up.length
    expect(tired).toBeGreaterThan(0.2); expect(tired).toBeLessThan(0.7)
  })

  it('R78 el que está a punto de huir se echa atrás y tiembla, con cara de miedo', () => {
    for (const look of ['bar', 'figure', 'face'] as const) {
      const s = pair(); s.dread.fill(1)
      const back = () => { const t = draw(s, true, look).trunk; return t[6] * Math.cos(s.heading[0]) + t[4] * Math.sin(s.heading[0]) }
      expect(back(), look).toBeLessThan(-0.03)
      const aim = [0, 0.05, 0.1, 0.15].map(t => { s.time = t; return draw(s, true, look).trunk[0] })
      expect(Math.max(...aim) - Math.min(...aim), look).toBeGreaterThan(0.003)
      expect(mood(s, 0, 0, 0)).toBe(Mood.Fear)
      s.dread.fill(0.2); s.time = 0
      expect(draw(s, true, look).trunk).toEqual(draw(pair(), true, look).trunk)
    }
  })

  it('R69 las expresiones solo se dibujan de cerca', () => {
    const count = (look: Look) => draw(pair(), true, look).n.limbs
    expect(count('face')).toBeGreaterThan(count('full')); expect(count('full')).toBeGreaterThan(count('plain'))
  })
})

// La última: carga otra copia del juego en la misma página.
describe('demostración', () => {
  const home = () => document.querySelector<HTMLButtonElement>('#bar .home')!.click()
  const slain = (t: number) => { const s = mb.sim; for (let i = 0; i < s.n; i++) if (s.team[i] === t) s.state[i] = St.Dead }
  const wait = (seconds: number) => { for (let k = 0; k < seconds * 20; k++) tick(50) }
  /** Lo que el usuario tiene preparado: tropas, tablero, terreno y reglas. */
  const mine = () => {
    const { friendlyFire, fleeRatio, escape, pauses } = mb.sim.cfg
    return JSON.stringify([mb.squads, BOARD, mb.sim.terrain.cfg, mb.sim.sky.id, $<HTMLSelectElement>('weather').value, { friendlyFire, fleeRatio, escape, pauses }])
  }
  const saved = () => JSON.stringify([localStorage.getItem('ajustes'), localStorage.getItem('detalle'), $<HTMLInputElement>('ff').checked, $<HTMLInputElement>('flee').value, ...all<HTMLInputElement>('#pauses input').map(e => e.value)])
  const begin = () => { home(); $('demo').click() }

  it('R80 desde el menú principal empieza una batalla, y a los 10 segundos de cada final arranca otra', () => {
    home()
    expect($('demo').closest('#menu')).toBeTruthy(); expect($('demo').textContent).toBe('Demostración')
    $('demo').click()
    expect(document.body.dataset.mode).toBe('battle')
    let kind = ''
    for (let round = 0; round < 4; round++) {
      const s = mb.sim
      expect($('caption').textContent).not.toBe(kind); kind = $('caption').textContent!
      wait(1); expect(s.time).toBeGreaterThan(0.5)
      slain(round % 2); tick(50)
      expect($('result').hidden).toBe(false)
      expect($('result').textContent).toContain(`Gana el Bando ${round % 2 ? 'A' : 'B'}`)
      expect($('countdown').textContent).toBe('Siguiente batalla en 10 s')
      wait(5); expect($('countdown').textContent).toMatch(/en [56] s/)
      wait(4.7); expect(mb.sim).toBe(s)
      wait(0.6); expect(mb.sim).not.toBe(s); expect(mb.sim.winner).toBe(-1); expect($('result').hidden).toBe(true)
    }
    home()
    expect(document.body.dataset.mode).toBe('menu')
    const s = mb.sim
    wait(12); expect(mb.sim).toBe(s)
  })

  it('R80 los 10 segundos son de reloj, aunque la batalla vaya más deprisa', () => {
    begin()
    document.querySelector<HTMLButtonElement>('#speed [data-v="4"]')!.click()
    slain(0); tick(50)
    const s = mb.sim
    wait(9); expect(mb.sim).toBe(s)
    wait(1.5); expect(mb.sim).not.toBe(s)
    document.querySelector<HTMLButtonElement>('#speed [data-v="1"]')!.click()
    home()
  })

  it('R81 en un móvil hay menos soldados', () => {
    // Tres vueltas a todas las clases: con una sola, 2 de cada 100 veces ninguna pasaba de 600.
    const most = () => { let n = 0; begin(); for (let k = 0; k < 48; k++) { n = Math.max(n, mb.sim.n); $('next').click() } home(); return n }
    expect(most()).toBeGreaterThan(600)
    const real = window.matchMedia
    window.matchMedia = (q => ({ matches: q.includes('coarse') })) as typeof matchMedia
    try { expect(most()).toBeLessThan(460) } finally { window.matchMedia = real }
  })

  it('R82 la batalla que se eterniza se da por acabada, y la demostración sigue', () => {
    begin()
    const s = mb.sim
    s.time = LIMIT - 1; tick(50)
    expect($('result').hidden).toBe(true)
    wait(1.5)
    expect(s.winner).toBe(-1); expect($('result').hidden).toBe(false)
    expect($('result').textContent).toContain('sin vencedor')
    wait(10.5); expect(mb.sim).not.toBe(s)
    home()
  })

  it('R83 al salir, los ajustes y la preparación siguen como estaban', () => {
    $('play').click()
    set($<HTMLSelectElement>('size'), '1.5'); set($<HTMLSelectElement>('land'), 'Aldea')
    set($<HTMLSelectElement>('weather'), 'rain')
    set($<HTMLInputElement>('flee'), '4', 'input'); set($<HTMLSelectElement>('level'), 'sencillo')
    const was = mine(), kept = saved()
    for (const leave of [home, () => $('back').click()]) {
      begin()
      const rules = new Set<string>()
      for (let k = 0; k < 6; k++) { rules.add(JSON.stringify(mb.sim.cfg.fleeRatio)); expect(mb.view.level).toBe('sencillo'); $('next').click() }
      expect(rules.size).toBeGreaterThan(2)
      expect(saved()).toBe(kept)
      leave()
      expect(mine()).toBe(was); expect(saved()).toBe(kept)
    }
    home(); $('play').click()
    set($<HTMLSelectElement>('size'), '1'); set($<HTMLSelectElement>('weather'), 'clear'); $('defaults').click()
  })

  it('R83 si se cambia una regla durante la demostración, desde entonces mandan las del usuario', () => {
    begin()
    expect($('demoNote').hidden).toBe(false)
    set($<HTMLInputElement>('flee'), '5', 'input')
    for (let k = 0; k < 4; k++) {
      expect([mb.sim.cfg.fleeRatio, mb.sim.cfg.friendlyFire, mb.sim.cfg.pauses!.arco]).toEqual([5, true, 7])
      $('next').click()
    }
    home(); $('defaults').click()
    expect($('demoNote').hidden).toBe(true)
  })

  it('R84 desde el menú de batalla se pausa, también la cuenta atrás, y se pasa a la siguiente', () => {
    begin()
    expect($('bar').contains($('next'))).toBe(true); expect($('next').hidden).toBe(false); expect($('back').hidden).toBe(true)
    let s = mb.sim
    $('burger').click(); $('next').click()
    expect(mb.sim).not.toBe(s); expect($('bar').hidden).toBe(true); expect(document.body.dataset.mode).toBe('battle')
    slain(0); tick(50); wait(3)
    s = mb.sim
    $('pause').click()
    const left = $('countdown').textContent
    wait(15); expect(mb.sim).toBe(s); expect($('countdown').textContent).toBe(left)
    $('resume').click(); wait(8); expect(mb.sim).not.toBe(s)
    slain(0); tick(50); s = mb.sim
    all<HTMLButtonElement>('#result button')[0].click(); expect(mb.sim).not.toBe(s)
    // Lo que el usuario tenga abierto no se cierra al cambiar de batalla.
    document.querySelector<HTMLButtonElement>('#bar .gear')!.click()
    slain(0); tick(50); s = mb.sim; wait(10.5)
    expect(mb.sim).not.toBe(s); expect($('settings').hidden).toBe(false)
    $('closeSettings').click(); home()
    // Fuera de la demostración, el menú de batalla es el de siempre.
    $('play').click(); $('start').click()
    expect($('next').hidden).toBe(true); expect($('back').hidden).toBe(false); expect($('caption').hidden).toBe(true)
    slain(0); tick(50); expect($('result').textContent).toContain('Volver a preparar')
    $('back').click()
  })
})

it('R71 los ajustes se recuerdan al volver a abrir el juego, y los guardados que no valen se ignoran', async () => {
  const reopen = async () => { vi.resetModules(); await import('../src/main'); const c = (window as unknown as { mb: typeof mb }).mb.sim.cfg; return [c.friendlyFire, c.fleeRatio, c.pauses!.arco] }
  const ff = $<HTMLInputElement>('ff')
  set(document.querySelector<HTMLInputElement>('#pauses input[data-w=arco]')!, '10', 'input'); set($<HTMLInputElement>('flee'), '4', 'input')
  ff.checked = false; ff.dispatchEvent(new Event('change'))
  const page = () => { document.body.innerHTML = html.match(/<body[^>]*>([\s\S]*)<\/body>/)![1].replace(/<script[\s\S]*?<\/script>/g, '') }
  page(); expect(await reopen()).toEqual([false, 4, 10])
  for (const bad of ['{roto', 'null', '{"fleeRatio":"x","pauses":{"arco":null}}']) {
    localStorage.setItem('ajustes', bad)
    page(); expect(await reopen(), bad).toEqual([true, 2, 7])
  }
})
