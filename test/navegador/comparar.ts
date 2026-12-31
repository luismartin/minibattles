/**
 * Comparación de capturas que no depende del equipo ni de la versión de Chrome.
 * No se comparan píxeles sueltos, que varían en los bordes, sino colores medios por zonas, y una zona vale
 * también si coincide con una vecina. Las capturas de referencia están en `capturas/`; se rehacen con `npm run capturas`.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page, TestInfo } from '@playwright/test'
import { expect, look, type Picture } from './juego'

const DIR = join(import.meta.dirname, 'capturas')
/** Ancho de la cuadrícula; diferencia de color (0-255) a partir de la cual una zona es distinta; y parte de la imagen que puede serlo. */
const WIDE = 300, TOLERANCE = 28, ALLOWED = 0.0005

/** Parte de las zonas ocupadas que no se parecen a la referencia, y cuáles son. */
export function compare(got: Picture, want: Picture) {
  const { w, h } = want, bad: number[] = []
  if (got.w !== w || got.h !== h) return { share: 1, bad }
  const far = (a: Picture, i: number, b: Picture, j: number) => Math.max(...[0, 1, 2].map(k => Math.abs(a.data[i * 3 + k] - b.data[j * 3 + k])))
  /** ¿Se parece la zona `i` de una imagen a la misma, o a una de al lado, de la otra? */
  const like = (a: Picture, b: Picture, i: number) => {
    const x = i % w, y = (i - x) / w
    for (let r = Math.max(0, y - 1); r <= Math.min(h - 1, y + 1); r++) for (let c = Math.max(0, x - 1); c <= Math.min(w - 1, x + 1); c++) if (far(a, i, b, r * w + c) <= TOLERANCE) return true
    return false
  }
  let busy = 0
  for (let i = 0; i < w * h; i++) {
    if (want.data[i * 3] + got.data[i * 3] > 0) busy++
    if (!like(got, want, i) || !like(want, got, i)) bad.push(i)
  }
  return { share: bad.length / Math.max(1, busy), bad }
}

/** Dibuja o lee una cuadrícula como PNG. */
const encode = (page: Page, p: Picture, zoom = 1) => page.evaluate(([p, zoom]) => {
  const c = document.createElement('canvas'), g = c.getContext('2d')!
  c.width = p.w * zoom; c.height = p.h * zoom
  for (let i = 0; i < p.w * p.h; i++) { g.fillStyle = `rgb(${p.data.slice(i * 3, i * 3 + 3)})`; g.fillRect((i % p.w) * zoom, Math.floor(i / p.w) * zoom, zoom, zoom) }
  return c.toDataURL('image/png')
}, [p, zoom] as const).then(u => Buffer.from(u.split(',')[1], 'base64'))
const decode = (page: Page, png: Buffer): Promise<Picture> => page.evaluate(async src => {
  const i = new Image(); i.src = src; await i.decode()
  const c = document.createElement('canvas'), g = c.getContext('2d')!
  c.width = i.width; c.height = i.height; g.drawImage(i, 0, 0)
  return { w: c.width, h: c.height, data: [...g.getImageData(0, 0, c.width, c.height).data].filter((_, k) => k % 4 < 3) }
}, `data:image/png;base64,${png.toString('base64')}`)

export async function matches(page: Page, info: TestInfo, name: string) {
  const file = join(DIR, `${name}.png`), got = await look(page, WIDE), full = Buffer.from(got.full.split(',')[1], 'base64')
  if (process.env.CAPTURAS) {
    mkdirSync(DIR, { recursive: true })
    writeFileSync(file, await encode(page, got))
    writeFileSync(join(DIR, `${name}-grande.png`), full)
    return
  }
  expect(existsSync(file), `falta la captura ${name}: npm run capturas`).toBe(true)
  const want = await decode(page, readFileSync(file)), { share, bad } = compare(got, want)
  if (process.env.MEDIDA) console.log(`${name}: ${(share * 100).toFixed(3)} %`)
  if (share > ALLOWED) {
    const marks = { ...want, data: want.data.map(v => v * 0.4) }
    for (const i of bad) marks.data.splice(i * 3, 3, 255, 0, 200)
    await info.attach('ahora', { body: full, contentType: 'image/png' })
    await info.attach('referencia', { body: await encode(page, want, 4), contentType: 'image/png' })
    await info.attach('zonas distintas', { body: await encode(page, marks, 4), contentType: 'image/png' })
  }
  expect(share, `${name}: parte de la imagen que no se parece a la referencia`).toBeLessThanOrEqual(ALLOWED)
}
