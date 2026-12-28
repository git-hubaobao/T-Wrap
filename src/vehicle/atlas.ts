import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { loadMask } from '../templates'
import { release } from './studio'
import { surfacePoint } from './surfacePoint'
import { pickup, sedan } from './surfaces'

export type Atlas = { x: Float32Array; y: Float32Array }
const size = 1024
const count = size * size
const cache = new Map<string, { pending: Promise<Atlas>; ready?: Atlas }>()

// The preview uses a top-left texture origin (flipY=false). Sample the same
// texel centers, respecting the indexed material groups on the truck.
function rasterize(model: string, car: T.Group, paint: T.Material, atlas: Atlas, priority: Float32Array) {
  const a = new T.Vector3()
  const b = new T.Vector3()
  const c = new T.Vector3()
  const normal = new T.Vector3()
  const center = new T.Vector3()
  const halfLength = model === 'cybertruck' ? 2.84 : 2.36
  car.updateMatrixWorld(true)
  car.traverse((mesh) => {
    if (!(mesh instanceof T.Mesh)) return
    const geo: T.BufferGeometry = mesh.geometry
    const pos = geo.getAttribute('position')
    const uv = geo.getAttribute('uv')
    const index = geo.index
    const groups = Array.isArray(mesh.material)
      ? geo.groups.filter((group) => mesh.material[group.materialIndex ?? 0] === paint)
      : mesh.material === paint
        ? [{ start: 0, count: index?.count ?? pos.count }]
        : []

    for (const group of groups) {
      for (let i = group.start; i < group.start + group.count; i += 3) {
        const ia = index ? index.getX(i) : i
        const ib = index ? index.getX(i + 1) : i + 1
        const ic = index ? index.getX(i + 2) : i + 2
        const u = uv.getX(ia) * size - 0.5
        const v = uv.getY(ia) * size - 0.5
        const du = uv.getX(ib) * size - 0.5 - u
        const dv = uv.getY(ib) * size - 0.5 - v
        const eu = uv.getX(ic) * size - 0.5 - u
        const ev = uv.getY(ic) * size - 0.5 - v
        const det = du * ev - dv * eu
        if (Math.abs(det) < 1e-6) continue
        const left = Math.max(0, Math.ceil(u + Math.min(0, du, eu)))
        const right = Math.min(size - 1, Math.floor(u + Math.max(0, du, eu)))
        const top = Math.max(0, Math.ceil(v + Math.min(0, dv, ev)))
        const bottom = Math.min(size - 1, Math.floor(v + Math.max(0, dv, ev)))
        if (left > right || top > bottom) continue

        a.fromBufferAttribute(pos, ia).applyMatrix4(mesh.matrixWorld)
        b.fromBufferAttribute(pos, ib).applyMatrix4(mesh.matrixWorld).sub(a)
        c.fromBufferAttribute(pos, ic).applyMatrix4(mesh.matrixWorld).sub(a)
        normal.crossVectors(b, c)
        const area = normal.length()
        // Reject degenerate faces and tiny triangles stretched across a UV seam.
        if (area < 1e-11 || Math.abs(det) > area * 1_000_000) continue
        normal.multiplyScalar(1 / area)
        center
          .copy(a)
          .addScaledVector(b, 1 / 3)
          .addScaledVector(c, 1 / 3)
        // Prefer the outside skin to folded door returns and inward-facing trim.
        // A rounded box approximates the normal of the body at this position.
        const nx = (center.x / halfLength) ** 5
        const ny = ((center.y - 0.55) / 0.8) ** 3
        const nz = center.z ** 5
        const facing =
          (normal.x * nx + normal.y * ny + normal.z * nz) / Math.max(0.01, Math.hypot(nx, ny, nz))
        const score = 2 + facing + 0.15 * Math.max(Math.abs(nx), Math.abs(ny), Math.abs(nz))
        for (let row = top; row <= bottom; row++) {
          for (let col = left; col <= right; col++) {
            const k = row * size + col
            if (priority[k] >= score) continue
            const s = ((col - u) * ev - (row - v) * eu) / det
            const t = ((row - v) * du - (col - u) * dv) / det
            if (s < -1e-6 || t < -1e-6 || s + t > 1.000001) continue
            const [x, y] = surfacePoint(
              model,
              a.x + s * b.x + t * c.x,
              a.y + s * b.y + t * c.y,
              a.z + s * b.z + t * c.z,
            )
            priority[k] = score
            atlas.x[k] = x
            atlas.y[k] = y
          }
        }
      }
    }
  })
}

// Grow all boundaries together. Keep each template island and its transparent
// bleed isolated, including the narrow gaps between doors and rocker panels.
function extend({ x, y }: Atlas, priority: Float32Array, labels: Int32Array, truck: boolean) {
  const queue = new Uint32Array(count)
  let end = 0
  for (let i = 0; i < count; i++) {
    if (!priority[i]) continue
    queue[end++] = i
  }
  if (!end) throw Error('未找到车漆表面，无法生成连续坐标')
  let isolated = true
  function grow(from: number, to: number) {
    if (priority[to] || (isolated && labels[from] !== labels[to])) return
    // Continue the artwork into unmodelled margins instead of streaking a
    // single boundary texel over a whole band. Taper far from measured UVs.
    const depth = 1 - Math.min(0, priority[from])
    priority[to] = -depth
    const rate = 0.85 / (1 + (depth / 32) ** 2)
    const du = ((to % size) - (from % size)) * rate
    const dv = ((to >> 10) - (from >> 10)) * rate
    x[to] = Math.min(1023.5, Math.max(0.5, x[from] + (truck ? -dv : du)))
    y[to] = Math.min(1023.5, Math.max(0.5, y[from] + (truck ? du : dv)))
    queue[end++] = to
  }
  function fill() {
    for (let head = 0; head < end; head++) {
      const i = queue[head]
      if (i % size) grow(i, i - 1)
      if ((i + 1) % size) grow(i, i + 1)
      if (i >= size) grow(i, i - size)
      if (i < count - size) grow(i, i + size)
    }
  }
  fill()
  // Only completely unrepresented islands may borrow the nearest boundary.
  if (end < count) {
    isolated = false
    fill()
  }
  // Smooth stair steps in the extension, without moving a single mesh sample
  // or averaging discontinuous coordinates where two projections meet.
  const offsets = [-size, -1, 1, size]
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 0; j < end; j++) {
      const i = queue[pass ? end - j - 1 : j]
      if (priority[i] > 0) continue
      let sx = x[i]
      let sy = y[i]
      let n = 1
      for (const offset of offsets) {
        const k = i + offset
        if (labels[k] !== labels[i] || (offset === -1 && !(i % size)) || (offset === 1 && !(k % size)))
          continue
        if (Math.abs(x[k] - x[i]) > 32 || Math.abs(y[k] - y[i]) > 32) continue
        sx += x[k]
        sy += y[k]
        n++
      }
      x[i] = sx / n
      y[i] = sy / n
    }
  }
}

async function build(model: string): Promise<Atlas> {
  // parts imports the editor, which can read the atlas during hit testing.
  const [mask, { regions }] = await Promise.all([loadMask(model), import('../parts')])
  const truck = model === 'cybertruck'
  const url = import.meta.env.BASE_URL + 'vehicle/' + (truck ? 'truck' : 'model') + '.glb'
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url)
  const paint = new T.MeshBasicMaterial()
  const atlas = { x: new Float32Array(count), y: new Float32Array(count) }
  const priority = new Float32Array(count)
  let car: T.Group | undefined
  try {
    car = truck ? pickup(scene, paint) : sedan(scene, paint, model)
    rasterize(model, car, paint, atlas, priority)
  } finally {
    release(car ?? scene)
    if (!car) paint.dispose()
  }
  extend(atlas, priority, regions(mask).labels, truck)
  return atlas
}

// Share in-flight requests. Never retain a failed load or more than two maps.
export async function loadAtlas(model: string): Promise<Atlas> {
  const entry = cache.get(model) ?? { pending: build(model) }
  cache.delete(model)
  cache.set(model, entry)
  if (cache.size > 2) cache.delete(cache.keys().next().value!)
  try {
    entry.ready = await entry.pending
    return entry.ready
  } catch (error) {
    if (cache.get(model) === entry) cache.delete(model)
    throw error
  }
}

export function peekAtlas(model: string): Atlas | undefined {
  return cache.get(model)?.ready
}
