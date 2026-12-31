/** La página en un Chrome de verdad: maquetación, ratón, teclado y reloj reales. */
import type { Page } from '@playwright/test'
import { detail, expect, look, open, option, spot, test } from './juego'

const box = async (page: Page, sel: string) => (await page.locator(sel).boundingBox())!
/** En batalla, escenario y lienzo tienen que ocupar la ventana entera. */
async function fills(page: Page) {
  const { width, height } = page.viewportSize()!
  await expect.poll(() => box(page, '#stage canvas'), 'lienzo').toEqual({ x: 0, y: 0, width, height })
  expect(await box(page, '#stage')).toEqual({ x: 0, y: 0, width, height })
}
/** En la preparación, tablero y panel comparten la ventana sin pisarse ni salirse. */
async function shares(page: Page) {
  const { width, height } = page.viewportSize()!, s = await box(page, '#stage'), p = await box(page, '#panel'), narrow = width <= 760
  expect(s.x).toBe(0); expect(s.y).toBe(0)
  if (narrow) { expect(p.y).toBeCloseTo(s.height, 0); expect(s.height + p.height).toBeCloseTo(height, 0); expect(p.width).toBe(width) }
  else { expect(p.x).toBe(s.width); expect(s.width + p.width).toBe(width); expect([s.height, p.height]).toEqual([height, height]) }
  expect(s.height).toBeGreaterThan(height * 0.4)
  await expect(page.locator('#start')).toBeInViewport({ ratio: 1 })
}

/** Lo que las extensiones suelen colar en la página. */
const INTRUDERS: Record<string, () => void> = {
  'al final de la página': () => document.body.append(Object.assign(document.createElement('div'), { textContent: 'extensión' })),
  'al principio de la página': () => document.body.prepend(Object.assign(document.createElement('div'), { textContent: 'extensión' })),
  'con altura propia': () => { const e = document.createElement('div'); e.style.cssText = 'height:400px;width:100%'; document.body.append(e) },
  'varios a la vez': () => { for (let k = 0; k < 4; k++) document.body.append(document.createElement('my-extension'), document.createElement('iframe')) },
  'fuera del cuerpo': () => { const e = document.createElement('div'); e.style.height = '300px'; document.documentElement.append(e) },
}

for (const [where, add] of Object.entries(INTRUDERS)) test(`R43 un elemento de una extensión ${where} no le quita sitio al juego`, async ({ page }) => {
  await open(page, { still: true, menu: true })
  await page.evaluate(add)
  // El menú principal, la preparación y la batalla.
  const menu = await box(page, '#menu'), stage = await box(page, '#stage'), { width, height } = page.viewportSize()!
  expect([menu.x, menu.y, menu.height]).toEqual([0, 0, height])
  expect([stage.x, stage.x + stage.width, stage.height]).toEqual([menu.width, width, height])
  await page.click('#play')
  await shares(page)
  await page.click('#start')
  await fills(page)
})

for (const [width, height] of [[1920, 950], [1280, 600], [900, 1300], [390, 844]]) test(`R43 ventana de ${width} × ${height}: la batalla la llena, y al volver el panel recupera su sitio`, async ({ page }) => {
  await page.setViewportSize({ width, height })
  await open(page, { still: true })
  await shares(page)
  await page.click('#start')
  await fills(page)
  await expect(page.locator('#panel')).toBeHidden()
  await page.click('#burger')
  for (const b of ['#burger', '#pause', '#center', '#back', '#bar .gear', '#bar .home']) await expect(page.locator(b)).toBeInViewport({ ratio: 1 })
  await page.click('#burger')
  await option(page, '#back')
  await shares(page)
})

test('R42 R43 lo que se ve en la ventana es tablero, no vacío, también tras cambiarla de tamaño', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 800 })
  await open(page, { still: true })
  await page.click('#start')
  const lit = async () => {
    await page.evaluate(() => window.tick(150, 1))
    const p = await look(page)
    let n = 0
    for (let i = 0; i < p.data.length; i += 3) if (p.data[i] + p.data[i + 1] + p.data[i + 2] > 60) n++
    return n / (p.w * p.h)
  }
  expect(await lit()).toBeGreaterThan(0.85)
  await page.setViewportSize({ width: 900, height: 1200 })
  await fills(page)
  expect(await lit()).toBeGreaterThan(0.8)
})

test('R15 R07 con el ratón se coloca una tropa y se traza un camino justo donde se dibuja', async ({ page }) => {
  await open(page, { still: true })
  const draw = () => page.evaluate(() => window.tick(1, 16, true))
  await page.selectOption('#land', 'Llanura')
  await page.locator('.team[data-t="0"] .squad button', { hasText: 'Colocar' }).first().click()
  await expect(page.locator('#hint')).toBeVisible()
  const a = await spot(page, -40, 0, -20), b = await spot(page, -20, 0, 25)
  await page.mouse.move(a.x, a.y); await page.mouse.down()
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2); await page.mouse.move(b.x, b.y)
  // Mientras se arrastra, el contorno se ve en negro sobre el blanco.
  await draw()
  const mid = await spot(page, -40, 0.06, 2.5), dark = await page.screenshot({ clip: { x: mid.x - 4, y: mid.y - 4, width: 8, height: 8 } })
  expect(await darkest(page, dark), 'contorno').toBeLessThan(110)
  await page.mouse.up()
  await expect(page.locator('#hint')).toBeHidden()
  const r = await page.evaluate(() => window.mb.squads[0].rect)
  for (const [got, want] of [[r.x0, -40], [r.x1, -20], [r.z0, -20], [r.z1, 25]]) expect(Math.abs(got - want)).toBeLessThan(0.5)

  await page.click('#road')
  const pts = [-30, -10, 10, 30].map(x => spot(page, x, 0, 35))
  const [first, ...rest] = await Promise.all(pts)
  await page.mouse.move(first.x, first.y); await page.mouse.down()
  for (const p of rest) await page.mouse.move(p.x, p.y, { steps: 5 })
  await page.mouse.up()
  // Gris claro en el camino y blanco al lado, leído de la pantalla.
  await draw()
  const shade = async (x: number, z: number) => { const p = await spot(page, x, 0, z); return darkest(page, await page.screenshot({ clip: { x: p.x - 1, y: p.y - 1, width: 3, height: 3 } })) }
  const road = await shade(0, 35), soil = await shade(0, 41)
  expect(soil).toBeGreaterThan(235)
  expect(road).toBeLessThan(soil - 20); expect(road).toBeGreaterThan(150)
})
/** Componente más oscura de una captura, de 0 a 255. */
const darkest = (page: Page, png: Buffer) => page.evaluate(async src => {
  const i = new Image(); i.src = src; await i.decode()
  const c = document.createElement('canvas'), g = c.getContext('2d')!
  c.width = i.width; c.height = i.height; g.drawImage(i, 0, 0)
  return Math.min(...g.getImageData(0, 0, c.width, c.height).data)
}, `data:image/png;base64,${png.toString('base64')}`)

test('R37 R38 la rueda acerca y aleja, y arrastrar gira', async ({ page }) => {
  await open(page, { still: true })
  const view = () => page.evaluate(() => { const v = window.mb.view; return { zoom: v.zoom, yaw: v.yaw } }), was = await view()
  await page.mouse.move(400, 400)
  await page.mouse.wheel(0, -400)
  await expect.poll(async () => (await view()).zoom).toBeGreaterThan(was.zoom * 1.2)
  for (let k = 0; k < 6; k++) await page.mouse.wheel(0, 200)
  await expect.poll(async () => (await view()).zoom).toBeLessThan(1)
  await page.mouse.down(); await page.mouse.move(600, 400, { steps: 4 }); await page.mouse.up()
  expect(Math.abs((await view()).yaw - was.yaw)).toBeGreaterThan(0.5)
  expect(await page.evaluate(() => scrollY)).toBe(0) // la página no se desplaza
})

for (const [width, height] of [[1280, 600], [390, 844]]) test(`R70 R71 R72 con el ratón se recorren los menús en ${width} × ${height}, y todo cabe`, async ({ page }) => {
  await page.setViewportSize({ width, height })
  await open(page, { still: true, menu: true })
  const inside = (sel: string) => expect(page.locator(sel), sel).toBeInViewport({ ratio: 1 })
  await inside('#play'); await inside('#menu .gear')
  await page.click('#menu .gear')
  await inside('#closeSettings'); await inside('#level')
  await page.locator('#defaults').scrollIntoViewIfNeeded(); await inside('#defaults')
  await page.click('#closeSettings')
  await expect(page.locator('#settings')).toBeHidden()
  await page.click('#play')
  await inside('#start'); await expect(page.locator('#menu')).toBeHidden()
  await page.click('#start')
  await expect(page.locator('#bar')).toBeHidden(); await inside('#burger')
  await page.click('#burger')
  await page.click('#bar .gear')
  await inside('#closeSettings'); await expect(page.locator('#bar')).toBeHidden()
  await page.click('#closeSettings')
  await option(page, '#bar .home')
  await inside('#play')
})

test('R17 la batalla avanza sola con el reloj de verdad, y la pausa la detiene', async ({ page }) => {
  await open(page)
  await page.click('#start')
  const time = () => page.evaluate(() => window.mb.sim.time)
  await expect.poll(time).toBeGreaterThan(0.5)
  await page.locator('body').press('Space')
  await expect(page.locator('#resume')).toBeVisible()
  const at = await time()
  await page.waitForTimeout(300)
  expect(await time()).toBe(at)
  await option(page, '#pause')
  await expect.poll(time).toBeGreaterThan(at)
})

for (const [name, size, touch, min, max] of [['un ordenador', { width: 1200, height: 800 }, false, 900, 4000], ['un móvil', { width: 390, height: 844 }, true, 50, 300], ['una tableta', { width: 1024, height: 768 }, true, 50, 300]] as const) test.describe(name, () => {
  test.use({ viewport: size, hasTouch: touch, isMobile: touch })
  test(`R117 en ${name} caben a la vez entre ${min} y ${max} soldados detallados`, async ({ page }) => {
    await open(page, { still: true })
    const crowd = await page.evaluate(() => window.mb.view.crowd)
    expect(crowd).toBeGreaterThan(min); expect(crowd).toBeLessThan(max)
  })
})

test('R67 el detalle elegido en plena batalla sigue puesto al volver a abrir la página', async ({ page }) => {
  await open(page, { still: true })
  await page.click('#start')
  await detail(page, 'vestidos')
  await page.reload()
  await expect(page.locator('#level')).toHaveValue('vestidos')
  expect(await page.evaluate(() => window.mb.view.level)).toBe('vestidos')
})

test('R65 todas las batallas de ejemplo se dibujan y empiezan sin errores', async ({ page }) => {
  await open(page, { still: true })
  for (const o of await page.locator('#preset option').all()) {
    await page.selectOption('#preset', (await o.getAttribute('value'))!)
    await page.click('#start')
    await page.evaluate(() => { window.tick(60); window.tick(1, 50, true) })
    expect(await page.evaluate(() => window.mb.sim.time), (await o.textContent())!).toBeGreaterThan(2)
    await option(page, '#back')
  }
})
