# Reglas del juego

Todo lo que se ha pedido para Minibattles. Cada regla tiene al menos una prueba con su código en el título; `test/reglas.test.ts` falla si alguna se queda sin ella. Las cifras concretas son decisiones de equilibrio y pueden cambiar.

## Tablero

- **R01** Mundo en miniatura: tablero blanco, acotado y con grosor, que flota sobre un vacío negro.
- **R02** Nadie puede salir del tablero, ni siquiera por los aires. Las únicas excepciones son quien escapa huyendo (R74) y el caballo desbocado (R111).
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
- **R65** Hay batallas de ejemplo variadas: todas caben en el tablero, y algunas montan su propio terreno al elegirlas.

## Menús

- **R70** Al abrir el juego hay un menú principal con «Iniciar batalla», que lleva a la preparación, y «Ajustes», con un engranaje.
- **R71** La preparación solo muestra lo propio de esa batalla. Lo general (detalle, daño amigo, huida, escapatoria y cadencias) está en los ajustes, que se recuerdan y se pueden devolver a sus valores de partida.
- **R72** En batalla, todas las opciones están recogidas tras un botón de menú que las despliega y las repliega, con un engranaje para los ajustes.
- **R73** Los ajustes que se cambian en plena batalla se notan al momento, sin reiniciarla.

## Demostración

- **R80** El menú principal tiene «Demostración»: empieza una batalla sin pasar por la preparación y, 10 segundos después de cada final, con la cuenta atrás a la vista, arranca otra, hasta que el usuario sale.
- **R81** Cada batalla sale al azar: tropas, armas, monturas, artillería, escudos, número, terreno, tamaño del tablero, colocación y reglas. Pasan todas las clases antes de repetir una, y nunca hay dos seguidas de la misma clase ni en el mismo terreno. En móviles y tabletas hay menos soldados.
- **R82** Son batallas reñidas, en las que puede ganar cualquiera de los dos, y ninguna se decide en unos segundos. La que se alarga 4 minutos se da por acabada sin vencedor.
- **R83** Al salir, los ajustes y la preparación siguen como estaban, y el detalle de los soldados es siempre el elegido. Si durante la demostración se cambia una regla en los ajustes, desde entonces mandan las del usuario.
- **R84** Desde el menú de batalla se puede pausar, también la cuenta atrás, pasar a la siguiente y salir.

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
- **R27** Los que huyen y se ven acorralados por enemigos se defienden. Si no se puede escapar del tablero, también los acorralados contra el borde.
- **R74** Quien huye y alcanza el borde del tablero escapa: desaparece del mapa, con su montura si la lleva, y ya no vuelve. También los heridos graves que lleguen. Un ajuste, activado de partida, lo permite; desactivado, no hay escapatoria.
- **R75** El marcador cuenta por separado los que están huyendo y los que ya han huido; sin escapatoria, solo los que están huyendo. Los huidos no siguen en pie: un ejército que escapa entero pierde, y el mensaje final dice cuántos escaparon.
- **R28** Los arcos disparan a un ritmo pausado por defecto, y ese ritmo se puede regular.
- **R41** La cadencia de todas las armas de disparo o lanzamiento (lanzas, fusiles, metralletas, granadas, bazookas, cañones...) se regula igual que la de los arcos.
- **R112** Cuando quedan pocos enemigos, casi todos huyendo, y muchos amigos, no los persiguen todos: van quienes los tienen cerca, les disparan quienes los tienen a tiro, y de cada uno se encargan siempre los más próximos, para que la batalla acabe. Los demás se paran.

## Cuerpo a cuerpo

- **R44** Los soldados a pie se baten por parejas, a distancia de arma y cruzándolas durante un rato, nunca cuerpo contra cuerpo.
- **R45** Quién gana un duelo depende de la eficacia del arma, el terreno, la moral, las heridas y el cansancio, con algo de azar.
- **R46** En la refriega no se apelotonan: a un soldado lo acosan dos como mucho, y los demás esperan turno o buscan hueco.
- **R47** Se puede dar escudo a las tropas con una mano libre. De frente aumenta mucho la defensa, en duelos y ante proyectiles; por los flancos y por la espalda no protege.
- **R61** Sin formación cerrada, dos ejércitos que chocan se mezclan: muchos se cuelan entre las líneas enemigas y las parejas luchan separadas, con hueco alrededor.
- **R62** Una tropa a pie puede luchar en formación cerrada, y entonces mantiene la línea. Los piqueros lo hacen salvo que se diga lo contrario.
- **R64** Si muchos rodean a unos pocos enemigos y la mayoría solo espera, los que sobran acuden a una lucha cercana sensiblemente mayor. Se quedan los suficientes para terminar la primera, y quien lucha en formación cerrada no se mueve.
- **R76** Luchar, correr y huir cansan, y parar deja recuperar el aliento. Un soldado cansado pega y se defiende peor, va más despacio y huye antes, así que las tropas de refresco aventajan a las agotadas.
- **R77** Un golpe por el flanco hiere más, asusta más y se salta el escudo; por la espalda, todavía más. En orden abierto, quien acosa a un enemigo ocupado lo rodea buscándole la espalda.
- **R79** El miedo y el ánimo se contagian a los de alrededor. Quien ve huir y caer a los suyos se asusta y, si no lucha en ventaja, acaba huyendo: la línea se rompe por un punto. Quien ve huir al enemigo se crece, y quien huye y se encuentra arropado por los suyos vuelve a la lucha. El pánico no acaba solo con la batalla.

## Oficiales y estandartes

- **R85** A cada tropa se le pueden dar oficiales y estandartes, uno de cada por cada 150 soldados. Mientras los ven en su puesto, los suyos se asustan y huyen menos, y los que huían se rehacen antes. El oficial anima bastante más que el estandarte.
- **R86** Si un oficial o un estandarte cae o huye, los de su tropa que lo veían vacilan.
- **R87** Con un oficial a la vista, los arqueros sin blanco limpio no se lanzan por su cuenta al cuerpo a cuerpo: guardan el puesto y, si asoma una retaguardia expuesta, avanzan todos juntos a por ella.
- **R88** Son dos figuras distintas, a unos metros una de otra, que se reconocen con cualquier detalle y también de lejos: el oficial, por el gran penacho y las charreteras doradas, la capa clara y el arma en alto; el portaestandarte, por el asta y el paño de su bando.
- **R113** Solo el oficial mantiene la formación. Sin él, aunque ondee el estandarte, no hay tácticas de grupo, las filas se abren antes de chocar y, en formación cerrada, quienes luchan o se asustan van dejando su sitio. Si un oficial vuelve a estar a la vista, cierran filas.
- **R114** En las tropas de 100 o más soldados a pie con espada, pica o fusil, el oficial va en un caballo blanco. No carga por su cuenta: sigue a los suyos algo por detrás del centro, se lo ve desde más lejos y se defiende si lo alcanzan. Si pierde el caballo, sigue mandando a pie.

## Tácticas de grupo

- **R95** La infantería cuerpo a cuerpo con mando decide sola su táctica, según lo que tiene delante: muro, cuadro, retirada o reserva. Obedecen quienes ven al oficial; si lo pierden, cada uno pelea por su cuenta. No cambia de táctica sin parar ni se queda formando.
- **R96** Muro: con escudos, ante flechas, jinetes o infantería, cierra filas y avanza al paso con los escudos solapados. Paran más, también por el flanco, y aguantan mejor a un caballo, pero no protegen la espalda y las bombas hacen estragos.
- **R97** Cuadro: ante la caballería, los piqueros forman un cuadro hueco con las picas hacia fuera por los cuatro lados y los jefes en medio. Si los jinetes no se acercan, lo deshacen.
- **R98** Retirada: tras perder gente, y si allí son muchos menos, retrocede sin dar la espalda, hacia los suyos si los tiene detrás, y se desgasta menos. No es una huida ni cuenta como tal. Ante jinetes no lo intenta.
- **R99** Reserva: la tropa que empieza detrás de otra de infantería la sigue a distancia, sin pelear, y acude entera donde la línea se abre.

## Clima

- **R100** El clima se elige junto al terreno: despejado, lluvia, barro, viento, niebla o tormenta (lluvia, barro y viento a la vez). Es el mismo para los dos bandos y no cambia durante la batalla. De partida está despejado, que no influye en nada. Hay ejemplos con su propio clima, y en la demostración sale al azar, más a menudo despejado.
- **R101** El barro frena y cansa, más a los caballos y a las armaduras pesadas; los caminos siguen firmes. La lluvia embarra menos.
- **R102** Con lluvia, los arcos pierden fuerza y puntería, las armas de pólvora fallan algunos disparos, y el fuego prende peor, se propaga menos y se apaga antes.
- **R103** El viento desvía lo que vuela: mucho las flechas y casi nada las balas de cañón. Quien dispara lo corrige solo en parte. También lleva el fuego hacia donde sopla.
- **R104** Con niebla solo se ve, y se dispara, de cerca. Quien no ve al enemigo avanza hacia él: nadie se queda perdido.
- **R105** El clima se ve de un vistazo: lluvia, suelo embarrado, niebla, y estandartes, árboles y humo llevados por el viento. Con cualquiera se siguen distinguiendo los dos bandos.

## Arqueros

- **R48** Los arqueros no dominan: en ejércitos mixtos no suelen quedar solo ellos. Las flechas pierden fuerza con la distancia.
- **R49** Nadie dispara a quien cruza el arma con un compañero; si eso los deja sin blancos, algunos arqueros sacan el cuchillo y acuden.
- **R63** Los tiradores que se quedan sin blanco limpio no esperan parados: si detrás hay tiradores o artillería despejados, rodean la refriega y se acercan hasta tenerlos a tiro.

## Armaduras

- **R91** La armadura, ligera o pesada, reduce las heridas. Protege mucho de espadas y flechas y poco de balas, bombas y artillería; nada de caídas ni del fuego, y al caballo no lo cubre.
- **R92** A cambio pesa: se va más despacio y uno se cansa antes, más cuanto más protege.
- **R93** Se elige en la preparación, tropa a tropa. Los artilleros no llevan.
- **R94** Se ve quién la lleva, con cualquier detalle. Vestidos, lo que llevan es lo que protege: el casco es de la armadura, y el peto, de la pesada, ambos de la época de su arma.

## Fuego de supresión

- **R89** Bajo fuego de fusiles, metralletas, explosivos o artillería, los soldados se agachan y avanzan menos aunque no les den. En unos segundos sin disparos cerca se rehacen. Se ve con cualquier detalle.
- **R90** Agachado se ofrece menos blanco. No se agachan los jinetes, ni quienes se baten cuerpo a cuerpo, ni quienes huyen.

## Artillería y fuego

- **R55** Hay tres niveles de cañón, de menos a más destructivo: de bala (siglos XVII a XIX), de granada y moderno.
- **R56** La bala de cañón es maciza: no explota. Arrolla a varios en línea, rebota y pierde fuerza hasta pararse, sin atravesar los edificios.
- **R57** Hay catapultas que lanzan rocas y otras que lanzan fuego, por encima de lo que estorbe.
- **R58** Las casas y los árboles a los que alcanza el fuego pueden arder: se tiznan, acaban cayendo y pueden contagiar a lo que tengan muy cerca.
- **R59** El fuego quema a quien pilla dentro, y los soldados se apartan de las llamas.
- **R60** Si el artillero huye, cae o se queda sin munición, la pieza se queda donde estaba.

## Monturas

- **R50** Una carga de caballería derriba a varios infantes en el primer choque.
- **R51** Un jinete aventaja claramente a un infante. Lo frenan las picas y, en parte, los escudos.
- **R52** Los elefantes derriban árboles, pero nunca destruyen ni pisan las rocas: las rodean.

- **R29** Hay caballería y elefantes, dibujados con bloques y cuatro patas delgadas.
- **R30** Los caballos y los elefantes tienen su propia vida.
- **R31** Quien va montado está más protegido de los de a pie; lo derriban sobre todo los proyectiles.
- **R32** Si el animal cae o queda malherido, el jinete cae, se recompone y lucha a pie.
- **R40** Un animal sin jinete escapa con rumbo natural, sin girar sobre sí mismo ni temblar, y acaba calmándose, salvo el caballo que se desboca (R108).
- **R106** Los caballeros aguantan: no acaban casi todos los caballos sin jinete. Malherido, el jinete se agarra a la silla y se retira a caballo; solo cae si muere, si agoniza o si pierde al animal.
- **R107** Al cargar al galope, los primeros en chocar salen algo despedidos: unos mueren en el acto, otros quedan moribundos o malheridos y otros solo caen. La armadura amortigua, y las picas bien plantadas siguen parando al caballo.
- **R108** Un caballo sin jinete que huye puede desbocarse, y es más probable cuanto mayor es el fragor que lo rodea. Lejos de la lucha, no; una explosión cercana también puede desbocarlo.
- **R109** El caballo desbocado derriba a todos a su paso, sean del bando que sean, también con el daño amigo desactivado.
- **R110** Quien se lo encuentra de cara puede golpearlo para defenderse. En cuanto pasa de largo deja de interesarle, y nadie lo persigue.
- **R111** El caballo desbocado siempre sale del escenario, aunque no se permita escapar. No cuenta como soldado huido ni retrasa el final.

## Inteligencia

- **R33** Los objetos grandes entre dos soldados impiden que se vean.
- **R34** Los soldados se parapetan.
- **R35** Los soldados atacan por sorpresa.
- **R36** Los que huyen se esconden si pueden. Si se puede escapar, solo cuando el escondite queda más cerca que el borde; allí recobran el aliento y, sin enemigos cerca, siguen hacia el borde.
- **R53** Quien se esconde se queda quieto, y solo cambia de sitio si intuye que lo van a descubrir.
- **R54** Descubierto y sin cobijo, huye; si lo tapa un edificio y no hay enemigos hacia donde va, lo rodea. Quien acechaba para atacar, si no puede rodearlo, sale a luchar.

## Vista y rendimiento

- **R37** Zoom con la rueda o pellizcando, ni demasiado cerca ni demasiado lejos. Con los soldados vestidos deja acercarse el doble, y con los detallados, el triple.
- **R38** El tablero se puede girar, y sigue el movimiento de los dedos o del ratón.
- **R42** La batalla aprovecha la pantalla en cualquier tamaño de tablero: al empezar, la cámara encuadra a los ejércitos.
- **R43** Al lanzar la batalla, el escenario llena la ventana, sea cual sea su forma: la cámara gira y se acerca lo necesario, y se reajusta si la ventana cambia. Si el usuario mueve la cámara, manda él.
- **R66** Los soldados, también los jinetes, son figuras de bloques con cabeza, brazos y piernas, y sus gestos muestran lo que hacen: andar, batirse, cubrirse con el escudo, tensar el arco, cojear o caer. El cuerpo entero es del color de su bando. De lejos se simplifican.
- **R67** El detalle de los soldados se elige en los ajustes, también en plena batalla, y se recuerda: «Sencillo», una barra por soldado; «Figuras», el de partida; «Vestidos»; y «Detallados». Cambiarlo no altera la batalla.
- **R68** Vestidos llevan piel, pelo, ropa, tocado y calzado de la época de su arma, distintos dentro de una misma tropa. El torso y las mangas son del color de su bando. Quien saca el cuchillo no se cambia de ropa.
- **R69** De cerca, los vestidos muestran en la cara lo que les pasa: ira al batirse, adrenalina a la carga, puntería, miedo al huir, dolor, agonía, muerte y alegría al ganar.
- **R78** Se ve quién está agotado, con cualquier detalle: se encorva y jadea, parado baja el arma y, vestido, también se le nota en la cara. Al que está a punto de huir se le ve echarse atrás y temblar, con cara de miedo.
- **R115** Los detallados son como los vestidos, con más piezas: codos, rodillas, manos, nariz, orejas y el equipo de su época. Las armas y los escudos tienen partes de distinto material. Miden lo mismo, y el torso y las mangas siguen siendo del color de su bando.
- **R116** Con «Detallados» también ganan piezas los animales, con jinete o sin él, la artillería, los proyectiles, las explosiones, el fuego, el humo y el escenario. Con los demás niveles, todo eso se ve como siempre.
- **R117** «Detallados» se mantiene fluido: si se ven demasiados soldados a la vez, baja un escalón para todos por igual hasta que uno se acerca. En móviles y tabletas lo hace con menos soldados.
- **R39** Mueve miles de soldados con fluidez.
