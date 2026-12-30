// @vitest-environment happy-dom
import * as THREE from 'three'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import html from '../index.html?raw'
import css from '../src/style.css?raw'
import { BOARD, HALF_X, HALF_Z } from '../src/sim/board'
import { St, type Sim } from '../src/sim/sim'
import type { Squad } from '../src/sim/formation'
import { WEAPONS } from '../src/sim/weapons'
import { PRESETS } from '../src/presets'
import type { View } from '../src/view/scene'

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
  document.body.innerHTML = html.match(/<body[^>]*>([\s\S]*)<\/body>/)![1].replace(/<script[\s\S]*?<\/script>/g, '')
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

  it('R12 se elige cuántos soldados hay, hasta miles por bando', () => {
    const n = all<HTMLInputElement>('.team[data-t="0"] .squad input')[0]
    set(n, '1500', 'input')
    expect(mb.sim.counts[0].start).toBe(1600)
    set(n, '99999')
    expect(mb.sim.counts[0].start).toBe(2000)
    set(all<HTMLInputElement>('.team[data-t="0"] .squad input')[0], '30')
    expect(mb.sim.counts[0].start).toBe(130)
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
      if (p.land) expect($<HTMLSelectElement>('land').value, p.name).toBe(p.land)
    })
    set($<HTMLSelectElement>('land'), before); set(pick, '0')
  })

  it('R62 la formación cerrada se elige en el panel, solo a pie y cuerpo a cuerpo', () => {
    const weapon = () => all<HTMLSelectElement>('.team[data-t="0"] .squad select')[0], row = () => all('.team[data-t="0"] .squad')[0]
    const box = () => [...row().querySelectorAll<HTMLInputElement>('input[type=checkbox]')][1]
    set(weapon(), 'espada')
    expect(box().checked).toBe(false); expect(mb.sim.tight[0]).toBe(0)
    box().checked = true; box().dispatchEvent(new Event('change'))
    expect(mb.sim.tight[0]).toBe(1)
    set(weapon(), 'pica')
    expect(box().checked).toBe(true); expect(mb.sim.tight[0]).toBe(1)
    set(weapon(), 'rifle')
    expect(box()).toBeUndefined()
  })

  it('R25 R28 R41 daño amigo y cadencia de cada arma se eligen en el panel', () => {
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

