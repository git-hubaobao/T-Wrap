import * as T from 'three'

// Front overhang, wheelbase, rear overhang and roof height, in millimetres.
// See docs/templates.md for manual editions, rounding and suspension choices.
export const referenceDimensions: Record<string, [number, number, number, number]> = {
  model3: [841, 2875, 978, 1445],
  'model3-2024-base': [868, 2875, 977, 1440],
  'model3-2024-performance': [872, 2875, 978, 1431],
  modely: [875, 2890, 986, 1624],
  'modely-2025-base': [893, 2890, 1011, 1621],
  'modely-2025-premium': [889, 2890, 1011, 1624],
  'modely-2025-performance': [895, 2890, 1011, 1611],
  'modely-l': [889, 3040, 1040, 1664],
  'models-2021': [961, 2960, 1100, 1430],
  'models-2025-plaid': [963, 2960, 1123, 1430],
  'modelx-2021': [988, 2965, 1104, 1680],
  cybertruck: [878.3, 3635, 1169.6, 1788],
}

// Return the displacement at x and its derivative for the inverse transpose.
// Keep the tyres round by moving the entire wheel well as a rigid unit.
function transition(x: number, lo: number, hi: number, delta: number, out: T.Vector2) {
  const t = T.MathUtils.clamp((x - lo) / (hi - lo), 0, 1)
  return out.set(delta * t * t * (3 - 2 * t), delta * 6 * t * (1 - t) / (hi - lo))
}

export function fitBody(car: T.Group, model: string) {
  const [nose, span, tail, roof] = referenceDimensions[model].map(mm => mm / 1000)
  const bounds = new T.Box3()
  const tyres = [new T.Box3(), new T.Box3()]
  const point = new T.Vector3()
  const meshes: T.Mesh[] = []
  car.updateMatrixWorld(true)
  car.traverse(mesh => {
    if (!(mesh instanceof T.Mesh)) return
    meshes.push(mesh)
    const p = mesh.geometry.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      point.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld)
      bounds.expandByPoint(point)
      if (point.y < 0.055 && Math.abs(point.z) > 0.5 && Math.abs(point.x) > 0.9)
        tyres[point.x > 0 ? 1 : 0].expandByPoint(point)
    }
  })
  if (tyres.some(t => t.isEmpty())) throw Error('无法定位车轴')
  const [rear, front] = tyres.map(t => t.getCenter(point).x)
  const rearShift = tail - (nose + span + tail) / 2 - rear
  const wheelShift = span - (front - rear)
  const hoodShift = nose - (bounds.max.x - front)
  const trunkShift = rear - bounds.min.x - tail
  const roofShift = roof - (bounds.max.y - bounds.min.y)
  const radius = model === 'cybertruck' ? 0.47 : 0.4
  const dx = new T.Vector2(), dy = new T.Vector2()
  const normal = new T.Vector3()
  // A loader may instance the same geometry at several wheel positions.
  // Copy before editing so a transformed instance never feeds another one.
  const seen = new Set<T.BufferGeometry>()
  for (const mesh of meshes) {
    if (seen.has(mesh.geometry)) mesh.geometry = mesh.geometry.clone()
    seen.add(mesh.geometry)
  }
  for (const mesh of meshes) {
    const geometry = mesh.geometry
    const world = mesh.matrixWorld
    const local = world.clone().invert()
    const toWorld = new T.Matrix3().getNormalMatrix(world)
    const toLocal = new T.Matrix3().getNormalMatrix(local)
    const p = geometry.getAttribute('position')
    const n = geometry.getAttribute('normal')
    // A moved bumper can exceed the original quantized accessor range.
    const positions = new Float32Array(p.count * 3)
    const normals = n && new Float32Array(n.count * 3)
    for (let i = 0; i < p.count; i++) {
      point.fromBufferAttribute(p, i).applyMatrix4(world)
      const x = point.x
      if (x < rear) transition(x, rear - radius, bounds.min.x, trunkShift, dx)
      else if (x > front) {
        transition(x, front + radius, bounds.max.x, hoodShift, dx)
        dx.x += wheelShift
      } else transition(x, rear + radius, front - radius, wheelShift, dx)
      transition(point.y, radius * 2, bounds.max.y, roofShift, dy)
      point.x += rearShift + dx.x
      point.y += dy.x - bounds.min.y
      point.applyMatrix4(local).toArray(positions, i * 3)
      if (normals) {
        normal.fromBufferAttribute(n, i).applyMatrix3(toWorld)
        normal.x /= 1 + dx.y
        normal.y /= 1 + dy.y
        normal.applyNormalMatrix(toLocal).toArray(normals, i * 3)
      }
    }
    geometry.setAttribute('position', new T.BufferAttribute(positions, 3))
    if (normals) geometry.setAttribute('normal', new T.BufferAttribute(normals, 3))
    geometry.boundingBox = geometry.boundingSphere = null
  }
  return car
}
