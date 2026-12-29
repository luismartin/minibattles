import type { Rect } from '../sim/formation'
import type { Point } from '../sim/terrain'
import type { View } from './scene'

/**
 * Un dedo o arrastre izquierdo: girar (o dibujar una formación si toca).
 * Rueda o pellizco: zoom. Dos dedos o botón derecho: desplazar; girando los dedos, rota.
 */
export class Controls {
  /** Si está activo, el próximo arrastre dibuja un rectángulo. */
  onDraw: ((r: Rect, done: boolean) => void) | null = null
  /** Si está activo, el arrastre traza un camino a mano alzada. */
  onPath: ((pts: Point[], done: boolean) => void) | null = null
  private trail: Point[] | null = null
  private readonly pts = new Map<number, { x: number; y: number }>()
  private from: { x: number; z: number } | null = null
  private panning = false

  constructor(private readonly view: View) {
    const el = view.renderer.domElement
    el.style.touchAction = 'none'
    el.addEventListener('contextmenu', e => e.preventDefault())
    el.addEventListener('wheel', e => {
      e.preventDefault()
      const px = e.deltaY * (e.deltaMode === 1 ? 16 : 1)
      view.setZoom(view.zoom * Math.exp(-Math.max(-200, Math.min(200, px)) * 0.0015))
    }, { passive: false })
    el.addEventListener('pointerdown', e => {
      el.setPointerCapture(e.pointerId)
      this.pts.set(e.pointerId, { x: e.clientX, y: e.clientY })
      this.panning = e.button === 2 || e.button === 1 || e.shiftKey
      this.trail = this.onPath && this.pts.size === 1 && !this.panning ? [view.pick(e.clientX, e.clientY)] : null
      this.from = this.onDraw && this.pts.size === 1 && !this.panning ? view.pick(e.clientX, e.clientY) : null
    })
    el.addEventListener('pointermove', e => this.move(e))
    const up = (e: PointerEvent) => {
      if (this.from && this.onDraw && e.type === 'pointerup') this.onDraw(this.rect(e), true)
      if (this.trail && this.onPath) this.onPath(e.type === 'pointerup' ? this.trail : [], true)
      this.trail = null
      this.from = null
      this.pts.delete(e.pointerId)
    }
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
  }

  private rect(e: PointerEvent): Rect {
    const a = this.from!, b = this.view.pick(e.clientX, e.clientY)
    return { x0: Math.min(a.x, b.x), z0: Math.min(a.z, b.z), x1: Math.max(a.x, b.x), z1: Math.max(a.z, b.z) }
  }

  private move(e: PointerEvent) {
    const p = this.pts.get(e.pointerId)
    if (!p) return
    const v = this.view, dx = e.clientX - p.x, dy = e.clientY - p.y
    if (this.pts.size >= 2) {
      this.from = null
      if (this.trail) { this.trail = null; this.onPath?.([], true) }
      const q = [...this.pts].find(([id]) => id !== e.pointerId)![1]
      const d0 = Math.hypot(p.x - q.x, p.y - q.y), d1 = Math.hypot(e.clientX - q.x, e.clientY - q.y)
      const a0 = Math.atan2(p.y - q.y, p.x - q.x), a1 = Math.atan2(e.clientY - q.y, e.clientX - q.x)
      if (d0 > 10) v.setZoom((v.zoom * d1) / d0)
      v.yaw -= Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0))
      v.pan(dx / 2, dy / 2)
    } else if (this.from && this.onDraw) this.onDraw(this.rect(e), false)
    else if (this.trail && this.onPath) {
      const b = v.pick(e.clientX, e.clientY), a = this.trail[this.trail.length - 1]
      if (Math.hypot(b.x - a.x, b.z - a.z) > 2.5) { this.trail.push(b); this.onPath(this.trail, false) }
    } else if (this.panning) v.pan(dx, dy)
    else {
      v.yaw -= dx * 0.006
      v.pitch = Math.max(0.42, Math.min(1.1, v.pitch + dy * 0.003))
    }
    p.x = e.clientX; p.y = e.clientY
  }
}
