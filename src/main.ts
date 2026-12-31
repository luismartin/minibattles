import { canLead, canTight, isEngine, isTight, randomLayout, type Rect, type Squad } from './sim/formation'
import { ARMOR, type ArmorId } from './sim/armor'
import { setBoard } from './sim/board'
import { DT, Sim } from './sim/sim'
import { Terrain, type Point } from './sim/terrain'
import { mountInfo, MOUNTS, type MountId } from './sim/mounts'
import { KNIFE, WEAPONS } from './sim/weapons'
import { WEATHER, weatherOf, type WeatherId } from './sim/weather'
import { LANDS, PRESETS, type Land } from './presets'
import { LIMIT, programme, REST, type Rules } from './demo'
import { Controls } from './view/controls'
import { View } from './view/scene'
import type { Level } from './view/soldiers'

const MAX_TEAM = 2000
const NAMES = ['Bando A', 'Bando B']
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T

const LAND_KEYS = ['relief', 'trees', 'rocks', 'houses'] as const

const view = new View($('stage'))
const controls = new Controls(view)
const colors = ['#e5432d', '#2456e6']
let nextId = 1
let squads: Squad[] = []
let sim: Sim
let land: Land = { ...LANDS.Colinas }
let weather: WeatherId = 'clear'
let seed = 12
/** Hacia dónde sopla el viento: cambia al generar otro terreno. */
const bearing = () => (seed * 2.4) % (Math.PI * 2)
let scale = 1
let terrain: Terrain
let mode: 'menu' | 'setup' | 'battle' = 'menu'
let paused = false, speed = 1, pending = 0
let drawing: number | null = null
let paths: Point[][] = []
/** Segundos entre disparos de cada arma a distancia. */
const SHOOTERS = WEAPONS.filter(w => w.kind !== 'melee')
const pauses: Record<string, number> = Object.fromEntries(SHOOTERS.map(w => [w.id, w.cooldown]))

function loadPreset(i: number) {
  squads = PRESETS[i].rows.map(([team, weapon, count, x0, z0, x1, z1, extra]) => ({ id: nextId++, team, weapon, count, mount: 'foot', ...extra, rect: outward({ x0, z0, x1, z1 }, scale) }))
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
  view.setTerrain(terrain, weatherOf(weather), bearing())
}
/** Cuántos soldados caben en una tropa según su bando y su montura. */
const room = (q: Squad) => {
  const sum = (f: (o: Squad) => boolean) => squads.reduce((s, o) => s + (o !== q && o.team === q.team && f(o) ? o.count : 0), 0)
  return Math.max(1, Math.min(MAX_TEAM - sum(() => true), mountInfo(q.mount).max - sum(o => o.mount === q.mount)))
}
const total = (t: number) => squads.reduce((s, q) => s + (q.team === t ? q.count : 0), 0)

/** Coloca a los ejércitos. Sin indicar reglas, valen las de los ajustes. */
function deploy(rules?: Rules) {
  sim = new Sim({
    squads, terrain, weather, bearing: bearing(), friendlyFire: $<HTMLInputElement>('ff').checked,
    fleeRatio: +$<HTMLInputElement>('flee').value, escape: $<HTMLInputElement>('escape').checked, pauses: { ...pauses }, seed: (Math.random() * 2 ** 31) | 0, ...rules,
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
  const led = canLead(q), lead = el('input', { type: 'checkbox', checked: led && !!q.lead, disabled: !led, ariaLabel: 'Oficiales y estandartes' })
  lead.onchange = () => { q.lead = lead.checked; deploy() }
  const plate = el('select', { ariaLabel: 'Armadura', disabled: !led }, ...ARMOR.map(a => el('option', { value: a.id, textContent: a.name })))
  plate.value = led ? q.armor ?? 'none' : 'none'
  plate.onchange = () => { q.armor = plate.value as ArmorId; deploy() }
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
  return el('div', { className: 'squad' }, weapon, mount, plate, count, place, del,
    el('label', { className: 'check' }, shield, free ? 'Con escudo' : 'Sin mano libre para el escudo'),
    ranks ? el('label', { className: 'check' }, tight, 'En formación cerrada') : '',
    led ? el('label', { className: 'check', title: 'El oficial mantiene la formación y anima más que el estandarte. Desde 100 soldados con espada, pica o fusil, va a caballo.' }, lead, 'Con oficiales y estandartes') : '')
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
  setPaused(false); openBar(false); openSettings(false)
  // El botón que se acaba de pulsar ya no se ve: si conserva el foco, se queda con la barra espaciadora y no se puede pausar.
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
}
/** En batalla, todas las opciones están recogidas en este menú. */
function openBar(on: boolean) {
  $('bar').hidden = !on
  $('burger').setAttribute('aria-expanded', String(on))
  $('burger').setAttribute('aria-label', on ? 'Cerrar el menú' : 'Menú')
}
function openSettings(on: boolean) {
  $('settings').hidden = !on
  if (on) { openBar(false); $('closeSettings').focus() }
}
/** Encuadra la batalla en el hueco que deja el marcador. */
function fit() { view.frame(sim, () => ({ top: $('score').offsetHeight + 16, bottom: 16 })) }
function setPaused(p: boolean) { paused = p; $('pause').textContent = p ? 'Seguir' : 'Pausa'; $('resume').hidden = !p }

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
    // Si se quita la escapatoria a media batalla, los que ya se habían ido se siguen contando.
    const gone = sim.cfg.escape !== false || c.gone ? `${c.gone} ${c.gone === 1 ? 'huido' : 'huidos'}, ` : ''
    scoreCells[t].small.textContent = `${c.flee} huyendo, ${gone}${c.wounded + c.dying} heridos, ${c.dead} muertos`.replace(/(\d) /g, '$1\u00a0') // cada cifra, en la misma línea que su palabra
  })
}
function showResult() {
  const w = sim.winner, box = $('result')
  const alive = w === 0 || w === 1 ? sim.counts[w] : null
  const fled = sim.counts.flatMap((c, t) => (c.gone ? [`${c.gone} del ${NAMES[t]}`] : [])).join(' y ')
  box.style.setProperty('--c', w === 0 ? 'var(--a)' : w === 1 ? 'var(--b)' : '#fff')
  box.replaceChildren(
    el('strong', { textContent: w < 0 ? 'Se acaba el tiempo sin vencedor' : w === 2 ? 'Nadie queda en pie' : `Gana el ${NAMES[w]}` }),
    el('span', { textContent: `${alive ? `${alive.fight + alive.flee} de ${alive.start} en pie, ` : ''}${Math.round(sim.time)} s de batalla` }),
    ...(fled ? [el('span', { textContent: `Huidos: ${fled}` })] : []),
    ...(demo
      ? [el('span', { id: 'countdown', ariaLive: 'off' }), el('button', { textContent: 'Siguiente batalla', onclick: nextShow })]
      : [el('button', { textContent: 'Volver a preparar', onclick: () => $('back').click() })]),
  )
  box.hidden = false
}

// ---------------------------------------------------------------- demostración

/** En marcha: lo que tenía preparado el usuario, los segundos que faltan para la siguiente batalla y si ya manda con sus propias reglas. */
let demo: { draw: ReturnType<typeof programme>; own: { squads: Squad[]; land: Land; weather: WeatherId; seed: number; scale: number; paths: Point[][] }; rest: number | null; tuned: boolean } | null = null
/** Los móviles y las tabletas mueven menos soldados con fluidez. */
const crowd = () => (matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 600 ? 450 : 1100)

function showDemo(on: boolean) {
  for (const id of ['next', 'caption', 'demoNote']) $(id).hidden = !on
  $('back').hidden = on
}
function startDemo() {
  demo = { draw: programme(), own: { squads, land, weather, seed, scale, paths }, rest: null, tuned: false }
  showDemo(true)
  nextShow()
}
function nextShow() {
  if (!demo) return
  const show = demo.draw(crowd())
  ;({ squads, ground: land, weather, seed, scale } = show)
  paths = []
  demo.rest = null
  buildLand(); deploy(demo.tuned ? undefined : show.rules); drawScore()
  $('caption').textContent = `${show.kind}. ${show.land}${weather === 'clear' ? '' : `, ${weatherOf(weather).name.toLowerCase()}`}`
  // Entre batallas no se cierra lo que el usuario tenga abierto.
  if (mode === 'battle') { $('result').hidden = true; setPaused(false) } else setMode('battle')
  fit()
}
/** Descansa tras cada final y lanza la siguiente. */
function stepDemo(real: number) {
  if (!demo) return
  if (demo.rest === null) {
    if (sim.winner < 0 && sim.time < LIMIT) return
    demo.rest = REST
    showResult()
  } else demo.rest -= real
  if (demo.rest <= 0) nextShow()
  else $('countdown').textContent = `Siguiente batalla en ${Math.ceil(demo.rest)} s`
}
/** Devuelve la preparación a como estaba. Los ajustes no se han tocado. */
function endDemo() {
  if (!demo) return
  ;({ squads, land, weather, seed, scale, paths } = demo.own)
  demo = null
  showDemo(false)
  setBoard(scale); buildLand()
}

// ---------------------------------------------------------------- ajustes

const LEVELS: Record<Level, string> = { sencillo: 'Sencillo', figuras: 'Figuras', vestidos: 'Vestidos', detallados: 'Detallados' }
const level = $<HTMLSelectElement>('level'), ff = $<HTMLInputElement>('ff'), flee = $<HTMLInputElement>('flee'), escape = $<HTMLInputElement>('escape')
level.append(...Object.entries(LEVELS).map(([value, textContent]) => el('option', { value, textContent })))
const recall = (key: string) => { try { return localStorage.getItem(key) } catch { return null /* navegación privada */ } }
const remember = (key: string, value: string) => { try { localStorage.setItem(key, value) } catch { /* sin almacenamiento, solo dura esta visita */ } }
function setLevel(l: Level) { level.value = l; view.setLevel(l) }
level.onchange = () => { setLevel(level.value as Level); remember('detalle', level.value) }

/** Lleva los ajustes a la batalla: a la que está en marcha, sin reiniciarla, o a la que se prepara. */
function applyRules() {
  if (demo) demo.tuned = true
  if (mode === 'battle') {
    sim.cfg.friendlyFire = ff.checked
    sim.cfg.fleeRatio = +flee.value
    sim.cfg.escape = escape.checked
    drawScore()
    for (const w of SHOOTERS) sim.retime(w.id, pauses[w.id])
  } else deploy()
  remember('ajustes', JSON.stringify({ friendlyFire: ff.checked, fleeRatio: +flee.value, escape: escape.checked, pauses }))
}
const showFlee = () => { $('fleeOut').textContent = `${(+flee.value).toLocaleString('es')} enemigos por soldado` }
const setPause = SHOOTERS.map(w => {
  const out = el('output'), many = w.burst > 1 ? 'una ráfaga' : w.id === 'arco' ? 'una flecha' : 'un tiro'
  const range = el('input', { type: 'range', min: String(+(w.cooldown * 0.4).toFixed(1)), max: String(+(w.cooldown * 3).toFixed(1)), step: '0.1' })
  range.dataset.w = w.id
  // El mando se ajusta solo a su recorrido, así que un valor guardado no puede salirse.
  const put = (v: number) => { range.value = String(v); pauses[w.id] = +range.value; out.textContent = `${many} cada ${pauses[w.id].toLocaleString('es')} s` }
  range.oninput = () => { put(+range.value); applyRules() }
  $('pauses').append(el('label', { className: 'field' }, el('span', {}, `${w.name}: `, out), range))
  return put
})
/** Pone unos ajustes en los mandos; lo que falte o no valga queda como de partida. */
function setRules(r: { friendlyFire?: unknown; fleeRatio?: unknown; escape?: unknown; pauses?: Record<string, unknown> } = {}) {
  const num = (v: unknown, or: number) => (typeof v === 'number' && Number.isFinite(v) ? v : or)
  ff.checked = r.friendlyFire !== false; escape.checked = r.escape !== false
  flee.value = String(num(r.fleeRatio, 2)); showFlee()
  SHOOTERS.forEach((w, k) => setPause[k](num(r.pauses?.[w.id], w.cooldown)))
}
ff.onchange = escape.onchange = applyRules
flee.oninput = () => { showFlee(); applyRules() }
$('defaults').onclick = () => { setRules(); applyRules(); setLevel('figuras'); remember('detalle', 'figuras') }
{
  const saved = recall('detalle')
  setLevel(saved && Object.hasOwn(LEVELS, saved) ? saved as Level : 'figuras')
  try { setRules(JSON.parse(recall('ajustes') ?? '{}') ?? {}) } catch { setRules() }
}

// ---------------------------------------------------------------- botones

$('play').onclick = () => setMode('setup')
$('demo').onclick = startDemo
$('next').onclick = () => { openBar(false); nextShow() }
for (const b of document.querySelectorAll<HTMLButtonElement>('.home')) b.onclick = () => { endDemo(); setPaving(false); stopDrawing(); deploy(); setMode('menu'); view.unframe() }
for (const b of document.querySelectorAll<HTMLButtonElement>('.gear')) b.onclick = () => { stopDrawing(); setPaving(false); openSettings(true) }
$('closeSettings').onclick = () => openSettings(false)
// Con ratón no se queda el foco: si no, la barra espaciadora volvería a abrir el menú en vez de pausar.
$('burger').onclick = e => { openBar(!!$('bar').hidden); if (e.detail) $('burger').blur() }
$('resume').onclick = () => setPaused(false)
$('road').onclick = () => setPaving(!controls.onPath)
$('unroad').onclick = () => { paths = []; repave() }
$('start').onclick = () => { setPaving(false); stopDrawing(); deploy(); drawScore(); setMode('battle'); fit() }
$('back').onclick = () => { endDemo(); deploy(); setMode('setup'); view.unframe() }
$('center').onclick = fit
for (const b of document.querySelectorAll<HTMLButtonElement>('.full')) {
  b.hidden = !document.fullscreenEnabled
  b.onclick = () => { void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()) }
  document.addEventListener('fullscreenchange', () => { b.textContent = document.fullscreenElement ? 'Salir de pantalla completa' : 'Pantalla completa' })
}
$('pause').onclick = () => setPaused(!paused)
$('random').onclick = () => { stopDrawing(); squads = randomLayout(squads); drawPanel(); deploy() }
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
const weatherPick = $<HTMLSelectElement>('weather')
weatherPick.append(...WEATHER.map(w => el('option', { value: w.id, textContent: w.name })))
function setWeather(id: WeatherId) { weather = weatherPick.value = id; $('weatherNote').textContent = weatherOf(id).note }
weatherPick.onchange = () => { setWeather(weatherPick.value as WeatherId); buildLand(); deploy() }
setWeather('clear')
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
preset.onchange = () => {
  const p = PRESETS[+preset.value]
  loadPreset(+preset.value); stopDrawing()
  if (!p.land) { deploy(); return }
  landPick.value = p.land
  land = { ...LANDS[p.land] }; setWeather(p.weather ?? 'clear'); relandscape()
}
addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (drawing !== null) stopDrawing()
    else if (controls.onPath) setPaving(false)
    else if (!$('settings').hidden) openSettings(false)
    else if (mode === 'battle') openBar(!!$('bar').hidden)
  }
  if (e.key === ' ' && mode === 'battle' && !(e.target instanceof HTMLElement && e.target.matches('button, select, input[type=checkbox]'))) { e.preventDefault(); setPaused(!paused) }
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
    stepDemo(real)
  }
  view.render(sim, mode === 'battle' ? pending / DT : 1, dt)
  requestAnimationFrame(frame)
}

// Y también dibujan a menos a la vez con todo el detalle.
if (crowd() < 1100) view.crowd = 200
setBoard(scale)
loadPreset(0)
showLand()
buildLand()
drawPanel()
deploy()
setMode('menu')
if (import.meta.env.DEV) Object.assign(window, { mb: { view, get sim() { return sim }, get squads() { return squads } } })
requestAnimationFrame(frame)
