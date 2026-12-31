/**
 * Tácticas de grupo. Cada tropa de infantería con mando mira lo que tiene delante y decide sola: muro de escudos,
 * cuadro de picas, retirada ordenada o quedarse en reserva. Aquí se decide y se reparten los puestos; cómo va cada
 * soldado al suyo y cómo pelea desde él está en la simulación. Quien no ve a un jefe en su puesto no obedece.
 */
import { HALF_X, HALF_Z } from './board'
import { isTight } from './formation'
import { St, type Sim } from './sim'
import { WEAPONS } from './weapons'

export const enum Tactic { None, Wall, Square, Retreat, Reserve }

export interface Order {
  kind: Tactic
  /** Centro de la formación y hacia dónde mira. */
  x: number; z: number; h: number
  /** Cuándo empezó, cuándo hizo falta por última vez y cuántos eran al repartir los puestos. */
  since: number; needed: number; size: number
  /** Lo que se mueve el centro, en m/s, y hacia dónde. */
  speed: number; mx: number; mz: number
  /** Desde cuándo no consiguen colocarse; 0 si van bien. */
  late: number
  /** En la reserva: metros que guarda con los de delante. */
  gap: number
}

/** Con menos no hay formación que valga. */
const FEW = 12
/** Lo menos que dura una táctica, y lo que tarda la tropa en poder repetirla: así no duda sin parar. */
const HOLD = 5
const REST = [0, 8, 14, 30, 0]
/** Sitio de cada soldado en la formación: de lado y de fondo. */
const SIDE = 0.8, DEEP = 0.95
/** Lo que aguanta un cuadro sin que se acerque ningún jinete, y una retirada como mucho. */
const BORED = 22, LONG = 16
/** Hasta dónde se mira alrededor de la tropa para saber quién lleva ventaja allí. */
const LOCAL = 24

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

export class Tactics {
  /** Táctica que sigue ahora mismo cada soldado. */
  readonly post: Uint8Array
  /** Su puesto respecto al centro: de fondo y de lado; y hacia dónde mira respecto a la formación. */
  private readonly u: Float32Array; private readonly v: Float32Array; private readonly face: Float32Array
  readonly orders: (Order | null)[]
  private readonly rest: number[][]
  /** Tropas que pueden decidir algo, y cuántos tenían al empezar. */
  private readonly squads: number[] = []

  constructor(private readonly sim: Sim, private readonly first: readonly number[]) {
    const n = sim.n
    this.post = new Uint8Array(n); this.u = new Float32Array(n); this.v = new Float32Array(n); this.face = new Float32Array(n)
    this.orders = sim.cfg.squads.map(() => null)
    this.rest = sim.cfg.squads.map(() => [0, 0, 0, 0, 0])
    sim.cfg.squads.forEach((q, k) => {
      const i = first[k]
      if (sim.cfg.tactics?.[q.team] !== false && q.lead && q.count >= FEW && !sim.mount[i] && WEAPONS[sim.weapon[i]].kind === 'melee') this.squads.push(k)
    })
    this.keepBack()
  }

  /** Puesto de un soldado en el tablero, y hacia dónde mira en él. */
  spot(i: number): [x: number, z: number, h: number] {
    const o = this.orders[this.sim.squad[i]]!, s = Math.sin(o.h), c = Math.cos(o.h)
    return [o.x + s * this.u[i] + c * this.v[i], o.z + c * this.u[i] - s * this.v[i], o.h + this.face[i]]
  }

  /** Lo que se mueve el centro de su formación, en m/s. */
  drift(i: number): [number, number] {
    const o = this.orders[this.sim.squad[i]]
    return o ? [o.mx * o.speed, o.mz * o.speed] : [0, 0]
  }

  step(dt: number) {
    if (!this.squads.length) return
    if (this.sim.tick % 15 === 7) for (const k of this.squads) this.decide(k)
    for (const k of this.squads) {
      const o = this.orders[k]
      if (!o || !o.speed) continue
      o.x = Math.max(-HALF_X + 2, Math.min(HALF_X - 2, o.x + o.mx * o.speed * dt))
      o.z = Math.max(-HALF_Z + 2, Math.min(HALF_Z - 2, o.z + o.mz * o.speed * dt))
    }
  }

  /** Los que obedecen: en pie, con un jefe a la vista y con su arma. */
  private men(k: number): number[] {
    const s = this.sim, out: number[] = []
    for (let i = this.first[k]; i < this.first[k + 1]; i++) if (s.state[i] === St.Fight && s.led[i] > 0 && !s.air[i]) out.push(i)
    return out
  }

  private drop(k: number) {
    const o = this.orders[k]
    if (o) this.rest[k][o.kind] = this.sim.time + REST[o.kind]
    this.orders[k] = null
    this.dismiss(k)
  }

  /** Cada uno por su cuenta, como la tropa que son. */
  private dismiss(k: number) {
    const tight = isTight(this.sim.cfg.squads[k]) ? 1 : 0
    for (let i = this.first[k]; i < this.first[k + 1]; i++) { this.post[i] = Tactic.None; this.sim.tight[i] = tight }
  }

  private start(k: number, kind: Tactic, men: number[], x: number, z: number, h: number): Order {
    if (this.orders[k]) this.drop(k)
    const o: Order = this.orders[k] = { kind, x, z, h, since: this.sim.time, needed: this.sim.time, size: 0, speed: 0, mx: 0, mz: 0, late: 0, gap: 0 }
    if (kind === Tactic.Square) this.square(o, men)
    else if (kind !== Tactic.Reserve) this.line(o, men)
    return o
  }

  /** Reparte los puestos en filas: los más adelantados, delante, y los jefes, detrás. Nadie se cruza con nadie. */
  private line(o: Order, men: number[]) {
    const s = this.sim, sn = Math.sin(o.h), cs = Math.cos(o.h)
    const ahead = (i: number) => (s.rank[i] ? -1e3 : 0) + s.x[i] * sn + s.z[i] * cs, aside = (i: number) => s.x[i] * cs - s.z[i] * sn
    let lo = Infinity, hi = -Infinity
    for (const i of men) { const a = aside(i); lo = Math.min(lo, a); hi = Math.max(hi, a) }
    const cols = Math.ceil(Math.max(men.length / 7, Math.min(men.length / 3, (hi - lo) / SIDE))), rows = Math.ceil(men.length / cols)
    const order = [...men].sort((a, b) => ahead(b) - ahead(a))
    for (let r = 0; r < rows; r++) {
      const row = order.slice(r * cols, (r + 1) * cols).sort((a, b) => aside(a) - aside(b))
      row.forEach((i, c) => { this.u[i] = ((rows - 1) / 2 - r) * DEEP; this.v[i] = (c - (row.length - 1) / 2) * SIDE; this.face[i] = 0 })
    }
    o.size = men.length
  }

  /** Cuadro hueco: varias filas por cada lado, todas mirando hacia fuera, y los jefes en medio. */
  private square(o: Order, men: number[]) {
    const s = this.sim, sn = Math.sin(o.h), cs = Math.cos(o.h)
    const rel = new Map(men.map(i => { const dx = s.x[i] - o.x, dz = s.z[i] - o.z; return [i, [dx * sn + dz * cs, dx * cs - dz * sn]] }))
    const chiefs = men.filter(i => s.rank[i]), rest = men.filter(i => !s.rank[i])
    chiefs.forEach((i, k) => { this.u[i] = 0; this.v[i] = (k - (chiefs.length - 1) / 2) * 1.2; this.face[i] = 0 })
    // De los que están más afuera a los que están más adentro.
    rest.sort((a, b) => { const p = rel.get(a)!, q = rel.get(b)!; return Math.max(Math.abs(q[0]), Math.abs(q[1])) - Math.max(Math.abs(p[0]), Math.abs(p[1])) })
    const ranks = rest.length > 200 ? 4 : rest.length > 50 ? 3 : 2
    let half = ((rest.length * SIDE) / (4 * ranks) + (ranks - 1) * DEEP) / 2, at = 0
    for (let r = 0; at < rest.length; r++, half -= DEEP) {
      const count = Math.min(rest.length - at, r === ranks - 1 ? Infinity : Math.max(4, Math.floor((half * 8) / SIDE)))
      // Ángulo contado desde la esquina trasera izquierda, por donde empieza el contorno.
      const turn = (i: number) => { const p = rel.get(i)!; return (Math.atan2(p[1], p[0]) + Math.PI * 2.75) % (Math.PI * 2) }
      const ring = rest.slice(at, at + count).sort((a, b) => turn(a) - turn(b))
      const reach = Math.max(0.5, half)
      ring.forEach((i, k) => {
        const e = ((k + 0.5) / ring.length) * 4, side = Math.floor(e), f = (e - side) * 2 - 1
        const [u, v, face] = side === 0 ? [f, -1, -Math.PI / 2] : side === 1 ? [1, f, 0] : side === 2 ? [-f, 1, Math.PI / 2] : [-1, -f, Math.PI]
        this.u[i] = u * reach; this.v[i] = v * reach; this.face[i] = face
      })
      at += count
    }
    o.size = men.length
  }

  private decide(k: number) {
    const s = this.sim, men = this.men(k), q = s.cfg.squads[k]
    let o = this.orders[k]
    if (men.length < FEW || s.winner >= 0) { if (o) this.drop(k); return }
    const team = q.team, w = WEAPONS[s.weapon[this.first[k]]]
    let x = 0, z = 0, mated = 0, error = 0, idle = 0
    for (const i of men) {
      x += s.x[i]; z += s.z[i]
      if (s.mate[i] >= 0) mated++
      else if (o && this.post[i]) { const [px, pz] = this.spot(i); error += Math.min(12, Math.hypot(px - s.x[i], pz - s.z[i])); idle++ }
    }
    x /= men.length; z /= men.length; mated /= men.length; error = idle ? error / idle : 0

    // Lo que hay alrededor de la tropa.
    let horses = 0, nearest = Infinity, bows = 0, foot = 0, hx = 0, hz = 0, foes = 0, us = 0, fx = 0, fz = 0, bx = 0, bz = 0, closest = Infinity, cx = 0, cz = 0, ax = 0, az = 0
    for (let j = 0; j < s.n; j++) {
      if (s.state[j] !== St.Fight) continue
      const dx = s.x[j] - x, dz = s.z[j] - z, d = Math.hypot(dx, dz) || 0.01, m = s.mount[j], arm = WEAPONS[s.weapon[j]], force = m ? 2.5 : arm.kind === 'melee' ? 1 : 0.4
      if (s.team[j] === team) {
        if (d < LOCAL) us += force
        else { bx += (dx / d) * force / (d + 10); bz += (dz / d) * force / (d + 10) } // dónde quedan los amigos
        continue
      }
      if (d < LOCAL) { foes += force; fx += (dx / d) * force; fz += (dz / d) * force }
      if (m) { if (m.kind.id === 'horse' && arm.kind === 'melee' && d < 75) { horses++; hx += dx / d; hz += dz / d; nearest = Math.min(nearest, d) } }
      else if (arm.kind === 'melee' && d < 26) foot++
      if (arm.kind === 'arc' && d < arm.range) bows++
      ax += dx / d / (d + 5); az += dz / d / (d + 5)
      if (d < closest) { closest = d; cx = dx; cz = dz }
    }
    if (closest === Infinity) { if (o) this.drop(k); return }
    const age = o ? s.time - o.since : 0, n = men.length

    if (o?.kind === Tactic.Reserve) { this.wait(k, o, men, closest); return }

    // ---- ¿Qué conviene?
    const rested = (t: Tactic) => o?.kind === t || s.time >= this.rest[k][t]
    const spread = Math.hypot(fx, fz) / Math.max(0.01, foes)
    let want = Tactic.None
    if (w.antiMount > 1 && horses >= Math.max(5, n * 0.12) && nearest < (o?.kind === Tactic.Square ? 75 : 58) && foot < horses * (o?.kind === Tactic.Square ? 1.5 : 1) && rested(Tactic.Square)) want = Tactic.Square
    else if (rested(Tactic.Retreat) && this.yields(k, o, n, us, foes, spread, horses, mated) && this.free(x, z, fx, fz)) want = Tactic.Retreat
    else if (q.shield && rested(Tactic.Wall) && (bows >= Math.max(6, n * 0.1) || foot >= n * 0.3 || (horses >= n * 0.1 && nearest < 40))) want = Tactic.Wall
    if (o && want === o.kind) o.needed = s.time
    if (o?.kind === Tactic.Square) {
      if (nearest < 16) o.late = s.time
      if (s.time - Math.max(o.since, o.late) > BORED) { this.drop(k); return } // los jinetes no vienen: a otra cosa
    } else if (o) {
      // Si no hay manera de colocarse, por el terreno o por el gentío, se deja.
      o.late = error > 5 ? o.late || s.time : 0
      if (o.late && s.time - o.late > 5) { this.drop(k); return }
    }
    if (!o || o.kind !== want) {
      if (o && (age < HOLD || (want === Tactic.None && s.time - o.needed < 3))) { /* aguanta un poco más */ }
      else if (want === Tactic.None) { if (o) this.drop(k); return }
      else {
        // De frente a la amenaza: los jinetes, los que aprietan o el grueso enemigo más próximo.
        const h = want === Tactic.Square ? Math.atan2(hx, hz) : want === Tactic.Retreat ? Math.atan2(fx, fz) : Math.atan2(ax, az)
        o = this.start(k, want, men, x, z, h)
      }
    }
    if (!o) return
    this.obey(k, o, men)
    if (o.kind === Tactic.Square) { if (n < o.size * 0.88) this.square(o, men); return }

    if (o.kind === Tactic.Retreat) {
      o.h += Math.max(-0.15, Math.min(0.15, wrap(Math.atan2(fx, fz) - o.h)))
      // Hacia atrás y, si quedan amigos por ese lado, hacia ellos.
      const l = Math.hypot(fx, fz) || 1, b = Math.hypot(bx, bz) || 1, toward = -(bx * fx + bz * fz) / (l * b) > -0.2 ? 0.7 : 0
      const mx = -fx / l + (bx / b) * toward, mz = -fz / l + (bz / b) * toward, m = Math.hypot(mx, mz) || 1
      o.mx = mx / m; o.mz = mz / m
      o.speed = 1.25 * Math.max(0.3, Math.min(1, 1.5 - error / 5))
      if (age > LONG || !this.free(o.x, o.z, fx, fz, 5)) { this.drop(k); return }
    } else {
      o.h += Math.max(-0.12, Math.min(0.12, wrap(Math.atan2(ax, az) - o.h)))
      const l = Math.hypot(cx, cz) || 1
      o.mx = cx / l; o.mz = cz / l
      // Avanza al paso y sin dejar a nadie atrás; al chocar, planta los pies.
      o.speed = mated > 0.06 ? 0.25 : w.speed * 0.85 * Math.max(0.25, Math.min(1, 1.5 - error / 3))
    }
    if (n < o.size * 0.93) { o.x += (x - o.x) * 0.3; o.z += (z - o.z) * 0.3; this.line(o, men) } // cierran filas
  }

  /** Ordena a los que ven a un jefe; los demás van por su cuenta. */
  private obey(k: number, o: Order, men: number[]) {
    this.dismiss(k)
    for (const i of men) {
      this.post[i] = o.kind
      if (o.kind !== Tactic.Reserve) this.sim.tight[i] = 1
      this.sim.cover[i] = null; this.sim.errand[i] = -1
    }
  }

  /** Mejor ceder terreno: ha perdido gente, allí son muchos menos y el enemigo viene de un solo lado. A caballo la alcanzarían. */
  private yields(k: number, o: Order | null, n: number, us: number, foes: number, spread: number, horses: number, mated: number) {
    const on = o?.kind === Tactic.Retreat
    return n < this.sim.cfg.squads[k].count * 0.9 && foes > us * (on ? 1.1 : 1.35) && foes < us * 5 && spread > 0.4 && horses < n * 0.1 && (on || mated < 0.85)
  }

  /** ¿Queda sitio detrás para retroceder? */
  private free(x: number, z: number, fx: number, fz: number, room = 14) {
    const l = Math.hypot(fx, fz) || 1
    return Math.abs(x - (fx / l) * room) < HALF_X - 3 && Math.abs(z - (fz / l) * room) < HALF_Z - 3
  }

  // ---------------------------------------------------------------- reservas

  /** Al empezar, la tropa que tiene otra de infantería delante se queda en reserva. */
  private keepBack() {
    const s = this.sim, squads = s.cfg.squads
    const mid = squads.map((_, k) => { let x = 0, z = 0; const n = this.first[k + 1] - this.first[k]; for (let i = this.first[k]; i < this.first[k + 1]; i++) { x += s.x[i] / n; z += s.z[i] / n } return { x, z, n } })
    for (const k of this.squads) {
      const q = squads[k], me = mid[k]
      let ex = 0, ez = 0, en = 0
      mid.forEach((m, j) => { if (squads[j].team !== q.team) { ex += m.x * m.n; ez += m.z * m.n; en += m.n } })
      if (!en) continue
      const h = Math.atan2(ex / en - me.x, ez / en - me.z), sn = Math.sin(h), cs = Math.cos(h)
      let wide = 0
      for (let i = this.first[k]; i < this.first[k + 1]; i++) wide = Math.max(wide, Math.abs((s.x[i] - me.x) * cs - (s.z[i] - me.z) * sn))
      let ahead = 0, back = Infinity
      mid.forEach((m, j) => {
        const f = squads[j], i = this.first[j]
        if (j === k || f.team !== q.team || s.mount[i] || WEAPONS[s.weapon[i]].kind !== 'melee') return
        const u = (m.x - me.x) * sn + (m.z - me.z) * cs, v = Math.abs((m.x - me.x) * cs - (m.z - me.z) * sn)
        if (u > 5 && u < 32 && v < wide + 6) { ahead += m.n; back = Math.min(back, u) }
      })
      if (ahead < q.count * 0.8) continue
      const men = this.men(k), o = this.start(k, Tactic.Reserve, men, me.x, me.z, h)
      o.gap = Math.max(17, back + 4)
      for (const i of men) { const dx = s.x[i] - me.x, dz = s.z[i] - me.z; this.u[i] = dx * sn + dz * cs; this.v[i] = dx * cs - dz * sn; this.face[i] = 0 }
      this.obey(k, o, men)
    }
  }

  /** En reserva sigue a los de delante, a distancia, hasta que la línea se abre por algún sitio; entonces acude allí entera. */
  private wait(k: number, o: Order, men: number[], closest: number) {
    const s = this.sim, team = s.cfg.squads[k].team, sn = Math.sin(o.h), cs = Math.cos(o.h)
    this.obey(k, o, men)
    // Por franjas a lo ancho: cuántos hay de cada bando en la línea, y los enemigos que ya la han pasado.
    const strips = new Map<number, { us: number; foes: number[]; through: number }>()
    let lead = 0, front = 0, start = 0, busy = 0
    s.cfg.squads.forEach((q, j) => {
      if (j === k || q.team !== team || this.orders[j]?.kind === Tactic.Reserve || s.mount[this.first[j]] || WEAPONS[s.weapon[this.first[j]]].kind !== 'melee') return
      start += q.count
    })
    const at = (j: number) => [(s.x[j] - o.x) * sn + (s.z[j] - o.z) * cs, (s.x[j] - o.x) * cs - (s.z[j] - o.z) * sn]
    for (let j = 0; j < s.n; j++) {
      if (s.state[j] !== St.Fight || s.squad[j] === k || s.mount[j] || (s.team[j] === team && WEAPONS[s.weapon[j]].kind !== 'melee') || (s.team[j] === team && this.post[j] === Tactic.Reserve)) continue
      const [u, v] = at(j)
      if (u < -6 || u > 55 || Math.abs(v) > 45) continue
      const c = Math.round(v / 7), e = strips.get(c) ?? { us: 0, foes: [], through: 0 }
      strips.set(c, e)
      if (s.team[j] === team) { e.us++; lead += u; front++; if (s.mate[j] >= 0) busy++ }
      else { e.foes.push(j) }
    }
    lead = front ? lead / front : 0
    let worst: number[] | null = null, score = 0
    for (const e of strips.values()) {
      const near = e.foes.filter(j => at(j)[0] < lead + 7), hole = near.length - e.us
      if (near.length >= 4 && hole > score) { score = hole; worst = near }
    }
    const engaged = busy > front * 0.12
    if (engaged && !o.late) o.late = s.time
    const pressed = o.late > 0 && s.time - o.late > 14, broken = front < start * 0.7
    // Acude al hueco. Y si los de delante ya no están, o el enemigo se le echa encima, a luchar sin más.
    if ((worst && score > Math.max(6, men.length * 0.08) && o.late && s.time - o.late > 5) || ((pressed || broken) && (worst ??= this.thickest(strips)))) {
      this.drop(k)
      for (const i of men) if (s.mate[i] < 0) s.errand[i] = worst![Math.floor(s.rnd() * worst!.length)]
      return
    }
    if (closest < 8 || !front || s.time - o.since > 70) { this.drop(k); return }
    const far = lead - o.gap
    o.mx = sn; o.mz = cs
    o.speed = Math.max(0, Math.min(2.6, far * 0.6))
  }

  private thickest(strips: Map<number, { us: number; foes: number[] }>): number[] | null {
    let best: number[] | null = null, score = -Infinity
    for (const e of strips.values()) if (e.foes.length && e.foes.length - e.us > score) { score = e.foes.length - e.us; best = e.foes }
    return best
  }
}
