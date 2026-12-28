import * as T from 'three'
import { paintParts } from './paintParts'
import { truckParts } from './truckParts'

// Pixel landmarks on each 1024-square editing surface. The meshes are independent
// CC BY models, so each panel needs an approximate projection into Tesla's layout.
type Box = [number, number, number, number]
type Layout = {
  deck: Box
  hood: Box
  front: Box
  rear: Box
  rearRight?: Box
  continuousHatch?: boolean
  tail: Box
  mirror: Box
  wing: Box
  door: Box
  back: Box
  quarter: Box
  rail: Box
  right: number
  offset?: number
}
const highland: Layout = {
  deck: [393, 787, 632, 835],
  hood: [367, 161, 659, 406],
  front: [240, 23, 789, 158],
  rear: [253, 846, 771, 1012],
  tail: [364, 670, 663, 779],
  mirror: [309, 421, 379, 459],
  wing: [41, 37, 248, 301],
  door: [92, 318, 233, 559],
  back: [89, 552, 247, 782],
  quarter: [28, 684, 259, 952],
  rail: [258, 305, 281, 848],
  right: 1029,
}
const modelS: Layout = {
  deck: [397, 862, 626, 919],
  hood: [375, 129, 648, 372],
  front: [265, 18, 757, 144],
  rear: [282, 913, 742, 1019],
  tail: [366, 782, 658, 857],
  mirror: [279, 311, 337, 350],
  wing: [114, 94, 254, 306],
  door: [114, 295, 237, 485],
  back: [114, 482, 256, 668],
  quarter: [109, 614, 298, 885],
  rail: [334, 256, 394, 659],
  right: 1027,
  offset: 2,
}
const juniper: Layout = {
  hood: [375, 110, 645, 339],
  front: [245, 8, 777, 118],
  deck: [396, 939, 631, 1014],
  rear: [55, 885, 174, 1014],
  rearRight: [853, 888, 969, 1017],
  tail: [357, 874, 664, 930],
  mirror: [272, 368, 342, 407],
  wing: [111, 114, 332, 367],
  door: [82, 348, 259, 595],
  back: [69, 570, 235, 792],
  quarter: [124, 779, 265, 950],
  rail: [342, 346, 389, 811],
  right: 1020,
  offset: 2,
}
const layouts: Record<string, Layout> = {
  'model3-2024-base': highland,
  'model3-2024-performance': { ...highland, front: [251, 18, 774, 147] },
  model3: {
    hood: [368, 175, 656, 399],
    front: [275, 25, 749, 166],
    rear: [271, 899, 756, 1018],
    continuousHatch: true,
    tail: [366, 743, 655, 822],
    deck: [396, 822, 628, 897],
    mirror: [239, 432, 306, 467],
    wing: [80, 131, 278, 376],
    door: [74, 379, 212, 612],
    back: [69, 608, 217, 830],
    quarter: [28, 714, 235, 988],
    rail: [277, 171, 385, 680],
    right: 1030,
    offset: -2,
  },
  'models-2021': modelS,
  'models-2025-plaid': { ...modelS, front: [286, 7, 734, 143], rear: [281, 909, 743, 1007] },
  'modelx-2021': {
    deck: [410, 905, 614, 964],
    hood: [377, 97, 647, 285],
    front: [295, 4, 727, 127],
    rear: [302, 960, 722, 1016],
    tail: [386, 800, 638, 899],
    mirror: [304, 272, 361, 307],
    wing: [172, 146, 291, 312],
    door: [173, 311, 298, 500],
    back: [175, 496, 318, 696],
    quarter: [226, 687, 342, 863],
    rail: [364, 270, 415, 543],
    right: 1024,
  },
  modely: {
    hood: [361, 151, 663, 393],
    front: [254, 8, 771, 149],
    rear: [252, 944, 771, 1018],
    continuousHatch: true,
    tail: [348, 763, 676, 845],
    deck: [386, 845, 638, 941],
    mirror: [222, 406, 298, 448],
    wing: [27, 9, 254, 287],
    door: [29, 283, 206, 545],
    back: [28, 534, 223, 769],
    quarter: [104, 762, 264, 947],
    rail: [322, 140, 357, 632],
    right: 1027,
  },
  'modely-2025-base': {
    hood: [375, 103, 645, 306],
    front: [267, 6, 751, 97],
    rear: [138, 839, 257, 965],
    rearRight: [767, 847, 885, 973],
    tail: [370, 880, 654, 935],
    deck: [407, 940, 623, 1019],
    mirror: [312, 368, 375, 402],
    wing: [157, 103, 332, 342],
    door: [153, 343, 298, 561],
    back: [150, 555, 310, 751],
    quarter: [206, 745, 337, 900],
    rail: [372, 330, 419, 758],
    right: 1030,
    offset: 6,
  },
  'modely-2025-premium': juniper,
  'modely-2025-performance': {
    ...juniper,
    front: [220, 3, 802, 127],
    rear: [48, 877, 164, 1013],
    rearRight: [860, 875, 973, 1015],
  },
  'modely-l': {
    hood: [374, 149, 652, 383],
    front: [240, 22, 788, 131],
    rear: [241, 896, 382, 1016],
    rearRight: [649, 897, 790, 1016],
    deck: [394, 910, 639, 998],
    tail: [363, 837, 663, 890],
    mirror: [209, 262, 281, 303],
    wing: [30, 14, 244, 277],
    door: [26, 277, 190, 522],
    back: [22, 516, 211, 737],
    quarter: [117, 739, 284, 941],
    rail: [245, 157, 365, 660],
    right: 1031,
    offset: 2,
  },
}

const clamp = (v: number) => Math.min(0.99, Math.max(0.01, v))
const lerp = (a: number, b: number, t: number) => a + (b - a) * clamp(t)
function panel(x: number, y: number, z: number) {
  const side = Math.abs(z)
  if (side > 3.1 && y > 3.34 && x > -3.3 && x < -2.39) return 'mirror'
  if (x > -0.48 - 0.73 * (side / 2.7) ** 2 && y > 3.06 - 0.252 * x - 0.022 * side && side < 2.52 - 0.31 * x)
    return 'hood'
  if (x > 2.2 || (x > 1.15 && y < 2.33 && x + 0.25 * y > 1.97)) return 'front'
  if (x < -11.7 && y > 2.44 && side < 2.86) return 'tail'
  if (x < -11.95 && y < 2.96) return 'rear'
  if (y > 3.58 + Math.max(0, Math.min(0.34, (-x - 6) * 0.085)) && x > -11.7) return 'rail'
  if (x > -1.84) return 'wing'
  if (y < 0.88 && x > -9.55) return 'rocker'
  if (x > -6.06) return 'door'
  if (x > -9.8 + Math.max(0, 2.65 - y) * 0.64) return 'back'
  return 'quarter'
}

const regions = [
  undefined,
  'hood',
  'front',
  'rear',
  'tail',
  'deck',
  'wing',
  'door',
  'back',
  'quarter',
  'rail',
  'rocker',
  'mirror',
] as const

function project(
  shape: Layout,
  key: Exclude<(typeof regions)[number], undefined>,
  x: number,
  y: number,
  z: number,
  rightCorner: boolean,
  heightScale: number,
) {
  const { right, offset = 0 } = shape
  let u = 0,
    v = 0
  // The proxy hatch is shallower than several templates. Preserve the aspect
  // ratio of its center emblem while still reaching both tail light corners.
  const hatchU = (bounds: Box, rateAtEdge = 0.18) => {
    const [l, top, r, bottom] = bounds
    const density = ((bottom - top) * 1.22) / heightScale
    const rate = Math.max(rateAtEdge, density / (r - l))
    const pivot = 0.2 / rate
    const d = Math.abs(z)
    const delta = d < pivot ? d * rate : 0.2 + (0.3 * (d - pivot)) / (0.5 / rateAtEdge - pivot)
    return Math.sign(z) * delta
  }
  const box = (bounds: Box, h: number, t: number, side = false) => {
    u = lerp(bounds[0], bounds[2], h)
    v = lerp(bounds[1], bounds[3], t)
    if (side && z > 0) {
      u = right - u
      v += offset
    }
  }
  switch (key) {
    case 'hood': {
      const t = clamp((3.18 - x - 0.22 * z * z) / (3.66 - 0.126 * z * z))
      box(shape.hood, 0.5 + z * 0.185, 0.035 + 0.82 * t + 0.13 * (z / 2.65) ** 2)
      break
    }
    case 'front':
      box(shape.front, 0.5 + z * 0.105 + Math.sign(z) * Math.max(0, 3.18 - x) * 0.107, (y - 0.39) / 1.94)
      break
    case 'rear': {
      // Newer Y templates only have two isolated painted bumper corners.
      const horizontal = z * 0.107 + Math.sign(z) * Math.max(0, x + 13.7) * 0.092
      if (shape.rearRight) {
        box(
          rightCorner ? shape.rearRight : shape.rear,
          (rightCorner ? 0 : 1) + 2 * horizontal,
          (2.68 - y) / 2.31,
        )
      } else {
        box(shape.rear, 0.5 + horizontal, (2.68 - y) / 2.31)
      }
      break
    }
    case 'deck': {
      // Classic 3 and Y share a single hatch island. Keep horizontal
      // scale continuous across the physical seam of the proxy mesh.
      const offset = shape.continuousHatch
        ? (hatchU(shape.tail) * (shape.tail[2] - shape.tail[0])) / (shape.deck[2] - shape.deck[0])
        : hatchU(shape.deck, 0.216)
      box(shape.deck, 0.5 + offset, (3.06 - y) * 1.22)
      break
    }
    case 'tail':
      // Glass cutouts occupy much of the nominal hatch bounds. Remap the
      // painted portion between the spoiler edge and lower deck seam.
      box(shape.tail, 0.5 + hatchU(shape.tail), (3.85 - y) * 1.22 - (x + 13.7) * 0.055)
      break
    case 'wing':
      box(shape.wing, (y - 0.47) / 2.95, (2.79 - x) / 4.64, true)
      break
    case 'rail':
      box(shape.rail, 0.43 + (y - 4) * 0.2, (-x - 1.36) / 10.5, true)
      break
    case 'rocker': {
      const [a, b, c, d] = shape.door
      box(
        [a - (c - a) * 0.41, b, a - (c - a) * 0.1, d + (d - b) * 0.9],
        (y - 0.46) / 0.45,
        (-x - 1.84) / 7.8,
        true,
      )
      break
    }
    case 'door':
      box(shape.door, (y - 0.79) / (2.45 - 0.055 * (x + 1.84)), (-x - 1.84) / 4.22, true)
      break
    case 'back':
      box(shape.back, (y - 0.87) / (2.59 - 0.074 * (x + 6.06)), (-x - 6.06) / 3.85, true)
      break
    case 'quarter':
      box(shape.quarter, (y - 0.64) / 3.17, (-x - 8.23) / 4.7, true)
      break
    case 'mirror':
      box(shape.mirror, (3.92 - Math.abs(z)) / 0.72, (-x - 2.42) / 0.81, true)
      break
  }
  return [u / 1024, v / 1024]
}

function toWorld(mesh: T.Mesh) {
  const geo = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()
  geo.applyMatrix4(mesh.matrixWorld)
  mesh.geometry.dispose()
  return geo
}
function bodyUV(geo: T.BufferGeometry, model: string, heightScale: number) {
  const shape = layouts[model] || highland
  const v = geo.getAttribute('position'),
    uv = new T.BufferAttribute(new Float32Array(v.count * 2), 2)
  let segment = 0
  for (let i = 0; i < v.count; i += 3) {
    if (i / 3 === paintParts[segment + 2]) segment += 2
    const centerZ = (v.getZ(i) + v.getZ(i + 1) + v.getZ(i + 2)) / 3 - 9.93
    const key =
      regions[paintParts[segment + 1]] ||
      panel(
        (v.getX(i) + v.getX(i + 1) + v.getX(i + 2)) / 3,
        (v.getY(i) + v.getY(i + 1) + v.getY(i + 2)) / 3,
        centerZ,
      )
    // The two bumper UV islands are far apart. All three vertices must
    // sample the same island, even when the face straddles the center line.
    for (let j = i; j < i + 3; j++) {
      const [u, w] = project(shape, key, v.getX(j), v.getY(j), v.getZ(j) - 9.93, centerZ > 0, heightScale)
      uv.setXY(j, u, w)
    }
  }
  geo.setAttribute('uv', uv)
}

// Convert all vertices once into the same world space, keeping the door and
// lamp trim in the original model. Forward is +X and the driver side is -Z.
export function sedan(root: T.Group, paint: T.Material, model: string) {
  const sy = model.startsWith('modely')
    ? 1.15
    : model.startsWith('modelx')
      ? 1.19
      : model.startsWith('models')
        ? 0.958
        : 1
  const car = new T.Group()
  root.updateMatrixWorld()
  root.traverse((mesh) => {
    if (!(mesh instanceof T.Mesh)) return
    const id = Number(mesh.name.slice(7)) - 2
    const mat = mesh.material as T.MeshStandardMaterial
    const swap = (material: T.Material) => {
      mat.dispose()
      mesh.material = material
    }
    if (id === 9) {
      mesh.geometry = toWorld(mesh)
      bodyUV(mesh.geometry, model, 2 * sy - 1)
      swap(paint)
    } else {
      mesh.geometry.applyMatrix4(mesh.matrixWorld)
      if (id === 8 || id === 5 || id === 7) {
        mat.color.set('#131820')
        mat.metalness = 0.29
        mat.roughness = 0.12
        mat.opacity = id === 8 ? 0.93 : 0.79
        mat.transparent = true
        mat.depthWrite = false
        mat.side = T.FrontSide
        mat.envMapIntensity = 0.68
      } else if (id === 11 || id === 12) {
        mat.color.set('#101117')
        mat.roughness = 0.55
      } else if (id === 13) {
        mat.color.set('#a3a7b1')
        mat.roughness = 0.31
        mat.metalness = 0.94
      } else if (id === 14) {
        mat.color.set('#a90b12')
        mat.emissive.set('#f72217')
        mat.emissiveIntensity = 0.52
      } else if (id === 10) {
        mat.roughness = 0.21
        mat.metalness = 0.9
        const lens = mesh.geometry.getAttribute('position')
        const colors = new T.BufferAttribute(new Float32Array(lens.count * 3), 3)
        for (let j = 0; j < lens.count; j++) {
          const lamp = lens.getX(j) > 1.2 && Math.abs(lens.getZ(j) - 9.93) > 1.6
          const c = lamp ? 4 : 1
          colors.setXYZ(j, c, c, c)
        }
        mesh.geometry.setAttribute('color', colors)
        mat.vertexColors = true
        mat.emissive.set('#f5fbff')
        mat.emissiveIntensity = 0.42
      } else if (id === 17) {
        mat.roughness = 0.87
        mat.color.set('#888a91')
        mat.metalness = 0.09
      }
    }
    if (sy !== 1) {
      // Keep the tread, rims and wheel arches circular on the taller silhouettes.
      const pos = mesh.geometry.getAttribute('position')
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i)
        pos.setY(i, y + Math.max(0, y - 2.64) * (sy - 1) * 2)
      }
      mesh.geometry.computeBoundingSphere()
    }
    car.add(new T.Mesh(mesh.geometry, mesh.material))
  })

  const s = 4.72 / 17.513
  car.scale.setScalar(s)
  car.position.set(5.266 * s, 0, -9.93 * s)
  return car
}

export function pickup(root: T.Group, paint: T.Material) {
  root.updateMatrixWorld()
  const source = root.getObjectByName('desirefxme_001') as T.Mesh
  const geo = toWorld(source),
    p = geo.getAttribute('position'),
    uv = geo.getAttribute('uv')
  root.traverse((o) => {
    if (o instanceof T.Mesh) {
      o.material.dispose()
      if (o !== source) o.geometry.dispose()
    }
  })
  const dark = new T.MeshStandardMaterial({ color: '#22242a', roughness: 0.59, metalness: 0.23 })
  const glass = new T.MeshStandardMaterial({ color: '#151c24', roughness: 0.13, metalness: 0.46 })
  const rubber = new T.MeshStandardMaterial({ color: '#14151a', roughness: 0.86 })
  const wheel = new T.MeshStandardMaterial({ color: '#61636b', metalness: 0.92, roughness: 0.38 })
  const led = new T.MeshBasicMaterial({ color: '#f9ffff' })
  const red = new T.MeshBasicMaterial({ color: '#fc1725' })
  const indices: number[][] = Array.from({ length: 7 }, () => [])
  let segment = 0
  for (let i = 0; i < p.count; i += 3) {
    if (i / 3 === truckParts[segment + 2]) segment += 2
    let part = truckParts[segment + 1]
    const x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3 - 0.357
    const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3
    const z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3
    if (part === 10)
      part = Math.abs(x) > 0.48 && Math.abs(x) < 0.626 && y > 0.441 && y < 1.6 && z > -2.75 ? 1 : 0
    indices[part < 5 ? (part === 0 ? 0 : 1) : part - 3].push(i, i + 1, i + 2)
    for (let j = i; j < i + 3; j++) {
      const across = p.getX(j) - 0.357,
        height = p.getY(j),
        along = p.getZ(j)
      p.setXYZ(j, along, height, -across * 1.552)
      let u = (2.841 - along) / 5.682,
        v = across > 0 ? 1 - (height - 0.41) / 4.4 : (height - 0.41) / 4.4
      if (part === 2 || part === 3 || part === 4) {
        v = 0.5 + across * 0.39
        u =
          part === 2
            ? 0.127 + (2.786 - along) * 0.187
            : part === 3
              ? 0.028 + (height - 0.681) * 0.19
              : 0.902 + (1.2 - height) * 0.19
      }
      uv.setXY(j, clamp(u), clamp(v))
    }
  }
  const normals = geo.getAttribute('normal')
  const n = new T.Vector3()
  for (let j = 0; j < normals.count; j++) {
    n.set(normals.getZ(j), normals.getY(j), -normals.getX(j) / 1.552).normalize()
    normals.setXYZ(j, n.x, n.y, n.z)
  }
  geo.computeBoundingSphere()
  geo.setIndex(indices.flat())
  let start = 0
  indices.forEach((faces, i) => {
    geo.addGroup(start, faces.length, i)
    start += faces.length
  })
  const group = new T.Group()
  group.add(new T.Mesh(geo, [dark, paint, glass, rubber, wheel, led, red]))
  return group
}
