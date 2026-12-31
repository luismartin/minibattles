/** La demostración en un Chrome de verdad. */
import { expect, open, option, test } from './juego'

const slay = (team: number) => { const s = window.mb.sim; for (let i = 0; i < s.n; i++) if (s.team[i] === team) s.state[i] = 4 }

for (const [width, height] of [[1280, 720], [390, 844]]) test(`R80 R84 la demostración se maneja en ${width} × ${height}: todo cabe, nada se pisa y encadena batallas`, async ({ page }) => {
  await page.setViewportSize({ width, height })
  await open(page, { still: true, menu: true })
  const inside = (sel: string) => expect(page.locator(sel), sel).toBeInViewport({ ratio: 1 })
  await inside('#play'); await inside('#menu .gear'); await inside('#demo')
  await page.click('#demo')
  await expect(page.locator('#panel')).toBeHidden()
  for (let k = 0; k < 3; k++) {
    await inside('#caption')
    await page.evaluate(() => window.tick(40, 50))
    await page.evaluate(() => window.tick(1, 50, true))
    const kind = await page.locator('#caption').textContent()
    await page.evaluate(slay, k % 2)
    await page.evaluate(() => window.tick(1))
    await inside('#result'); await inside('#countdown'); await expect(page.locator('#caption')).toBeHidden()
    await expect(page.locator('#countdown')).toHaveText('Siguiente batalla en 10 s')
    await page.evaluate(() => window.tick(205))
    await expect(page.locator('#result')).toBeHidden()
    expect(await page.locator('#caption').textContent()).not.toBe(kind)
  }
  await page.click('#burger')
  await inside('#next'); await inside('#bar .home'); await expect(page.locator('#back')).toBeHidden()
  await page.click('#next')
  await expect(page.locator('#bar')).toBeHidden()
  await option(page, '#bar .gear')
  await inside('#demoNote'); await page.click('#closeSettings')
  await option(page, '#bar .home')
  await inside('#demo')
})

test('R81 todas las clases de batalla se dibujan y empiezan sin errores', async ({ page }) => {
  test.slow() // son dieciocho batallas: con el equipo ocupado no caben en el tope normal
  await open(page, { still: true, menu: true })
  await page.click('#demo')
  for (let k = 0; k < 18; k++) {
    await page.evaluate(() => { window.tick(20); window.tick(1, 50, true) })
    expect(await page.evaluate(() => window.mb.sim.time)).toBeGreaterThan(0.8)
    await option(page, '#next')
  }
})
