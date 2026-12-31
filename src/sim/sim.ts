/**
 * Simulación de la batalla. No depende de Three.js ni del DOM: recibe una
 * configuración, avanza a paso fijo y expone arrays que cualquier motor puede dibujar.
 */
import { ARMOR } from './armor'
import { BOARD, CELL, COLS, HALF_X, HALF_Z, ROWS } from './board'
import { armorOf, canLead, canRide, formation, gapOf, isTight, leaders, type Squad } from './formation'
import { MOUNTS, type Beast } from './mounts'
import { Tactic, Tactics } from './tactics'
import { cross, FLAT, inside, LOOKAHEAD, rayHit, settle, Terrain, tIn, type Prop, topAt } from './terrain'
import { KNIFE, WEAPONS, weaponIndex, type Weapon } from './weapons'
import { ALLOW, BOG, DRIFT, SLOG, weatherOf, type Weather, type WeatherId } from './weather'

export const DT = 1 / 30
export const G = 9.8
/** `Gone`: escapó por el borde; ya no está en el tablero. */
export const enum St { Fight, Flee, Wounded, Dying, Dead, Gone }

export interface BattleConfig {
  squads: Squad[]
  friendlyFire: boolean
  /** Inferioridad a partir de la cual empiezan las huidas (2 = el doble de enemigos). */
  fleeRatio: number
  /** ¿Escapa quien huye y alcanza el borde del tablero? Sin indicar, sí. */
  escape?: boolean
  /** ¿Deciden las tropas con mando tácticas de grupo? Por bando; sin indicar, sí. Sirve para medir lo que aportan. */
  tactics?: [boolean, boolean]
  seed?: number
  /** Segundos entre disparos (o ráfagas) por arma; las que falten usan los de la tabla de armas. */
  pauses?: Record<string, number>
  /** Sin terreno, el tablero es llano y vacío. */
  terrain?: Terrain
  /** Sin clima, está despejado. `bearing`: hacia dónde sopla el viento, en radianes; sin indicar, sale de la semilla. */
  weather?: WeatherId
  bearing?: number
}
export interface Tracer { x: number; y: number; z: number; tx: number; ty: number; tz: number }
export interface Blast { x: number; y: number; z: number; r: number }
/** Un edificio pierde altura o se derrumba, cae un árbol, o algo se tizna. `h`: altura que tenía. */
export interface Wreck { prop: Prop; what: 'broken' | 'down' | 'charred'; h: number }
/** Fuego en el suelo o en un objeto. `r`: radio si es en el suelo. */
export interface Blaze { x: number; y: number; z: number; r: number; prop: Prop | null; left: number; life: number; hp: number; team: 0 | 1 }
export interface TeamCount { start: number; fight: number; flee: number; wounded: number; dying: number; dead: number; gone: number }

const EDGE = 0.4
/** Celdas finas por lado de cada bloque grueso, y anillos finos que se miran antes de recurrir a los bloques. */
const BLOCK = 5
const NEAR_RINGS = 5
const MAX_SHOTS = 8000
/** Cuánto más rápido se va por un camino. */
export const ROAD = 1.4
/** Hueco de más que un elefante deja con las rocas, para no pasarles por encima. */
export const BERTH = 0.7
/** Segundos con que se intuye que un enemigo va a doblar la esquina. */
const HUNCH = 1.2
/** Daño al caballo por cada m/s al ensartarse en una pica: a galope tendido, muere. */
const PIKE = 42
/** Encontronazo a la carga: desde qué parte del galope lanza por los aires a quien pilla, y la suerte que corre: probabilidad de morir en el acto, de quedar moribundo y de quedar malherido. Los demás solo caen. */
const CRASH = { speed: 0.6, dead: 0.2, dying: 0.18, maimed: 0.27 }
/** Desbocarse: hasta dónde oye el fragor un caballo suelto, cuánto lo asusta cada uno que lucha cerca y cuánto como mucho, por segundo; y a cuántos radios de una explosión se espanta. */
const BOLT = { ear: 10, each: 0.02, most: 0.6, bang: 3 }
/** Qué parte de lo que abulta su animal ofrece de blanco el jinete a flechas y balas: va encima, pero no es tan ancho. */
const RIDER = 0.6
/** Parte del desgaste que deja pasar un escudo en un duelo. */
const SHIELD = 0.4
/** A qué distancia esperan los que no caben en un combate. */
const WAIT = 3.4
/** Lo que cada uno se aparta de los demás en la refriega, en metros. */
const ELBOW = 0.36
/** Hueco de más entre parejas que se baten en orden abierto. */
const ARENA = 1.9
/** Cuánto más allá del primer enemigo pueden buscar rival quienes cargan en orden abierto. */
const DRIVE = 6
/** Cansancio por segundo al batirse, al acosar a quien se bate, a la carrera y al galope; y lo que se recupera quieto y al paso. */
const TIRE = { duel: 1 / 26, harass: 1 / 45, run: 1 / 30, gallop: 1 / 45, still: -1 / 40, stroll: -1 / 150 }
/** Rapidez a partir de la cual un infante corre, en m/s. */
const RUN = 3.2
/** Lo que pierde un soldado agotado, de 0 a 1: en la lucha y al moverse. */
const SPENT = { fight: 0.3, speed: 0.3 }
/** De frente, por el flanco y por la espalda: cuánto más hiere un golpe, cuánta más guardia quita y cuánto asusta. */
const ANGLE = { harm: [1, 1.2, 1.4], wear: [1, 1.4, 1.8], fear: [0, 0.3, 0.5] }
/** Lado de las zonas en que se contagia el ánimo: cada soldado atiende a la suya y a las de al lado. */
const MOOD = 4
/** Parte de los de alrededor que ha de huir o caer para que cunda el pánico, y cuánto asusta por segundo. */
const ALARM = 0.16
const PANIC = 4
/** Segundos que pesa en el ánimo la caída de un compañero. */
const GRIEF = 14
/** Mando: hasta dónde se oye a un oficial o se ve un estandarte, y al oficial a caballo; cuánto quitan entre los dos al miedo y a las ganas de huir, y qué parte pone cada uno. */
const VOICE = 20, HIGH = 28
const STEADY = 0.5
const HEART = [0, 0.7, 0.3]
/** Lo que asusta a su tropa la caída de un oficial, y la de un estandarte. */
const LOSS = [0, 0.55, 0.3]
/** Sin oficial: con qué probabilidad por segundo deja su sitio quien lucha o se asusta en formación cerrada, cuánto más o menos deprisa marcha cada uno, y cuánto antes se deshace la tropa. */
const STRAY = { rate: 0.07, pace: 0.08, early: 12 }
/** El oficial a caballo de una tropa de infantería: metros que guarda por detrás del centro de los suyos. */
const BEHIND = 3
/** Persecución: cuántas veces han de superar a los que quedan para no ir todos detrás; quiénes van por cercanía, a pie y a caballo, en metros; y cuántos se encargan de cada uno, estén donde estén. */
const HUNT = { odds: 4, most: 200, foot: 12, mount: 26, each: 3 }
/** Fuego de supresión: a qué distancia de una bala o de una bala de cañón se agacha uno, en metros; cuánto más allá de su radio, una explosión; segundos en recobrarse, y lo que frena y encoge a quien está del todo agachado. */
const NEARMISS = 1.8
const SHOCK = 2.2
const RECOVER = 3.5
const CROUCH = { slow: 0.6, low: 0.6 }
/** En el muro: cuánto más paran los escudos solapados, cuánto aguantan el choque de un caballo y qué parte del desgaste de un duelo dejan pasar. Quien se retira cediendo terreno se desgasta menos. */
const WALL = { block: 1.5, horse: 0.75, press: 0.6 }
const YIELD = 0.75
/** Lado de cada zona en que se compara dónde sobra gente y dónde falta, y hasta dónde se acude a ayudar. */
const ZONE = 8
const RELIEF = 50

/** Cuánto arden un árbol y un edificio, en segundos, y lo que siguen humeando ya caídos. */
const BURN = { tree: 14, house: 32, rock: 0 }
const EMBERS = 7
/** Hasta dónde salta el fuego de un objeto a otro, y con qué probabilidad por segundo. */
const LEAP = 3.5
const SPREAD = 0.04
/** Daño por segundo entre las llamas. */
const SCORCH = 30

/** Rapidez necesaria para alcanzar (d, dy) saliendo con ángulo `a`; NaN si es imposible. */
export function launchSpeed(d: number, dy: number, a: number): number {
  const c = Math.cos(a)
  return Math.sqrt((G * d * d) / (2 * c * c * (d * Math.tan(a) - dy)))
}

export class Sim {
  readonly n: number
  readonly x; readonly y; readonly z
  readonly px; readonly py; readonly pz
  readonly vx; readonly vy; readonly vz
  readonly heading; readonly tilt; readonly ptilt; readonly spin
  readonly hp; readonly cool; readonly timer; readonly brave; readonly lunge
  readonly team; readonly state; readonly weapon; readonly air; readonly fall
  readonly target; readonly ammo; readonly burst; readonly blocked
  /** Rival con quien cruza el arma (siempre es mutuo), o -1. */
  readonly mate: Int32Array
  /** A quién acosa cuerpo a cuerpo mientras se bate con otro, o -1; y cuántos se ocupan de cada uno. */
  private readonly second: Int32Array
  readonly crowd: Uint8Array
  /** Guardia: baja con cada lance perdido; a cero, entra el golpe. */
  readonly guard: Float32Array
  /** Tiempo hasta el próximo lance, y cuántos lleva: marca hacia qué lado va el arma. */
  private readonly beat: Float32Array
  /** Segundos que lleva sin poder atacar: un arquero, porque los suyos están en medio; en un duelo, porque algo se interpone. */
  private readonly idle: Float32Array
  readonly bout: Uint8Array
  /** Cansancio: 0 fresco, 1 agotado. Y ánimo: 1, aterrado; 0, sereno; por debajo, crecido. */
  readonly fatigue: Float32Array; readonly dread: Float32Array
  /** Zonas en que se contagia el ánimo, con un marco vacío alrededor, y cuánto pesan en cada una las bajas recientes de cada bando. */
  private readonly mcols = Math.ceil(BOARD.width / MOOD) + 2
  private readonly grief = [0, 1].map(() => new Float32Array(this.mcols * (Math.ceil(BOARD.depth / MOOD) + 2)))
  /** En plena refriega: se abre para poder mover el arma. Y si tiene a un compañero justo delante. */
  private readonly open: Uint8Array; private readonly queue: Uint8Array
  readonly shield: Uint8Array
  /** Lucha en formación cerrada: no deja huecos ni se cuela entre los enemigos. */
  readonly tight: Uint8Array
  /** Enemigo despejado al que ha decidido acercarse quien se quedaba sin tiro limpio, o -1. */
  readonly quarry: Int32Array
  /** Enemigo de otra lucha mayor hacia el que va quien aquí sobraba, o -1. Y cuánto lleva esperando sin rival. */
  readonly errand: Int32Array; private readonly waited: Float32Array
  /** Por qué lado rodea a los que se baten delante de él (-1, 0 o 1). */
  private readonly veer: Int8Array
  /** Huía, pero no tiene escapatoria y planta cara. */
  readonly cornered: Uint8Array
  /** Animales, con o sin jinete, y el que monta cada soldado. */
  readonly beasts: Beast[] = []
  readonly mount: (Beast | null)[]
  /** Altura de los pies sobre el suelo, y cuánto abulta de más respecto a un soldado a pie. */
  readonly seat: Float32Array
  private readonly bulk: Float32Array
  /** ¿Ve a su objetivo ahora mismo? Y cuándo lo vio a él algún enemigo por última vez. */
  readonly seen: Uint8Array
  private readonly spotted: Float32Array
  /** Refugio elegido, por qué esquina, y hasta cuándo acecha quien prepara una emboscada. */
  readonly cover: (Prop | null)[]
  /** Sitio exacto donde se esconde, o al que se asoma para disparar, y si ya está en él. */
  readonly denX: Float32Array; readonly denZ: Float32Array
  private readonly outX: Float32Array; private readonly outZ: Float32Array
  private readonly peek: Uint8Array; readonly settled: Uint8Array
  /** Quién lo vio por última vez, cuántas veces ha cambiado de sitio y desde cuándo puede volver a hacerlo. */
  private readonly spotter: Int32Array; private readonly shifts: Uint8Array; private readonly wary: Float32Array
  private readonly lurk: Float32Array
  /** No vuelve a buscar refugio antes de este momento. */
  private readonly bold: Float32Array
  /** Salta desde un escondite: el primer golpe pilla desprevenido. */
  readonly ambush: Uint8Array
  /** Bajas causadas por sorpresa, para poder comprobarlo. */
  surprises = 0
  /** Tropa de cada soldado; si ya rompió la formación; y el ritmo común mientras la mantiene. */
  readonly squad: Uint16Array
  readonly loose: Uint8Array
  private readonly march: Float32Array
  /** Centro de los que se están batiendo, para rodearlos por fuera; null si no hay nadie. */
  private fray: { x: number; z: number } | null = null
  private guests = new Map<Prop, [number, number]>()
  readonly terrain: Terrain
  readonly sky: Weather
  /** Fuerza y dirección del viento; de largo, de 0 a 1. */
  readonly gustX: number; readonly gustZ: number
  /** Obstáculo que cada soldado está rodeando, y por qué lado. */
  private readonly around: (Prop | null)[]; private readonly side: Int8Array

  /** Artilleros con su pieza, y piezas que se han quedado sin nadie. */
  private gunners: { i: number; weapon: number }[] = []
  readonly relics: { weapon: number; x: number; z: number; yaw: number }[] = []
  /** Fuegos encendidos; hasta cuándo se aparta de ellos cada soldado, hacia dónde y con cuánta urgencia (0..1). */
  readonly blazes: Blaze[] = []
  private readonly hot: Float32Array; private readonly hotX: Float32Array; private readonly hotZ: Float32Array; private readonly heat: Float32Array

  // Proyectiles (arrays compactos: al eliminar uno, el último ocupa su sitio).
  shots = 0
  readonly sx = new Float32Array(MAX_SHOTS); readonly sy = new Float32Array(MAX_SHOTS); readonly sz = new Float32Array(MAX_SHOTS)
  readonly svx = new Float32Array(MAX_SHOTS); readonly svy = new Float32Array(MAX_SHOTS); readonly svz = new Float32Array(MAX_SHOTS)
  readonly sage = new Float32Array(MAX_SHOTS); readonly steam = new Uint8Array(MAX_SHOTS); readonly sweapon = new Uint8Array(MAX_SHOTS)
  /** Último al que ha dado un proyectil macizo, para no contarlo dos veces. */
  private readonly slast = new Int32Array(MAX_SHOTS)

  /** Sucesos que consume y vacía quien dibuja. */
  tracers: Tracer[] = []
  blasts: Blast[] = []
  wrecks: Wreck[] = []
  stuck: { x: number; y: number; z: number; vx: number; vy: number; vz: number; weapon: number }[] = []

  time = 0
  tick = 0
  winner: -1 | 0 | 1 | 2 = -1 // 2 = empate
  counts: [TeamCount, TeamCount]

  private readonly head = [new Int32Array(COLS * ROWS), new Int32Array(COLS * ROWS)]
  private readonly next: Int32Array
  // Cuadrícula gruesa con los enemigos en pie, para buscar lejos sin recorrer celdas vacías.
  private readonly bcols = Math.ceil(COLS / BLOCK)
  private readonly bhead = [0, 1].map(() => new Int32Array(this.bcols * Math.ceil(ROWS / BLOCK)))
  private readonly bnext: Int32Array
  readonly tactics: Tactics
  /** Oficial (1), portaestandarte (2) o soldado raso (0); cuánto lo animan los que ve, de 0 a 1; y si tiene a un oficial a la vista, que es quien mantiene la formación. */
  readonly rank: Uint8Array; readonly led: Float32Array; readonly ordered: Uint8Array
  /** Ha dejado su sitio en la formación cerrada, por falta de un oficial. */
  readonly stray: Uint8Array
  /** Oficial a caballo de una tropa de infantería. */
  readonly guide: Uint8Array
  /** Centro de cada tropa con oficial a caballo, y cuántos siguen en ella. */
  private readonly hub: { x: number; z: number; n: number }[] = []
  /** Bandos que ya solo tienen que dar caza a unos pocos, y a quién persigue cada soldado encargado de ello, o -1. */
  readonly hunting = [false, false]
  readonly prey: Int32Array
  /** Armadura de cada uno, como posición en `ARMOR`. */
  readonly armor: Uint8Array
  /** Hasta qué punto lo tiene agachado el fuego enemigo, le dé o no: de 0 a 1. */
  readonly pinned: Float32Array
  /** Los que mandan, y si seguían en su puesto la última vez que se miró. */
  private readonly chiefs: { i: number; up: boolean }[] = []
  /** Primer soldado de cada tropa: van todos seguidos. */
  private readonly first: number[] = []
  private rngState: number

  constructor(readonly cfg: BattleConfig) {
    this.rngState = cfg.seed ?? 1
    const n = (this.n = cfg.squads.reduce((s, q) => s + q.count, 0))
    const f = () => new Float32Array(n)
    this.x = f(); this.y = f(); this.z = f(); this.px = f(); this.py = f(); this.pz = f()
    this.vx = f(); this.vy = f(); this.vz = f()
    this.heading = f(); this.tilt = f(); this.ptilt = f(); this.spin = f()
    this.hp = f().fill(100); this.cool = f(); this.timer = f(); this.brave = f(); this.lunge = f()
    this.team = new Uint8Array(n); this.state = new Uint8Array(n); this.weapon = new Uint8Array(n)
    this.air = new Uint8Array(n); this.fall = new Int8Array(n).fill(1)
    this.target = new Int32Array(n).fill(-1); this.ammo = f(); this.burst = new Uint8Array(n); this.blocked = new Uint8Array(n)
    this.next = new Int32Array(n); this.bnext = new Int32Array(n)
    this.terrain = cfg.terrain ?? new Terrain(FLAT)
    this.terrain.restore()
    this.sky = weatherOf(cfg.weather)
    const bearing = cfg.bearing ?? (cfg.seed ?? 1) * 2.4
    this.gustX = Math.sin(bearing) * this.sky.gale; this.gustZ = Math.cos(bearing) * this.sky.gale
    this.cornered = new Uint8Array(n)
    this.squad = new Uint16Array(n); this.loose = new Uint8Array(cfg.squads.length); this.march = new Float32Array(cfg.squads.length).fill(1)
    this.seen = new Uint8Array(n); this.spotted = f().fill(-99); this.lurk = f(); this.bold = f(); this.ambush = new Uint8Array(n)
    this.cover = new Array(n).fill(null)
    this.denX = f(); this.denZ = f(); this.outX = f(); this.outZ = f(); this.peek = new Uint8Array(n); this.settled = new Uint8Array(n)
    this.spotter = new Int32Array(n).fill(-1); this.shifts = new Uint8Array(n); this.wary = f()
    this.mate = new Int32Array(n).fill(-1); this.second = new Int32Array(n).fill(-1); this.crowd = new Uint8Array(n)
    this.guard = f().fill(1); this.beat = f(); this.idle = f(); this.bout = new Uint8Array(n); this.open = new Uint8Array(n); this.queue = new Uint8Array(n); this.shield = new Uint8Array(n)
    this.fatigue = f(); this.dread = f(); this.rank = new Uint8Array(n); this.led = f(); this.ordered = new Uint8Array(n); this.stray = new Uint8Array(n); this.guide = new Uint8Array(n); this.prey = new Int32Array(n).fill(-1); this.pinned = f(); this.armor = new Uint8Array(n)
    this.quarry = new Int32Array(n).fill(-1)
    this.errand = new Int32Array(n).fill(-1); this.waited = new Float32Array(n)
    this.tight = new Uint8Array(n); this.veer = new Int8Array(n)
    this.hot = f(); this.hotX = f(); this.hotZ = f(); this.heat = f()
    this.mount = new Array(n).fill(null); this.seat = f(); this.bulk = f()
    this.around = new Array(n).fill(null); this.side = new Int8Array(n)

    let i = 0
    const cx = [0, 0], cz = [0, 0], cn = [0, 0]
    const taken = new Set<string>()
    for (const [k, q] of cfg.squads.entries()) {
      const w = weaponIndex(q.weapon), spots = formation(q.rect, q.count, gapOf(q))
      // Una pieza de artillería no se puede llevar a cuestas.
      const ride = !q.mount || q.mount === 'foot' || WEAPONS[w].engine ? null : MOUNTS[q.mount]
      settle(spots, this.terrain, taken, ride ? ride.radius + (ride.id === 'elephant' ? 0.4 : 0.1) : 0.5)
      this.first.push(i)
      const chiefs = q.lead && canLead(q) ? leaders(spots) : [], from = i, rides = chiefs.length && canRide(q) ? from + chiefs[chiefs.length >> 1][0] : -1
      for (const p of spots) {
        const m = i === rides ? MOUNTS.horse : ride
        this.x[i] = this.px[i] = p.x; this.z[i] = this.pz[i] = p.z
        const ground = this.terrain.height(p.x, p.z)
        if (m) {
          this.seat[i] = m.seat; this.bulk[i] = m.radius - 0.4
          const b: Beast = {
            kind: m, team: q.team, rider: i, x: p.x, y: ground, z: p.z, px: p.x, py: ground, pz: p.z, vx: 0, vy: 0, vz: 0, heading: 0, aim: 0,
            hp: m.hp, dead: false, roll: 0, proll: 0, side: this.rnd() < 0.5 ? -1 : 1, gait: this.rnd() * 6, cool: 0, panic: 0, bolt: false, gone: false, gx: 0, gz: 0, check: 0, left: 0, stall: 0, wheel: 0,
          }
          this.mount[i] = b
          this.beasts.push(b)
        }
        this.y[i] = this.py[i] = ground + this.seat[i]
        this.squad[i] = k; this.team[i] = q.team; this.weapon[i] = w; this.shield[i] = q.shield && WEAPONS[w].oneHand ? 1 : 0; this.ammo[i] = WEAPONS[w].ammo
        this.tight[i] = isTight(q) ? 1 : 0; this.armor[i] = armorOf(q)
        if (WEAPONS[w].engine) this.gunners.push({ i, weapon: w })
        this.brave[i] = 0.4 + this.rnd() * 1.2
        this.cool[i] = this.rnd() * this.pause(WEAPONS[w])
        cx[q.team] += p.x; cz[q.team] += p.z; cn[q.team]++
        i++
      }
      if (rides >= 0) { this.guide[rides] = 1; this.mount[rides]!.pale = true; this.weapon[rides] = weaponIndex('espada'); this.shield[rides] = 0 } // al frente de los suyos, con la espada
      for (const [o, b] of chiefs) for (const [k, r] of [[from + o, 1], [from + b, 2]]) { this.rank[k] = r; this.brave[k] = 2; this.chiefs.push({ i: k, up: true }) }
    }
    for (let k = 0; k < n; k++) {
      const t = this.team[k], e = 1 - t
      if (cn[0] && cn[1]) this.heading[k] = Math.atan2(cx[e] / cn[e] - cx[t] / cn[t], cz[e] / cn[e] - cz[t] / cn[t])
    }
    for (const b of this.beasts) b.heading = this.heading[b.rider]
    this.first.push(n)
    this.command()
    this.counts = this.count()
    this.tactics = new Tactics(this, this.first)
  }

  /** Cambia la cadencia de un arma en plena batalla: lo que le falta a cada soldado para disparar se acorta o alarga en proporción. */
  retime(id: string, seconds: number) {
    const w = weaponIndex(id), k = seconds / this.pause(WEAPONS[w])
    if (k === 1) return
    this.cfg.pauses = { ...this.cfg.pauses, [id]: seconds }
    for (let i = 0; i < this.n; i++) if (this.weapon[i] === w) this.cool[i] *= k
  }
  private pause(w: Weapon) { return this.cfg.pauses?.[w.id] ?? w.cooldown }

  rnd(): number {
    let t = (this.rngState = (this.rngState + 0x6d2b79f5) | 0)
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  private gauss() { return (this.rnd() + this.rnd() + this.rnd() - 1.5) * 1.6 }

  private count(): [TeamCount, TeamCount] {
    const z = (): TeamCount => ({ start: 0, fight: 0, flee: 0, wounded: 0, dying: 0, dead: 0, gone: 0 })
    const c: [TeamCount, TeamCount] = [z(), z()]
    const keys = ['fight', 'flee', 'wounded', 'dying', 'dead', 'gone'] as const
    for (let i = 0; i < this.n; i++) { const t = c[this.team[i]]; t.start++; t[keys[this.state[i]]]++ }
    return c
  }

  private cellOf(x: number, z: number) {
    const c = Math.max(0, Math.min(COLS - 1, Math.floor((x + HALF_X) / CELL)))
    const r = Math.max(0, Math.min(ROWS - 1, Math.floor((z + HALF_Z) / CELL)))
    return r * COLS + c
  }

  private buildGrid() {
    this.crowd.fill(0)
    this.head[0].fill(-1); this.head[1].fill(-1); this.bhead[0].fill(-1); this.bhead[1].fill(-1)
    for (let i = 0; i < this.n; i++) {
      if (this.state[i] >= St.Dead) continue
      const foe = this.mate[i] >= 0 ? this.mate[i] : this.second[i]
      if (foe >= 0) this.crowd[foe]++
      const c = this.cellOf(this.x[i], this.z[i]), h = this.head[this.team[i]]
      this.next[i] = h[c]; h[c] = i
      if (this.state[i] === St.Dying) continue
      const b = Math.floor(Math.floor(c / COLS) / BLOCK) * this.bcols + Math.floor((c % COLS) / BLOCK), bh = this.bhead[this.team[i]]
      this.bnext[i] = bh[b]; bh[b] = i
    }
  }

  step() {
    this.px.set(this.x); this.py.set(this.y); this.pz.set(this.z); this.ptilt.set(this.tilt)
    this.time += DT; this.tick++
    this.buildGrid()
    if (this.tick % 15 === 0) { this.countGuests(); this.findFray(); this.relieve(); this.hunt(); this.muster() }
    if (this.tick % 10 === 1) this.pacing()
    this.tactics.step(DT)
    if (this.winner < 0) { this.morale(); if (this.tick % 10 === 5) this.spread(10 * DT) }
    // Unos pasos en un orden y otros en el contrario: si no, el bando que mueve primero tendría ventaja. No vale alternar sin más, porque lo que ocurre cada diez pasos caería siempre en el mismo.
    for (let k = 0; k < this.n; k++) { const i = (this.tick + Math.floor(this.tick / 10)) & 1 ? k : this.n - 1 - k; if (this.state[i] < St.Dead || this.air[i]) this.unit(i) }
    if (this.gunners.length) this.abandon()
    this.separate()
    this.beasts.forEach((b, k) => this.beast(b, k))
    for (let i = 0; i < this.n; i++) { this.tire(i); this.pose(i) }
    this.moveShots()
    if (this.blazes.length) this.burn()
    this.counts = this.count()
    const up = this.counts.map(c => c.fight + c.flee)
    const alive = this.counts.map((c, t) => up[t] + c.wounded)
    if (this.winner < 0) {
      if ((!alive[0] && !alive[1]) || (!up[0] && !up[1])) this.winner = 2
      else if (!alive[0]) this.winner = 1
      else if (!alive[1]) this.winner = 0
    }
  }

  // ---------------------------------------------------------------- moral

  private morale() {
    for (const t of [0, 1]) {
      const own = this.counts[t], foe = this.counts[1 - t]
      // Si ya nadie persigue, los que huían vuelven a la lucha.
      const rally = foe.fight === 0
      const left = own.fight / Math.max(1, own.start), foeLeft = foe.fight / Math.max(1, foe.start)
      // Se huye por inferioridad numérica o por ir perdiendo mucho más deprisa que el rival,
      // pero nunca antes de haber sufrido bajas apreciables.
      const odds = Math.max(foe.fight / Math.max(1, own.fight), foeLeft / Math.max(0.01, left))
      const over = left < 0.8 ? odds - this.cfg.fleeRatio : -1
      if (!rally && over <= 0) continue
      const chance = (0.015 + 0.03 * Math.min(over, 4)) * DT
      for (let i = 0; i < this.n; i++) {
        if (this.team[i] !== t) continue
        if (rally) { if (this.state[i] === St.Flee) this.state[i] = St.Fight }
        else if (this.state[i] === St.Fight && this.rnd() < (chance / this.brave[i]) * (0.7 + 1.5 * this.fatigue[i] + 2 * Math.max(-0.3, this.dread[i])) * (1 - STEADY * this.led[i])) {
          this.rout(i)
        }
      }
    }
  }

  /** Echa a correr. Si estaba en un duelo, su rival tarda un instante en reaccionar, sea cual sea el bando que mueva primero. */
  private rout(i: number) {
    const p = this.mate[i]
    if (p >= 0) { this.part(i); this.cool[p] = Math.max(this.cool[p], 0.3 + this.rnd() * 0.4) }
    this.state[i] = St.Flee; this.timer[i] = 0
  }

  /** Recorre a los de la tropa de un jefe que lo oyen o lo ven, también a los que huyen. A caballo se lo ve desde más lejos. */
  private troop(i: number, fn: (j: number) => void) {
    const q = this.squad[i], reach = this.guide[i] && this.mount[i] ? HIGH : VOICE
    for (let j = this.first[q]; j < this.first[q + 1]; j++) if (j !== i && this.state[j] <= St.Flee && Math.hypot(this.x[j] - this.x[i], this.z[j] - this.z[i]) < reach) fn(j)
  }

  /** Los jefes que siguen en su puesto sostienen a los suyos, el oficial más que el estandarte; si uno cae o huye, quienes lo veían vacilan. */
  private command() {
    if (!this.chiefs.length) return
    this.led.fill(0); this.ordered.fill(0)
    // Primero los oficiales; el ánimo que da cada figura cuenta una sola vez, aunque se vean varias.
    for (const r of [1, 2]) for (const c of this.chiefs) {
      if (this.rank[c.i] !== r) continue
      const was = c.up
      c.up = this.state[c.i] === St.Fight
      const cheer = (j: number) => { if (r === 1) this.ordered[j] = 1; this.led[j] = this.ordered[j] * HEART[1] + (r === 2 ? HEART[2] : 0) }
      if (c.up) { cheer(c.i); this.troop(c.i, cheer) }
      else if (was) this.troop(c.i, j => { this.dread[j] = Math.min(1, this.dread[j] + LOSS[r]) })
    }
  }

  /** Lo que impone de cerca, y lo que arropa a los suyos: un jinete vale por varios y un arquero, por medio. */
  private presence(i: number) {
    const m = this.mount[i]
    return m ? (m.kind.id === 'horse' ? 2.5 : 6) : WEAPONS[this.weapon[i]].kind === 'melee' ? 1 : 0.4
  }

  private zone(i: number) { return (Math.floor((this.z[i] + HALF_Z) / MOOD) + 1) * this.mcols + Math.floor((this.x[i] + HALF_X) / MOOD) + 1 }

  /**
   * El miedo y el ánimo pasan de unos a otros. Quien ve huir y caer a los suyos se asusta, y si además están en apuros
   * echa a correr: la línea se rompe por un punto y desde ahí se abre. Quien ve huir al enemigo se crece, y quien huye
   * y se encuentra arropado por los suyos vuelve a la lucha. Se cuenta por zonas, así que cuesta lo mismo con muchos que con pocos.
   */
  private spread(dt: number) {
    this.command()
    const cols = this.mcols, grief = this.grief, fade = Math.exp(-dt / GRIEF)
    const zones = () => grief.map(g => new Float32Array(g.length)), firm = zones(), run = zones()
    for (const g of grief) for (let c = 0; c < g.length; c++) g[c] *= fade
    for (let i = 0; i < this.n; i++) {
      const s = this.state[i], t = this.team[i]
      if (s === St.Fight) firm[t][this.zone(i)] += this.presence(i)
      else if (s === St.Flee) run[t][this.zone(i)]++
    }
    const around = (a: Float32Array, c: number) => a[c - cols - 1] + a[c - cols] + a[c - cols + 1] + a[c - 1] + a[c] + a[c + 1] + a[c + cols - 1] + a[c + cols] + a[c + cols + 1]
    for (let i = 0; i < this.n; i++) {
      const s = this.state[i]
      if (s > St.Flee || this.air[i]) continue
      const t = this.team[i], c = this.zone(i), us = around(firm[t], c), foes = around(firm[1 - t], c), fled = around(run[t], c)
      this.rankAndFile(i, dt)
      if (s === St.Flee) {
        if (this.timer[i] > 3 && !this.cornered[i] && us >= foes * (2 - this.led[i]) + 5 - 3 * this.led[i] && us > fled && this.rnd() < 0.3 * dt) { this.state[i] = St.Fight; this.timer[i] = 0; this.dread[i] = 0.2; this.leaveCover(i, 5) }
        continue
      }
      const bad = fled + around(grief[t], c) * 0.5, share = bad / (bad + us), routed = around(run[1 - t], c)
      if (share > ALARM && foes) this.scare(i, ((share - ALARM) * PANIC * (1 + this.fatigue[i]) * dt) / (0.5 + this.brave[i] * 0.5))
      else if (routed > foes * 0.4 && routed > 2) this.dread[i] = Math.max(-0.5, this.dread[i] - 0.3 * dt)
      // Solo se desbanda quien está aterrado y allí mismo lucha en inferioridad; más fácilmente, si ya ve huir a otros.
      if (this.dread[i] > 0.5 && foes > us * this.cfg.fleeRatio * (fled >= 2 ? 0.4 : 0.65) && this.rnd() < ((this.dread[i] - 0.4) * 1.5 * dt * (1 - STEADY * this.led[i])) / this.brave[i]) this.rout(i)
    }
  }

  /** En formación cerrada y sin un oficial a la vista, quien lucha o se asusta puede dejar su sitio y pelear por su cuenta. Con el oficial, todos vuelven a cerrar filas. */
  private rankAndFile(i: number, dt: number) {
    if (this.ordered[i]) { if (this.stray[i]) { this.stray[i] = 0; this.tight[i] = 1 } return }
    if (!this.tight[i] || (this.mate[i] < 0 && this.second[i] < 0 && this.dread[i] < 0.2)) return
    if (this.rnd() < STRAY.rate * (0.5 + 2 * Math.max(0, this.dread[i]) + this.fatigue[i]) * dt) { this.stray[i] = 1; this.tight[i] = 0 }
  }

  /** Le pasa cerca un disparo enemigo: se encoge. A caballo no hay cómo. */
  private daunt(i: number, amount: number) { if (!this.mount[i] && this.state[i] === St.Fight) this.pinned[i] = Math.min(1, this.pinned[i] + amount) }

  /** Cuánto se agacha de verdad, de 0 a 1: ni quien se bate ni quien ha echado a correr. */
  crouch(i: number) { return this.pinned[i] && this.state[i] === St.Fight && this.mate[i] < 0 && this.second[i] < 0 && !this.air[i] && !this.mount[i] ? this.pinned[i] : 0 }

  /** Luchar y correr cansan; quieto se recupera el aliento, y al paso, muy poco. El susto se pasa solo. */
  private tire(i: number) {
    if (this.state[i] > St.Flee || this.air[i]) return
    if (this.dread[i]) this.dread[i] = Math.abs(this.dread[i]) < DT / 12 ? 0 : this.dread[i] - Math.sign(this.dread[i]) * (DT / 12)
    if (this.pinned[i]) this.pinned[i] = Math.max(0, this.pinned[i] - DT / RECOVER)
    // En el barro cuesta lo mismo correr aunque se avance menos.
    const v = Math.sqrt(this.vx[i] ** 2 + this.vz[i] ** 2) / this.footing(i), m = this.mount[i]
    let k = v < 1 ? TIRE.still : TIRE.stroll
    if (this.mate[i] >= 0) k = TIRE.duel
    else if (this.second[i] >= 0) k = TIRE.harass
    else if (m) { if (v > m.kind.charge * 0.6) k = TIRE.gallop }
    else if (v > RUN) k = TIRE.run * (v / 4)
    // Huir agota aunque no se corra mucho: si no, sus perseguidores se cansarían antes y no los alcanzarían nunca.
    else if (this.state[i] === St.Flee && v > 1) k = TIRE.run
    // Unos aguantan más que otros, y la armadura pesa.
    if (k > 0) k *= ARMOR[this.armor[i]].tire * (0.8 + ((i * 37) % 100) / 250)
    if (k > 0 && this.sky.mud && !this.firm(i)) k *= 1 + this.sky.mud * ((m ? SLOG.mount : SLOG.foot) + SLOG.armor[this.armor[i]])
    this.fatigue[i] = Math.max(0, Math.min(1, this.fatigue[i] + k * DT))
  }

  /** Pisa firme: va por un camino, que no se embarra. Quien marcha en formación, solo si va por él casi toda la tropa. */
  private firm(i: number) {
    if (!this.terrain.roads.length) return false
    return this.state[i] === St.Fight && !this.loose[this.squad[i]] ? this.march[this.squad[i]] > 1 : this.terrain.onRoad(this.x[i], this.z[i])
  }

  /** Lo que queda de su paso en el barro: 1, nada lo frena. */
  private footing(i: number) {
    if (!this.sky.mud || this.firm(i)) return 1
    const m = this.mount[i]
    return 1 - this.sky.mud * ((m ? BOG[m.kind.id as 'horse' | 'elephant'] : WEAPONS[this.weapon[i]].engine ? BOG.engine : BOG.foot) + BOG.armor[this.armor[i]] * (m ? 0.5 : 1))
  }

  // ---------------------------------------------------------------- soldados

  private findTarget(i: number): number {
    const w = WEAPONS[this.weapon[i]], ranged = w.kind !== 'melee'
    const x = this.x[i], z = this.z[i], h = this.head[1 - this.team[i]]
    const c0 = Math.floor((x + HALF_X) / CELL), r0 = Math.floor((z + HALF_Z) / CELL)
    let best = -1, score = Infinity
    for (let ring = 0; ring <= NEAR_RINGS; ring++) {
      if (best >= 0 && (ring - 1) * CELL * 0.7 > score) break
      for (let r = Math.max(0, r0 - ring); r <= Math.min(ROWS - 1, r0 + ring); r++) {
        const step = Math.abs(r - r0) === ring ? 1 : 2 * ring || 1
        for (let c = c0 - ring; c <= c0 + ring; c += step) {
          if (c < 0 || c >= COLS) continue
          for (let j = h[r * COLS + c]; j >= 0; j = this.next[j]) {
            let s = Math.hypot(this.x[j] - x, this.z[j] - z)
            // A los moribundos solo se les remata si están a mano.
            if (this.state[j] === St.Dying) { if (ranged || s > 4) continue; s = s * 2 + 1 }
            else if (this.state[j] === St.Wounded) s *= 1.4
            // Quien dispara reparte el fuego en vez de elegir siempre al más próximo.
            // y no tira a quien cruza el arma con un compañero, si puede elegir a otro.
            if (ranged) s *= (0.7 + this.rnd() * 0.6) * (this.mate[j] >= 0 ? 2 : 1)
            // Cuerpo a cuerpo se busca a quien esté libre.
            else if (this.crowd[j] && this.second[i] !== j) s += this.crowd[j] > 1 ? 7 : this.tight[i] ? 2 : 5
            // En orden abierto no todos van a por el primero: algunos se cuelan en busca de los de detrás.
            else if (!this.tight[i]) s += this.rnd() * DRIVE
            if (s < score) { score = s; best = j }
          }
        }
      }
    }
    return best >= 0 ? best : this.findFar(x, z, 1 - this.team[i], ranged)
  }

  /** El enemigo más próximo del bloque ocupado más cercano. */
  private findFar(x: number, z: number, foe: number, ranged: boolean): number {
    const heads = this.bhead[foe], size = BLOCK * CELL
    let block = -1, score = Infinity
    for (let b = 0; b < heads.length; b++) {
      if (heads[b] < 0) continue
      const x0 = (b % this.bcols) * size - HALF_X, z0 = Math.floor(b / this.bcols) * size - HALF_Z
      let s = Math.hypot(Math.max(0, x0 - x, x - x0 - size), Math.max(0, z0 - z, z - z0 - size))
      if (ranged) s *= 0.7 + this.rnd() * 0.6
      if (s < score) { score = s; block = b }
    }
    if (block < 0) return -1
    let best = -1
    score = Infinity
    for (let j = heads[block]; j >= 0; j = this.bnext[j]) {
      let s = Math.hypot(this.x[j] - x, this.z[j] - z)
      if (ranged) s *= 0.7 + this.rnd() * 0.6
      if (s < score) { score = s; best = j }
    }
    return best
  }

  // ---------------------------------------------------------------- vista y refugios

  /** Dos soldados se ven si nada grande (muros, rocas, lomas) se cruza entre sus cabezas y la niebla no los tapa. Aun sin verlo, cada uno avanza hacia el enemigo: lo oye. */
  private look(i: number, t: number): boolean {
    const dx = this.x[t] - this.x[i], dz = this.z[t] - this.z[i], d = Math.hypot(dx, dz)
    if (d < 2) return true
    if (d > this.sky.view) return false
    const oy = this.y[i] + 1.6
    return this.terrain.ray(this.x[i], oy, this.z[i], dx / d, dz / d, (this.y[t] + 1.5 - oy) / d, d, true) > d - 0.6
  }

  /** En formación nadie se adelanta: la tropa solo acelera cuando casi toda va por el camino. */
  private pacing() {
    if (!this.terrain.roads.length) return
    const on = new Float32Array(this.loose.length), all = new Float32Array(this.loose.length)
    for (let i = 0; i < this.n; i++) {
      if (this.state[i] !== St.Fight) continue
      all[this.squad[i]]++
      if (this.terrain.onRoad(this.x[i], this.z[i])) on[this.squad[i]]++
    }
    for (let q = 0; q < on.length; q++) this.march[q] = on[q] >= all[q] * 0.85 ? ROAD : 1
  }

  private countGuests() {
    this.guests.clear()
    for (let i = 0; i < this.n; i++) {
      const p = this.cover[i]
      if (!p) continue
      if (p.down || this.state[i] >= St.Wounded || this.mount[i]) { this.cover[i] = null; continue }
      const g = this.guests.get(p) ?? [0, 0]
      // Mitad de los huecos a cada lado; da igual cuál, solo limita cuántos caben.
      g[g[0] <= g[1] ? 0 : 1]++
      this.guests.set(p, g)
    }
  }

  /** Punto junto a la esquina `s` del refugio respecto a un enemigo situado en (tx, tz): asomado (`out`) o a cubierto; con `s` 0, justo detrás. */
  private nook(i: number, p: Prop, s: number, tx: number, tz: number, out: boolean): [number, number] {
    let ex = tx - p.x, ez = tz - p.z
    const l = Math.hypot(ex, ez) || 1
    ex /= l; ez /= l
    const k = s || 1, qx = -ez * k, qz = ex * k
    const wide = p.r || p.hw * Math.abs(qx) + p.hd * Math.abs(qz), deep = p.r || p.hw * Math.abs(ex) + p.hd * Math.abs(ez)
    const row = (i % 3) * 0.85
    const a = !s ? 0 : out ? wide + 0.6 + row : wide - 0.5 - row * 0.5, b = out ? Math.min(deep, 1) : deep + 0.6 + row
    return [p.x + qx * a - ex * b, p.z + qz * a - ez * b]
  }

  /** ¿Se ve desde un punto a alguien que esté de pie en otro? */
  private exposed(ax: number, az: number, bx: number, bz: number): boolean {
    const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz)
    if (d < 1.5) return true
    const oy = this.terrain.height(ax, az) + 1.6
    return this.terrain.ray(ax, oy, az, dx / d, dz / d, (this.terrain.height(bx, bz) + 1.5 - oy) / d, d, true) > d - 0.6
  }

  /** Recorre los enemigos que luchan a menos de `reach` metros de un punto. */
  private foes(i: number, x: number, z: number, reach: number, fn: (j: number, d: number) => void) {
    const h = this.head[1 - this.team[i]], k = Math.ceil(reach / CELL), c0 = Math.floor((x + HALF_X) / CELL), r0 = Math.floor((z + HALF_Z) / CELL)
    for (let r = Math.max(0, r0 - k); r <= Math.min(ROWS - 1, r0 + k); r++) for (let c = Math.max(0, c0 - k); c <= Math.min(COLS - 1, c0 + k); c++)
      for (let j = h[r * COLS + c]; j >= 0; j = this.next[j]) {
        if (this.state[j] !== St.Fight) continue
        const d = Math.hypot(this.x[j] - x, this.z[j] - z)
        if (d < reach) fn(j, d)
      }
  }

  /** Enemigo que lo ve en su escondite, o que lo verá enseguida si sigue como va; -1 si está a salvo. */
  private menace(i: number): number {
    const at = this.settled[i], x = at ? this.x[i] : this.denX[i], z = at ? this.z[i] : this.denZ[i]
    let best = -1, near = Infinity, looks = 0
    const check = (j: number, d: number) => {
      if (d >= near || looks > 9) return
      looks++
      if (this.exposed(this.x[j], this.z[j], x, z) || this.exposed(this.x[j] + this.vx[j] * HUNCH, this.z[j] + this.vz[j] * HUNCH, x, z)) { near = d; best = j }
    }
    this.foes(i, x, z, 15, check)
    const s = this.spotter[i]
    if (best < 0 && s >= 0 && this.state[s] === St.Fight && this.time - this.spotted[i] < 1) check(s, Math.hypot(this.x[s] - x, this.z[s] - z))
    return best
  }

  /** Rodea lo que lo tapa hasta un punto que `m` no vea y donde no haya enemigos. Falso si no lo hay. */
  private shift(i: number, m: number): boolean {
    const p = this.cover[i]!, x = this.x[i], z = this.z[i]
    // Alrededor de una roca no hay dónde meterse si ya están encima; y nadie da vueltas sin fin.
    if (p.down || this.shifts[i] >= 4 || (p.kind !== 'house' && Math.hypot(this.x[m] - x, this.z[m] - z) < 6)) return false
    const mx = this.x[m] + this.vx[m] * HUNCH, mz = this.z[m] + this.vz[m] * HUNCH
    let best = Infinity, gx = 0, gz = 0
    for (const s of [0, -1, 1]) {
      const [hx, hz] = this.nook(i, p, s, mx, mz, false), d = Math.hypot(hx - x, hz - z)
      if (d >= best || Math.abs(hx) > HALF_X - 1 || Math.abs(hz) > HALF_Z - 1 || this.exposed(mx, mz, hx, hz) || this.exposed(this.x[m], this.z[m], hx, hz)) continue
      let free = true
      this.foes(i, hx, hz, 5, () => { free = false })
      if (free) { best = d; gx = hx; gz = hz }
    }
    if (best === Infinity) return false
    this.denX[i] = gx; this.denZ[i] = gz
    this.settled[i] = 0; this.shifts[i]++
    // Da la vuelta por el lado contrario al del enemigo.
    const at = (ax: number, az: number) => Math.atan2(az - p.z, ax - p.x), me = at(x, z), full = Math.PI * 2
    const goal = (at(gx, gz) - me + full * 2) % full, foe = (at(this.x[m], this.z[m]) - me + full * 2) % full
    this.around[i] = p; this.side[i] = foe < goal ? 1 : -1
    return true
  }

  /**
   * Quieto en su escondite: solo cambia de sitio si intuye que lo van a descubrir.
   * Falso si se ha quedado sin cobijo.
   */
  private lie(i: number, speed: number): boolean {
    if ((this.tick + i) % 10 === 0 && this.time >= this.wary[i]) {
      const m = this.menace(i)
      if (m >= 0) {
        if (!this.shift(i, m)) return false
        this.wary[i] = this.time + 1.5
      }
    }
    if (this.settled[i] && Math.hypot(this.denX[i] - this.x[i], this.denZ[i] - this.z[i]) < 1.2) this.walk(i, 0, 0, 0)
    else this.settled[i] = this.settleAt(i, this.denX[i], this.denZ[i], speed) ? 1 : 0
    return true
  }

  private findCover(i: number, t: number, reach: number, away: boolean): boolean {
    const x = this.x[i], z = this.z[i], dt = Math.hypot(this.x[t] - x, this.z[t] - z)
    let best = Infinity, side = 1
    for (const p of this.terrain.shelters(x, z, reach)) for (const s of [-1, 1]) {
      if ((this.guests.get(p)?.[s > 0 ? 1 : 0] ?? 0) >= (p.kind === 'house' ? 8 : 3)) continue
      const [hx, hz] = this.nook(i, p, s, this.x[t], this.z[t], false), d = Math.hypot(hx - x, hz - z)
      if (d > reach || d >= best || Math.abs(hx) > HALF_X - 1 || Math.abs(hz) > HALF_Z - 1) continue
      const far = Math.hypot(this.x[t] - hx, this.z[t] - hz)
      // Quien huye no se esconde hacia el enemigo; quien dispara no se sale de su alcance.
      if (away ? far < dt : far > WEAPONS[this.weapon[i]].range * 0.95 && WEAPONS[this.weapon[i]].kind !== 'melee') continue
      best = d
      this.cover[i] = p; side = s
      this.denX[i] = hx; this.denZ[i] = hz
    }
    if (best === Infinity) return false
    const g = this.guests.get(this.cover[i]!) ?? [0, 0]
    g[side > 0 ? 1 : 0]++
    this.guests.set(this.cover[i]!, g)
    this.settled[i] = this.peek[i] = this.shifts[i] = 0
    return true
  }

  /** Decide si conviene refugiarse. Se llama de vez en cuando, no en cada paso. */
  private plan(i: number, t: number, d: number) {
    if (this.cover[i] || this.mount[i] || this.mate[i] >= 0 || this.time < this.bold[i]) return
    const w = WEAPONS[this.weapon[i]], foe = WEAPONS[this.weapon[t]]
    if (this.state[i] === St.Flee) {
      // Si puede escapar, solo se esconde cuando el refugio le queda más a mano que el borde.
      if (d > 9) this.findCover(i, t, this.escape ? Math.min(28, this.brink(i)) : 28, true)
    } else if (w.kind !== 'melee') {
      // A cubierto entre disparo y disparo.
      if (!w.engine && this.seen[i] && d > 9 && d < w.range && foe.kind !== 'melee') this.findCover(i, t, 12, false)
    } else if (d > 10 && d < 50) {
      // Emboscada: los prudentes esperan a que se acerquen, sobre todo ante quien dispara o los supera.
      const own = this.counts[this.team[i]].fight, other = this.counts[1 - this.team[i]].fight
      const wary = foe.kind !== 'melee' ? 1.1 : other > own * 1.3 ? 0.95 : 0.6
      if (this.brave[i] < wary && this.findCover(i, t, 9, false)) this.lurk[i] = this.time + 6 + this.rnd() * 8
      this.bold[i] = this.time + 20 + this.rnd() * 20
    }
  }

  /** Va a un punto concreto y se queda allí. */
  private settleAt(i: number, x: number, z: number, speed: number): boolean {
    const dx = x - this.x[i], dz = z - this.z[i], d = Math.hypot(dx, dz)
    if (d < 0.35) { this.walk(i, 0, 0, 0); return true }
    this.walk(i, dx / d, dz / d, Math.min(speed, d * 4), d)
    return false
  }

  private leaveCover(i: number, wait: number) { this.cover[i] = null; this.bold[i] = Math.max(this.bold[i], this.time + wait) }

  private unit(i: number) {
    this.lunge[i] = Math.max(0, this.lunge[i] - DT * 4)
    const p = this.mate[i]
    if (p >= 0 && !this.bonded(i, p)) this.part(i)
    if (this.air[i]) { this.fly(i); return }
    const s = this.state[i]
    if (s === St.Dying) { this.timer[i] -= DT; if (this.timer[i] <= 0) this.state[i] = St.Dead; return }
    if (s !== St.Flee && this.timer[i] > 0) { this.timer[i] -= DT; this.vx[i] = this.vz[i] = 0; return } // derribado
    this.cool[i] -= DT
    if (s === St.Wounded && (this.hp[i] -= DT * 0.9) <= 0) { this.drop(i, St.Dying); return }

    if (this.mate[i] >= 0) { this.duel(i, this.mate[i]); return }
    this.guard[i] = Math.min(1, this.guard[i] + DT * 0.12)
    this.open[i] = 0

    let t = this.target[i]
    const lost = t < 0 || this.state[t] >= St.Dead
    const every = WEAPONS[this.weapon[i]].kind === 'melee' ? 12 : 30
    // Escalonado para repartir el coste entre fotogramas.
    const q = this.quarry[i]
    if (q >= 0 && (this.tick + i) % 15 === 0) {
      if (s !== St.Fight || !this.isClear(i, q) || this.menaced(i)) this.quarry[i] = -1
      else { this.seen[i] = this.look(i, q) ? 1 : 0; if (this.seen[i]) { this.spotted[q] = this.time; this.spotter[q] = i } }
    }
    if (this.quarry[i] >= 0) this.target[i] = t = this.quarry[i]
    else if (this.prey[i] >= 0 && this.state[this.prey[i]] <= St.Wounded && s === St.Fight) {
      const p = this.prey[i]
      if (t !== p || (this.tick + i) % every === 0) this.seen[i] = this.look(i, p) ? 1 : 0
      if (this.seen[i]) { this.spotted[p] = this.time; this.spotter[p] = i }
      this.errand[i] = -1; this.target[i] = t = p
    }
    const e = this.errand[i]
    if (e >= 0) {
      // Deja el encargo al llegar, si le sale alguien al paso o si aquel ya no está en pie.
      if (s !== St.Fight || this.state[e] !== St.Fight || Math.hypot(this.x[e] - this.x[i], this.z[e] - this.z[i]) < 9 || ((this.tick + i) % 5 === 0 && this.menaced(i))) this.errand[i] = this.target[i] = t = -1
      else this.target[i] = t = e
    }
    // Quien ya ha elegido a un rival libre va a por él sin cambiar de idea.
    const set = !lost && !this.tight[i] && every === 12 && s === St.Fight && this.mate[t] < 0 && this.state[t] < St.Dying && this.seen[i] === 1 && Math.hypot(this.x[t] - this.x[i], this.z[t] - this.z[i]) < 10
    if (this.quarry[i] < 0 && this.errand[i] < 0 && (this.prey[i] < 0 || t !== this.prey[i]) && ((lost && (this.tick + i) % 4 === 0) || (e >= 0) || (!set && (this.tick + i) % every === 0))) {
      const old = t, saw = !lost && this.look(i, t)
      t = this.findTarget(i)
      if (t >= 0) {
        this.seen[i] = this.look(i, t) ? 1 : 0
        // Mejor el que sigue a la vista que otro algo más cercano pero tapado.
        if (!this.seen[i] && saw && this.state[old] < St.Dying) { t = old; this.seen[i] = 1 }
        if (this.seen[i]) { this.spotted[t] = this.time; this.spotter[t] = i }
        if (!this.tactics.post[i]) this.plan(i, t, Math.hypot(this.x[t] - this.x[i], this.z[t] - this.z[i]))
      }
      if (t !== this.second[i]) this.second[i] = -1
      this.target[i] = t
    }
    if (s !== St.Fight) this.second[i] = -1
    if (t < 0 || this.state[t] >= St.Dead) { this.vx[i] = this.vz[i] = 0; return }

    const dx = this.x[t] - this.x[i], dz = this.z[t] - this.z[i], d = Math.hypot(dx, dz) || 0.01
    if (s === St.Flee) {
      const [ax, az] = this.away(i, dx / d, dz / d)
      this.cornered[i] = d < (this.cornered[i] ? 5 : 3.5) && this.trapped(i, ax, az) ? 1 : 0
    }
    if (s === St.Fight && this.lets(i, t, d)) { this.leaveCover(i, 1); this.walk(i, 0, 0, 0); this.turn(i, Math.atan2(dx, dz)) }
    else if (s === St.Fight || (s === St.Flee && this.cornered[i])) this.fight(i, t, dx, dz, d)
    else this.run(i, dx / d, dz / d, d)
  }

  /**
   * Corrige el rumbo para rodear obstáculos. Todos son convexos y están separados,
   * así que basta con apuntar a su borde visible por un lado y no cambiar de lado a medias.
   */
  private steer(i: number, dx: number, dz: number, dist: number): [number, number] {
    const x = this.x[i], z = this.z[i], close = this.terrain.around(x, z)
    if (!close.length) { this.around[i] = null; return [dx, dz] }
    let gx = dx, gz = dz
    const brute = this.mount[i]?.kind.id === 'elephant', slim = this.girth(i), berth = (p: Prop) => slim + (brute && p.kind === 'rock' ? BERTH : 0)
    for (let pass = 0; pass < 2; pass++) {
      let hit: Prop | null = null, best = Math.min(dist, LOOKAHEAD)
      for (const p of close) if (!(brute && p.kind === 'tree') && cross(p, x, z, gx, gz, berth(p) - 0.1) && tIn < best) { best = tIn; hit = p }
      const prev = this.around[i]
      if (!hit && pass === 0 && prev && !prev.down && cross(prev, x, z, dx, dz, berth(prev) - 0.1) && tIn < dist) hit = prev
      if (!hit) { if (pass === 0) this.around[i] = null; break }
      const cx = hit.x - x, cz = hit.z - z, wide = berth(hit)
      if (hit !== prev) {
        const c = gx * cz - gz * cx
        this.around[i] = hit
        if (pass === 0) this.side[i] = Math.abs(c) < 0.15 ? (i % 2 ? 1 : -1) : c > 0 ? -1 : 1
      }
      const s = this.side[i], mid = Math.atan2(cz, cx)
      let turn = 0
      if (hit.r) turn = Math.asin(Math.min(1, (hit.r + wide + 0.2) / Math.hypot(cx, cz)))
      else for (let k = 0; k < 4; k++) {
        const a = Math.atan2(cz + (k & 1 ? 1 : -1) * (hit.hd + wide + 0.3), cx + (k & 2 ? 1 : -1) * (hit.hw + wide + 0.3)) - mid
        turn = Math.max(turn, Math.atan2(Math.sin(a), Math.cos(a)) * s)
      }
      gx = Math.cos(mid + turn * s); gz = Math.sin(mid + turn * s)
    }
    return [gx, gz]
  }

  /** Holgura que necesita para pasar junto a un obstáculo. */
  private girth(i: number) { return this.bulk[i] ? Math.min(1.2, 0.3 + this.bulk[i]) : 0.4 }

  private walk(i: number, dx: number, dz: number, speed: number, dist = 8) {
    if (this.hot[i] > this.time) { // se aparta del fuego, bordeándolo
      const s = i % 2 ? 0.7 : -0.7, hx = this.hotX[i], hz = this.hotZ[i], away = dx * hx + dz * hz
      // Si iba hacia las llamas, solo cuenta lo que las rodea.
      if (away < 0) { dx -= hx * away; dz -= hz * away }
      const k = this.heat[i]
      dx += hx * k + hz * s; dz += hz * k - hx * s
      const l = Math.hypot(dx, dz) || 1
      dx /= l; dz /= l
      speed = Math.max(speed, WEAPONS[this.weapon[i]].engine ? 0.8 : 3)
    }
    if (speed > 0) {
      if (speed > 1) speed *= 1 - SPENT.speed * this.fatigue[i] // el cansado se arrastra
      if (speed > 1) speed *= 1 - (1 - ARMOR[this.armor[i]].speed) * (this.mount[i] ? 0.5 : 1)
      speed *= (1 - CROUCH.slow * this.crouch(i)) * this.footing(i)
      const land = this.terrain, formed = this.state[i] === St.Fight && !this.loose[this.squad[i]]
      if (land.roads.length) {
        if (formed) speed *= this.march[this.squad[i]]
        else {
          if (land.onRoad(this.x[i], this.z[i])) speed *= ROAD
          if (dist >= 8 && !this.cover[i]) [dx, dz] = land.follow(this.x[i], this.z[i], dx, dz)
        }
      }
      ;[dx, dz] = this.steer(i, dx, dz, dist)
      // Cuesta arriba se avanza más despacio.
      const T = this.terrain
      for (const p of T.rubble) if (inside(p, this.x[i], this.z[i], 0.6)) { speed *= 0.5; break }
      if (!T.flat) speed *= Math.max(0.4, Math.min(1.2, 1 - (T.height(this.x[i] + dx, this.z[i] + dz) - T.height(this.x[i], this.z[i])) * 0.9))
    }
    const grip = this.mount[i]?.kind.agility ?? 0.2
    this.vx[i] += (dx * speed - this.vx[i]) * grip
    this.vz[i] += (dz * speed - this.vz[i]) * grip
    this.x[i] += this.vx[i] * DT; this.z[i] += this.vz[i] * DT
    this.clamp(i)
  }
  private turn(i: number, h: number) {
    const d = h - this.heading[i]
    this.heading[i] += Math.atan2(Math.sin(d), Math.cos(d)) * (this.mount[i] ? 0.12 : 0.25)
  }

  /** ¿Se puede salir del tablero huyendo? Una vez decidida la batalla, ya nadie tiene de qué escapar. */
  private get escape() { return this.cfg.escape !== false && this.winner < 0 }

  /** Metros hasta el borde más próximo. */
  private brink(i: number) { return Math.min(HALF_X - Math.abs(this.x[i]), HALF_Z - Math.abs(this.z[i])) }

  /** Hacia dónde huye de un enemigo que está en la dirección (nx, nz): lejos de él y, si puede escapar, hacia el borde que mejor le venga. */
  private away(i: number, nx: number, nz: number): [number, number] {
    if (!this.escape) return [-nx, -nz]
    let best = Infinity, ex = 0, ez = 0
    for (let k = 0; k < 4; k++) {
      const s = k & 1 ? 1 : -1, ux = k & 2 ? s : 0, uz = k & 2 ? 0 : s, along = -nx * ux - nz * uz
      if (along < 0.3) continue // por ahí está el enemigo
      const far = (k & 2 ? HALF_X - this.x[i] * s : HALF_Z - this.z[i] * s) * (1.6 - along)
      if (far < best) { best = far; ex = ux; ez = uz }
    }
    const ax = ex - nx, az = ez - nz, l = Math.hypot(ax, az)
    return [ax / l, az / l]
  }

  /** Quien huye y llega al borde sale del tablero y no vuelve; si va montado, con su animal. */
  private flee(i: number) {
    if (!this.escape || this.brink(i) > EDGE + this.bulk[i] + 0.05) return
    this.state[i] = St.Gone
    this.cover[i] = null
    this.vx[i] = this.vz[i] = 0
  }

  /** ¿Tiene cortada la huida en esa dirección, por enemigos o, si no puede escapar, por el borde del tablero? */
  private trapped(i: number, ax: number, az: number): boolean {
    const x = this.x[i], z = this.z[i]
    if (!this.escape && ((Math.abs(x) > HALF_X - 2.5 && ax * x > 0 && Math.abs(ax) > 0.35) || (Math.abs(z) > HALF_Z - 2.5 && az * z > 0 && Math.abs(az) > 0.35))) return true
    let found = false
    this.near(x, z, j => {
      if (found || this.team[j] === this.team[i] || this.state[j] !== St.Fight) return
      const dx = this.x[j] - x, dz = this.z[j] - z, d = Math.hypot(dx, dz)
      if (d < 3 && dx * ax + dz * az > d * 0.5) found = true
    })
    return found
  }

  private run(i: number, dx: number, dz: number, d: number) {
    const wounded = this.state[i] === St.Wounded
    const den = this.cover[i]
    if (den && !wounded) {
      // Escondido: recupera el aliento mientras no lo encuentren. Descansado y sin nadie cerca, sigue hacia el borde si puede escapar.
      const rested = this.escape && this.settled[i] === 1 && this.timer[i] <= 0 && d > 15
      if (!rested && this.lie(i, Math.max(2.2, 5.2 - this.timer[i] * 0.16))) {
        this.timer[i] = this.settled[i] ? Math.max(0, this.timer[i] - DT * 2) : this.timer[i] + DT
        this.turn(i, Math.hypot(this.vx[i], this.vz[i]) > 0.5 ? Math.atan2(this.vx[i], this.vz[i]) : Math.atan2(dx, dz))
        return
      }
      this.leaveCover(i, rested ? 20 : 4)
    }
    let speed = 0.55
    if (!wounded) {
      this.timer[i] += DT // cansancio
      speed = Math.max(2.2, 5.2 - this.timer[i] * 0.16) * ((this.mount[i]?.kind.charge ?? 5.2) / 5.2)
    }
    let [ax, az] = this.away(i, dx, dz)
    if (!this.escape) { // contra el borde se desliza por él en lugar de empujar hacia el vacío
      if (Math.abs(this.x[i]) > HALF_X - 2 && ax * this.x[i] > 0) { ax = 0; az = Math.sign(az || 1) }
      if (Math.abs(this.z[i]) > HALF_Z - 2 && az * this.z[i] > 0) { az = 0; if (ax) ax = Math.sign(ax) }
    }
    this.walk(i, ax, az, speed)
    this.turn(i, ax || az ? Math.atan2(ax, az) : Math.atan2(dx, dz))
    this.flee(i)
  }

  private fight(i: number, t: number, dx: number, dz: number, d: number) {
    let w = WEAPONS[this.weapon[i]]
    const nx = dx / d, nz = dz / d
    const m = this.mount[i], swift = Math.hypot(this.vx[i], this.vz[i])
    // Un animal lanzado mira hacia donde corre; en formación, cada uno mira hacia donde le toca.
    if (!this.tactics.post[i]) this.turn(i, m && swift > 1.5 ? Math.atan2(this.vx[i], this.vz[i]) : Math.atan2(dx, dz))
    // Hueco real entre los cuerpos, descontando lo que abultan las monturas.
    const gap = Math.max(0.01, d - this.bulk[i] - this.bulk[t])
    const close = w.kind !== 'melee' && gap < 1.6
    // Al cargar o abrir fuego se deshace la formación.
    const held = this.ordered[i] === 1 || this.guide[i] === 1
    if (gap < (m && !this.guide[i] ? 30 : held ? 16 : 16 + STRAY.early) || (w.kind !== 'melee' && gap < w.range)) this.loose[this.squad[i]] = 1
    if (close) w = WEAPONS[KNIFE] // culatazo o cuchillo
    const tooNear = w.kind === 'blast' && this.cfg.friendlyFire && d < w.radius + 2

    if (m && this.guide[i] && this.direct(i, t, w, gap, nx, nz)) return
    // Rota la formación, y sin un oficial que marque el paso, cada uno lleva el suyo y las filas se van abriendo.
    const pace = (m ? m.kind.speed : w.speed) * (this.shield[i] && !m ? 0.92 : 1) * (held || m || !this.loose[this.squad[i]] ? 1 : 1 + STRAY.pace * (((i * 61) % 101) / 50 - 1)), seen = this.seen[i] === 1
    const den = this.cover[i]
    let posted = false, over = false
    if (den && w.kind === 'melee') {
      const found = gap > 7 && this.time < this.lurk[i] && !this.lie(i, pace * 1.3)
      if (gap > 7 && this.time < this.lurk[i] && !found) return // al acecho
      this.leaveCover(i, 15)
      if (!found && gap <= 9) this.ambush[i] = 1
    } else if (den) {
      if (gap < 6 || d > w.range) this.leaveCover(i, 5)
      else if (w.kind === 'arc' && this.time - this.spotted[t] < 3) { // tira por encima, sin salir
        this.peek[i] = 0
        if (!this.lie(i, pace * 1.3)) this.leaveCover(i, 5)
        else if (!this.settled[i] || this.cool[i] > 0) return
        else posted = over = true
      } else if (this.cool[i] >= 0.7 && this.pause(w) > 4) { // a cubierto mientras recarga
        if (this.peek[i]) this.peek[i] = this.settled[i] = 0
        if (this.lie(i, pace * 1.3)) return
        this.leaveCover(i, 5)
      } else {
        if (!this.peek[i]) {
          const a = this.nook(i, den, -1, this.x[t], this.z[t], true), b = this.nook(i, den, 1, this.x[t], this.z[t], true)
          const [ox, oz] = Math.hypot(a[0] - this.x[i], a[1] - this.z[i]) < Math.hypot(b[0] - this.x[i], b[1] - this.z[i]) ? a : b
          this.outX[i] = ox; this.outZ[i] = oz; this.peek[i] = 1; this.settled[i] = 0
        }
        if (this.settled[i]) this.walk(i, 0, 0, 0)
        else this.settled[i] = this.settleAt(i, this.outX[i], this.outZ[i], pace * 1.3) ? 1 : 0
        if (!this.settled[i]) return
        posted = true
      }
    }
    if (this.tactics.post[i] && this.prey[i] < 0 && this.drill(i, t, w, gap, nx, nz)) return
    if (this.errand[i] === t) { // acude a otra lucha, colándose entre las parejas que encuentre
      const s = this.veer[i] * 0.8, k = s ? 0.6 : 1
      this.open[i] = 1
      this.walk(i, nx * k + nz * s, nz * k - nx * s, Math.max(w.speed * 1.4, 3.6), d)
      return
    }
    // Ante la caballería, o para echarse encima de los tiradores, no se abren.
    if (!m && w.kind === 'melee' && gap < 12 && !this.mount[t] && WEAPONS[this.weapon[t]].kind === 'melee') this.open[i] = 1
    if (this.hand(i, t, w, gap, nx, nz)) return
    if (this.open[i] && this.veer[i] && gap > w.range) {
      // En orden abierto se cuela entre las parejas que se baten.
      const s = this.veer[i]
      this.walk(i, nx * 0.6 + nz * s * 0.8, nz * 0.6 - nx * s * 0.8, 3.6)
      return
    }
    if (this.open[i] && this.queue[i] && gap > w.range) {
      // Con un compañero delante no se empuja: se abre hacia un lado buscando hueco.
      const s = i % 2 ? 0.8 : -0.8
      this.walk(i, nx * 0.6 + nz * s, nz * 0.6 - nx * s, 2.2)
      return
    }
    if (w.kind === 'blast' && !seen && d < w.radius + 4 && (this.idle[i] += DT) > 8) this.weapon[i] = KNIFE // no hay manera de tirarle sin saltar por los aires
    if (this.quarry[i] === t && gap > w.range * 0.8) { // va a por la retaguardia, rodeando la refriega
      const [ux, uz] = this.skirt(i, nx, nz, d)
      this.walk(i, ux, uz, pace * 1.3, d)
      return
    }
    if (posted) { /* asomado: ya está en su sitio */ }
    else if (m && m.wheel > 0) { // se aparta para tomar carrerilla
      m.wheel -= DT
      this.walk(i, -nx, -nz, m.kind.charge * 0.8)
    } else if (m?.kind.id === 'elephant' && gap < 12 && !tooNear) this.walk(i, nx, nz, m.kind.charge, d) // embiste siempre
    else if (gap > w.range * 0.9) {
      const rush = m ? m.kind.charge : Math.max(w.speed * 1.65, 4.2)
      this.walk(i, nx, nz, w.kind === 'melee' && seen && gap < (m ? 38 : WEAPONS[this.weapon[t]].kind !== 'melee' ? 30 : 16) ? rush : pace, d)
    } else if (tooNear) this.walk(i, -nx, -nz, pace)
    else if (this.blocked[i] === 2) this.walk(i, nx, nz, pace, d) // sin línea de visión
    else if (this.blocked[i] && d > 6) {
      // Un compañero tapa el tiro: avanza en diagonal hasta tener línea.
      const side = i % 2 ? 1 : -1
      this.walk(i, (nx + nz * side) * 0.7, (nz - nx * side) * 0.7, pace)
    }
    else this.walk(i, 0, 0, 0)
    if (m?.kind.id === 'horse' && w.kind === 'melee' && !close && m.wheel <= 0) {
      m.stall = gap < 3 && swift < 2 ? m.stall + DT : 0
      if (m.stall > 1.6) { m.stall = 0; m.wheel = 2 + this.rnd() }
    }

    if (gap > w.range || tooNear || this.cool[i] > 0) return
    if (w.kind === 'melee') { this.strike(i, t, w, nx, nz); return }
    if (this.state[t] === St.Dying) return
    const clear = this.sees(i, t)
    if (!clear && (w.siege > 30 || w.fire) && rayHit?.kind === 'house' && this.breach(i, w, rayHit, nx, nz)) {
      this.spent(i, w)
      return
    }
    // Sin ver al blanco no se le dispara, salvo en tiro curvo si algún compañero lo tiene localizado.
    const known = this.time - this.spotted[t] < 3
    if (posted && !clear && !over) this.leaveCover(i, 5)
    // Nadie tira a quien cruza el arma con un compañero.
    if (w.kind !== 'blast' && this.mate[t] >= 0) {
      this.blocked[i] = 0; this.cool[i] = 0.5
      if ((this.idle[i] += 0.5) <= 4) return
      // Con un oficial a la vista nadie se va por su cuenta: aguardan en su sitio, o avanzan juntos a por una retaguardia expuesta.
      if (this.ordered[i]) {
        const q = this.findClear(i, w)
        if (q >= 0) this.advance(i, q)
        else this.idle[i] = 2
        return
      }
      // Los más arrojados dejan el arco y acuden a la refriega. Los demás buscan a quién tirar sin riesgo,
      // aunque haya que acercarse; si no queda nadie así, también acuden los decididos.
      const hand = w.kind === 'arc' && !m
      if (hand && this.brave[i] > 1.35) { this.weapon[i] = KNIFE; this.leaveCover(i, 15); return }
      const q = this.findClear(i, w)
      if (q >= 0) { this.quarry[i] = q; this.leaveCover(i, 15) }
      else if (hand && this.brave[i] > 0.7) { this.weapon[i] = KNIFE; this.leaveCover(i, 15) }
      else this.idle[i] = 2
      return
    }
    this.blocked[i] = !clear && (w.direct || !known) ? 2 : w.kind === 'bullet' && this.cfg.friendlyFire && this.friendInLine(i, nx, nz, d) ? 1 : 0
    if (this.blocked[i]) { this.cool[i] = 0.3; return }
    this.idle[i] = 0

    if (this.fizzles(w)) { this.burst[i] = 0; this.cool[i] = this.pause(w) * (0.8 + this.rnd() * 0.4); return }
    this.lunge[i] = 1
    if (w.kind === 'bullet') this.shoot(i, t, w, d)
    else this.lob(i, w, dx, dz, d, this.y[t] + 0.9, this.vx[t], this.vz[t], clear)
    this.spent(i, w)
  }

  /** Está en formación: ocupa su puesto y pelea desde él, sin salir a perseguir a nadie. Falso si ya no le vale. */
  private drill(i: number, t: number, w: Weapon, gap: number, nx: number, nz: number): boolean {
    const kind = this.tactics.post[i]
    if (w.kind !== 'melee') return false
    const [x, z, h] = this.tactics.spot(i), dx = x - this.x[i], dz = z - this.z[i], d = Math.hypot(dx, dz)
    if (this.mount[t] || !this.able(t)) {
      if (gap <= w.range && this.cool[i] <= 0) { this.strike(i, t, w, nx, nz); return true }
    } else if (gap < w.range + 1.5 && (this.second[i] === t || this.crowd[t] < 2) && this.hand(i, t, w, gap, nx, nz)) return true
    // Con el enemigo encima se le planta cara; si no, se mira adonde mira la formación.
    const run = d > 2.5 && kind !== Tactic.Retreat
    this.turn(i, gap < 3.5 ? Math.atan2(nx, nz) : run ? Math.atan2(dx, dz) : h)
    const [mx, mz] = this.tactics.drift(i), steady = Math.hypot(mx, mz)
    if (d < 0.25) this.walk(i, steady ? mx / steady : 0, steady ? mz / steady : 0, steady)
    else this.walk(i, dx / d, dz / d, Math.min(kind === Tactic.Reserve ? 3 : kind === Tactic.Retreat ? 3.2 : 4.4, steady + d * 1.5), d)
    return true
  }

  // ---------------------------------------------------------------- persecución

  /**
   * Cuando los que quedan son pocos al lado de los propios, no hace falta que vayan todos detrás: de cada uno se
   * encargan los que lo tienen más a mano, los jinetes antes. Así siempre hay alguien que lo busca y la batalla acaba.
   */
  private hunt() {
    for (const t of [0, 1]) {
      const c = this.counts[1 - t], left = c.fight + c.flee + c.wounded, was = this.hunting[t]
      const free: number[] = []
      if (left && left <= HUNT.most && c.fight <= c.flee + c.wounded && this.counts[t].fight >= left * HUNT.odds * (was ? 0.6 : 1))
        for (let i = 0; i < this.n; i++) if (this.team[i] === t && this.state[i] === St.Fight && !WEAPONS[this.weapon[i]].engine) free.push(i)
      const on = this.hunting[t] = left > 0 && free.length >= left * HUNT.each
      if (on || was) for (let i = 0; i < this.n; i++) if (this.team[i] === t) this.prey[i] = on && this.state[i] === St.Fight && this.prey[i] >= 0 ? -2 - this.prey[i] : -1
      if (!on) continue
      for (let j = 0; j < this.n; j++) {
        if (this.team[j] === t || this.state[j] > St.Wounded) continue
        // Los más próximos, en una sola pasada: `best`, de menos a más lejos, y `score`, su distancia al cuadrado.
        const best: number[] = [], score: number[] = []
        for (const i of free) {
          if (this.prey[i] >= 0) continue
          // Quien ya lo seguía, sigue: si no, se relevarían sin alcanzarlo.
          const dx = this.x[i] - this.x[j], dz = this.z[i] - this.z[j], s = (dx * dx + dz * dz) * (this.mount[i] ? 0.25 : 1) * (this.prey[i] === -2 - j ? 0.36 : 1)
          let k = best.length
          if (k === HUNT.each && s >= score[k - 1]) continue
          while (k > 0 && score[k - 1] > s) k--
          best.splice(k, 0, i); score.splice(k, 0, s)
          if (best.length > HUNT.each) { best.pop(); score.pop() }
        }
        for (const i of best) this.prey[i] = j
      }
      for (const i of free) if (this.prey[i] < 0) this.prey[i] = -1
    }
  }

  /** ¿Deja que se ocupen otros de ese que huye? Solo si no lo tiene cerca ni a tiro. */
  private lets(i: number, t: number, d: number): boolean {
    if (!this.hunting[this.team[i]] || this.prey[i] >= 0 || this.state[t] === St.Fight || this.cornered[t]) return false
    if (d < (this.mount[i] ? HUNT.mount : HUNT.foot)) return false
    const w = WEAPONS[this.weapon[i]]
    return w.kind === 'melee' || d > w.range || !this.seen[i]
  }

  // ---------------------------------------------------------------- oficiales a caballo

  /** Dónde está el grueso de cada tropa con oficial a caballo. */
  private muster() {
    for (const c of this.chiefs) {
      if (!this.guide[c.i]) continue
      const q = this.squad[c.i], h = { x: 0, z: 0, n: 0 }
      for (let j = this.first[q]; j < this.first[q + 1]; j++) if (j !== c.i && this.state[j] === St.Fight) { h.x += this.x[j]; h.z += this.z[j]; h.n++ }
      if (h.n) { h.x /= h.n; h.z /= h.n }
      this.hub[q] = h
    }
  }

  /** El oficial a caballo no carga por su cuenta: va con los suyos, algo por detrás del centro, y solo se defiende. Falso si ya no le queda a quién mandar. */
  private direct(i: number, t: number, w: Weapon, gap: number, nx: number, nz: number): boolean {
    const h = this.hub[this.squad[i]]
    if (!h || h.n < 8) return false
    if (gap <= w.range && this.cool[i] <= 0 && this.seen[i]) this.strike(i, t, w, nx, nz)
    let [x, z] = [h.x - nx * BEHIND, h.z - nz * BEHIND]
    if (this.tactics.post[i]) [x, z] = this.tactics.spot(i)
    const dx = x - this.x[i], dz = z - this.z[i], d = Math.hypot(dx, dz)
    this.turn(i, d > 6 ? Math.atan2(dx, dz) : Math.atan2(nx, nz))
    if (d < 0.8) this.walk(i, 0, 0, 0)
    else this.walk(i, dx / d, dz / d, Math.min(6, d * 0.9), d)
    return true
  }

  // ---------------------------------------------------------------- a por la retaguardia

  /** Va a por un enemigo despejado, y con él los tiradores de su tropa que tampoco tienen un tiro limpio. */
  private advance(i: number, q: number) {
    this.quarry[i] = q; this.leaveCover(i, 15)
    for (let j = this.first[this.squad[i]]; j < this.first[this.squad[i] + 1]; j++) {
      const t = this.target[j]
      if (!this.ordered[j] || this.state[j] !== St.Fight || this.quarry[j] >= 0 || this.mate[j] >= 0 || WEAPONS[this.weapon[j]].kind === 'melee' || t < 0 || this.mate[t] < 0) continue
      this.quarry[j] = q; this.leaveCover(j, 15)
    }
  }

  private findFray() {
    let x = 0, z = 0, k = 0
    for (let i = 0; i < this.n; i++) if (this.mate[i] >= 0) { x += this.x[i]; z += this.z[i]; k++ }
    this.fray = k ? { x: x / k, z: z / k } : null
  }

  /**
   * Compara, por zonas, cuántos infantes hay de cada bando. Donde un bando triplica al otro, quienes llevan
   * un rato esperando sin rival acuden a la lucha cercana sensiblemente mayor en la que más falta hagan.
   */
  private relieve() {
    const cols = Math.ceil(BOARD.width / ZONE), rows = Math.ceil(BOARD.depth / ZONE)
    const zone = (i: number) => Math.max(0, Math.min(rows - 1, Math.floor((this.z[i] + HALF_Z) / ZONE))) * cols + Math.max(0, Math.min(cols - 1, Math.floor((this.x[i] + HALF_X) / ZONE)))
    // Infantes que pueden acudir, y todos los que hay en pie, por bando.
    const men = [new Float32Array(cols * rows), new Float32Array(cols * rows)], all = [new Float32Array(cols * rows), new Float32Array(cols * rows)], duels = new Float32Array(cols * rows)
    const spare: number[] = [], foes: number[][] = []
    for (let i = 0; i < this.n; i++) {
      if (this.state[i] !== St.Fight) { this.waited[i] = 0; continue }
      if (this.mate[i] >= 0) this.errand[i] = -1
      const e = this.errand[i], hand = WEAPONS[this.weapon[i]].kind === 'melee' && this.tactics.post[i] !== Tactic.Reserve, c = zone(i)
      if (hand) men[this.team[i]][e >= 0 ? zone(e) : c]++ // quien va de camino ya cuenta en su destino
      all[this.team[i]][c]++
      if (this.mate[i] >= 0) { duels[c] += 0.5; if (!this.mount[i]) (foes[c] ??= []).push(i) }
      const t = this.target[i], idle = hand && !this.tactics.post[i] && !this.mount[i] && !this.tight[i] && !this.cover[i] && e < 0 && this.mate[i] < 0 && this.second[i] < 0 && t >= 0 && Math.hypot(this.x[t] - this.x[i], this.z[t] - this.z[i]) < 16
      this.waited[i] = idle ? this.waited[i] + 15 * DT : 0
      if (this.waited[i] > 2) spare.push(i)
    }
    if (!spare.length) return
    const sum = (a: Float32Array, c: number) => {
      const c0 = c % cols, r0 = (c - c0) / cols
      let s = 0
      for (let r = Math.max(0, r0 - 1); r <= Math.min(rows - 1, r0 + 1); r++) for (let k = Math.max(0, c0 - 1); k <= Math.min(cols - 1, c0 + 1); k++) s += a[r * cols + k]
      return s
    }
    for (const i of spare) {
      // Lo que cuenta es la lucha en la que espera turno, no quién tiene a la espalda.
      const us = this.team[i], c = zone(this.target[i]), here = sum(all[1 - us], c)
      if (this.rnd() > 0.4 || sum(men[us], c) <= Math.max(6, here * 3)) continue // no salen todos a la vez
      let best = -1, score = 0
      for (let k = 0; k < duels.length; k++) {
        if (!duels[k] || !foes[k]) continue
        const d = Math.hypot((k % cols + 0.5) * ZONE - HALF_X - this.x[i], (Math.floor(k / cols) + 0.5) * ZONE - HALF_Z - this.z[i])
        if (d < ZONE * 2 || d > RELIEF) continue
        const there = sum(all[1 - us], k)
        if (there < here * 2 + 8 || sum(men[us], k) >= there) continue // allí ya son bastantes
        const s = there / (d + 15)
        if (s > score) { score = s; best = k }
      }
      if (best < 0) continue
      const rivals = foes[best].filter(j => this.team[j] !== us)
      if (!rivals.length) continue
      this.errand[i] = rivals[Math.floor(this.rnd() * rivals.length)]
      this.waited[i] = 0
      men[us][c]--; men[us][best]++
    }
  }

  /** ¿Se le puede tirar sin peligro para los de `i`? En pie, sin batirse y sin compañeros de `i` cerca. */
  private isClear(i: number, t: number): boolean {
    if (this.state[t] > St.Wounded || this.mate[t] >= 0) return false
    let clear = true
    this.near(this.x[t], this.z[t], j => {
      if (clear && this.team[j] === this.team[i] && this.state[j] < St.Dying && Math.hypot(this.x[j] - this.x[t], this.z[j] - this.z[t]) < 4) clear = false
    })
    return clear
  }

  /** Con un enemigo encima, se olvida de los de lejos. */
  private menaced(i: number): boolean {
    let foe = false
    this.near(this.x[i], this.z[i], j => { if (this.team[j] !== this.team[i] && this.state[j] === St.Fight && this.mate[j] < 0) foe = true })
    return foe
  }

  /** El tirador o artillero enemigo despejado más a mano, con preferencia por la artillería. Las piezas pesadas no van a buscarlo. */
  private findClear(i: number, w: Weapon): number {
    let best = -1, score = Infinity
    for (let j = 0; j < this.n; j++) {
      // La infantería que espera su turno en la refriega no es retaguardia.
      if (this.team[j] === this.team[i] || this.state[j] !== St.Fight || WEAPONS[this.weapon[j]].kind === 'melee') continue
      const d = Math.hypot(this.x[j] - this.x[i], this.z[j] - this.z[i])
      if (w.engine && d > w.range * 0.8) continue
      const s = d * (WEAPONS[this.weapon[j]].engine ? 0.5 : 1) * (0.85 + this.rnd() * 0.3)
      if (s < score && this.isClear(i, j)) { score = s; best = j }
    }
    return best
  }

  /** Rumbo hacia (nx, nz) que rodea por fuera a los que se baten, si los hay por delante. */
  private skirt(i: number, nx: number, nz: number, d: number): [number, number] {
    const f = this.fray
    let busy = false
    for (let s = 2; f && !busy && s <= Math.min(10, d); s += 4)
      this.near(this.x[i] + nx * s, this.z[i] + nz * s, j => { if (this.mate[j] >= 0) busy = true })
    if (!f || !busy) return [nx, nz]
    const side = (this.x[i] - f.x) * nz - (this.z[i] - f.z) * nx >= 0 ? 1 : -1
    return [nx * 0.25 + nz * side * 0.97, nz * 0.25 - nx * side * 0.97]
  }

  /** Quien huye, cae, sale despedido o se queda sin munición deja la pieza donde está. */
  private abandon() {
    this.gunners = this.gunners.filter(({ i, weapon }) => {
      if (this.state[i] === St.Fight && !this.air[i] && this.weapon[i] === weapon) return true
      this.relics.push({ weapon, x: this.px[i], z: this.pz[i], yaw: this.heading[i] })
      this.weapon[i] = KNIFE; this.burst[i] = 0
      return false
    })
  }

  /** ¿Se moja la pólvora y falla el disparo? */
  private fizzles(w: Weapon) { return this.sky.rain > 0 && w.kind !== 'arc' && w.damp > 0 && this.rnd() < w.damp * this.sky.rain }

  /** Recarga y munición tras disparar. */
  private spent(i: number, w: Weapon) {
    if (w.burst > 1 && ++this.burst[i] < w.burst) this.cool[i] = w.burstGap
    else { this.burst[i] = 0; this.cool[i] = this.pause(w) * (0.8 + this.rnd() * 0.4) }
    if (--this.ammo[i] <= 0) this.weapon[i] = KNIFE
  }

  // ---------------------------------------------------------------- cuerpo a cuerpo

  /** Arma con la que lucha de cerca. */
  private blade(i: number) { const w = WEAPONS[this.weapon[i]]; return w.kind === 'melee' ? w : WEAPONS[KNIFE] }
  /** En pie, en el suelo y con ánimo de luchar. */
  private able(i: number) {
    return !this.air[i] && !this.mount[i] && (this.state[i] === St.Fight ? this.timer[i] <= 0 : this.state[i] === St.Flee && this.cornered[i] === 1)
  }
  private bonded(i: number, p: number) {
    return this.mate[p] === i && this.able(i) && this.able(p) && Math.hypot(this.x[p] - this.x[i], this.z[p] - this.z[i]) < 4.5
  }
  private part(i: number) {
    const p = this.mate[i]
    if (p >= 0 && this.mate[p] === i) this.mate[p] = -1
    this.mate[i] = -1
  }
  /** Distancia a la que se baten dos soldados: la que piden sus armas, nunca cuerpo contra cuerpo. */
  spacing(i: number, t: number) { return Math.max(1.3, (this.blade(i).range + this.blade(t).range) * 0.475) }

  /** Contacto entre soldados a pie. Verdadero si ya ha resuelto qué hace este. */
  private hand(i: number, t: number, w: Weapon, gap: number, nx: number, nz: number): boolean {
    if (w.kind !== 'melee' || !this.able(i) || !this.able(t)) return false
    const reach = this.spacing(i, t)
    // Entre los que ya acosan a cada uno y su próximo rival, nunca más de dos.
    if (this.mate[t] < 0 && (this.second[i] === t || this.crowd[t] < 2) && (this.second[t] === i || this.crowd[i] < 2)) {
      if (gap > reach + 0.35) return false
      const behind = Math.sin(this.heading[t]) * nx + Math.cos(this.heading[t]) * nz > 0.5
      if (behind || this.ambush[i]) this.strike(i, t, w, nx, nz) // el primer golpe, sin defensa
      if (!this.able(t)) return true
      this.mate[i] = t; this.mate[t] = i; this.target[t] = i
      // Quien ya lo acosaba estaba contado.
      if (this.second[t] !== i) this.crowd[i]++
      if (this.second[i] !== t) this.crowd[t]++
      this.second[i] = this.second[t] = -1
      this.leaveCover(t, 5)
      this.beat[i] = this.beat[t] = 0.25 + this.rnd() * 0.4
      // Quien llega más lejos golpea primero.
      const longer = this.blade(i).range - this.blade(t).range
      if (Math.abs(longer) > 1) this.wear(longer > 0 ? t : i, 0.15)
      return true
    }
    // Ya se bate con otro: uno más puede acosarlo de lado; los demás esperan su turno sin apelotonarse.
    if (this.second[i] !== t && gap < w.range + 1.5 && this.crowd[t] < 2) { this.second[i] = t; this.crowd[t]++ }
    if (this.second[i] === t) {
      const off = gap - w.range * 0.92
      const hx = Math.sin(this.heading[t]), hz = Math.cos(this.heading[t])
      if (off < 0.6 && !this.tight[i] && hx * nx + hz * nz < 0.6) { // lo rodea en busca de la espalda, sin separarse
        const s = hx * nz - hz * nx > 0 ? -1 : 1, k = Math.max(-1.5, Math.min(1.5, off * 6)), l = Math.hypot(1, k)
        this.walk(i, (nz * s + nx * k) / l, (nz * k - nx * s) / l, 2.2)
      } else if (off > 0.1) this.walk(i, nx, nz, Math.min(w.speed, 0.4 + off * 2), gap)
      else this.walk(i, -nx, -nz, off < -0.4 ? 0.8 : 0)
      if (gap <= w.range && this.cool[i] <= 0) {
        this.cool[i] = w.cooldown * (1.3 + this.rnd() * 0.6)
        this.lunge[i] = 1; this.bout[i]++
        const a = this.prowess(i, t), b = this.prowess(t, i)
        // Desde la segunda fila, una pica estorba más que hiere.
        if (this.rnd() < a / (a + b)) this.foil(i, t, nx, nz, w.range > 3 ? 0.5 : 1)
      }
      return true
    }
    if (gap > WAIT + 0.6) return false
    this.walk(i, -nx, -nz, gap < WAIT - 0.6 ? 1 : 0)
    return true
  }

  /** Lo que vale luchando contra `t`: arma, terreno, moral, heridas y cansancio. */
  prowess(i: number, t: number): number {
    const T = this.terrain, own = this.counts[this.team[i]], foe = this.counts[1 - this.team[i]]
    // Desde arriba se golpea mejor; entre escombros se pisa mal.
    let ground = Math.max(0.65, Math.min(1.4, 1 + (T.height(this.x[i], this.z[i]) - T.height(this.x[t], this.z[t])) * 0.4))
    for (const p of T.rubble) if (inside(p, this.x[i], this.z[i], 0.6)) { ground *= 0.8; break }
    // Valor de cada uno, y cómo ve que va la batalla.
    const morale = 0.75 + this.brave[i] * 0.25 + Math.max(-0.25, Math.min(0.25, 0.2 * Math.log2((own.fight + 1) / (foe.fight + 1)))) - 0.15 * this.dread[i]
    return this.blade(i).duel * ground * morale * (0.6 + Math.max(0, this.hp[i]) / 250) * (1 - SPENT.fight * this.fatigue[i])
  }

  /** Por dónde le llega algo que va en esa dirección: 0, de frente; 1, por un flanco; 2, por la espalda. */
  private angle(i: number, dx: number, dz: number): 0 | 1 | 2 {
    const k = Math.sin(this.heading[i]) * dx + Math.cos(this.heading[i]) * dz
    return k > 0.5 ? 2 : k > -0.5 ? 1 : 0
  }

  /** Quita guardia; el escudo aguanta mucho más, si el golpe viene de frente. */
  private wear(i: number, amount: number, side = 0) {
    if (this.tactics.post[i] === Tactic.Retreat) amount *= YIELD
    // En el muro se pelea apretado: el escudo tapa, pero apenas queda sitio para apartarse.
    this.guard[i] -= this.shield[i] && !side ? amount * (this.tactics.post[i] === Tactic.Wall ? WALL.press : SHIELD) : amount * ANGLE.wear[side]
  }

  /** `i` gana un lance a `t`: le abre la guardia y, si ya no le queda, lo alcanza. */
  private foil(i: number, t: number, nx: number, nz: number, force = 1) {
    const w = this.blade(i), side = this.angle(t, nx, nz)
    this.wear(t, (0.12 + this.rnd() * 0.18) * force, side)
    this.scare(t, ANGLE.fear[side])
    if (this.guard[t] > 0) return
    this.guard[t] = 0.4
    this.hurt(t, w.damage * 1.6 * ANGLE.harm[side], w.lethal * 2, nx, nz, undefined, w.pierce)
  }

  /** Un duelo: los dos guardan la distancia, giran despacio y cruzan armas hasta que uno cede. */
  private duel(i: number, p: number) {
    const dx = this.x[p] - this.x[i], dz = this.z[p] - this.z[i], d = Math.hypot(dx, dz) || 0.01, nx = dx / d, nz = dz / d
    this.turn(i, Math.atan2(dx, dz))
    this.loose[this.squad[i]] = this.open[i] = 1
    const lead = Math.min(i, p), off = Math.max(-1.6, Math.min(1.6, (d - this.spacing(i, p)) * 2.5)), free = !this.tight[i] && !this.tight[p]
    // En orden abierto las parejas dan vueltas y acaban cambiando de lado; en formación, apenas se mueven.
    const orbit = free ? (lead % 2 ? 0.55 : -0.55) : Math.sin(this.time * 0.6 + lead) * 0.45
    let mx = nx * off + nz * orbit, mz = nz * off - nx * orbit
    if (this.tactics.post[i] === Tactic.Retreat) { const [rx, rz] = this.tactics.drift(i); mx += rx; mz += rz } // cede terreno sin dar la espalda
    const v = Math.hypot(mx, mz)
    this.walk(i, v ? mx / v : 0, v ? mz / v : 0, v, d)
    if (i !== lead || (this.beat[i] -= DT) > 0) return
    // Si algo se interpone, se acaban lanzando desde más lejos.
    if (d > this.spacing(i, p) + 0.6 + this.idle[i] * 0.6) { this.beat[i] = 0.1; this.idle[i] += 0.1; return }
    this.idle[i] = 0
    this.beat[i] = Math.max(0.65, Math.min(1.1, (this.blade(i).cooldown + this.blade(p).cooldown) / 2)) * (0.75 + this.rnd() * 0.5)
    const a = this.prowess(i, p) ** 2, b = this.prowess(p, i) ** 2, won = this.rnd() < a / (a + b), w = won ? i : p, l = won ? p : i, s = won ? 1 : -1
    this.lunge[w] = 1; this.lunge[l] = 0.7
    this.bout[w]++; this.bout[l] = this.bout[w]
    this.guard[w] = Math.min(1, this.guard[w] + 0.03)
    // El que gana el lance empuja y el otro cede terreno.
    for (const k of [w, l]) { this.vx[k] += nx * s * 0.8; this.vz[k] += nz * s * 0.8 }
    if (this.blade(i).size[2] && this.blade(p).size[2]) { // chispas donde se cruzan las armas
      const x = (this.x[i] + this.x[p]) / 2, y = (this.y[i] + this.y[p]) / 2 + 1.25, z = (this.z[i] + this.z[p]) / 2
      this.tracers.push({ x, y, z, tx: x + (this.rnd() - 0.5) * 0.5, ty: y + 0.3, tz: z + (this.rnd() - 0.5) * 0.5 })
    }
    this.foil(w, l, nx * s, nz * s)
  }

  private scare(i: number, amount: number) { this.dread[i] = Math.min(1, this.dread[i] + amount * (1 - STEADY * this.led[i])) }

  /** ¿Para el escudo lo que le llega en esa dirección? Ni por la espalda ni por los flancos protege. */
  private blocks(i: number, chance: number, dx: number, dz: number): boolean {
    const wall = this.tactics.post[i] === Tactic.Wall, side = this.shield[i] === 1 && this.state[i] < St.Wounded ? this.angle(i, dx, dz) : 2
    return (!side || (wall && side === 1)) && this.rnd() < chance * (wall ? WALL.block : 1)
  }

  /** Golpe fuera de un duelo: a jinetes, a quien huye, a los caídos o por sorpresa. */
  private strike(i: number, t: number, w: Weapon, nx: number, nz: number) {
    this.cool[i] = w.cooldown * (0.8 + this.rnd() * 0.4)
    this.lunge[i] = 1
    // Golpear desde arriba da ventaja.
    const high = Math.max(0.7, Math.min(1.25, 1 + (this.y[i] - this.y[t]) * 0.2))
    // Por la espalda, o saltando desde un escondite, no hay defensa posible.
    const side = this.state[t] === St.Fight ? this.angle(t, nx, nz) : 0, behind = side === 2
    const surprise = this.state[t] === St.Fight && !this.mount[t] && (behind || this.ambush[i] === 1)
    if (surprise) this.surprises++
    this.ambush[i] = 0
    this.scare(t, ANGLE.fear[side])
    if (!surprise && this.blocks(t, w.block, nx, nz)) return
    // Desde la silla se golpea de arriba abajo; desde el suelo, a un blanco alto que se mueve.
    const foot = !this.mount[t], saddle = this.mount[i] && foot && this.blade(t).antiMount <= 1 ? 1.35 : !this.mount[i] && !foot && w.antiMount <= 1 ? 0.65 : 1
    if (surprise || this.rnd() < w.hit * high * saddle * (side ? 1.25 : 1) * (1 - SPENT.fight * this.fatigue[i]) || this.state[t] >= St.Wounded)
      this.hurt(t, w.damage * (this.mount[t] ? w.antiMount : 1) * (surprise ? ANGLE.harm[2] : ANGLE.harm[side]) * (saddle > 1 ? 1.25 : 1), w.lethal, nx, nz, undefined, w.pierce)
  }

  private sees(i: number, t: number): boolean {
    const dx = this.x[t] - this.x[i], dz = this.z[t] - this.z[i], d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d
    const oy = this.y[i] + 1.4
    if (this.terrain.solidAt(this.x[i], oy, this.z[i])) return false // apretado contra la pared, no dispara a través
    return this.terrain.ray(this.x[i], oy, this.z[i], ux, uz, (this.y[t] + 1.1 - oy) / d, d) > d - 0.6 && d <= this.sky.view
  }

  private friendInLine(i: number, ux: number, uz: number, d: number): boolean {
    if (this.mount[i]) return false // dispara por encima de la infantería
    let found = false
    for (let s = CELL; s < d && !found; s += CELL)
      this.near(this.x[i] + ux * s, this.z[i] + uz * s, j => {
        if (this.team[j] !== this.team[i] || this.state[j] === St.Dying) return
        const rx = this.x[j] - this.x[i], rz = this.z[j] - this.z[i], along = rx * ux + rz * uz
        if (along > 6.5 && along < d && Math.abs(rx * uz - rz * ux) < 0.6 + along * 0.02) found = true
      })
    return found
  }

  /** Bala: línea recta con dispersión; hiere al primer cuerpo que encuentra. */
  private shoot(i: number, t: number, w: Weapon, d: number) {
    const oy = this.y[i] + 1.4, ty = this.y[t] + (this.state[t] === St.Wounded ? 0.8 : 1.1)
    const a = Math.atan2(this.x[t] - this.x[i], this.z[t] - this.z[i]) + this.gauss() * w.spread
    const slope = (ty - oy) / d + this.gauss() * w.spread
    const ux = Math.sin(a), uz = Math.cos(a), ox = this.x[i], oz = this.z[i]
    let end = this.terrain.ray(ox, oy, oz, ux, uz, slope, w.range * 1.4)
    let hit = -1, low = false
    for (let s = 0; s < end; s += CELL) {
      const cx = ox + ux * s, cz = oz + uz * s
      if (Math.abs(cx) > HALF_X + CELL || Math.abs(cz) > HALF_Z + CELL) break
      this.near(cx, cz, j => {
        if (j === i) return
        const rx = this.x[j] - ox, rz = this.z[j] - oz, along = rx * ux + rz * uz
        if (along < 0.3 || along > end) return
        const off = Math.abs(rx * uz - rz * ux)
        if (w.daunt && off < NEARMISS && Math.abs(along - s) <= CELL / 2 && this.team[j] !== this.team[i]) this.daunt(j, w.daunt)
        if (this.team[j] === this.team[i] && (!this.cfg.friendlyFire || along < 7)) return // tira entre los huecos de su fila
        const h = oy + slope * along - this.y[j]
        if (off > 0.38 + this.bulk[j] * (h < 0 ? 0.8 : RIDER)) return
        if (h < -this.seat[j] || h > (this.state[j] === St.Dying ? 0.4 : 1.8 - CROUCH.low * this.crouch(j))) return
        end = along; hit = j; low = h < 0
      })
    }
    if (hit >= 0 && (low || !this.blocks(hit, w.block, ux, uz))) this.hurt(hit, w.damage, w.lethal, ux, uz, low ? 'beast' : 'rider', w.pierce)
    this.tracers.push({ x: ox + ux, y: oy, z: oz + uz, tx: ox + ux * end, ty: oy + slope * end, tz: oz + uz * end })
  }

  /** Un edificio tapa al enemigo: la artillería dispara contra la pared para echarlo abajo. */
  private breach(i: number, w: Weapon, p: Prop, nx: number, nz: number): boolean {
    if (!cross(p, this.x[i], this.z[i], nx, nz, 0) || tIn < w.radius + 2 || tIn > w.range) return false
    this.lunge[i] = 1
    this.blocked[i] = 0
    this.lob(i, w, nx * tIn, nz * tIn, tIn, p.y + p.h * 0.5, 0, 0, true)
    return true
  }

  /** Proyectil con trayectoria parabólica, anticipando el movimiento del blanco. */
  private lob(i: number, w: Weapon, dx: number, dz: number, d: number, ty: number, tvx: number, tvz: number, clear: boolean) {
    if (this.shots >= MAX_SHOTS) return
    const oy = this.y[i] + (!w.engine ? 1.6 : w.arc > 0.6 ? 3 : 1.1), dy = ty - oy, dx0 = dx, dz0 = dz
    // Con viento se apunta a un lado, pero a ojo: cada tiro acierta más o menos con la corrección.
    const push = this.sky.gale ? 0.5 * DRIFT * w.sail * (ALLOW + this.gauss() * 0.25) : 0
    let ang = 0, v = 0
    for (let k = 0; k < 2; k++) {
      ang = w.arc * Math.min(1, 0.25 + (0.75 * d) / w.range)
      if (!clear) ang = Math.max(ang, 0.98) // tiro curvo por encima de lo que estorba
      ang = Math.max(ang, Math.atan2(dy, d) + 0.15)
      v = launchSpeed(d, dy, ang)
      const T = d / (v * Math.cos(ang))
      dx = dx0 + tvx * T - push * T * T * this.gustX; dz = dz0 + tvz * T - push * T * T * this.gustZ
      d = Math.max(1, Math.hypot(dx, dz))
    }
    const loose = w.spread * (clear ? 1 : 1.6) * (w.kind === 'arc' ? 1 + 2 * w.damp * this.sky.rain : 1) // a ciegas, o con la cuerda mojada, se afina menos
    ang += this.gauss() * loose * 0.5
    v *= 1 + this.gauss() * loose
    const a = Math.atan2(dx, dz) + this.gauss() * loose
    const k = this.shots++
    this.sx[k] = this.x[i] + Math.sin(a) * 0.6; this.sy[k] = oy; this.sz[k] = this.z[i] + Math.cos(a) * 0.6
    this.svx[k] = Math.sin(a) * v * Math.cos(ang); this.svy[k] = v * Math.sin(ang); this.svz[k] = Math.cos(a) * v * Math.cos(ang)
    this.sage[k] = 0; this.slast[k] = -1; this.steam[k] = this.team[i]; this.sweapon[k] = this.weapon[i]
  }

  private near(x: number, z: number, fn: (j: number) => void) {
    const c0 = Math.floor((x + HALF_X) / CELL), r0 = Math.floor((z + HALF_Z) / CELL)
    for (let r = Math.max(0, r0 - 1); r <= Math.min(ROWS - 1, r0 + 1); r++)
      for (let c = Math.max(0, c0 - 1); c <= Math.min(COLS - 1, c0 + 1); c++)
        for (let t = 0; t < 2; t++)
          for (let j = this.head[t][r * COLS + c]; j >= 0; j = this.next[j]) fn(j)
  }

  // ---------------------------------------------------------------- daño

  /** `part`: a qué da el golpe si va montado; sin indicar, se reparte al azar. `pierce`: cuánto atraviesa la armadura; ni las caídas ni el fuego la notan. */
  private hurt(i: number, damage: number, lethal: number, dx: number, dz: number, part?: 'beast' | 'rider', pierce = 1) {
    const s = this.state[i], b = this.mount[i]
    if (s >= St.Dead) return
    this.loose[this.squad[i]] = 1
    if (b && part !== 'rider' && (part || this.rnd() < b.kind.cover)) { this.hurtBeast(b, damage * (0.5 + this.rnd())); return }
    if (s === St.Dying) { this.state[i] = St.Dead; return } // rematado
    const through = 1 - ARMOR[this.armor[i]].stop * (1 - pierce)
    damage *= through; lethal *= through
    // Cae hacia donde lo empuja el golpe.
    this.fall[i] = Math.sin(this.heading[i]) * dx + Math.cos(this.heading[i]) * dz >= 0 ? 1 : -1
    this.hp[i] -= damage * (0.5 + this.rnd())
    if (this.rnd() < lethal) this.drop(i, St.Dead)
    else if (this.hp[i] <= 0) this.drop(i, this.hp[i] < -45 || this.rnd() < 0.45 ? St.Dead : St.Dying)
    else if (this.hp[i] < 40 && s !== St.Wounded && this.rnd() < 0.65) {
      // Malherido, un jinete se agarra a la silla y se retira a caballo.
      if (b) { if (s === St.Fight) this.rout(i) }
      else { this.state[i] = St.Wounded; this.timer[i] = 0.5 }
    }
    if (s < St.Wounded && this.state[i] >= St.Wounded) this.grief[this.team[i]][this.zone(i)]++
    if (b && this.state[i] >= St.Wounded) this.unseat(i)
  }

  private hurtBeast(b: Beast, damage: number) {
    if (b.dead) return
    b.hp -= damage
    if (b.hp <= 0) b.dead = true
    if (b.rider >= 0 && b.hp <= b.kind.hp * b.kind.panic) this.unseat(b.rider)
  }

  /** El jinete cae al suelo y el animal queda suelto. */
  private unseat(i: number) {
    const b = this.mount[i]!
    this.mount[i] = null
    b.aim = b.heading
    b.rider = -1; b.vx = this.vx[i]; b.vz = this.vz[i]
    b.panic = b.kind.id === 'elephant' ? 12 : 7
    this.seat[i] = this.bulk[i] = 0
    this.air[i] = 1; this.vy[i] = 2.5
    this.vx[i] = this.vx[i] * 0.4 + Math.cos(b.heading) * 1.5 * b.side
    this.vz[i] = this.vz[i] * 0.4 - Math.sin(b.heading) * 1.5 * b.side
    this.spin[i] = (this.rnd() * 4 + 2) * b.side
  }

  // ---------------------------------------------------------------- monturas

  /** El fragor que hay alrededor de un punto: cuantos luchan cerca, y el doble quienes se están dando de golpes. */
  private din(x: number, z: number): number {
    let k = 0
    for (let i = 0; i < this.n; i++) if (this.state[i] === St.Fight && Math.abs(this.x[i] - x) < BOLT.ear && Math.hypot(this.x[i] - x, this.z[i] - z) < BOLT.ear) k += this.mate[i] >= 0 || this.lunge[i] > 0 ? 2 : 1
    return k
  }

  /** Se desboca: corre, sin calmarse ya, hacia el borde del tablero que le queda más o menos delante. */
  private stampede(b: Beast) {
    b.bolt = true
    this.outward(b, b.heading + this.rnd() - 0.5)
  }

  /** Por dónde saldrá: el punto del borde que hay en ese rumbo. */
  private outward(b: Beast, a: number) {
    const ux = Math.sin(a), uz = Math.cos(a), far = Math.min((HALF_X - b.x * Math.sign(ux)) / Math.max(1e-6, Math.abs(ux)), (HALF_Z - b.z * Math.sign(uz)) / Math.max(1e-6, Math.abs(uz)))
    b.gx = b.x + ux * far; b.gz = b.z + uz * far
    b.check = 3; b.left = far
  }

  /** Quien ve venir encima a un caballo desbocado le lanza un golpe para defenderse. En cuanto pasa de largo, lo deja ir. */
  private fend(b: Beast) {
    const fx = Math.sin(b.heading), fz = Math.cos(b.heading)
    this.near(b.x, b.z, i => {
      if (b.dead || this.state[i] !== St.Fight || this.timer[i] > 0 || this.air[i] || this.mate[i] >= 0) return
      // Un tirador saca el cuchillo aunque esté recargando.
      const w = this.blade(i), armed = w === WEAPONS[this.weapon[i]]
      if (armed ? this.cool[i] > 0 : this.lunge[i] > 0 || this.rnd() > 0.15) return
      const dx = this.x[i] - b.x, dz = this.z[i] - b.z, d = Math.hypot(dx, dz) || 0.01
      if (d > w.range + b.kind.radius + this.bulk[i] || dx * fx + dz * fz < 0.3 * d) return
      this.turn(i, Math.atan2(-dx, -dz))
      this.lunge[i] = 1
      if (armed) this.cool[i] = w.cooldown
      if (this.rnd() < w.hit) this.hurtBeast(b, w.damage * w.antiMount * (0.5 + this.rnd()))
    })
  }

  private beast(b: Beast, k: number) {
    if (b.gone) return
    b.px = b.x; b.py = b.y; b.pz = b.z; b.proll = b.roll
    const T = this.terrain
    if (b.rider >= 0) {
      const i = b.rider
      if (this.state[i] === St.Gone) return // se fue con su jinete
      b.x = this.x[i]; b.z = this.z[i]; b.vx = this.vx[i]; b.vz = this.vz[i]; b.heading = this.heading[i]
      b.y = this.y[i] - this.seat[i]
    } else if (b.dead) {
      b.roll += ((Math.PI / 2) * b.side - b.roll) * 0.13
      b.vy -= G * DT
      b.x += b.vx * DT; b.y += b.vy * DT; b.z += b.vz * DT
      this.fence(b)
      const floor = T.height(b.x, b.z)
      if (b.y <= floor) { b.y = floor; b.vy = 0; b.vx *= 0.85; b.vz *= 0.85 }
      return
    } else {
      // Suelto: corre sin rumbo hasta calmarse. El elefante, además, arrolla a quien pille.
      const run = b.bolt ? b.kind.charge : b.panic > 0 ? b.kind.charge * 0.85 : 0
      b.panic -= DT
      // Huyendo entre el fragor puede perder la cabeza, y más cuanto mayor sea.
      if (run && !b.bolt && b.kind.id === 'horse' && (this.tick + k) % 10 === 0 && this.rnd() < Math.min(BOLT.most, this.din(b.x, b.z) * BOLT.each) * 10 * DT) this.stampede(b)
      if (b.bolt) {
        if ((b.check -= DT) <= 0) {
          const left = Math.hypot(b.gx - b.x, b.gz - b.z)
          if (left > b.left - 6) this.outward(b, this.rnd() * Math.PI * 2) // algo le corta el paso: prueba por otro lado
          else { b.left = left; b.check = 3 }
        }
        b.aim = this.gap(b, Math.atan2(b.gx - b.x, b.gz - b.z))
        const d = Math.atan2(Math.sin(b.aim - b.heading), Math.cos(b.aim - b.heading)), max = b.kind.turn * DT
        b.heading += Math.max(-max, Math.min(max, d * 0.15))
        if (this.tick % 3 === 0) this.fend(b)
        if (Math.min(HALF_X - Math.abs(b.x), HALF_Z - Math.abs(b.z)) < b.kind.radius + 0.1) { b.gone = true; b.vx = b.vz = 0; return }
      } else if (run) {
        if (this.rnd() < DT / 2) b.aim += this.rnd() * 1.2 - 0.6 // cambia de idea cada par de segundos
        if (this.room(b, b.aim, this.terrain.around(b.x, b.z)) < 4) {
          // Va hacia donde haya más espacio, sin girarse más de lo necesario.
          let best = -Infinity
          for (let k = -8; k < 8; k++) {
            const a = b.heading + (k * Math.PI) / 8, score = this.room(b, a, this.terrain.props) - Math.abs(k)
            if (score > best) { best = score; b.aim = a }
          }
        }
        const d = Math.atan2(Math.sin(b.aim - b.heading), Math.cos(b.aim - b.heading)), max = b.kind.turn * DT
        b.heading += Math.max(-max, Math.min(max, d * 0.15))
      }
      b.vx += (Math.sin(b.heading) * run - b.vx) * b.kind.agility
      b.vz += (Math.cos(b.heading) * run - b.vz) * b.kind.agility
      b.x += b.vx * DT; b.z += b.vz * DT
      const out = T.pushOut(b.x, b.z, Math.min(1.2, b.kind.radius), b.kind.id !== 'elephant', b.kind.id === 'elephant' ? BERTH : 0)
      if (out) { b.x = out.x; b.z = out.z }
      this.fence(b)
      b.y = T.height(b.x, b.z)
    }
    const v = Math.hypot(b.vx, b.vz)
    b.gait += v * DT
    if (b.kind.id === 'elephant') this.fellTrees(b)
    b.cool -= DT
    if (!b.dead && v >= b.kind.trampleSpeed && b.cool <= 0 && (b.rider >= 0 || b.bolt || b.kind.id === 'elephant')) this.trample(b, v)
  }

  /** El rumbo despejado de obstáculos más próximo a `a`: el borde del tablero no lo detiene. */
  private gap(b: Beast, a: number): number {
    const close = this.terrain.around(b.x, b.z), r = Math.min(1.2, b.kind.radius) + 0.2
    const free = (h: number) => close.every(p => p.down || !cross(p, b.x, b.z, Math.sin(h), Math.cos(h), r) || tIn > 9)
    for (let k = 0; k <= 8; k++) for (const s of b.side > 0 ? [1, -1] : [-1, 1]) if (free(a + (s * k * Math.PI) / 8)) return a + (s * k * Math.PI) / 8
    return a
  }

  /** Metros libres que tiene un animal suelto en ese rumbo, hasta 14. */
  private room(b: Beast, a: number, props: readonly Prop[]): number {
    const ux = Math.sin(a), uz = Math.cos(a), r = b.kind.radius
    let free = Math.min(14, (HALF_X - r - b.x * Math.sign(ux)) / Math.max(1e-6, Math.abs(ux)), (HALF_Z - r - b.z * Math.sign(uz)) / Math.max(1e-6, Math.abs(uz)))
    for (const p of props) {
      if (p.down || (p.kind === 'tree' && b.kind.id === 'elephant')) continue
      if (cross(p, b.x, b.z, ux, uz, Math.min(1.2, r) + (p.kind === 'rock' && b.kind.id === 'elephant' ? BERTH : 0)) && tIn < free) free = tIn
    }
    return free
  }

  private fence(b: Beast): boolean {
    const lx = HALF_X - b.kind.radius, lz = HALF_Z - b.kind.radius
    const x = Math.max(-lx, Math.min(lx, b.x)), z = Math.max(-lz, Math.min(lz, b.z)), hit = x !== b.x || z !== b.z
    b.x = x; b.z = z
    return hit
  }

  private fellTrees(b: Beast) {
    for (const p of this.terrain.around(b.x, b.z)) {
      if (p.kind !== 'tree' || !inside(p, b.x, b.z, 1.3)) continue
      if (this.terrain.damage(p, Infinity, b.heading)) this.wrecks.push({ prop: p, what: 'down', h: p.h })
    }
  }

  private trample(b: Beast, v: number) {
    const big = b.kind.id === 'elephant', fx = Math.sin(b.heading), fz = Math.cos(b.heading), hits: number[] = []
    this.near(b.x, b.z, j => {
      if (j === b.rider || this.state[j] >= St.Dead || this.air[j]) return
      // Con jinete solo arrolla enemigos; desbocado ya no es de ningún bando y arrolla a cualquiera.
      if (this.team[j] === b.team && !b.bolt && (b.rider >= 0 || !this.cfg.friendlyFire)) return
      if (!big && (this.mount[j] || this.state[j] === St.Dying || (this.state[j] !== St.Flee && this.timer[j] > 0))) return
      const dx = this.x[j] - b.x, dz = this.z[j] - b.z, d = Math.hypot(dx, dz)
      if (d < b.kind.radius + 0.6 + this.bulk[j] && dx * fx + dz * fz > d * 0.2) hits.push(j)
    })
    for (const j of hits.slice(0, big ? 4 : b.bolt ? 3 : 1)) {
      const facing = -Math.sin(this.heading[j]) * fx - Math.cos(this.heading[j]) * fz, square = this.tactics.post[j] === Tactic.Square
      if (!big && WEAPONS[this.weapon[j]].antiMount > 1 && this.state[j] === St.Fight && facing > (square ? 0 : 0.3)) {
        // Se ensarta en una pica bien plantada.
        this.lunge[j] = 1
        this.slow(b, 0.25)
        b.cool = 0.5
        this.hurtBeast(b, v * PIKE)
        return
      }
      // Bien plantado tras el escudo, un infante puede aguantar el encontronazo.
      if (!big && this.blocks(j, this.tactics.post[j] === Tactic.Wall ? WALL.horse / WALL.block : 0.35, fx, fz)) { this.slow(b, this.tactics.post[j] === Tactic.Wall ? 0.4 : 0.7); this.lunge[j] = 1; if (b.bolt) continue; b.cool = 0.5; return }
      const side = this.state[j] === St.Fight && !this.mount[j] ? this.angle(j, fx, fz) : 0
      this.scare(j, ANGLE.fear[side])
      this.hurt(j, b.kind.trample * ANGLE.harm[side] * (big ? 1 : v / b.kind.charge), big ? 0.15 : 0.06, fx, fz, undefined, 0.5)
      if (big) {
        if (this.mount[j] || this.rnd() < 0.4) continue
        this.air[j] = 1; this.vy[j] = 2.5 + this.rnd() * 3
        this.vx[j] = fx * 3 + (this.rnd() - 0.5) * 5; this.vz[j] = fz * 3 + (this.rnd() - 0.5) * 5
        this.spin[j] = (this.rnd() - 0.5) * 10
      } else {
        if (this.state[j] === St.Fight) this.timer[j] = 1.4 + this.rnd() * 1.2 // derribado
        if (v > b.kind.charge * CRASH.speed && !this.mount[j]) this.crash(j, fx, fz, v, b.rider >= 0)
        this.slow(b, b.bolt ? 0.97 : 0.9)
      }
    }
    if (hits.length) b.cool = big ? 0.3 : 0.1
  }

  private slow(b: Beast, k: number) {
    if (b.rider < 0) { b.vx *= k; b.vz *= k } else { this.vx[b.rider] *= k; this.vz[b.rider] *= k }
  }

  /** Lo embiste un caballo al galope: sale despedido. A la carga (`hard`), algunos mueren en el acto y otros quedan moribundos o malheridos. */
  private crash(i: number, fx: number, fz: number, v: number, hard: boolean) {
    if (hard && this.state[i] < St.Wounded) {
      // La armadura amortigua.
      const fate = this.rnd() / (1 - ARMOR[this.armor[i]].stop), { dead, dying, maimed } = CRASH
      if (fate < dead + dying) this.drop(i, fate < dead ? St.Dead : St.Dying)
      else if (fate < dead + dying + maimed) { this.hp[i] = Math.min(this.hp[i], 12 + this.rnd() * 25); this.state[i] = St.Wounded }
      if (this.state[i] >= St.Wounded) this.grief[this.team[i]][this.zone(i)]++
    }
    const push = v * (0.35 + this.rnd() * 0.3), aside = (this.rnd() - 0.5) * 4
    this.air[i] = 1; this.vy[i] = 2 + this.rnd() * 2.4
    this.vx[i] = fx * push + fz * aside; this.vz[i] = fz * push - fx * aside
    this.spin[i] = (this.rnd() < 0.5 ? -1 : 1) * (3 + this.rnd() * 5)
  }

  private drop(i: number, s: St) {
    this.state[i] = s
    this.vx[i] = this.vz[i] = 0
    this.timer[i] = 5 + this.rnd() * 13
  }

  private explode(x: number, y: number, z: number, w: Weapon, team: number) {
    this.blasts.push({ x, y, z, r: w.radius })
    for (let i = 0; i < this.n; i++) {
      if (this.state[i] === St.Gone) continue
      const dx = this.x[i] - x, dz = this.z[i] - z, reach = w.radius * SHOCK
      if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue
      if (this.team[i] !== team && dx * dx + dz * dz < reach * reach) this.daunt(i, w.daunt)
      const d = Math.hypot(dx, this.y[i] - this.seat[i] - y, dz)
      if (d > w.radius) continue
      const dead = this.state[i] === St.Dead
      if (!dead && this.team[i] === team && !this.cfg.friendlyFire) continue
      const f = 1 - d / w.radius, h = Math.hypot(dx, dz) || 1
      // Los muros y las rocas grandes protegen de la onda expansiva.
      if (this.shielded(x, y + 0.6, z, dx / h, dz / h, h)) continue
      const b = this.mount[i]
      if (b) {
        this.hurtBeast(b, w.damage * f)
        this.hurt(i, w.damage * f * 0.5, 0, dx / h, dz / h, 'rider', w.pierce)
        if (this.mount[i]) continue // el animal aguanta la sacudida
      } else this.hurt(i, w.damage * f, 0, dx / h, dz / h, undefined, w.pierce)
      if (!w.power) continue // la vasija de fuego se rompe, no revienta
      const p = w.power * (0.25 + 0.75 * f) * (0.7 + this.rnd() * 0.5) * (dead ? 0.6 : 1)
      this.vx[i] = (dx / h) * p * 0.65; this.vz[i] = (dz / h) * p * 0.65; this.vy[i] = p * 0.75
      this.spin[i] = (this.rnd() < 0.5 ? -1 : 1) * (3 + this.rnd() * p * 0.7)
      this.air[i] = 1
    }
    for (const b of this.beasts) {
      if (b.rider >= 0 || b.gone) continue
      const dx = b.x - x, dz = b.z - z, d = Math.hypot(dx, dz)
      if (!b.dead && !b.bolt && b.panic > 0 && b.kind.id === 'horse' && d < w.radius * BOLT.bang && this.rnd() < 0.5) this.stampede(b)
      if (d > w.radius || (!b.dead && b.team === team && !this.cfg.friendlyFire)) continue
      const f = 1 - d / w.radius
      this.hurtBeast(b, w.damage * f)
      if (!b.dead) continue
      const p = (w.power * (0.3 + 0.7 * f) * 2.2) / Math.sqrt(b.kind.mass)
      b.vx = (dx / (d || 1)) * p * 0.6; b.vz = (dz / (d || 1)) * p * 0.6; b.vy = p * 0.8
    }
    this.wreck(x, y, z, w, team)
    if (w.fire) this.kindle(x, y, z, w, team as 0 | 1)
  }

  // ---------------------------------------------------------------- fuego

  /** Se rompe una vasija ardiendo: arde el suelo, y puede prender lo que haya al lado. */
  private kindle(x: number, y: number, z: number, w: Weapon, team: 0 | 1) {
    if (Math.abs(x) < HALF_X && Math.abs(z) < HALF_Z && y < this.terrain.height(x, z) + 1.5)
      this.blazes.push({ x, y: this.terrain.height(x, z), z, r: w.radius * 0.8, prop: null, left: w.fire * (1 - 0.5 * this.sky.rain), life: w.fire * (1 - 0.5 * this.sky.rain), hp: 0, team })
    for (const p of this.terrain.props)
      if (inside(p, x, z, w.radius * 0.6) && y < p.y + p.h + 1 && this.rnd() < (p.kind === 'tree' ? 0.95 : 0.8) * (1 - 0.6 * this.sky.rain)) this.ignite(p, team)
  }

  /** Prende un árbol o un edificio. */
  ignite(p: Prop, team: 0 | 1) {
    if (p.kind === 'rock' || p.burning || p.down || p.charred) return
    p.burning = true
    const life = BURN[p.kind] * (0.8 + this.rnd() * 0.4)
    this.blazes.push({ x: p.x, y: p.y, z: p.z, r: p.kind === 'tree' ? 1.2 : 0, prop: p, left: life, life, hp: p.hp, team })
  }

  private burn() {
    for (let k = this.blazes.length - 1; k >= 0; k--) {
      const b = this.blazes[k], p = b.prop
      b.left -= DT
      if (b.left <= 0 && p && !p.down) { this.batter(p, Infinity, this.rnd() * Math.PI * 2, b.team); b.left = b.life = EMBERS }
      if (b.left <= 0) {
        if (p) p.burning = false
        this.blazes.splice(k, 1)
        continue
      }
      // Escalonado: cada fuego se atiende cinco veces por segundo.
      const every = 6
      if ((this.tick + k) % every) continue
      if (p && !p.down) {
        if (!p.charred && b.left < b.life * 0.65) { p.charred = true; this.wrecks.push({ prop: p, what: 'charred', h: p.h }) }
        // El fuego consume la casa poco a poco; el árbol aguanta en pie hasta el final.
        if (p.kind === 'house') this.batter(p, (b.hp / b.life) * DT * every * 0.95, 0, b.team)
        for (const q of this.terrain.props) {
          if (q.burning || q.kind === 'rock' || q.down) continue
          const d = Math.hypot(Math.max(0, Math.abs(q.x - p.x) - q.hw - p.hw), Math.max(0, Math.abs(q.z - p.z) - q.hd - p.hd))
          // El viento lleva las llamas más lejos hacia donde sopla, y menos en contra; la lluvia las apaga.
          const l = Math.hypot(q.x - p.x, q.z - p.z) || 1, along = ((q.x - p.x) * this.gustX + (q.z - p.z) * this.gustZ) / l
          if (d < LEAP * (1 + 0.9 * along) && this.rnd() < SPREAD * DT * every * (1 + 1.5 * this.sky.gale) * (1 - 0.8 * this.sky.rain)) this.ignite(q, b.team)
        }
      }
      this.scorch(b, DT * every)
    }
  }

  /** Quema a quien está entre las llamas y hace que los demás se aparten. */
  private scorch(b: Blaze, dt: number) {
    const hw = b.prop && !b.r ? b.prop.hw + 0.7 : b.r, hd = b.prop && !b.r ? b.prop.hd + 0.7 : b.r, wary = 1.6
    for (let i = 0; i < this.n; i++) {
      const dx = this.x[i] - b.x, dz = this.z[i] - b.z
      if (Math.abs(dx) > hw + wary || Math.abs(dz) > hd + wary || this.state[i] >= St.Dead || this.air[i]) continue
      if (b.prop && this.cover[i] === b.prop) this.leaveCover(i, 5)
      if (this.team[i] === b.team && !this.cfg.friendlyFire) continue
      const d = Math.hypot(dx, dz) || 1
      this.hot[i] = this.time + dt * 1.5; this.hotX[i] = dx / d; this.hotZ[i] = dz / d
      const off = b.prop && !b.r ? Math.max(Math.abs(dx) - hw, Math.abs(dz) - hd) : d - b.r
      this.heat[i] = Math.max(0, Math.min(1, 0.8 - off / wary))
      if (off < 0) this.hurt(i, SCORCH * dt, 0, 0, 0)
    }
  }

  /** Daño de una explosión a edificios y árboles, y lo que se les viene encima a los de alrededor. */
  private wreck(x: number, y: number, z: number, w: Weapon, team: number) {
    for (const p of this.terrain.props) {
      if (p.down || p.kind === 'rock') continue
      const dx = p.x - x, dz = p.z - z
      const d = Math.hypot(Math.max(0, Math.abs(dx) - p.hw), Math.max(0, Math.abs(dz) - p.hd), Math.max(0, y - p.y - p.h))
      if (d >= w.radius) continue
      this.batter(p, w.siege * (1 - d / w.radius), Math.atan2(dx, dz), team)
    }
  }

  /** Daña un edificio o un árbol; si se viene abajo, alcanza a los de alrededor. */
  private batter(p: Prop, amount: number, dir: number, team: number) {
    const h = p.h, what = this.terrain.damage(p, amount, dir)
    if (!what) return
    this.wrecks.push({ prop: p, what, h })
    if (p.kind !== 'house') return
    for (let i = 0; i < this.n; i++) {
      if (this.state[i] === St.Gone || !inside(p, this.x[i], this.z[i], 1.8)) continue
      // Los cuerpos del tejado se quedan sin apoyo.
      if (this.y[i] > p.y + 1 && !this.air[i] && !this.mount[i]) { this.air[i] = 1; this.vy[i] = 0; this.spin[i] = this.rnd() * 4 - 2 }
      if (this.team[i] === team && !this.cfg.friendlyFire) continue
      const ox = this.x[i] - p.x, oz = this.z[i] - p.z, l = Math.hypot(ox, oz) || 1
      this.hurt(i, what === 'down' ? 85 : 35, 0.1, ox / l, oz / l)
    }
  }

  private shielded(x: number, y: number, z: number, ux: number, uz: number, d: number): boolean {
    for (const p of this.terrain.around(x, z)) if (p.kind !== 'tree' && y < p.y + p.h && cross(p, x, z, ux, uz, 0) && tIn < d) return true
    return false
  }

  private fly(i: number) {
    this.vy[i] -= G * DT
    this.x[i] += this.vx[i] * DT; this.y[i] += this.vy[i] * DT; this.z[i] += this.vz[i] * DT
    this.clamp(i)
    this.tilt[i] += this.spin[i] * DT
    let floor = this.terrain.height(this.x[i], this.z[i])
    for (const p of this.terrain.around(this.x[i], this.z[i])) {
      if (p.kind === 'tree' || !inside(p, this.x[i], this.z[i], 0)) continue
      const top = p.y + topAt(p, this.x[i], this.z[i])
      if (this.y[i] < top - 0.7) { // choca contra la pared
        const out = this.terrain.pushOut(this.x[i], this.z[i], 0.4)!
        this.x[i] = out.x; this.z[i] = out.z
        this.vx[i] *= -0.3; this.vz[i] *= -0.3
      } else if (this.y[i] <= top && this.vy[i] <= 0) {
        if (this.state[i] >= St.Dying) floor = top
        else { // los vivos no se quedan en el tejado: ruedan y caen
          const dx = this.x[i] - p.x, dz = this.z[i] - p.z, d = Math.hypot(dx, dz) || 1
          this.y[i] = top; this.vy[i] = 2; this.vx[i] = (dx / d) * 3.5; this.vz[i] = (dz / d) * 3.5
          return
        }
      }
    }
    if (this.y[i] > floor || this.vy[i] > 0) return
    this.y[i] = floor
    const impact = -this.vy[i]
    this.tilt[i] = Math.atan2(Math.sin(this.tilt[i]), Math.cos(this.tilt[i]))
    this.fall[i] = this.tilt[i] < 0 ? -1 : 1
    this.air[i] = 0; this.vy[i] = 0
    this.vx[i] = this.vz[i] = 0
    if (this.state[i] < St.Dying) {
      if (impact > 6) this.hurt(i, (impact - 6) * 7, 0, 0, 0)
      if (this.state[i] < St.Dying) this.timer[i] = this.state[i] === St.Flee ? 0 : 0.8 + this.rnd()
    }
  }

  /** El borde del tablero es un muro invisible, también para quien sale volando. Escapar no es cruzarlo: quien huye desaparece al llegar. */
  private clamp(i: number) {
    const e = EDGE + this.bulk[i], lx = HALF_X - e, lz = HALF_Z - e
    if (Math.abs(this.x[i]) > lx) { this.x[i] = Math.sign(this.x[i]) * lx; this.vx[i] *= -0.3 }
    if (Math.abs(this.z[i]) > lz) { this.z[i] = Math.sign(this.z[i]) * lz; this.vz[i] *= -0.3 }
  }

  /** Lo que cuesta apartarlo: un animal, mucho; quien se está batiendo, los demás le hacen sitio. */
  private heft(i: number) { return this.mount[i]?.kind.mass ?? (this.mate[i] >= 0 ? 4 : 1) }

  private separate() {
    for (let i = 0; i < this.n; i++) {
      if (this.state[i] >= St.Dying || this.air[i]) continue
      const xi = this.x[i], zi = this.z[i]
      let mx = 0, mz = 0, queue = 0, veer = 0, block = 6.2
      const mated = this.mate[i] >= 0, roams = this.open[i] && !mated && !this.tight[i]
      const ahead = Math.sin(this.heading[i]), aside = Math.cos(this.heading[i])
      const own = 0.8 + this.bulk[i], mass = this.heft(i)
      this.near(xi, zi, j => {
        if (j === i || this.state[j] >= St.Dying || this.air[j]) return
        const dx = xi - this.x[j], dz = zi - this.z[j], d2 = dx * dx + dz * dz
        // Quien se bate necesita sitio para mover el arma, y no se le echa encima de su rival.
        const room = this.mate[i] === j ? this.spacing(i, j) : own + this.bulk[j] + (this.tight[i] || this.tight[j] ? (this.open[i] + this.open[j]) * ELBOW
          : mated && this.mate[j] >= 0 ? ARENA : mated || this.mate[j] >= 0 ? 0.25 : (this.open[i] + this.open[j]) * ELBOW)
        if (this.open[i] && this.team[i] === this.team[j] && d2 < 4 && -dx * ahead - dz * aside > 0.7 * Math.sqrt(d2)) queue = 1
        if (roams && this.mate[j] >= 0 && !this.tight[j] && d2 < block && -dx * ahead - dz * aside > 0.6 * Math.sqrt(d2)) {
          block = d2
          veer = dx * aside - dz * ahead > 0 ? 1 : -1 // por el lado que ya le queda más abierto
        }
        if (d2 > room * room) return
        const d = Math.sqrt(d2)
        if (d < 0.001) { mx += this.rnd() - 0.5; mz += this.rnd() - 0.5; return }
        const other = this.heft(j), push = ((room - d) / d) * (other / (mass + other))
        mx += dx * push; mz += dz * push
      })
      this.queue[i] = queue; this.veer[i] = veer
      const m = Math.hypot(mx, mz), k = m > 0.2 ? 0.2 / m : 1
      this.x[i] += mx * k; this.z[i] += mz * k
      const out = this.terrain.pushOut(this.x[i], this.z[i], this.girth(i), this.mount[i]?.kind.id !== 'elephant', this.mount[i]?.kind.id === 'elephant' ? BERTH : 0)
      if (out) { this.x[i] = out.x; this.z[i] = out.z }
      this.clamp(i)
      this.y[i] = this.terrain.height(this.x[i], this.z[i]) + this.seat[i]
    }
  }

  private pose(i: number) {
    if (this.air[i]) return
    const s = this.state[i], down = s >= St.Dying || (s !== St.Flee && this.timer[i] > 0 && s !== St.Wounded)
    const goal = down ? (Math.PI / 2) * this.fall[i] : s === St.Wounded ? 0.5 : s === St.Flee && !this.cornered[i] ? 0.18 : 0
    this.tilt[i] += (goal - this.tilt[i]) * (down ? 0.22 : 0.14)
  }

  // ---------------------------------------------------------------- proyectiles

  private moveShots() {
    const SUB = 3, h = DT / SUB
    for (let k = this.shots - 1; k >= 0; k--) {
      const w = WEAPONS[this.sweapon[k]]
      let gone = false
      for (let s = 0; s < SUB && !gone; s++) {
        this.svy[k] -= G * h
        if (this.sky.gale && w.sail) { this.svx[k] += DRIFT * w.sail * this.gustX * h; this.svz[k] += DRIFT * w.sail * this.gustZ * h }
        this.sx[k] += this.svx[k] * h; this.sy[k] += this.svy[k] * h; this.sz[k] += this.svz[k] * h
        this.sage[k] += h
        const x = this.sx[k], y = this.sy[k], z = this.sz[k]
        if (w.kind === 'ball') { gone = this.roll(k, w, h); continue }
        const inBoard = Math.abs(x) < HALF_X && Math.abs(z) < HALF_Z
        const soil = inBoard ? this.terrain.height(x, z) : 0
        let hit = -1
        if (inBoard && y < soil + 6) {
          let best = 0.5
          this.near(x, z, j => {
            if (this.team[j] === this.steam[k] && (!this.cfg.friendlyFire || this.sage[k] < 0.35)) return
            const top = this.state[j] === St.Dying ? 0.4 : 1.85 - CROUCH.low * this.crouch(j)
            if (y < this.y[j] - this.seat[j] || y > this.y[j] + top) return
            const d = Math.hypot(this.x[j] - x, this.z[j] - z) - this.bulk[j] * (y < this.y[j] ? 1 : RIDER)
            if (d < best) { best = d; hit = j }
          })
        }
        const ground = inBoard && y <= soil
        const wall = inBoard && !!this.barrier(k, w)
        if (hit >= 0 || ground || wall) {
          gone = true
          if (w.kind === 'blast') {
            // Estalla justo delante de la pared, no dentro de ella.
            const b = wall ? h * 1.5 : 0
            this.explode(x - this.svx[k] * b, Math.max(soil, y), z - this.svz[k] * b, w, this.steam[k])
          }
          else if (hit >= 0) {
            const v = Math.hypot(this.svx[k], this.svz[k]) || 1
            // Una flecha de lejos llega sin fuerza.
            const bite = w.id === 'arco' ? (1 - 0.5 * Math.min(1, (v * this.sage[k]) / w.range)) * (1 - w.damp * this.sky.rain) : 1
            if (y < this.y[hit] || !this.blocks(hit, w.block, this.svx[k] / v, this.svz[k] / v)) this.hurt(hit, w.damage * bite, w.lethal * bite, this.svx[k] / v, this.svz[k] / v, y < this.y[hit] ? 'beast' : 'rider', w.pierce)
          } else this.stuck.push({ x, y: ground ? soil : y, z, vx: this.svx[k], vy: this.svy[k], vz: this.svz[k], weapon: this.sweapon[k] })
        } else if (y < -60) gone = true
      }
      if (gone) this.removeShot(k)
    }
  }

  /** Obstáculo con el que choca un proyectil. La artillería se planta donde los árboles de al lado no le estorben. */
  private barrier(k: number, w: Weapon) {
    const p = this.terrain.solidAt(this.sx[k], this.sy[k], this.sz[k])
    return p?.kind === 'tree' && w.engine && this.sage[k] < 0.5 && this.svy[k] > 0 ? undefined : p
  }

  /** Bala o roca maciza: arrolla a quien pilla, tumba árboles, golpea muros y rebota hasta pararse. */
  private roll(k: number, w: Weapon, h: number): boolean {
    const T = this.terrain, x = this.sx[k], y = this.sy[k], z = this.sz[k], r = w.shot[0] / 2
    if (Math.abs(x) >= HALF_X || Math.abs(z) >= HALF_Z) return y < -60
    let v = Math.hypot(this.svx[k], this.svy[k], this.svz[k])
    const wall = this.barrier(k, w)
    if (wall) {
      const flat = Math.hypot(this.svx[k], this.svz[k]) || 1, ux = this.svx[k] / flat, uz = this.svz[k] / flat
      if (v > 8 && wall.kind !== 'rock') this.batter(wall, w.siege * Math.min(1, v / 18), Math.atan2(ux, uz), this.steam[k])
      // Un árbol tronchado o un muro ya caído no la detienen del todo.
      const keep = wall.down ? 0.6 : -0.15
      if (!wall.down) { this.sx[k] -= this.svx[k] * h * 1.5; this.sz[k] -= this.svz[k] * h * 1.5 }
      this.svx[k] *= keep; this.svz[k] *= keep
      v = Math.hypot(this.svx[k], this.svy[k], this.svz[k])
    }
    if (v > 5) {
      const ux = this.svx[k] / v, uz = this.svz[k] / v, force = Math.min(1, v / 20)
      this.near(x, z, j => {
        // Lo que tarda en pasar de largo reparte el susto entre varios pasos.
        if (this.team[j] !== this.steam[k] && y < this.y[j] + 3 && Math.hypot(this.x[j] - x, this.z[j] - z) < NEARMISS + w.solid) this.daunt(j, w.daunt * v * h / NEARMISS)
        if (j === this.slast[k] || this.state[j] >= St.Dying || this.air[j]) return
        if (this.team[j] === this.steam[k] && (!this.cfg.friendlyFire || this.sage[k] < 0.35)) return
        if (y - r > this.y[j] + 1.85 || y + r < this.y[j] - this.seat[j] || Math.hypot(this.x[j] - x, this.z[j] - z) > w.solid + this.bulk[j]) return
        this.slast[k] = j
        this.hurt(j, w.damage * force, w.lethal * force, ux, uz, y < this.y[j] ? 'beast' : 'rider', w.pierce)
        const heavy = this.mount[j] ? 0.6 : 0.88
        this.svx[k] *= heavy; this.svz[k] *= heavy
        if (this.mount[j]) return
        this.air[j] = 1; this.vy[j] = 1.5 + this.rnd() * 2
        this.vx[j] = ux * v * 0.16 + (this.rnd() - 0.5) * 2; this.vz[j] = uz * v * 0.16 + (this.rnd() - 0.5) * 2
        this.spin[j] = (this.rnd() - 0.5) * 8
      })
    }
    const soil = T.height(x, z) + r
    if (y > soil) return false
    this.sy[k] = soil
    // Rebota según la cuesta y pierde impulso; rueda hasta pararse.
    const gx = (T.height(x + 0.5, z) - T.height(x - 0.5, z)), gz = (T.height(x, z + 0.5) - T.height(x, z - 0.5)), l = Math.hypot(gx, 1, gz)
    const into = (this.svx[k] * -gx + this.svy[k] - this.svz[k] * gz) / l
    if (into < 0) {
      const hard = into < -1.5, back = -into * (hard ? 1.35 : 1), rub = hard ? w.bounce : Math.max(0, 1 - (4 * h) / Math.max(0.1, v))
      this.svx[k] = (this.svx[k] - (gx / l) * back) * rub; this.svz[k] = (this.svz[k] - (gz / l) * back) * rub
      this.svy[k] += back / l
    }
    if (Math.hypot(this.svx[k], this.svy[k], this.svz[k]) > 1.5 && this.sage[k] < 20) return false
    this.stuck.push({ x, y: soil, z, vx: this.svx[k], vy: 0, vz: this.svz[k], weapon: this.sweapon[k] })
    return true
  }

  private removeShot(k: number) {
    const l = --this.shots
    for (const a of [this.sx, this.sy, this.sz, this.svx, this.svy, this.svz, this.sage, this.steam, this.sweapon, this.slast]) a[k] = a[l]
  }
}
