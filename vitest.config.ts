import { defineConfig } from 'vitest/config'

// css: sin esto, las pruebas reciben vacías las hojas de estilo.
// testTimeout: el tope genérico de 5 s hace fallar batallas correctas en máquinas lentas.
export default defineConfig({ test: { css: true, testTimeout: 60000 } })
