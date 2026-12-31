// Juega miles de partidas sin dibujo en todos los núcleos y resume quién queda en pie.
//   npm run medir -- [semillas por caso] [filtro de ejército] [carpeta donde está el paquete ya compilado]
// Con HUIDA=no, nadie puede escapar del tablero.
import { availableParallelism, tmpdir } from 'node:os'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'

if (!isMainThread) {
  const { play } = await import(workerData)
  parentPort.on('message', j => parentPort.postMessage(play(...j)))
} else {
  const seeds = +(process.argv[2] ?? 8), only = process.argv[3] ?? '', out = process.argv[4] ?? mkdtempSync(join(tmpdir(), 'medir-'))
  if (!process.argv[4]) {
    const { build } = await import('vite')
    await build({ root: fileURLToPath(new URL('..', import.meta.url)), configFile: false, logLevel: 'error', publicDir: false, build: { ssr: 'tools/partidas.ts', outDir: out, emptyOutDir: false, rollupOptions: { output: { entryFileNames: 'partidas.mjs' } } } })
  }
  const url = pathToFileURL(join(out, 'partidas.mjs')).href, { ARMIES, LANDS } = await import(url)
  const jobs = [], sizes = process.env.TABLERO ? [+process.env.TABLERO] : [1, 1.5, 2]
  for (const a of Object.keys(ARMIES)) if (new RegExp(only).test(a)) for (const l of Object.keys(LANDS)) for (const k of sizes) for (let s = 1; s <= seeds; s++) jobs.push([a, l, k, s])
  const games = [], total = jobs.length, t0 = performance.now()
  await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 3) }, () => new Promise((done, fail) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: url })
    const next = () => { const j = jobs.pop(); if (j) w.postMessage(j); else { w.terminate(); done() } }
    w.on('message', g => { games.push(g); next() }); w.on('error', fail)
    next()
  })))
  const stuck = games.filter(g => g.winner < 0)
  if (stuck.length) console.log('SIN ACABAR', stuck.map(g => [g.army, g.land, g.scale, g.seed].join(', ')).join('; '))
  writeFileSync(join(out, 'partidas.json'), JSON.stringify(games))
  console.log(`${total} partidas en ${((performance.now() - t0) / 1000).toFixed(0)} s; detalle en ${out}`)
  const pct = v => `${(v * 100).toFixed(0)} %`.padStart(6), sum = (g, f) => g.reduce((s, x) => s + f(x), 0)
  const show = (name, g) => {
    const both = g.filter(x => x.start.arcos && x.start.resto)
    const row = [name.padEnd(60), `n=${g.length}`.padEnd(7), `${(sum(g, x => x.time) / g.length).toFixed(0)} s`.padStart(6), `sin acabar ${sum(g, x => +(x.winner < 0))}`]
    row.push(`gana A ${pct(sum(g, x => +(x.winner === 0)) / g.length)}`)
    row.push(`bajas por proyectil ${pct(sum(g, x => x.downs.shot) / Math.max(1, sum(g, x => x.downs.shot + x.downs.hand)))}`)
    row.push(`huidos ${pct(sum(g, x => (x.gone.arcos ?? 0) + (x.gone.resto ?? 0)) / sum(g, x => (x.start.arcos ?? 0) + (x.start.resto ?? 0)))}`)
    if (both.length) {
      const share = x => (x.left.arcos ?? 0) / Math.max(1, (x.left.arcos ?? 0) + (x.left.resto ?? 0))
      row.push(`sobreviven arcos ${pct(sum(both, x => x.left.arcos ?? 0) / sum(both, x => x.start.arcos))} resto ${pct(sum(both, x => x.left.resto ?? 0) / sum(both, x => x.start.resto))}`)
      row.push(`arcos entre los que quedan ${pct(sum(both, share) / both.length)}; mayoría ${pct(sum(both, x => +(share(x) > 0.5)) / both.length)}; ≥90 % ${pct(sum(both, x => +(share(x) >= 0.9)) / both.length)}; solo arcos ${pct(sum(both, x => +(share(x) === 1)) / both.length)}`)
    }
    console.log(row.join('  '))
  }
  for (const a of Object.keys(ARMIES)) { const g = games.filter(x => x.army === a); if (g.length) show(a, g) }
  const mix = games.filter(x => /^(ejemplo|pequeño|grande|mitad|variado|con caballos)/.test(x.army))
  if (mix.length) {
    for (const l of Object.keys(LANDS)) show(`mixtos, ${l}`, mix.filter(x => x.land === l))
    for (const k of sizes) show(`mixtos, tablero ×${k}`, mix.filter(x => x.scale === k))
    show('mixtos, en líneas enfrentadas', mix.filter(x => x.seed % 2 === 0))
    show('mixtos, colocados al azar', mix.filter(x => x.seed % 2))
    show('MIXTOS, TODOS', mix)
  }
}
