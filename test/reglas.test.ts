import reglas from '../REGLAS.md?raw'
import { expect, it } from 'vitest'
import { SABOTAGES } from './sabotajes'

const TESTS = import.meta.glob<string>(['./*.test.ts', './navegador/*.prueba.ts', '!./reglas.test.ts'], { query: '?raw', import: 'default', eager: true })
const SOURCES = import.meta.glob<string>('../src/**/*.{ts,css}', { query: '?raw', import: 'default', eager: true })
const rules = [...reglas.matchAll(/^- \*\*(R\d{2,3})\*\*/gm)].map(m => m[1])

it('todas las reglas de REGLAS.md tienen prueba, y ninguna prueba cita una regla inexistente', () => {
  const titles = Object.values(TESTS).flatMap(s => [...s.matchAll(/\b(?:it|test)\(\s*(['"`])(.*?)\1/g)].map(m => m[2]))
  const tested = new Set(titles.flatMap(t => t.match(/\bR\d{2,3}\b/g) ?? []))
  expect(new Set(rules).size).toBe(rules.length)
  expect(rules.filter(r => !tested.has(r)), 'reglas sin prueba').toEqual([])
  expect([...tested].filter(r => !rules.includes(r)), 'reglas sin documentar').toEqual([])
})

it('cada regla tiene una avería en sabotajes.ts, y todas siguen encajando en el código', () => {
  expect(rules.filter(r => !SABOTAGES.some(s => s.rule === r)), 'reglas sin avería').toEqual([])
  expect(SABOTAGES.filter(s => !rules.includes(s.rule)).map(s => s.rule), 'averías de reglas que no existen').toEqual([])
  // Git en Windows puede dejar los archivos con CRLF.
  const loose = SABOTAGES.filter(s => (SOURCES[`../${s.file}`] ?? '').replaceAll('\r\n', '\n').split(s.find).length !== 2 || s.find === s.into)
  expect(loose.map(s => `${s.rule} ${s.what}`), 'averías cuyo texto ya no aparece una sola vez').toEqual([])
})
