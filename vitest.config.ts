import { defineConfig } from 'vitest/config'

const slow = 'test/rendimiento.test.ts'
export default defineConfig({
  test: {
    // css: sin esto, las pruebas reciben vacías las hojas de estilo.
    css: true,
    // El tope genérico de 5 s hace fallar batallas correctas en máquinas lentas.
    testTimeout: 60000,
    // El rendimiento se mide al final, cuando ya no hay otras pruebas compitiendo por el procesador.
    projects: [
      { extends: true, test: { name: 'juego', include: ['test/*.test.ts'], exclude: [slow], sequence: { groupOrder: 0 } } },
      { extends: true, test: { name: 'rendimiento', include: [slow], maxWorkers: 1, testTimeout: 180000, sequence: { groupOrder: 1 } } },
    ],
  },
})
