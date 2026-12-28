import * as T from 'three'
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { clamp, hitLayer, layerPoint, type Layer } from '../studio'
import { loadMask } from '../templates'
import { surfacePoint, upright } from './surfacePoint'

export type VehicleEdit = {
  layers: Layer[]
  layer: Layer
  select: (id: string) => void
  patch: (p: Partial<Layer>, key?: string, id?: string) => void
}
type Hit = { u: number; v: number; point: T.Vector3 }
export type Placement = { x: number; y: number; angle: number }
export type PickPlacement = (pointer?: Pick<MouseEvent, 'clientX' | 'clientY'>) => Placement | undefined
type Drag = {
  pointer: number
  id: string
  key: string
  last: Hit
  x: number
  y: number
  clientX: number
  clientY: number
}

const editable = (l: Layer) => !l.locked && l.visible && l.opacity > 0 && l.kind !== 'fill'
const position = (x: number, y: number) => ({
  x: clamp(Math.round(x), -1024, 2048),
  y: clamp(Math.round(y), -1024, 2048),
})

export function vehicleInteraction(
  canvas: HTMLCanvasElement,
  car: T.Group,
  paint: T.Material,
  camera: T.PerspectiveCamera,
  controls: OrbitControls,
  model: string,
) {
  const ray = new T.Raycaster()
  const ndc = new T.Vector2()
  let edit: VehicleEdit | undefined
  let drag: Drag | undefined
  let frame = 0
  let downSelection: string | undefined
  let firstSelection: string | undefined
  let islands: Uint8Array | undefined
  let loadingIslands = false
  function loadIslands() {
    if (islands || loadingIslands) return
    loadingIslands = true
    Promise.all([loadMask(model), import('../parts')])
      .then(([mask, { regions }]) => {
        if (!lifetime.signal.aborted) islands = new Uint8Array(regions(mask).labels)
      })
      // If a mask contains only one island the distance check still applies.
      .catch(() => {})
  }
  function island(hit: Hit) {
    return islands?.[clamp(Math.floor(hit.u), 0, 1023) + 1024 * clamp(Math.floor(hit.v), 0, 1023)]
  }
  car.updateMatrixWorld(true)
  car.traverse((mesh) => {
    if (mesh instanceof T.Mesh) mesh.geometry.computeBoundingBox()
  })
  function cast(e: Pick<MouseEvent, 'clientX' | 'clientY'>): Hit | undefined {
    const rect = canvas.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    ndc.set((2 * (e.clientX - rect.left)) / rect.width - 1, 1 - (2 * (e.clientY - rect.top)) / rect.height)
    if (Math.abs(ndc.x) > 1 || Math.abs(ndc.y) > 1) return
    camera.updateMatrixWorld()
    ray.setFromCamera(ndc, camera)
    // The nearest surface must be paint. Never pick through windows or tires.
    // The pickup uses one mesh with a separate material group for each finish.
    const hit = ray.intersectObject(car, true)[0]
    if (!hit?.uv || !(hit.object instanceof T.Mesh)) return
    const materials = hit.object.material
    const material = Array.isArray(materials) ? materials[hit.face?.materialIndex ?? 0] : materials
    if (material !== paint) return
    return { u: hit.uv.x * 1024, v: hit.uv.y * 1024, point: hit.point }
  }
  function pick(state: VehicleEdit, hit: Hit) {
    let background: Layer | undefined
    for (let i = state.layers.length - 1; i >= 0; i--) {
      const l = state.layers[i]
      if (!editable(l) || !hitLayer(l, model, hit.u, hit.v)) continue
      if (l.kind !== 'paint' && (l.width < 1024 || l.height < 1024 || l.generated)) return l
      background ??= l
    }
    return background
  }
  function point(l: Layer, hit: Hit) {
    const p = hit.point
    return l.stitch ? surfacePoint(model, p.x, p.y, p.z) : [hit.u, hit.v]
  }
  function stop(e: Event) {
    e.preventDefault()
    e.stopImmediatePropagation()
  }
  function finish() {
    cancelAnimationFrame(frame)
    if (!drag) return
    const id = drag.pointer
    drag = undefined
    controls.enabled = true
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id)
    canvas.style.cursor = 'grab'
  }
  function down(e: PointerEvent) {
    if (!edit) return
    cancelAnimationFrame(frame)
    if (drag) return stop(e)
    if (e.button !== 0 || !e.isPrimary) return
    downSelection = edit.layer.id
    const hit = cast(e)
    if (!hit) return
    const layer = pick(edit, hit)
    if (!layer) return
    stop(e)
    canvas.setPointerCapture(e.pointerId)
    controls.enabled = false
    canvas.style.cursor = 'move'
    drag = {
      pointer: e.pointerId,
      id: layer.id,
      key: crypto.randomUUID(),
      last: hit,
      x: layer.x,
      y: layer.y,
      clientX: e.clientX,
      clientY: e.clientY,
    }
    edit.select(layer.id)
  }
  function move(e: PointerEvent) {
    if (!drag || !edit) return
    const l = edit.layers.find((item) => item.id === drag?.id)
    if (!l || !editable(l)) return finish()
    const step = Math.hypot(e.clientX - drag.clientX, e.clientY - drag.clientY)
    if (!step) return
    const hit = cast(e)
    if (!hit) return
    const [x, y] = point(l, hit)
    const last = drag.last
    const [px, py] = point(l, last)
    const distance = hit.point.distanceTo(last.point)
    drag.last = hit
    drag.clientX = e.clientX
    drag.clientY = e.clientY
    // Rebase on a discontinuous UV island or a sudden depth change (e.g. mirror).
    // Keep accumulating fractional deltas so slow drags don't lose precision.
    const worldPerPixel =
      (2 * camera.position.distanceTo(hit.point) * Math.tan(T.MathUtils.degToRad(camera.fov / 2))) /
      Math.max(1, canvas.clientHeight)
    if (distance > 0.13 + step * worldPerPixel * 4) return
    if (!l.stitch && island(hit) !== island(last)) return
    if (Math.hypot(x - px, y - py) > (l.stitch ? 24 + 440 * distance : 4 + 320 * distance)) return
    drag.x += x - px
    drag.y += y - py
    const next = position(drag.x, drag.y)
    if (l.x !== next.x || l.y !== next.y) edit.patch(next, drag.key, l.id)
  }
  function pointerMove(e: PointerEvent) {
    if (!edit) return
    if (drag) {
      if (drag.pointer !== e.pointerId) return
      stop(e)
    } else if (e.buttons || e.pointerType === 'touch') return
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => {
      if (!edit) return
      if (drag) return move(e)
      const hit = cast(e)
      canvas.style.cursor = hit && pick(edit, hit) ? 'move' : 'grab'
    })
  }
  function up(e: PointerEvent) {
    if (drag?.pointer !== e.pointerId) return
    stop(e)
    if (e.type === 'pointerup') move(e)
    finish()
  }
  function wheel(e: WheelEvent) {
    if (!edit) return
    if (drag) return stop(e)
    const hit = cast(e)
    const l = hit && pick(edit, hit)
    if (!l) return
    stop(e)
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1
    const delta = clamp(-(e.deltaY || e.deltaX) * unit, -250, 250)
    if (!delta) return
    const step = Math.sign(delta) * Math.max(1, Math.round(Math.abs(delta) * 0.05))
    const scale = l.scale * Math.pow(1.1, delta / 100)
    const next = e.shiftKey
      ? { angle: ((l.angle + step + 540) % 360) - 180 }
      : {
          scale: clamp(
            Math.round(scale) === l.scale ? l.scale + Math.sign(delta) : Math.round(scale),
            1,
            500,
          ),
        }
    if (l.id !== edit.layer.id) edit.select(l.id)
    edit.patch(next, l.id + (e.shiftKey ? '-3d-angle' : '-3d-scale'), l.id)
  }
  function click(e: MouseEvent) {
    // A first single click can select the paint below the intended destination.
    if (e.detail === 1) firstSelection = downSelection
  }
  function place(e: MouseEvent) {
    if (!edit || e.button !== 0) return
    const hit = cast(e)
    if (!hit) return
    const l = edit.layers.find((item) => item.id === (firstSelection ?? edit?.layer.id))
    if (!l || !editable(l)) return
    stop(e)
    const next: { x: number; y: number; angle?: number } = position(...layerPoint(l, model, hit.u, hit.v))
    if (l.stitch && ['image', 'shape', 'text'].includes(l.kind) && (l.width < 1024 || l.height < 1024)) {
      const turn = upright(next.x, next.y) - upright(l.x, l.y)
      if (turn) next.angle = 180 - T.MathUtils.euclideanModulo(180 - l.angle - turn, 360)
    }
    edit.select(l.id)
    edit.patch(next, crypto.randomUUID(), l.id)
  }
  // Capture before OrbitControls handles the same events in its bubble listeners.
  const lifetime = new AbortController()
  const options = { capture: true, passive: false, signal: lifetime.signal }
  canvas.addEventListener('pointerdown', down, options)
  canvas.addEventListener('pointermove', pointerMove, options)
  canvas.addEventListener('pointerup', up, options)
  canvas.addEventListener('pointercancel', up, options)
  canvas.addEventListener('lostpointercapture', up, options)
  canvas.addEventListener('wheel', wheel, options)
  canvas.addEventListener('click', click, options)
  canvas.addEventListener('dblclick', place, options)
  window.addEventListener('blur', finish, options)
  return {
    placement(pointer?: Pick<MouseEvent, 'clientX' | 'clientY'>): Placement | undefined {
      const rect = canvas.getBoundingClientRect()
      const hit = cast(pointer ?? { clientX: rect.x + rect.width / 2, clientY: rect.y + rect.height / 2 })
      if (!hit) return
      const p = hit.point
      const { x, y } = position(...surfacePoint(model, p.x, p.y, p.z))
      return { x, y, angle: upright(x, y) }
    },
    update(state?: VehicleEdit) {
      if (edit && !state) {
        finish()
        canvas.style.cursor = 'grab'
        firstSelection = downSelection = undefined
      }
      edit = state
      if (state?.layers.some((l) => !l.stitch && editable(l))) loadIslands()
    },
    dispose() {
      lifetime.abort()
      finish()
    },
  }
}
