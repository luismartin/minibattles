// Provoca las averías de test/sabotajes.ts, de una en una y en una copia, y comprueba que alguna prueba las detecta.
//   npm run romper                 todas
//   npm run romper -- R05 R4       las de esas reglas (vale el principio del código)
// Con la variable DESDE=40 empieza por la número 40, y con HILOS=3 prueba tres a la vez.
// Primero pasa solo las pruebas que citan la regla; si ninguna se queja, todas las demás. Sale con error si alguna avería pasa inadvertida.
import { spawn } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { availableParallelism, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url)), only = process.argv.slice(2)
const vite = await createServer({ root, configFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } })
const { SABOTAGES } = await vite.ssrLoadModule('/test/sabotajes.ts')
await vite.close()

const browser = existsSync(join(root, 'playwright.config.ts'))
const jobs = SABOTAGES.map((s, id) => ({ ...s, id })).filter(s => !only.length || only.some(r => s.rule.startsWith(r)))
const workers = Math.min(jobs.length, +(process.env.HILOS ?? Math.max(1, Math.floor(availableParallelism() / 2))))
/** Verdadero si las pruebas pasan. */
const passes = (cwd, port, ...args) => new Promise((done, stop) => {
  const p = spawn(process.execPath, args, { cwd, env: { ...process.env, PUERTO: String(port), CI: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
  let out = ''
  const hung = setTimeout(() => { out += '\nFAIL: el juego se cuelga'; p.kill('SIGKILL') }, 10 * 60000)
  p.stdout.on('data', d => { out += d }); p.stderr.on('data', d => { out += d })
  // Solo cuenta que falle una prueba, o que la avería cuelgue el juego; si lo que falla es el arranque, no se ha comprobado nada.
  p.on('close', code => { clearTimeout(hung); if (code !== 0 && !/\b\d+ failed\b|\bFAIL\b|Worker exited/.test(out)) stop(new Error('las pruebas no han podido arrancar:\n' + out.slice(-1500))); else done({ ok: code === 0, out }) })
})
/** Las pruebas de rendimiento dependen de lo ocupado que esté el equipo: solo cuentan para las averías de su regla. */
const SLOW = 'R39'
const VITEST = 'node_modules/vitest/vitest.mjs', PLAYWRIGHT = 'node_modules/@playwright/test/cli.js'

const missed = [], t0 = performance.now()
let turn = +(process.env.DESDE ?? 1) - 1, done = turn
await Promise.all(Array.from({ length: workers }, async (_, w) => {
  const dir = mkdtempSync(join(tmpdir(), 'romper-')), port = 5300 + w * 10
  for (const f of ['src', 'test', 'index.html', 'package.json', 'tsconfig.json', 'vitest.config.ts', 'playwright.config.ts', 'REGLAS.md']) if (existsSync(join(root, f))) cpSync(join(root, f), join(dir, f), { recursive: true })
  symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'), 'junction')
  // La prueba que vigila esta lista siempre fallaría: el código ya no es el original.
  rmSync(join(dir, 'test/reglas.test.ts'))
  // Sin averías tiene que pasar todo; si no, cualquier avería parecería detectada.
  if (!w) for (const args of [[VITEST, 'run', '-t', `^(?!.*${SLOW})`], ...(browser ? [[PLAYWRIGHT, 'test']] : [])]) {
    const r = await passes(dir, port, ...args)
    if (!r.ok) throw new Error('hay pruebas que fallan sin ninguna avería:\n' + r.out.slice(-3000))
  }
  while (turn < jobs.length) {
    const s = jobs[turn++], file = join(dir, s.file), good = readFileSync(file, 'utf8').replaceAll('\r\n', '\n')
    if (good.split(s.find).length !== 2) throw new Error(`${s.rule} «${s.what}»: el texto no aparece una sola vez en ${s.file}`)
    writeFileSync(file, good.replace(s.find, () => s.into))
    const start = performance.now()
    const own = s.rule === SLOW ? SLOW : `^(?=.*${s.rule})(?!.*${SLOW})`
    const tries = [['simulación', () => passes(dir, port, VITEST, 'run', '-t', own, '--bail=1')]]
    if (browser) tries.push(['navegador', () => passes(dir, port, PLAYWRIGHT, 'test', '-g', s.rule, '-x', '--pass-with-no-tests')])
    tries.push(['otras de simulación', () => passes(dir, port, VITEST, 'run', '-t', `^(?!.*${SLOW})`, '--bail=1')])
    if (browser) tries.push(['otras del navegador', () => passes(dir, port, PLAYWRIGHT, 'test', '-x')])
    let by = ''
    for (const [name, go] of tries) {
      const r = await go()
      if (!r.ok) { by = name; if (process.env.DETALLE) by += '\n' + (r.out.match(/.*(?:FAIL|Error:|✘).*/g) ?? [r.out.slice(-800)]).slice(0, 5).join('\n'); break }
    }
    writeFileSync(file, good)
    if (!by) missed.push(s)
    console.log(`${String(++done).padStart(3)}/${jobs.length}  ${s.rule}  ${by ? 'detectada' : 'NO DETECTADA'}  ${s.what}${by ? `  (${by})` : ''}  ${((performance.now() - start) / 1000).toFixed(0)} s`)
  }
  rmSync(dir, { recursive: true, force: true })
}))
console.log(`\n${jobs.length - missed.length} de ${jobs.length} averías detectadas en ${((performance.now() - t0) / 60000).toFixed(1)} min.`)
for (const s of missed) console.log(`  ${s.rule}  ${s.what}`)
process.exitCode = missed.length ? 1 : 0
