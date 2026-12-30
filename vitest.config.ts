import { defineConfig } from 'vitest/config'

// Sin esto, las pruebas reciben vacías las hojas de estilo.
export default defineConfig({ test: { css: true } })
