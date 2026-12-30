# Reglas del juego

Todo lo que se ha pedido para Minibattles. Cada regla tiene al menos una prueba con su código en el título; `test/reglas.test.ts` falla si alguna se queda sin ella. Las cifras concretas son decisiones de equilibrio y pueden cambiar.

## Tablero

- **R01** Mundo en miniatura: tablero blanco, acotado y con grosor, que flota sobre un vacío negro.
- **R02** Nadie puede salir del tablero, ni siquiera por los aires.
- **R03** Se puede añadir relieve, árboles, rocas y edificios.
- **R04** El tablero se puede ampliar.
- **R05** Los edificios se destruyen.
- **R06** Los edificios tienen, en su mayoría, tejado a dos aguas.
- **R07** Se pueden dibujar caminos, en gris claro, distinguibles del blanco del terreno.
- **R08** Por los caminos se avanza más rápido.
- **R09** Una tropa que aún va en formación no la rompe por culpa de un camino.
- **R10** Las aldeas se forman alrededor de los caminos.
- **R11** Puede haber edificios aislados, comunicados con el resto por un camino.

## Preparación

- **R12** Hay dos bandos, de decenas a miles de soldados; se elige cuántos en cada uno.
- **R13** Se elige el color de cada bando.
- **R14** Se eligen las armas y cuántos soldados llevan cada una, con armas dispares: de los puños a los cañones.
- **R15** Se dibuja un rectángulo y la tropa se reparte dentro en formación.
- **R16** Un botón coloca los ejércitos al azar.

## Batalla

- **R17** La máquina maneja a todos los soldados; el usuario observa hasta que gana un bando.
- **R18** Flechas y lanzas dibujan una parábola.
- **R19** El daño es acorde a cada arma, y sobrevivir a un impacto es cuestión de probabilidad.
- **R20** Los heridos graves quedan inutilizados e intentan huir lentamente.
- **R21** Los muertos se quedan tumbados donde caen.
- **R22** Los moribundos quedan tumbados con un ligero movimiento y mueren al cabo de un tiempo.
- **R23** Un enemigo puede rematar a un moribundo.
- **R24** Las explosiones lanzan a los soldados por los aires.
- **R25** El daño amigo se puede activar o desactivar.
- **R26** A partir de cierta inferioridad, soldados al azar del bando que pierde empiezan a huir.
- **R27** Los que huyen y se ven acorralados se defienden.
- **R28** Los arcos disparan a un ritmo pausado por defecto, y ese ritmo se puede regular.
- **R41** La cadencia de todas las armas de disparo o lanzamiento (lanzas, fusiles, metralletas, granadas, bazookas, cañones...) se regula igual que la de los arcos.

## Monturas

- **R29** Hay caballería y elefantes, dibujados con bloques y cuatro patas delgadas.
- **R30** Los caballos y los elefantes tienen su propia vida.
- **R31** Quien va montado está más protegido de los de a pie; lo derriban sobre todo los proyectiles.
- **R32** Si el animal cae o queda malherido, el jinete cae, se recompone y lucha a pie.
- **R40** Un animal sin jinete escapa con rumbo natural, sin girar sobre sí mismo ni temblar, y acaba calmándose.

## Inteligencia

- **R33** Los objetos grandes entre dos soldados impiden que se vean.
- **R34** Los soldados se parapetan.
- **R35** Los soldados atacan por sorpresa.
- **R36** Los que huyen se esconden si pueden.

## Vista y rendimiento

- **R37** Zoom con la rueda o pellizcando, ni demasiado cerca ni demasiado lejos.
- **R38** El tablero se puede girar.
- **R42** La batalla aprovecha la pantalla en cualquier tamaño de tablero: al empezar, la cámara encuadra a los ejércitos.
- **R43** Al lanzar la batalla, el escenario llena la ventana, sea cual sea su forma: la cámara gira y se acerca lo necesario, y se reajusta si la ventana cambia. Si el usuario mueve la cámara, manda él.
- **R39** Mueve miles de soldados con fluidez.
