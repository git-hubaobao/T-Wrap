import * as T from 'three'

// Sport trim for the CC BY Highland body. Work in the editor's metre space
// (+X forward, +Y up), including the coordinates read by the stitching atlas.
type Section = [number, number, number][]

function sweep(rows: Section[]) {
  const positions = rows.flat(2)
  const indices: number[] = []
  const n = rows[0].length
  for (let i = n; i < rows.length * n; i++) {
    const j = i % n === n - 1 ? i + 1 - n : i + 1
    indices.push(i - n, i, j, i - n, j, j - n)
  }
  const last = (rows.length - 1) * n
  for (let i = 1; i < n - 1; i++) indices.push(0, i, i + 1, last, last + i + 1, last + i)
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

function reshape(mesh: T.Mesh, painted: boolean) {
  const geometry = mesh.geometry as T.BufferGeometry
  const p = geometry.getAttribute('position')
  const uv = geometry.getAttribute('uv')
  const { smoothstep } = T.MathUtils
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i)
    const y = p.getY(i)
    const z = Math.abs(p.getZ(i))
    if (x > 1.84 && y < 0.57) {
      const lip = smoothstep(x, 1.84, 2.1) * (1 - smoothstep(y, 0.23, 0.53))
      const duct = smoothstep(z, 0.54, 0.69) * (1 - smoothstep(z, 0.73, 0.82))
      p.setX(i, x + lip * (0.032 - 0.046 * duct))
      p.setY(i, y - lip * (0.02 - 0.012 * duct))
    } else if (x < -1.83 && y < 0.48) {
      const flare = smoothstep(-x, 1.83, 2.12) * (1 - smoothstep(y, 0.28, 0.48))
      p.setX(i, x - 0.022 * flare)
      p.setY(i, y - 0.019 * flare)
    }
    if (painted && uv.getY(i) * 1024 < 148 && uv.getX(i) * 1024 > 250 && uv.getX(i) * 1024 < 775) {
      // The Performance bumper's centre is shallower than the standard fascia.
      const d = Math.abs(uv.getX(i) * 1024 - 512)
      const bottom = 37 - smoothstep(d, 104, 142) * 15
      const top = 110 - smoothstep(d, 70, 90) * 9 + smoothstep(d, 90, 178) * 12
      uv.setY(i, T.MathUtils.lerp(bottom, top, T.MathUtils.clamp((y - 0.15) / 0.436, 0, 1)) / 1024)
    }
  }
  geometry.computeBoundingSphere()
}

export function performance(car: T.Group, paint: T.Material): T.Group {
  car.updateMatrix()
  for (const mesh of car.children) {
    if (!(mesh instanceof T.Mesh)) continue
    mesh.geometry.applyMatrix4(car.matrix)
    reshape(mesh, mesh.material === paint)
  }
  car.scale.setScalar(1)
  car.position.set(0, 0, 0)
  const carbon = new T.MeshStandardMaterial({
    color: '#252930', roughness: 0.33, metalness: 0.54, side: T.DoubleSide,
  })
  const vent = new T.MeshStandardMaterial({ color: '#080a0e', roughness: 0.86, side: T.DoubleSide })
  const brake = new T.MeshStandardMaterial({ color: '#ed1818', roughness: 0.28, metalness: 0.28 })
  const alloy = new T.MeshStandardMaterial({ color: '#535861', roughness: 0.28, metalness: 0.82 })
  const add = (geometry: T.BufferGeometry, material = carbon) => car.add(new T.Mesh(geometry, material))
  const span = Array.from({ length: 41 }, (_, i) => i / 20 - 1)
  add(sweep(span.map((t): Section => {
    const z = t * 0.85
    const x = 2.393 - 0.32 * z ** 2 - 0.35 * z ** 4
    const y = 0.12 + 0.012 * t ** 2
    return [[x - 0.145, y, z], [x, y, z], [x, y + 0.016, z], [x - 0.044, y + 0.046, z]]
  })))
  // A low, swept lip follows the crown of the boot lid.
  add(sweep(span.map((t): Section => {
    const z = 0.622 * t
    const x = -2.3 + 0.46 * z ** 2 + 0.35 * z ** 4
    const y = 1.022 - 0.17 * z ** 2 - 0.19 * z ** 4
    const h = 0.047 - 0.027 * t ** 4
    return [[x + 0.093, y + 0.012, z], [x + 0.01, y - 0.013, z], [x - 0.033, y + h, z], [x - 0.005, y + h, z]]
  })))
  for (const side of [-1, 1]) {
    // Outboard opening with an inclined inner wall.
    const duct = [
      [0.148, 0.587, 0.746],
      [0.169, 0.59, 0.771],
      [0.192, 0.618, 0.775],
      [0.325, 0.698, 0.77],
      [0.379, 0.746, 0.765],
    ]
    const front = (z: number) => 2.36 - 0.27 * z ** 2 - 0.36 * z ** 4
    add(sweep(duct.map(([y, a, b]): Section => [
      [front(a) - 0.054, y, side * a], [front(a) + 0.008, y, side * a],
      [front(b) + 0.004, y, side * b], [front(b) - 0.05, y, side * b],
    ])), vent)
    for (const edge of [1, 2]) {
      add(sweep(duct.map((row): Section => {
        const z = row[edge]
        const x = front(z)
        return [[x, row[0], side * (z - 0.01)], [x + 0.02, row[0], side * z], [x - 0.01, row[0], side * (z + 0.011)]]
      })))
    }
    for (const z of [0.19, 0.396, 0.577]) {
      const x = -2.367 + 0.326 * z ** 2
      add(sweep([side * z, side * (z + 0.015)].map((s): Section => [
        [x, 0.31, s], [x + 0.04, 0.152, s], [x + 0.308, 0.144, s], [x + 0.31, 0.22, s],
      ])))
    }
    for (const x of [1.482, -1.392]) {
      const disc = new T.CylinderGeometry(0.192, 0.192, 0.016, 48)
      add(disc.rotateX(Math.PI / 2).translate(x, 0.345, side * 0.835), alloy)
      const caliper = new T.CapsuleGeometry(0.038, 0.11, 6, 12)
      add(caliper.translate(x - Math.sign(x) * 0.153, 0.345, side * 0.87), brake)
      const barrel = new T.TorusGeometry(0.258, 0.011, 8, 64)
      add(barrel.translate(x, 0.345, side * 0.935), alloy)
    }
  }
  // The source keeps the bright rim faces in their own material group.
  for (const mesh of car.children) {
    if (mesh instanceof T.Mesh && mesh.material.name === 'Georimblurlfsub021Mtl') {
      mesh.material.dispose()
      mesh.material = alloy
    }
  }
  return car
}
