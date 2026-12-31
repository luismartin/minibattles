// Juega miles de partidas sin dibujo en todos los núcleos y resume quién queda en pie.
//   npm run medir -- [semillas por caso] [filtro de ejército] [carpeta donde está el paquete ya compilado]
//   npm run medir -- demo [semillas por clase] [tope de soldados] [filtro de clase]: las batallas de la demostración
//   npm run medir -- ejemplos [semillas] [filtro] [fuerza del segundo ejército]: las batallas de ejemplo
// Con HUIDA=no, nadie puede escapar del tablero. Con CLIMA=rain, mud, wind, fog o storm, ese clima en vez de despejado.
import { availableParallelism, tmpdir } from 'node:os'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'

if (!isMainThread) {
  const { play, playShow, playExample } = await import(workerData)
  parentPort.on('message', j => parentPort.postMessage(j[0] === 'ejemplo' ? playExample(...j.slice(1)) : typeof j[0] === 'number' ? playShow(...j) : play(...j)))
} else {
  const demo = process.argv[2] === 'demo', examples = process.argv[2] === 'ejemplos', seeds = +(process.argv[demo || examples ? 3 : 2] ?? (demo ? 40 : examples ? 12 : 8)), only = process.argv[3] ?? '', ready = demo || examples ? undefined : process.argv[4], out = ready ?? mkdtempSync(join(tmpdir(), 'medir-'))
  if (!ready) {
    const { build } = await import('vite')
    await build({ root: fileURLToPath(new URL('..', import.meta.url)), configFile: false, logLevel: 'error', publicDir: false, build: { ssr: 'tools/partidas.ts', outDir: out, emptyOutDir: false, rollupOptions: { output: { entryFileNames: 'partidas.mjs' } } } })
  }
  const url = pathToFileURL(join(out, 'partidas.mjs')).href, { ARMIES, LANDS, SHOWS, EXAMPLES } = await import(url)
  const jobs = [], sizes = process.env.TABLERO ? [+process.env.TABLERO] : [1, 1.5, 2]
  if (examples) EXAMPLES.forEach((name, k) => { if (new RegExp(process.argv[4] ?? '').test(name)) for (let s = 1; s <= seeds; s++) jobs.push(['ejemplo', k, s, +(process.argv[5] ?? 1)]) })
  else if (demo) SHOWS.forEach((name, k) => { if (new RegExp(process.argv[5] ?? '').test(name)) for (let s = 1; s <= seeds; s++) jobs.push([k, +(process.argv[4] ?? 1100), s]) })
  else for (const a of Object.keys(ARMIES)) if (new RegExp(only).test(a)) for (const l of Object.keys(LANDS)) for (const k of sizes) for (let s = 1; s <= seeds; s++) jobs.push([a, l, k, s])
  const games = [], total = jobs.length, t0 = performance.now()
  await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 3) }, () => new Promise((done, fail) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: url })
    const next = () => { const j = jobs.pop(); if (j) w.postMessage(j); else { w.terminate(); done() } }
    w.on('message', g => { games.push(g); next() }); w.on('error', fail)
    next()
  })))
  const stuck = games.filter(g => g.winner < 0)
  if (stuck.length && !demo && !examples) console.log('SIN ACABAR', stuck.map(g => [g.army, g.land, g.scale, g.seed].join(', ')).join('; '))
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
  for (const k of EXAMPLES) {
    const g = games.filter(x => x.example === k)
    if (g.length) console.log(`${k.padEnd(40)} gana A ${pct(sum(g, x => +(x.winner === 0)) / g.length)}  sin acabar ${sum(g, x => +(x.winner < 0))}  ${(sum(g, x => x.time) / g.length).toFixed(0).padStart(4)} s`)
  }
  if (demo) for (const k of SHOWS) {
    const g = games.filter(x => x.kind === k)
    if (!g.length) continue
    const t = g.map(x => x.time).sort((a, b) => a - b), at = p => t[Math.floor((t.length - 1) * p)].toFixed(0).padStart(4), m = g.map(x => x.margin).sort((a, b) => a - b)
    console.log(`${k.padEnd(30)} gana el primero ${pct(sum(g, x => +x.first) / g.length)}  sin acabar ${sum(g, x => +(x.winner < 0))}  duración ${at(0)} ${at(0.1)} ${at(0.5)} ${at(0.9)} ${at(1)} s  quedan en pie del vencedor ${pct(m[m.length >> 1])}  soldados ${Math.min(...g.map(x => x.n))} a ${Math.max(...g.map(x => x.n))}`)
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
