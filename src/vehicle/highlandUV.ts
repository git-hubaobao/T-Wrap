import * as T from 'three'
import { loadMask } from '../templates'
import { paintParts } from './paintParts'

// One interior texel on each official island, independent of component ordering.
// The rocker and rear quarter form one long island with a narrow waist.
const anchors = [
  [513, 282], [512, 82], [512, 922], [513, 709], [512, 810],
  [159, 197, 871, 196], [162, 435, 866, 435], [170, 651, 858, 651],
  [181, 858, 848, 858], [269, 588, 762, 586], [55, 480, 975, 480], [348, 440, 677, 440],
]
const size = 1024
const horizontal = new Set([1, 2, 3, 4, 5])
const at = (x: number, y: number) => Math.floor(x) + size * Math.floor(y)
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

// Coordinates used only to fit each measured mesh cross-section to its own
// template outline. For the doors retain the legacy coordinates in the interior.
function coordinates(part: number, x: number, y: number, z: number) {
  const d = Math.abs(z)
  switch (part) {
    case 1: return [z, -x]
    case 2: return [z * (1 + Math.max(0, 2.36 - x)), y]
    case 3: return [z * (1 + Math.max(0, x + 2.36)), -y]
    case 4: return [z, -y - 0.39 * x]
    case 5: return [z, -y]
    case 6: return [-x + 0.35 * d - 0.18 * y, y - 0.67 * d]
    case 9: return [-x + 0.04 * y, y - 0.55 * d]
    case 10: return [-x, -d]
    case 11: return [-x, y + 0.25 * d]
    case 12: return [-x, -d]
    default: return [-x, y]
  }
}

// Track both ends of a section. Interpolate along triangle edges to include
// sections that pass through a face without touching any of its vertices.
function outline(length: number) {
  const low = new Float32Array(length).fill(Infinity)
  const high = new Float32Array(length).fill(-Infinity)
  function put(i: number, value: number) {
    low[i] = Math.min(low[i], value)
    high[i] = Math.max(high[i], value)
  }
  return { low, high, put }
}

export async function refineHighland(car: T.Group, paint: T.Material, model: string): Promise<T.Group> {
  const [mask, { regions }] = await Promise.all([loadMask(model), import('../parts')])
  const { data, labels } = regions(mask)
  const body = car.children.find((mesh) => mesh instanceof T.Mesh && mesh.material === paint) as T.Mesh
  if (!body) throw Error('未找到 Model 3 2024+ 车漆面')
  const { position, uv } = body.geometry.attributes
  const byIsland = new Map<number, number>()
  const sections = new Map<number, ReturnType<typeof outline>>()
  for (const [index, row] of anchors.entries()) {
    for (let offset = 0; offset < row.length; offset += 2) {
      const key = (index + 1) * 2 + offset / 2
      const island = labels[at(row[offset], row[offset + 1])]
      if (!byIsland.has(island)) byIsland.set(island, key)
      sections.set(key, outline(size))
    }
  }
  const panelAt = (x: number, y: number) => {
    const key = byIsland.get(labels[at(x, y)])
    if (key === undefined) throw Error('无法匹配 Model 3 2024+ 模板板件')
    return (key >> 1) === 9 && y < 730 ? key + 4 : key
  }
  for (let i = 0; i < labels.length; i++) {
    if (data[4 * i + 3] < 128) continue
    const x = i % size, y = i >> 10
    const key = panelAt(x, y)
    const target = sections.get(key)!
    if (horizontal.has(key >> 1)) target.put(x, y)
    else target.put(y, x)
  }
  const order = new Map<number, number[]>()
  car.updateMatrixWorld(true)
  const p = new T.Vector3()
  const a = new Float32Array(position.count)
  const b = new Float32Array(position.count)
  let segment = 0
  for (let i = 0; i < position.count; i += 3) {
    if (i / 3 === paintParts[segment + 2]) segment += 2
    p.fromBufferAttribute(position, i).applyMatrix4(body.matrixWorld)
    const right = p.z > 0
    let part = paintParts[segment + 1]
    if (!part) {
      // Unassigned seam faces already have an approximate panel UV.
      const u = uv.getX(i) * size
      const v = uv.getY(i) * size
      part = panelAt(u, v) >> 1
    }
    const key = part * 2 + Number(right && anchors[part - 1].length === 4)
    if (!order.has(key)) order.set(key, [])
    order.get(key)!.push(i)
    for (let j = i; j < i + 3; j++) {
      p.fromBufferAttribute(position, j).applyMatrix4(body.matrixWorld)
      const [along, cross] = coordinates(part, p.x, p.y, p.z)
      a[j] = along
      b[j] = cross
    }
  }

  for (const [key, faces] of order) {
    const part = key >> 1
    const flip = key % 2 === 1
    const row = anchors[part - 1]
    const offset = flip ? 2 : 0
    const island = labels[at(row[offset], row[offset + 1])]
    const across = horizontal.has(part)
    const source = outline(size)
    const target = sections.get(key)!
    let top = 0, bottom = size - 1, min = Infinity, max = -Infinity
    while (top < size && target.low[top] === Infinity) top++
    while (bottom >= 0 && target.low[bottom] === Infinity) bottom--
    if (bottom <= top + 2) throw Error('Model 3 2024+ 模板板件不完整')
    for (const i of faces) {
      min = Math.min(min, a[i], a[i + 1], a[i + 2])
      max = Math.max(max, a[i], a[i + 1], a[i + 2])
    }
    const line = (j: number) => top + ((a[j] - min) / (max - min)) * (bottom - top)
    for (const i of faces) {
      for (let j = i; j < i + 3; j++) {
        const k = j === i + 2 ? i : j + 1
        const from = line(j), to = line(k)
        source.put(Math.round(from), b[j])
        for (let s = Math.ceil(Math.min(from, to)); s < Math.max(from, to); s++)
          source.put(s, b[j] + (b[k] - b[j]) * ((s - from) / (to - from)))
      }
    }
    function inside(x: number, y: number) {
      const i = at(x, y)
      return labels[i] === island && data[4 * i + 3] >= 128
    }
    for (const i of faces) {
      for (let j = i; j < i + 3; j++) {
        const along = clamp(line(j), top + 1, bottom - 1)
        const s = Math.round(along)
        const t = clamp((b[j] - source.low[s]) / Math.max(0.0001, source.high[s] - source.low[s]), 0, 1)
        const span = target.high[s] - target.low[s]
        const cross = target.low[s] + Math.min(0.65, span / 2) + (flip ? 1 - t : t) * Math.max(0, span - 1.3)
        let x = (across ? along : cross) + 0.5
        let y = (across ? cross : along) + 0.5
        if (part === 7 || part === 8) {
          const u = uv.getX(j) * size, v = uv.getY(j) * size
          // Project only outlying seam vertices onto the nearest point of
          // this door's outline. Keep lettering inside either door untouched.
          const nearArch = part === 8 && v > 640
          if (nearArch) {
            const blend = T.MathUtils.smoothstep(v, 640, 705)
            x = u + blend * (x - u)
            y = v + blend * (y - v)
          } else {
            x = u
            y = v
          }
          if (!inside(x, y)) {
            const initialX = x, initialY = y
            let best = Infinity
            for (let row = top; row <= bottom; row++) {
              const col = clamp(initialX, target.low[row] + 0.5, target.high[row] + 0.5)
              const distance = (initialY - row - 0.5) ** 2 + (initialX - col) ** 2
              if (distance >= best) continue
              best = distance
              x = col
              y = row + 0.5
            }
          }
        }
        // Concave islands can have several separate strips on a scanline.
        if (!inside(x, y)) {
          for (let r = 1; r <= span; r++) {
            const dx = across ? 0 : r, dy = across ? r : 0
            if (inside(x + dx, y + dy)) {
              x += dx
              y += dy
              break
            }
            if (inside(x - dx, y - dy)) {
              x -= dx
              y -= dy
              break
            }
          }
        }
        uv.setXY(j, x / size, y / size)
      }
      // Clip the longest edges that cut across the window, wheel well or lights.
      // The Highland paint mesh is non-indexed so these UV edits stay local.
      // Moving an endpoint changes the adjacent edge. Recheck edited faces once.
      let edges = 3
      for (let edge = 0; edge < edges; edge++) {
        const j = i + (edge % 3), k = i + ((edge + 1) % 3)
        const x = uv.getX(j) * size, y = uv.getY(j) * size
        const dx = uv.getX(k) * size - x, dy = uv.getY(k) * size - y
        const steps = Math.ceil(Math.hypot(dx, dy))
        let first = 0, last = 0
        for (let m = 1; m < steps; m++) {
          if (!inside(x + dx * m / steps, y + dy * m / steps)) {
            if (!first) first = m
            last = m
          }
        }
        if (!first) continue
        edges = 6
        const moveStart = first < steps - last
        const fraction = (moveStart ? last + 1 : first - 1) / steps
        uv.setXY(moveStart ? j : k, (x + dx * fraction) / size, (y + dy * fraction) / size)
      }
    }
  }
  return car
}
