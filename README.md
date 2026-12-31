# Minibattles

Batallas multitudinarias en miniatura, en 3D isométrico, sobre un tablero que flota en el vacío. Preparas dos ejércitos y el terreno; la máquina maneja a todos los soldados y tú observas hasta que gana un bando.

![Carga de caballería contra picas en una aldea](docs/batalla.jpg)

Es un prototipo con [Three.js](https://threejs.org) y TypeScript. Si convence, la idea es portarlo a Godot.

## Qué se puede hacer

- **Ejércitos:** hasta 2000 soldados por bando, a pie, a caballo o en elefante, con armas que van de los puños a las catapultas y tres clases de cañón, y escudo para quien tenga una mano libre. La infantería lucha en orden abierto o en formación cerrada. Se colocan dibujando un rectángulo o al azar.
- **Terreno:** relieve, bosques, rocas, aldeas y caminos dibujados a mano, en tres tamaños de tablero.
- **Ajustes:** daño amigo, cuándo empieza a huir un ejército, cadencia de cada arma a distancia y detalle de los soldados. Se abren desde el menú principal, la preparación o la batalla en marcha, y se recuerdan.
- **Soldados:** tres niveles de detalle, de una barra a figuras vestidas según la época de su arma y con expresión en la cara.
- **Batalla:** un botón de menú recoge la pausa, velocidad de ¼× a 4×, encuadre de los ejércitos y pantalla completa.

| Gesto | Efecto |
| --- | --- |
| Arrastrar | Girar el tablero |
| Rueda o pellizco | Zoom |
| Botón derecho, o dos dedos | Desplazar la vista |
| Espacio | Pausar o seguir |
| Escape | Dejar de dibujar, cerrar los ajustes o abrir y cerrar el menú de batalla |

## Empezar

Hace falta [Node.js](https://nodejs.org).

```sh
npm install
npm run dev
```

El juego queda en http://localhost:5188.

- `npm test`: todas las reglas del juego, la interfaz y el rendimiento
- `npm run medir`: juega miles de batallas sin dibujo y resume quién gana y quién queda en pie; sirve para equilibrar
- `npm run build`: versión para publicar, en `dist/`

## Publicación

Cada cambio que llega a `main` se compila y se publica solo en https://luismartin.github.io/minibattles/ (`.github/workflows/pages.yml`). En el repositorio, *Settings → Pages → Source* tiene que estar en *GitHub Actions*.

## Reglas del juego

Están en [REGLAS.md](REGLAS.md), cada una con sus pruebas. Una regla nueva se apunta ahí y se prueba con su código (por ejemplo, `R12`) en el título de la prueba; `test/reglas.test.ts` falla si falta alguna.

## Estructura

- `src/sim/`: reglas, física, moral y formaciones. No depende de Three.js ni del navegador: es la parte que se portaría a Godot.
  - `sim.ts`: la batalla, paso a paso.
  - `weapons.ts` y `mounts.ts`: tablas de armas y monturas. Aquí se equilibra el juego.
  - `terrain.ts` y `board.ts`: relieve, obstáculos, caminos, aldeas y tamaño del tablero.
  - `formation.ts`: reparto de las tropas.
- `src/view/`: dibujo con Three.js, cámara y controles.
  - `soldiers.ts`: las figuras y sus gestos, sacados de lo que pasa en la simulación.
  - `outfits.ts` y `faces.ts`: la ropa de cada época y las expresiones. Se ven todas juntas en http://localhost:5188/muestra.html, que no se publica.
- `src/main.ts`: editor y bucle principal.
- `test/`: pruebas de la simulación y de la interfaz.
- `tools/`: el medidor de equilibrio y el muestrario de soldados.

La simulación avanza a paso fijo de 1/30 s y el dibujo interpola entre pasos. 1 unidad = 1 metro. Los alcances están comprimidos para caber en el tablero normal, de 120 × 90 m.
