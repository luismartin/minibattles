/**
 * Averías a propósito: cada una incumple una regla cambiando un trozo del juego.
 * `npm run romper` las provoca de una en una, en una copia, y comprueba que alguna prueba se queja.
 * `test/reglas.test.ts` exige que cada regla tenga al menos una y que siga encajando en el código.
 */
export interface Sabotage {
  rule: string
  /** Lo que pasa en el juego al provocarla. */
  what: string
  file: string
  /** Texto que se cambia; tiene que aparecer una sola vez en el archivo. */
  find: string
  into: string
}

const SIM = 'src/sim/sim.ts', LAND = 'src/sim/terrain.ts', ARMS = 'src/sim/weapons.ts', MOUNT = 'src/sim/mounts.ts', RANKS = 'src/sim/formation.ts'
const BOARD = 'src/sim/board.ts', MAIN = 'src/main.ts', PRE = 'src/presets.ts', CSS = 'src/style.css'
const VIEW = 'src/view/scene.ts', MEN = 'src/view/soldiers.ts', SCAPE = 'src/view/land.ts', HAND = 'src/view/controls.ts', ANIMAL = 'src/view/beasts.ts'

const LIST: [rule: string, what: string, file: string, find: string, into: string][] = [
  // Tablero
  ['R01', 'el vacío es gris', VIEW, 'this.scene.background = new THREE.Color(0x000000)', 'this.scene.background = new THREE.Color(0x303030)'],
  ['R01', 'el tablero no tiene grosor', BOARD, 'thickness: 6', 'thickness: 0'],
  ['R01', 'el suelo es azulado', SCAPE, 'top: new THREE.MeshLambertMaterial({ color: 0xffffff })', 'top: new THREE.MeshLambertMaterial({ color: 0x99aaff })'],
  ['R02', 'a pie se puede salir por un lado', SIM, 'if (Math.abs(this.x[i]) > lx) {', 'if (Math.abs(this.x[i]) > lx + 9) {'],
  ['R02', 'por los aires se sale del tablero', SIM, 'this.clamp(i)\n    this.tilt[i] += this.spin[i] * DT', 'this.tilt[i] += this.spin[i] * DT'],
  ['R02', 'los animales se salen', SIM, 'b.x = x; b.z = z\n    return hit', 'return hit'],
  ['R03', 'no salen árboles', LAND, 'for (let n = 0; n < trees; n++)', 'for (let n = 0; n < 0; n++)'],
  ['R03', 'no salen rocas', LAND, 'for (let n = 0; n < rocks; n++)', 'for (let n = 0; n < 0; n++)'],
  ['R03', 'los mandos de «Ajustar terreno» no hacen nada', MAIN, 'land[k] = +(e.target as HTMLInputElement).value; ', ''],
  ['R03', 'los edificios no se dibujan', SCAPE, 'else this.house(p)', ''],
  ['R04', 'el tablero no crece', MAIN, 'setBoard(scale)\n  for', 'setBoard(1)\n  for'],
  ['R05', 'los edificios son indestructibles', LAND, "p.kind === 'rock' ? Infinity", "p.kind !== 'tree' ? Infinity"],
  ['R05', 'un edificio derribado se sigue dibujando entero', SCAPE, 'else if (p.down) this.ruin(p)', ''],
  ['R06', 'todos los tejados son planos', LAND, 'const flat = this.props.length % 10 === 9', 'const flat = true'],
  ['R06', 'el tejado a dos aguas se dibuja plano', SCAPE, 'else if (p.gable) this.gable(p, p.y + top, p.gable)', ''],
  ['R07', 'los caminos son blancos', SCAPE, "ROAD_COLOR = '#d3d4d6'", "ROAD_COLOR = '#ffffff'"],
  ['R07', 'el trazo no se ve mientras se dibuja', VIEW, 'this.outline.renderOrder = this.trace.renderOrder = 1', ''],
  ['R07', 'los caminos existen pero no se pintan', SCAPE, 'g.stroke()', ''],
  ['R08', 'por los caminos se va igual de rápido', SIM, 'export const ROAD = 1.4', 'export const ROAD = 1'],
  ['R08', 'quien va suelto no aprovecha el camino', SIM, 'if (land.onRoad(this.x[i], this.z[i])) speed *= ROAD', ''],
  ['R09', 'quien pisa el camino se adelanta a su fila', SIM, 'if (formed) speed *= this.march[this.squad[i]]', 'if (formed) { if (land.onRoad(this.x[i], this.z[i])) speed *= ROAD }'],
  ['R10', 'las casas quedan lejos de la calle', LAND, 'off = s.w / 2 + 1.7', 'off = s.w / 2 + 9'],
  ['R11', 'las casas aisladas no tienen camino', LAND, 'this.pave(lane, LANE_W)', ''],

  // Preparación
  ['R12', 'el tope baja a 900 por bando', MAIN, 'const MAX_TEAM = 2000', 'const MAX_TEAM = 900'],
  ['R12', 'solo se dibujan mil soldados', VIEW, 'const MAX_UNITS = 4000', 'const MAX_UNITS = 1000'],
  ['R13', 'el color del segundo bando no cambia', VIEW, 'this.colors[1].set(b)', "this.colors[1].set('#2456e6')"],
  ['R14', 'elegir arma no hace nada', MAIN, 'q.weapon = weapon.value; ', ''],
  ['R14', 'los puños no se pueden elegir', MAIN, 'WEAPONS.slice(0, KNIFE)', 'WEAPONS.slice(1, KNIFE)'],
  ['R14', 'todas las tropas llevan la primera arma', SIM, 'const w = weaponIndex(q.weapon), spots', 'const w = weaponIndex(cfg.squads[0].weapon), spots'],
  ['R15', 'el rectángulo dibujado se ignora', MAIN, 'q.rect = r\n', ''],
  ['R15', 'la tropa forma en una sola fila', RANKS, 'z: z0 + (d * (r + 0.5)) / rows', 'z: z0'],
  ['R15', 'el rectángulo no se ve mientras se dibuja', VIEW, 'this.outline.visible = !!r', 'this.outline.visible = false'],
  ['R16', 'los enemigos pueden salir mezclados', RANKS, 'p.team === q.team ? 1.5 : 18', 'p.team === q.team ? 1.5 : -99'],
  ['R16', 'el botón al azar no hace nada', MAIN, 'squads = randomLayout(squads); ', ''],
  ['R65', 'una batalla de ejemplo se sale del tablero', PRE, "[[0, 'espada', 30, -18, -14, -14, 14]", "[[0, 'espada', 30, -18, -14, -14, 14], [0, 'espada', 2100, 0, 0, 9, 9]"],
  ['R65', 'los ejemplos no montan su terreno', MAIN, 'land = { ...LANDS[p.land] }; relandscape()\n}', 'relandscape()\n}'],

  // Batalla
  ['R17', 'la batalla nunca se da por acabada', SIM, 'else if (!alive[0]) this.winner = 1', ''],
  ['R17', 'gana el bando equivocado', SIM, 'else if (!alive[1]) this.winner = 0', 'else if (!alive[1]) this.winner = 1'],
  ['R17', 'no se anuncia al ganador', MAIN, 'if (before < 0 && sim.winner >= 0) showResult()', ''],
  ['R18', 'las flechas van casi rectas', ARMS, 'ammo: 20, arc: 0.78', 'ammo: 20, arc: 0.02'],
  ['R18', 'las lanzas van casi rectas', ARMS, 'ammo: 4, arc: 0.68', 'ammo: 4, arc: 0.02'],
  ['R18', 'las flechas no se dibujan', VIEW, 'this.commit(this.shots, sim.shots)', 'this.commit(this.shots, 0)'],
  ['R19', 'todo golpe acaba matando', SIM, 'if (this.rnd() < lethal) this.drop(i, St.Dead)', 'if (lethal) this.drop(i, St.Dead)'],
  ['R19', 'todas las armas hieren igual', SIM, 'this.hp[i] -= damage * (0.5 + this.rnd())\n', 'this.hp[i] -= 40 * (0.5 + this.rnd())\n'],
  ['R20', 'los heridos corren', SIM, 'let speed = 0.55', 'let speed = 3'],
  ['R20', 'los heridos siguen luchando', SIM, 'if (s === St.Fight || (s === St.Flee && this.cornered[i]))', 'if (s !== St.Flee || this.cornered[i])'],
  ['R21', 'los muertos se quedan de pie', SIM, 'const goal = down ? (Math.PI / 2) * this.fall[i]', 'const goal = down ? 0'],
  ['R22', 'los moribundos no se mueven', MEN, 'tilt += Math.sin(time * 4 + i) * 0.05; yaw += Math.sin(time * 2.3 + i * 1.7) * 0.09', ''],
  ['R22', 'los moribundos no mueren', SIM, 'if (this.timer[i] <= 0) this.state[i] = St.Dead; return }', 'return }'],
  ['R23', 'nadie remata a los moribundos', SIM, 'if (ranged || s > 4) continue', 'continue'],
  ['R24', 'las explosiones no levantan a nadie', SIM, 'this.vy[i] = p * 0.75', 'this.vy[i] = 0'],
  ['R24', 'las explosiones no se dibujan', VIEW, 'this.commit(this.blasts, this.blastList.length)', 'this.commit(this.blasts, 0)'],
  ['R25', 'sin daño amigo, las explosiones hieren a los suyos', SIM, 'if (!dead && this.team[i] === team && !this.cfg.friendlyFire) continue', ''],
  ['R25', 'sin daño amigo, las balas hieren a los suyos', SIM, '(!this.cfg.friendlyFire || along < 7)', 'along < 7'],
  ['R25', 'sin daño amigo, las flechas hieren a los suyos', SIM, 'if (this.team[j] === this.steam[k] && (!this.cfg.friendlyFire || this.sage[k] < 0.35)) return\n            const top', 'if (this.team[j] === this.steam[k] && this.sage[k] < 0.35) return\n            const top'],
  ['R25', 'sin daño amigo, las balas de cañón hieren a los suyos', SIM, 'if (this.team[j] === this.steam[k] && (!this.cfg.friendlyFire || this.sage[k] < 0.35)) return\n        if', 'if (this.team[j] === this.steam[k] && this.sage[k] < 0.35) return\n        if'],
  ['R25', 'sin daño amigo, el fuego quema a los suyos', SIM, 'if (this.team[i] === b.team && !this.cfg.friendlyFire) continue', ''],
  ['R25', 'con daño amigo, las flechas nunca hieren a los suyos', SIM, 'if (this.team[j] === this.steam[k] && (!this.cfg.friendlyFire || this.sage[k] < 0.35)) return\n            const top', 'if (this.team[j] === this.steam[k]) return\n            const top'],
  ['R26', 'nadie huye por ir perdiendo', SIM, 'odds - this.cfg.fleeRatio', 'odds - 1e9'],
  ['R26', 'huyen todos de golpe', SIM, 'const chance = (0.015 + 0.03 * Math.min(over, 4)) * DT', 'const chance = 9'],
  ['R26', 'el mando de la inferioridad no hace nada', MAIN, "fleeRatio: +$<HTMLInputElement>('flee').value", 'fleeRatio: 2'],
  ['R27', 'los acorralados no se defienden', SIM, 'this.trapped(i, -dx / d, -dz / d) ? 1 : 0', '1 > 2 ? 1 : 0'],
  ['R27', 'los acorralados por enemigos no se dan cuenta', SIM, 'dx * ax + dz * az > d * 0.5) found = true', 'dx * ax + dz * az > d * 0.5) found = false'],
  ['R28', 'los arcos tiran deprisa', ARMS, 'lethal: 0.08, cooldown: 7', 'lethal: 0.08, cooldown: 2'],
  ['R41', 'regular la cadencia no cambia nada', SIM, 'return this.cfg.pauses?.[w.id] ?? w.cooldown', 'return w.cooldown'],
  ['R41', 'todos los mandos de cadencia mueven la del arco', MAIN, 'pauses[w.id] = +range.value', 'pauses.arco = +range.value'],

  // Cuerpo a cuerpo
  ['R44', 'se baten pegados', SIM, 'return Math.max(1.3, (this.blade(i).range + this.blade(t).range) * 0.475)', 'return 0.7'],
  ['R44', 'los duelos acaban al primer golpe', SIM, 'this.wear(t, (0.12 + this.rnd() * 0.18) * force)', 'this.wear(t, 5)'],
  ['R45', 'el terreno no cuenta en los duelos', SIM, '- T.height(this.x[t], this.z[t])) * 0.4))', '- T.height(this.x[t], this.z[t])) * 0))'],
  ['R45', 'la moral no cuenta en los duelos', SIM, 'return this.blade(i).duel * ground * morale', 'return this.blade(i).duel * ground'],
  ['R45', 'las heridas no cuentan en los duelos', SIM, '(0.6 + Math.max(0, this.hp[i]) / 250)', '1'],
  ['R45', 'el arma no cuenta en los duelos', SIM, 'return this.blade(i).duel * ground', 'return ground'],
  ['R45', 'el mejor gana siempre', SIM, 'won = this.rnd() < a / (a + b)', 'won = a > b'],
  ['R46', 'acosan muchos a uno', SIM, 'this.crowd[t] < 2) { this.second[i] = t', 'this.crowd[t] < 9) { this.second[i] = t'],
  ['R46', 'los que esperan se echan encima', SIM, 'this.walk(i, -nx, -nz, gap < WAIT - 0.6 ? 1 : 0)', 'this.walk(i, nx, nz, 2)'],
  ['R47', 'el escudo no ayuda en el duelo', SIM, 'const SHIELD = 0.4', 'const SHIELD = 1'],
  ['R47', 'el escudo protege por la espalda', SIM, 'Math.sin(this.heading[i]) * dx + Math.cos(this.heading[i]) * dz < -0.2', 'true'],
  ['R47', 'el escudo no para proyectiles', SIM, 'dz < -0.2 && this.rnd() < chance', 'dz < -0.2 && this.rnd() < 0'],
  ['R47', 'también lo llevan con armas de dos manos', SIM, 'q.shield && WEAPONS[w].oneHand', 'q.shield'],
  ['R61', 'en orden abierto no se cuelan entre los enemigos', SIM, 'const DRIVE = 6', 'const DRIVE = 0'],
  ['R61', 'las parejas luchan sin hueco alrededor', SIM, 'const ARENA = 1.9', 'const ARENA = 0'],
  ['R62', 'los piqueros no cierran filas por defecto', RANKS, "(q.tight ?? q.weapon === 'pica')", '(q.tight ?? false)'],
  ['R62', 'la formación cerrada no se respeta', SIM, 'this.tight[i] = isTight(q) ? 1 : 0', 'this.tight[i] = 0'],
  ['R64', 'los que sobran no acuden a otra lucha', SIM, 'this.errand[i] = rivals[Math.floor(this.rnd() * rivals.length)]', ''],
  ['R64', 'acuden aunque la otra lucha no sea mayor', SIM, 'if (there < here * 2 + 8 || sum(men[us], k) >= there) continue', ''],
  ['R64', 'se van todos y dejan sola la primera lucha', SIM, 'sum(men[us], c) <= Math.max(6, here * 3)', 'false'],
  ['R64', 'acude también quien lucha en formación cerrada', SIM, '!this.mount[i] && !this.tight[i] && !this.cover[i] && e < 0', '!this.mount[i] && !this.cover[i] && e < 0'],

  // Arqueros
  ['R48', 'las flechas hieren igual de lejos', SIM, '1 - 0.5 * Math.min(1, (v * this.sage[k]) / w.range)', '1'],
  ['R48', 'las flechas son mucho más dañinas', ARMS, "kind: 'arc', range: 62, damage: 44, lethal: 0.08", "kind: 'arc', range: 62, damage: 130, lethal: 0.6"],
  ['R49', 'se dispara a quien se bate con un compañero', SIM, "if (w.kind !== 'blast' && this.mate[t] >= 0) {", 'if (this.tick < 0) {'],
  ['R49', 'ningún arquero saca el cuchillo', SIM, "const hand = w.kind === 'arc' && !m", 'const hand = false'],
  ['R63', 'sin blanco limpio se quedan parados', SIM, 'if (q >= 0) { this.quarry[i] = q; this.leaveCover(i, 15) }', ''],
  ['R63', 'atraviesan la refriega en vez de rodearla', SIM, 'if (!f || !busy) return [nx, nz]', 'return [nx, nz]'],

  // Artillería y fuego
  ['R55', 'el cañón de granada es tan flojo como el de bala', ARMS, 'damage: 200, cooldown: 9, speed: 0.6, spread: 0.022, ammo: 40, arc: 0.36, radius: 4.6', 'damage: 60, cooldown: 9, speed: 0.6, spread: 0.022, ammo: 40, arc: 0.36, radius: 2.5'],
  ['R56', 'la bala de cañón se para en el primero', SIM, 'const heavy = this.mount[j] ? 0.6 : 0.88', 'const heavy = 0'],
  ['R56', 'la bala no rebota', SIM, 'const hard = into < -1.5, back = -into * (hard ? 1.35 : 1)', 'const hard = into < -1.5, back = -into'],
  ['R56', 'la bala atraviesa los edificios', SIM, 'const keep = wall.down ? 0.6 : -0.15', 'const keep = 1'],
  ['R57', 'la catapulta tira bajo', ARMS, 'spread: 0.03, ammo: 25, arc: 0.8', 'spread: 0.03, ammo: 25, arc: 0.12'],
  ['R57', 'la catapulta de fuego no prende', ARMS, 'siege: 8, fire: 9', 'siege: 8, fire: 0'],
  ['R58', 'nada arde', SIM, 'p.burning = true', 'return'],
  ['R58', 'lo quemado no se tizna', SIM, "p.charred = true; this.wrecks.push({ prop: p, what: 'charred', h: p.h })", ''],
  ['R58', 'el fuego no se contagia', SIM, 'const SPREAD = 0.04', 'const SPREAD = 0'],
  ['R58', 'el fuego salta a lo que está lejos', SIM, 'const LEAP = 3.5', 'const LEAP = 60'],
  ['R58', 'las llamas no se dibujan', VIEW, 'this.commit(this.flames, n)', 'this.commit(this.flames, 0)'],
  ['R59', 'el fuego no quema', SIM, 'const SCORCH = 30', 'const SCORCH = 0'],
  ['R59', 'nadie se aparta de las llamas', SIM, 'if (this.hot[i] > this.time) {', 'if (this.time < 0) {'],
  ['R60', 'la pieza desaparece con su artillero', SIM, 'this.relics.push({ weapon, x: this.px[i], z: this.pz[i], yaw: this.heading[i] })', ''],
  ['R60', 'la pieza abandonada no se dibuja', VIEW, 'for (const r of sim.relics)', 'for (const r of [] as typeof sim.relics)'],

  // Monturas
  ['R50', 'la carga no derriba', SIM, 'if (this.state[j] === St.Fight) this.timer[j] = 1.4 + this.rnd() * 1.2', ''],
  ['R50', 'la caballería no atropella', SIM, "(b.rider >= 0 || b.kind.id === 'elephant')) this.trample(b, v)", "b.kind.id === 'elephant') this.trample(b, v)"],
  ['R51', 'las picas no frenan a los caballos', SIM, 'const PIKE = 42', 'const PIKE = 0'],
  ['R51', 'los escudos no frenan a los caballos', SIM, 'if (!big && this.blocks(j, 0.35, fx, fz))', 'if (false)'],
  ['R51', 'el jinete vale como un infante', MOUNT, 'cover: 0.82, trampleSpeed: 3.2, trample: 52', 'cover: 0.1, trampleSpeed: 3.2, trample: 4'],
  ['R52', 'los elefantes no derriban árboles', SIM, "if (b.kind.id === 'elephant') this.fellTrees(b)", ''],
  ['R52', 'los elefantes pisan las rocas', SIM, 'export const BERTH = 0.7', 'export const BERTH = -0.9'],
  ['R29', 'las patas son gruesas', ANIMAL, 'h: 0.95, t: 0.15', 'h: 0.95, t: 0.6'],
  ['R29', 'los animales no se dibujan', VIEW, 'this.commit(this.beasts, drawBeasts(', 'this.commit(this.beasts, 0 * drawBeasts('],
  ['R30', 'el animal muere con su jinete', SIM, 'b.rider = -1; b.vx = this.vx[i]', 'b.dead = true; b.rider = -1; b.vx = this.vx[i]'],
  ['R30', 'el golpe al animal también lo recibe el jinete', SIM, 'this.hurtBeast(b, damage * (0.5 + this.rnd())); return }', 'this.hurtBeast(b, damage * (0.5 + this.rnd())) }'],
  ['R31', 'los de a pie hieren sobre todo al jinete', MOUNT, 'cover: 0.82', 'cover: 0.2'],
  ['R31', 'las flechas dan sobre todo al animal', SIM, "y < this.y[hit] ? 'beast' : 'rider')", "'beast')"],
  ['R32', 'con el animal muerto se sigue cabalgando', SIM, 'if (b.rider >= 0 && b.hp <= b.kind.hp * b.kind.panic) this.unseat(b.rider)', ''],
  ['R32', 'el jinete caído ya no lucha', SIM, 'this.air[i] = 1; this.vy[i] = 2.5\n', 'this.air[i] = 1; this.vy[i] = 2.5; this.state[i] = Math.max(this.state[i], St.Wounded)\n'],
  ['R40', 'el animal suelto da bandazos', SIM, 'if (this.rnd() < DT / 2) b.aim += this.rnd() * 1.2 - 0.6', 'b.aim = b.heading + (this.tick % 8 < 4 ? 1 : -1)'],
  ['R40', 'el animal suelto no se calma', SIM, 'b.panic -= DT', ''],

  // Inteligencia
  ['R33', 'se ve a través de los edificios', SIM, '(this.y[t] + 1.5 - oy) / d, d, true) > d - 0.6', '(this.y[t] + 1.5 - oy) / d, d, true) > -1'],
  ['R33', 'las rocas grandes no tapan la vista', LAND, "this.masses = this.props.filter(p => p.kind !== 'tree')", "this.masses = this.props.filter(p => p.kind === 'house')"],
  ['R34', 'los tiradores no se cubren', SIM, 'this.findCover(i, t, 12, false)', '{}'],
  ['R35', 'no hay emboscadas', SIM, 'if (this.brave[i] < wary && this.findCover(i, t, 9, false))', 'if (this.time < 0)'],
  ['R35', 'saltar desde un escondite no da ventaja', SIM, '(behind || this.ambush[i] === 1)', 'behind'],
  ['R36', 'los que huyen no se esconden', SIM, 'if (d > 9) this.findCover(i, t, 28, true)', ''],
  ['R53', 'el escondido no para quieto', SIM, '< 1.2) this.walk(i, 0, 0, 0)', '< 1.2) this.walk(i, this.tick % 60 < 30 ? 1 : -1, 0, 0.5)'],
  ['R53', 'el escondido no intuye que lo van a descubrir', SIM, 'const m = this.menace(i)', 'const m = -1'],
  ['R54', 'descubierto, no rodea el edificio', SIM, 'if (!this.shift(i, m)) return false', 'return false'],
  ['R54', 'descubierto y sin cobijo, se queda', SIM, 'if (!this.shift(i, m)) return false', 'this.shift(i, m)'],
  ['R54', 'quien acechaba y es descubierto no sale a luchar', SIM, 'const found = gap > 7 && this.time < this.lurk[i] && !this.lie(i, pace * 1.3)', 'const found = this.time < 0; this.lie(i, pace * 1.3)'],

  // Vista y rendimiento
  ['R37', 'se puede acercar sin límite', VIEW, 'Math.min(7 * this.scale, z)', 'z'],
  ['R37', 'se puede alejar sin límite', VIEW, 'this.zoom = Math.max(0.9, Math.min(7', 'this.zoom = Math.max(0.01, Math.min(7'],
  ['R37', 'la rueda va al revés', HAND, 'Math.exp(-Math.max(-200', 'Math.exp(Math.max(-200'],
  ['R38', 'arrastrar no gira', VIEW, 'this.yaw += yaw\n', ''],
  ['R42', 'al empezar no se encuadra a los ejércitos', MAIN, "setMode('battle'); fit() }", "setMode('battle') }"],
  ['R43', 'una extensión del navegador le quita media ventana', CSS, 'grid-template-rows: minmax(0, 1fr); grid-auto-rows: 0;', ''],
  ['R43', 'una extensión del navegador descoloca el panel', CSS, '#panel { grid-area: 1 / 2; ', '#panel { '],
  ['R43', 'al cambiar la ventana no se reajusta', VIEW, 'this.follow?.()', ''],
  ['R43', 'el reajuste pisa la cámara del usuario', VIEW, 'this.goal = this.follow = null\n    this.yaw += yaw', 'this.goal = null\n    this.yaw += yaw'],
  ['R43', 'el lienzo no ocupa todo el escenario', VIEW, 'this.renderer.setSize(w, h)', 'this.renderer.setSize(w, h / 2)'],
  ['R66', 'los soldados no tienen brazos', MEN, 'limb(out.limbs, limbs++, LEFT * 0.33, SHOULDER, 0, lx, ly, lz, 0.16, ARM)', ''],
  ['R66', 'el torso es gris', MEN, 'out.trunkColor[o] = r; out.trunkColor[o + 1] = g; out.trunkColor[o + 2] = bl', 'out.trunkColor[o] = out.trunkColor[o + 1] = out.trunkColor[o + 2] = 0.4'],
  ['R66', 'andan sin mover las piernas', MEN, 'fy = -Math.cos(swing) * LEG; fz = Math.sin(swing) * LEG', ''],
  ['R66', 'el arma no se dibuja', VIEW, 'this.commit(arms, n.held)', 'this.commit(arms, 0)'],
  ['R66', 'los brazos se pintan de negro', VIEW, 'limbsColor: array(limbs.instanceColor)', 'limbsColor: new Float32Array(MAX_UNITS * LIMBS * 3)'],
  ['R66', 'en el duelo el arma apunta hacia un lado', MEN, 'aim = side * (0.7 ', 'aim = side * (2 '],
  ['R66', 'todos andan con la cabeza agachada', MEN, 'const nod = s === St.Wounded ? 0.35 : 0', 'const nod = 1'],
  ['R66', 'el brazo del arma cuelga', MEN, 'RIGHT * 0.33, SHOULDER, 0, rx, ry, rz', 'RIGHT * 0.33, SHOULDER, 0, rx, -0.5, 0'],
  ['R29', 'el jinete lleva las piernas hacia delante', MEN, 'fx = side * 0.42; fz = 0.22', 'fx = side * 0.1; fz = 0.6'],
  ['R05', 'un edificio a medio romper se dibuja entero', SCAPE, 'if (p.broken) {', 'if (false) {'],
  ['R39', 'de lejos también llevan todo el detalle', VIEW, 'if (this.host.clientHeight / h < DETAIL) return () => false', ''],
  ['R39', 'cada soldado mira a todo el tablero', SIM, 'for (let r = Math.max(0, r0 - 1); r <= Math.min(ROWS - 1, r0 + 1); r++)\n      for (let c = Math.max(0, c0 - 1); c <= Math.min(COLS - 1, c0 + 1); c++)', 'for (let r = 0; r < ROWS; r++)\n      for (let c = 0; c < COLS; c++)'],
]
export const SABOTAGES: Sabotage[] = LIST.map(([rule, what, file, find, into]) => ({ rule, what, file, find, into }))
