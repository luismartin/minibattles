import reglas from '../REGLAS.md?raw'
import sim from './sim.test.ts?raw'
import ui from './ui.test.ts?raw'
import { expect, it } from 'vitest'

it('todas las reglas de REGLAS.md tienen prueba, y ninguna prueba cita una regla inexistente', () => {
  const rules = [...reglas.matchAll(/^- \*\*(R\d\d)\*\*/gm)].map(m => m[1])
  const titles = [sim, ui].flatMap(s => [...s.matchAll(/\bit\(\s*(['"`])(.*?)\1/g)].map(m => m[2]))
  const tested = new Set(titles.flatMap(t => t.match(/\bR\d\d\b/g) ?? []))
  expect(new Set(rules).size).toBe(rules.length)
  expect(rules.filter(r => !tested.has(r)), 'reglas sin prueba').toEqual([])
  expect([...tested].filter(r => !rules.includes(r)), 'reglas sin documentar').toEqual([])
})
