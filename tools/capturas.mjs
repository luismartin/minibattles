// Rehace las capturas de referencia. Hay que mirarlas antes de darlas por buenas: lo que muestren será lo correcto.
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
const r = spawnSync(process.execPath, ['node_modules/@playwright/test/cli.js', 'test', '-g', process.argv[2] ?? 'capturas'], { cwd: fileURLToPath(new URL('..', import.meta.url)), stdio: 'inherit', env: { ...process.env, CAPTURAS: '1' } })
process.exitCode = r.status ?? 1
