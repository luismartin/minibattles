/** Utilidades de las pruebas en un Chrome de verdad. */
import { test as base, expect, type Page } from '@playwright/test'
import type { Sim } from '../../src/sim/sim'
import type { Squad } from '../../src/sim/formation'
import type { View } from '../../src/view/scene'

declare global {
  interface Window {
    mb: { view: View; sim: Sim; squads: Squad[] }
    /** Con el reloj parado, avanza `n` fotogramas de `ms`; sin `draw`, sin gastar tiempo en dibujarlos. */
    tick(n: number, ms?: number, draw?: boolean): void
    /** Vuelve a empezar el azar fijado. */
    reseed(): void
  }
}
export { expect }

/** Cualquier error de la página, aunque la prueba no lo busque, la hace fallar. */
export const test = base.extend<{ errors: string[] }>({
  errors: [async ({ page }, use) => {
    const errors: string[] = []
    page.on('pageerror', e => errors.push(String(e)))
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
    await use(errors)
    expect(errors, 'errores en la página').toEqual([])
  }, { auto: true }],
})

/**
 * Abre el juego con el azar fijado, para que todas las veces salga lo mismo.
 * Entra en la preparación, salvo que se pida quedarse en el menú principal con `menu`.
 * `still`: además, el tiempo solo avanza con `tick`, así que da igual lo rápido que sea el equipo.
 */
export async function open(page: Page, { still = false, url = '/', menu = false } = {}) {
  await page.addInitScript(still => {
    let s = 7
    Math.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
    // Three.js gasta azar con cada objeto que crea: sin esto, añadir uno al dibujo cambiaría las batallas de las capturas.
    window.reseed = () => { s = 7 }
    if (!still) return
    let now = 1000, next: FrameRequestCallback = () => {}
    performance.now = () => now
    window.requestAnimationFrame = f => { next = f; return 1 }
    window.tick = (n, ms = 50, draw = false) => {
      const r = window.mb.view.renderer, render = r.render
      if (!draw) r.render = () => {}
      for (let k = 0; k < n; k++) { now += ms; next(now) }
      r.render = render
    }
  }, still)
  await page.goto(url)
  await expect(page.locator('#stage canvas')).toBeVisible()
  if (still) await page.evaluate(() => window.tick(1))
  if (menu) return
  await page.click('#play')
  // El lienzo cambia de ancho al salir del menú, un poco después que la página; en un equipo lento se capturaba antes.
  await page.waitForFunction(() => { const c = document.querySelector<HTMLCanvasElement>('#stage canvas')!; return document.body.dataset.mode === 'setup' && c.clientWidth === c.parentElement!.clientWidth }, null, { polling: 20 })
}

/** Pulsa una opción del menú desplegable de la batalla, y lo deja recogido. */
export async function option(page: Page, sel: string) {
  if (!await page.locator('#bar').isVisible()) await page.click('#burger')
  await page.click(sel)
  if (await page.locator('#bar').isVisible()) await page.click('#burger')
}
/** Elige el detalle de los soldados en los ajustes, desde donde se esté. */
export async function detail(page: Page, level: 'sencillo' | 'figuras' | 'vestidos' | 'detallados') {
  if (await page.locator('#burger').isVisible()) await page.click('#burger')
  await page.locator('.gear').filter({ visible: true }).first().click()
  await page.selectOption('#level', level)
  await page.click('#closeSettings')
}

export interface Picture { w: number; h: number; data: number[] }
/** Lo que se ve en el lienzo, reducido a una cuadrícula de colores medios de `w` celdas de ancho. */
export const look = (page: Page, w = 120): Promise<Picture & { full: string }> => page.evaluate(w => {
  const view = window.mb.view, src = view.renderer.domElement
  // Hay que leerlo nada más dibujar, antes de que el navegador vacíe el lienzo.
  window.mb.view.render(window.mb.sim, 1, 0)
  const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!
  c.width = src.width; c.height = src.height
  g.drawImage(src, 0, 0)
  const px = g.getImageData(0, 0, c.width, c.height).data, size = c.width / w, h = Math.round(c.height / size), data: number[] = []
  for (let r = 0; r < h; r++) for (let q = 0; q < w; q++) {
    const sum = [0, 0, 0]
    let n = 0
    for (let y = Math.floor(r * size); y < Math.min(c.height, (r + 1) * size); y++) for (let x = Math.floor(q * size); x < Math.min(c.width, (q + 1) * size); x++, n++)
      for (let k = 0; k < 3; k++) sum[k] += px[(y * c.width + x) * 4 + k]
    data.push(...sum.map(v => Math.round(v / n)))
  }
  return { w, h, data, full: c.toDataURL('image/png') }
}, w)

/** Punto de la ventana donde se ve un punto del tablero. */
export const spot = (page: Page, x: number, y: number, z: number) => page.evaluate(([x, y, z]) => {
  const { view } = window.mb, r = view.renderer.domElement.getBoundingClientRect()
  view.updateCamera()
  const p = view.look.clone().set(x, y, z).project(view.camera)
  return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height }
}, [x, y, z])

export interface Troop { team: 0 | 1; weapon: string; count: number; x: number; z: number; mount?: 'horse' | 'elephant'; shield?: boolean; lead?: boolean; armor?: 'none' | 'light' | 'heavy'; wide?: number }
/** Prepara un terreno y unas tropas cualesquiera, sin empezar la batalla: nada se mueve, así que se puede posar a cada soldado. */
export async function pose(page: Page, land: string, troops: Troop[], camera: { x?: number; z?: number; zoom?: number } = {}) {
  await page.selectOption('#land', land)
  await page.evaluate(([troops, cam]) => {
    const { mb } = window, wide = (t: Troop) => (t.wide ?? t.count) / 2
    mb.squads.splice(0, Infinity, ...troops.map((t, id): Squad => ({ id: id + 1000, team: t.team, weapon: t.weapon, count: t.count, mount: t.mount, shield: t.shield, lead: t.lead, armor: t.armor, rect: { x0: t.x - 0.5, x1: t.x + 0.5, z0: t.z - wide(t), z1: t.z + wide(t) } })))
    window.reseed()
    document.getElementById('ff')!.dispatchEvent(new Event('change')) // vuelve a desplegar
    mb.view.setZoom(cam.zoom ?? 1)
    mb.view.look.set(cam.x ?? 0, 0, cam.z ?? 0)
  }, [troops, camera] as const)
}
