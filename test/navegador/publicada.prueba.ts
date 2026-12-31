/** La versión que se publica: compilada y en una carpeta, como en GitHub Pages. */
import { expect, open, option, test } from './juego'

const url = `http://127.0.0.1:${+(process.env.PUERTO ?? 5190) + 1}/minibattles/`

test('R17 la versión publicada carga, juega una batalla entera y anuncia al ganador', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 500 })
  const missing: string[] = []
  page.on('response', r => { if (r.status() >= 400) missing.push(r.url()) })
  await open(page, { url })
  await page.selectOption('#preset', { label: 'Escaramuza: treinta contra treinta' })
  await page.click('#start')
  await option(page, '#speed button[data-v="4"]')
  await expect(page.locator('#result')).toBeVisible({ timeout: 80_000 })
  await expect(page.locator('#result')).toHaveText(/Gana el Bando [AB].*en pie|Nadie queda en pie/)
  expect(missing).toEqual([])
})
