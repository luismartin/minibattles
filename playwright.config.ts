import { existsSync } from 'node:fs'
import { defineConfig } from '@playwright/test'

const port = +(process.env.PUERTO ?? 5190), ci = !!process.env.CI
// El Chrome instalado en el equipo; CHROME permite indicar otro.
const chrome = [process.env.CHROME, '/opt/pw-browsers/chromium'].find(p => p && existsSync(p))

// --bypass-lock: Vite se niega a arrancar dos veces en el mismo proyecto, y se puede estar jugando con `npm run dev` mientras se prueba.
export default defineConfig({
  testDir: 'test/navegador',
  testMatch: '*.prueba.ts',
  fullyParallel: true,
  forbidOnly: ci,
  // Sin reintentos: una prueba que a veces falla es un fallo que hay que arreglar.
  retries: 0,
  timeout: 90_000,
  reporter: ci ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    viewport: { width: 1200, height: 800 },
    channel: chrome ? undefined : 'chrome',
    launchOptions: {
      executablePath: chrome,
      // Dibuja el procesador, no la tarjeta gráfica: la imagen sale igual en todos los equipos.
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--force-color-profile=srgb'],
    },
  },
  webServer: [
    { command: `npx vite --host 127.0.0.1 --port ${port} --strictPort --bypass-lock`, port },
    // La versión que se publica, compilada y colgada de una carpeta como en GitHub Pages.
    { command: `npx vite build --base=/minibattles/ --outDir dist-prueba --logLevel error --bypass-lock && npx vite preview --base=/minibattles/ --outDir dist-prueba --host 127.0.0.1 --port ${port + 1} --strictPort --bypass-lock`, port: port + 1 },
  ],
})
