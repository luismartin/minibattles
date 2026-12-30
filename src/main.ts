import { canTight, isEngine, isTight, randomLayout, type Rect, type Squad } from './sim/formation'
import { setBoard } from './sim/board'
import { DT, Sim } from './sim/sim'
import { Terrain, type Point, type TerrainConfig } from './sim/terrain'
import { mountInfo, MOUNTS, type MountId } from './sim/mounts'
import { KNIFE, WEAPONS } from './sim/weapons'
import { Controls } from './view/controls'
import { View } from './view/scene'

const MAX_TEAM = 2000
const NAMES = ['Bando A', 'Bando B']
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T

type Row = [team: 0 | 1, weapon: string, count: number, x0: number, z0: number, x1: number, z1: number, mount?: MountId, shield?: boolean, tight?: boolean]
const PRESETS: { name: string; rows: Row[] }[] = [
  { name: 'Choque de espadas', rows: [[0, 'espada', 300, -36, -30, -20, 30], [0, 'arco', 100, -50, -30, -42, 30], [1, 'espada', 300, 20, -30, 36, 30], [1, 'arco', 100, 42, -30, 50, 30]] },
  { name: 'Muro de escudos', rows: [[0, 'espada', 250, -34, -30, -20, 30, 'foot', true, true], [0, 'arco', 80, -48, -28, -42, 28], [1, 'espada', 350, 20, -32, 36, 32], [1, 'arco', 120, 42, -30, 50, 30]] },
  { name: 'Mil contra mil', rows: [[0, 'espada', 1000, -56, -42, -14, 42], [1, 'garrote', 1000, 14, -42, 56, 42]] },
  { name: 'Metralletas contra una turba', rows: [[0, 'metralleta', 50, -52, -30, -46, 30], [1, 'punos', 1000, 14, -42, 56, 42]] },
  { name: 'Asedio de artillería', rows: [[0, 'canon-bala', 14, -54, -34, -50, 34], [0, 'pica', 150, -40, -32, -34, 32], [1, 'espada', 500, 14, -38, 40, 38], [1, 'lanza', 120, 44, -32, 52, 32]] },
  { name: 'Guerra moderna', rows: [[0, 'canon', 4, -58, -24, -56, 24], [0, 'rifle', 150, -46, -38, -36, 38], [0, 'bazooka', 25, -54, -30, -51, 30], [1, 'metralleta', 120, 34, -38, 46, 38], [1, 'granada', 60, 24, -34, 30, 34]] },
  { name: 'Carga de caballería', rows: [[0, 'espada', 200, -52, -34, -30, 34, 'horse'], [1, 'pica', 120, 14, -14, 22, 14], [1, 'espada', 260, 26, -32, 40, 32], [1, 'arco', 80, 46, -28, 52, 28]] },
  { name: 'Elefantes de guerra', rows: [[0, 'arco', 16, -40, -34, -32, 34, 'elephant'], [0, 'espada', 200, -56, -32, -46, 32], [1, 'lanza', 150, 14, -32, 22, 32], [1, 'pica', 200, 26, -32, 36, 32], [1, 'espada', 60, 42, -34, 54, 34, 'horse']] },
  { name: 'Asedio con catapultas', rows: [[0, 'catapulta', 7, -54, -36, -50, -2], [0, 'catapulta-fuego', 7, -54, 2, -50, 36], [0, 'espada', 200, -42, -30, -34, 30, 'foot', true], [1, 'espada', 350, 14, -34, 32, 34], [1, 'arco', 80, 40, -30, 48, 30]] },
]

type Land = Omit<TerrainConfig, 'seed' | 'paths'>
/** Cantidades para el tablero normal; al ampliarlo crecen con la superficie. */
const LANDS: Record<string, Land> = {
  Llanura: { relief: 0, trees: 0, rocks: 0, houses: 0 },
  Colinas: { relief: 0.65, trees: 18, rocks: 8, houses: 0 },
  Bosque: { relief: 0.25, trees: 110, rocks: 6, houses: 0 },
  Pedregal: { relief: 0.45, trees: 4, rocks: 36, houses: 0 },
  Aldea: { relief: 0.15, trees: 16, rocks: 3, houses: 10 },
  Montaña: { relief: 1, trees: 30, rocks: 16, houses: 1 },
}
const LAND_KEYS = ['relief', 'trees', 'rocks', 'houses'] as const

const view = new View($('stage'))
const controls = new Controls(view)
const colors = ['#e5432d', '#2456e6']
let nextId = 1
let squads: Squad[] = []
let sim: Sim
let land: Land = { ...LANDS.Colinas }
let seed = 12
let scale = 1
let terrain: Terrain
let mode: 'setup' | 'battle' = 'setup'
let paused = false, speed = 1, pending = 0
let drawing: number | null = null
let paths: Point[][] = []
/** Segundos entre disparos de cada arma a distancia. */
const SHOOTERS = WEAPONS.filter(w => w.kind !== 'melee')
const pauses: Record<string, number> = Object.fromEntries(SHOOTERS.map(w => [w.id, w.cooldown]))

function loadPreset(i: number) {
  squads = PRESETS[i].rows.map(([team, weapon, count, x0, z0, x1, z1, mount, shield, tight]) => ({ id: nextId++, team, weapon, count, mount: mount ?? 'foot', shield, tight, rect: outward({ x0, z0, x1, z1 }, scale) }))
}
/** Aleja o acerca una formación al centro en proporción al tablero, sin cambiar su tamaño. */
function outward(r: Rect, k: number): Rect {
  const dx = ((r.x0 + r.x1) / 2) * (k - 1), dz = ((r.z0 + r.z1) / 2) * (k - 1)
  return { x0: r.x0 + dx, z0: r.z0 + dz, x1: r.x1 + dx, z1: r.z1 + dz }
}
function buildLand() {
  const area = scale * scale
  terrain = new Terrain({
    seed, relief: land.relief, paths,
    trees: Math.round(land.trees * area), rocks: Math.round(land.rocks * area), houses: Math.round(land.houses * area),
  })
  view.setTerrain(terrain)
}
/** Cuántos soldados caben en una tropa según su bando y su montura. */
const room = (q: Squad) => {
  const sum = (f: (o: Squad) => boolean) => squads.reduce((s, o) => s + (o !== q && o.team === q.team && f(o) ? o.count : 0), 0)
  return Math.max(1, Math.min(MAX_TEAM - sum(() => true), mountInfo(q.mount).max - sum(o => o.mount === q.mount)))
}
const total = (t: number) => squads.reduce((s, q) => s + (q.team === t ? q.count : 0), 0)

function deploy() {
  sim = new Sim({
    squads, terrain, friendlyFire: $<HTMLInputElement>('ff').checked,
    fleeRatio: +$<HTMLInputElement>('flee').value, pauses, seed: (Math.random() * 2 ** 31) | 0,
  })
  pending = 0
  view.reset()
  $<HTMLButtonElement>('start').disabled = !total(0) || !total(1)
  $<HTMLButtonElement>('random').disabled = !squads.length
}

// ---------------------------------------------------------------- editor

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: (Node | string)[]) => {
  const e = Object.assign(document.createElement(tag), props)
  e.append(...kids)
  return e
}

function refreshTotals() {
  for (const t of [0, 1]) {
    const s = document.querySelector(`.team[data-t="${t}"] header span`)
    if (s) s.textContent = `${total(t)} soldados`
  }
}

function drawPanel() {
  document.documentElement.style.setProperty('--a', colors[0])
  document.documentElement.style.setProperty('--b', colors[1])
  view.setColors(colors[0], colors[1])
  $('teams').replaceChildren(...([0, 1] as const).map(team => {
    const color = el('input', { type: 'color', value: colors[team], ariaLabel: `Color del ${NAMES[team]}` })
    color.oninput = () => {
      colors[team] = color.value
      document.documentElement.style.setProperty(team ? '--b' : '--a', color.value)
      view.setColors(colors[0], colors[1])
    }
    const add = el('button', { className: 'add', textContent: 'Añadir tropa' })
    add.disabled = total(team) >= MAX_TEAM
    add.onclick = () => {
      const q: Squad = {
        id: nextId++, team, weapon: 'espada', count: Math.min(100, MAX_TEAM - total(team)),
        rect: outward(team ? { x0: 24, z0: -10, x1: 34, z1: 10 } : { x0: -34, z0: -10, x1: -24, z1: 10 }, scale),
      }
      squads.push(q)
      startDrawing(q.id)
      deploy()
    }
    const box = el('section', { className: 'team' },
      el('header', {}, el('h2', { textContent: NAMES[team] }), el('span'), color),
      ...squads.filter(q => q.team === team).map(squadRow), add)
    box.dataset.t = String(team)
    box.style.setProperty('--c', team ? 'var(--b)' : 'var(--a)')
    return box
  }))
  refreshTotals()
}

function squadRow(q: Squad) {
  const weapon = el('select', { ariaLabel: 'Arma' }, ...WEAPONS.slice(0, KNIFE).map(w => el('option', { value: w.id, textContent: w.name })))
  weapon.value = q.weapon
  weapon.onchange = () => { q.weapon = weapon.value; q.tight = undefined; if (isEngine(q.weapon)) q.mount = 'foot'; drawPanel(); deploy() }
  const mount = el('select', { ariaLabel: 'Montura' }, el('option', { value: 'foot', textContent: 'A pie' }),
    ...Object.values(MOUNTS).map(m => el('option', { value: m.id, textContent: m.name })))
  mount.value = q.mount ?? 'foot'
  mount.disabled = isEngine(q.weapon)
  mount.onchange = () => { q.mount = mount.value as MountId; q.count = Math.min(q.count, room(q)); drawPanel(); deploy() }
  const free = WEAPONS.find(w => w.id === q.weapon)!.oneHand
  const shield = el('input', { type: 'checkbox', checked: free && !!q.shield, disabled: !free, ariaLabel: 'Escudo' })
  shield.onchange = () => { q.shield = shield.checked; deploy() }
  const ranks = canTight(q), tight = el('input', { type: 'checkbox', checked: isTight(q), disabled: !ranks, ariaLabel: 'Formación cerrada' })
  tight.onchange = () => { q.tight = tight.checked; deploy() }
  const count = el('input', { type: 'number', min: '1', max: String(room(q)), value: String(q.count), ariaLabel: 'Número de soldados' })
  const apply = () => {
    q.count = Math.max(1, Math.min(room(q), Math.floor(+count.value) || 1))
    refreshTotals(); deploy()
  }
  count.oninput = () => { if (count.value) apply() }
  count.onchange = () => { apply(); count.value = String(q.count); drawPanel() }
  const place = el('button', { textContent: drawing === q.id ? 'Cancelar' : 'Colocar' })
  place.setAttribute('aria-pressed', String(drawing === q.id))
  place.onclick = () => (drawing === q.id ? stopDrawing() : startDrawing(q.id))
  const del = el('button', { textContent: 'Quitar' })
  del.onclick = () => { squads = squads.filter(o => o !== q); if (drawing === q.id) stopDrawing(); else drawPanel(); deploy() }
  return el('div', { className: 'squad' }, weapon, mount, count, place, del,
    el('label', { className: 'check' }, shield, free ? 'Con escudo' : 'Sin mano libre para el escudo'),
    ranks ? el('label', { className: 'check' }, tight, 'En formación cerrada') : '')
}

/** Redondea el trazo a mano alzada (dos pasadas de Chaikin). */
function smooth(pts: Point[]): Point[] {
  for (let k = 0; k < 2; k++) {
    const mix = (a: Point, b: Point, t: number) => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t })
    pts = [pts[0], ...pts.slice(1).flatMap((p, i) => [mix(pts[i], p, 0.25), mix(pts[i], p, 0.75)]), pts[pts.length - 1]]
  }
  return pts
}
function setPaving(on: boolean) {
  if (on) stopDrawing()
  $('road').setAttribute('aria-pressed', String(on))
  $('road').textContent = on ? 'Terminar' : 'Dibujar caminos'
  $('stage').classList.toggle('drawing', on)
  $('hint').textContent = 'Arrastra sobre el tablero para trazar un camino'
  $('hint').hidden = !on
  controls.onPath = on ? (pts, done) => {
    view.setTrace(done ? [] : pts)
    if (!done || pts.length < 2) return
    paths.push(smooth(pts))
    repave()
  } : null
  view.setTrace([])
}
function repave() {
  $<HTMLButtonElement>('unroad').disabled = !paths.length
  buildLand(); deploy()
}

function startDrawing(id: number) {
  setPaving(false)
  drawing = id
  const q = squads.find(o => o.id === id)!
  $('stage').classList.add('drawing')
  $('hint').textContent = `Arrastra sobre el tablero para colocar la tropa del ${NAMES[q.team]}`
  $('hint').hidden = false
  view.setOutline(q.rect)
  controls.onDraw = (r: Rect, done) => {
    q.rect = r
    view.setOutline(r)
    deploy()
    if (done) stopDrawing()
  }
  drawPanel()
}
function stopDrawing() {
  drawing = null
  controls.onDraw = null
  $('stage').classList.remove('drawing')
  $('hint').hidden = true
  view.setOutline(null)
  drawPanel()
}

// ---------------------------------------------------------------- batalla

function setMode(m: typeof mode) {
  mode = m
  document.body.dataset.mode = m
  $('result').hidden = true
  setPaused(false)
}
/** Encuadra la batalla en el hueco que dejan el marcador y los botones. */
function fit() { view.frame(sim, () => ({ top: $('score').offsetHeight + 16, bottom: $('bar').offsetHeight + 16 })) }
function setPaused(p: boolean) { paused = p; $('pause').textContent = p ? 'Seguir' : 'Pausa' }

const scoreCells = NAMES.map((n, t) => {
  const big = el('b'), small = el('small')
  const d = el('div', {}, el('i'), big, small)
  d.setAttribute('aria-label', n)
  d.style.setProperty('--c', t ? 'var(--b)' : 'var(--a)')
  $('score').append(d)
  return { big, small }
})
function drawScore() {
  sim.counts.forEach((c, t) => {
    scoreCells[t].big.textContent = String(c.fight + c.flee)
    scoreCells[t].small.textContent = `${c.flee} huyen, ${c.wounded + c.dying} heridos, ${c.dead} muertos`
  })
}
function showResult() {
  const w = sim.winner, box = $('result')
  const alive = w < 2 ? sim.counts[w as 0 | 1] : null
  box.style.setProperty('--c', w === 0 ? 'var(--a)' : w === 1 ? 'var(--b)' : '#fff')
  box.replaceChildren(
    el('strong', { textContent: w === 2 ? 'Nadie queda en pie' : `Gana el ${NAMES[w]}` }),
    el('span', { textContent: `${alive ? `${alive.fight + alive.flee} de ${alive.start} en pie, ` : ''}${Math.round(sim.time)} s de batalla` }),
  )
  box.hidden = false
}

$('road').onclick = () => setPaving(!controls.onPath)
$('unroad').onclick = () => { paths = []; repave() }
$('start').onclick = () => { setPaving(false); stopDrawing(); deploy(); drawScore(); setMode('battle'); fit() }
$('back').onclick = () => { deploy(); setMode('setup'); view.unframe() }
$('center').onclick = fit
for (const b of document.querySelectorAll<HTMLButtonElement>('.full')) {
  b.hidden = !document.fullscreenEnabled
  b.onclick = () => { void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()) }
  document.addEventListener('fullscreenchange', () => { b.textContent = document.fullscreenElement ? 'Salir de pantalla completa' : 'Pantalla completa' })
}
$('pause').onclick = () => setPaused(!paused)
$('random').onclick = () => { stopDrawing(); squads = randomLayout(squads); drawPanel(); deploy() }
$('ff').onchange = deploy
const flee = $<HTMLInputElement>('flee')
const showFlee = () => { $('fleeOut').textContent = `${(+flee.value).toLocaleString('es')} enemigos por soldado` }
$('pauses').append(...SHOOTERS.map(w => {
  const out = el('output'), many = w.burst > 1 ? 'una ráfaga' : w.id === 'arco' ? 'una flecha' : 'un tiro'
  const range = el('input', { type: 'range', min: String(+(w.cooldown * 0.4).toFixed(1)), max: String(+(w.cooldown * 3).toFixed(1)), step: '0.1', value: String(w.cooldown) })
  range.dataset.w = w.id
  const show = () => { out.textContent = `${many} cada ${pauses[w.id].toLocaleString('es')} s` }
  range.oninput = () => { pauses[w.id] = +range.value; show(); deploy() }
  show()
  return el('label', { className: 'field' }, el('span', {}, `${w.name}: `, out), range)
}))
flee.oninput = () => { showFlee(); deploy() }
$('speed').onclick = e => {
  const b = (e.target as HTMLElement).closest('button')
  if (!b) return
  speed = +b.dataset.v!
  for (const o of $('speed').children) o.setAttribute('aria-pressed', String(o === b))
}
const landPick = $<HTMLSelectElement>('land')
landPick.append(...Object.keys(LANDS).map(n => el('option', { value: n, textContent: n })), el('option', { value: '', textContent: 'A medida', hidden: true }))
landPick.value = 'Colinas'
const showLand = () => {
  for (const k of LAND_KEYS) {
    $<HTMLInputElement>(k).value = String(land[k])
    $(`${k}Out`).textContent = k === 'relief' ? `${Math.round(land.relief * 100)} %` : String(Math.round(land[k] * scale * scale))
  }
}
const relandscape = () => { showLand(); buildLand(); deploy() }
landPick.onchange = () => { land = { ...LANDS[landPick.value] }; relandscape() }
for (const k of LAND_KEYS) $<HTMLInputElement>(k).oninput = e => { land[k] = +(e.target as HTMLInputElement).value; landPick.value = ''; relandscape() }
$('reseed').onclick = () => { seed = (Math.random() * 1e9) | 0; relandscape() }
const size = $<HTMLSelectElement>('size')
size.onchange = () => {
  stopDrawing()
  const k = +size.value / scale
  paths = paths.map(l => l.map(p => ({ x: p.x * k, z: p.z * k })))
  scale = +size.value
  setBoard(scale)
  for (const q of squads) q.rect = outward(q.rect, k)
  relandscape()
}
const preset = $<HTMLSelectElement>('preset')
preset.append(...PRESETS.map((p, i) => el('option', { value: String(i), textContent: p.name })))
preset.onchange = () => { loadPreset(+preset.value); stopDrawing(); deploy() }
addEventListener('keydown', e => {
  if (e.key === 'Escape' && drawing !== null) stopDrawing()
  if (e.key === 'Escape' && controls.onPath) setPaving(false)
  if (e.key === ' ' && mode === 'battle' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); setPaused(!paused) }
})

let last = performance.now()
function frame(now: number) {
  const real = Math.min(0.1, (now - last) / 1000)
  last = now
  const running = mode === 'battle' && !paused
  const dt = running ? real * speed : 0
  if (running) {
    pending += dt
    const before = sim.winner
    // Si el equipo no da abasto, la batalla va más lenta en vez de bloquearse.
    const limit = performance.now() + 24
    while (pending >= DT) {
      sim.step(); pending -= DT
      if (performance.now() > limit) { pending = Math.min(pending, DT * 0.99); break }
    }
    drawScore()
    if (before < 0 && sim.winner >= 0) showResult()
  }
  view.render(sim, mode === 'battle' ? pending / DT : 1, dt)
  requestAnimationFrame(frame)
}

setBoard(scale)
loadPreset(0)
showFlee()
showLand()
buildLand()
drawPanel()
deploy()
if (import.meta.env.DEV) Object.assign(window, { mb: { view, get sim() { return sim }, get squads() { return squads } } })
requestAnimationFrame(frame)
