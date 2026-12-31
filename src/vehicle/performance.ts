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

const { smoothstep } = T.MathUtils

// Use one continuous deformation on both the painted shell and the grille,
// reflectors and undertray that share its boundary. Leave the wheel wells fixed.
function bumper(x: number, y: number, z: number, v: T.Vector3) {
  const d = Math.abs(z)
  if (x > 0) {
    const front = smoothstep(x, 1.84, 2.06) * (1 - smoothstep(y, 0.37, 0.55))
    const chin = 1 - smoothstep(y, 0.21, 0.36)
    const centre = 1 - smoothstep(d, 0.51, 0.665)
    // The air curtains are painted recesses below the existing shoulder line,
    // tapering towards the wheel. Keep the grille opening on its original seam.
    const shoulder = 0.29 + 0.15 * d * d
    const recess = smoothstep(d, 0.45, 0.72) * (1 - smoothstep(d, 0.735, 0.836)) *
      smoothstep(y, 0.17, 0.265) * (1 - smoothstep(y, shoulder - 0.08, shoulder))
    const under = 1 - smoothstep(y, 0.14, 0.215)
    const corner = smoothstep(d, 0.56, 0.69)
    const floor = 0.116 + (y - 0.15) * 0.28
    const height = y - front * (0.013 + 0.022 * chin * centre - 0.038 * under * centre)
    return v.set(
      x + front * (0.024 * centre + 0.011 * chin - 0.042 * recess),
      T.MathUtils.lerp(height, floor, corner * front * (1 - smoothstep(y, 0.165, 0.218))),
      z,
    )
  }
  const rear = smoothstep(-x, 1.83, 2.12) * (1 - smoothstep(y, 0.32, 0.56))
  const diffuser = 1 - smoothstep(d, 0.48, 0.68)
  return v.set(
    x - rear * (0.024 + 0.014 * diffuser),
    y + rear * (0.018 * diffuser - 0.033 * (1 - smoothstep(y, 0.24, 0.39))),
    z,
  )
}

function reshape(mesh: T.Mesh, painted: boolean) {
  const geometry = mesh.geometry as T.BufferGeometry
  const p = geometry.getAttribute('position')
  const uv = geometry.getAttribute('uv')
  const normal = geometry.getAttribute('normal')
  const liner = !Array.isArray(mesh.material) && mesh.material.name === 'Georimblurlfsub01Mtl'
  const point = new T.Vector3(), n = new T.Vector3()
  const dx = new T.Vector3(), dy = new T.Vector3(), dz = new T.Vector3()
  const transform = new T.Matrix3()
  const step = 0.0001
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i)
    const y = p.getY(i)
    const z = p.getZ(i)
    if (Math.abs(x) > 1.83 && y < 0.56) {
      bumper(x, y, z, point)
      // The low-resolution inner liner spans several rows of painted vertices.
      // Recess it far enough to clear the full air channel between the rows.
      if (liner && x > 1.84) {
        const side = smoothstep(Math.abs(z), 0.59, 0.68)
        point.x -= 0.035 * side * smoothstep(x, 1.84, 2) * (1 - smoothstep(y, 0.35, 0.46))
      }
      p.setXYZ(i, point.x, point.y, point.z)
      // Transform the artist's split normals along with the surface. Computing
      // face normals on this non-indexed mesh would facet the whole car.
      if (normal && !liner) {
        bumper(x + step, y, z, dx).sub(point)
        bumper(x, y + step, z, dy).sub(point)
        bumper(x, y, z + step, dz).sub(point)
        transform.set(dx.x, dy.x, dz.x, dx.y, dy.y, dz.y, dx.z, dy.z, dz.z).invert().transpose()
        n.fromBufferAttribute(normal, i).applyNormalMatrix(transform)
        normal.setXYZ(i, n.x, n.y, n.z)
      }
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

// Project each edge of the narrow air curtain onto the actual, already
// reshaped corner. Only the outboard painted faces can define the channel.
function airCurtain(body: T.BufferGeometry, side: number) {
  const p = body.getAttribute('position')
  const faces: T.Triangle[] = []
  for (let i = 0; i < p.count; i += 3) {
    if (p.getX(i) < 1.77 || side * p.getZ(i) < 0.7 || p.getY(i) > 0.49) continue
    faces.push(new T.Triangle().setFromAttributeAndIndices(p, i, i + 1, i + 2))
  }
  const ray = new T.Ray(new T.Vector3(), new T.Vector3(-1, 0, 0))
  const hit = new T.Vector3()
  const steps = 24
  return sweep(Array.from({ length: steps + 1 }, (_, i): Section => {
    const t = i / steps, y = 0.206 + 0.18 * t
    const d = 0.787 + 0.051 * t ** 0.62
    const w = 0.001 + 0.004 * smoothstep(t, 0.2, 0.54) - 0.003 * smoothstep(t, 0.91, 1)
    const point = (u: number, depth: number): Section[number] => {
      const z = side * (d + w * u)
      ray.origin.set(3, y, z)
      let x = 0
      for (const { a, b, c } of faces) {
        if (ray.intersectTriangle(a, b, c, false, hit)) x = Math.max(x, hit.x)
      }
      if (!x) throw Error('无法定位前杠导流槽')
      return [x + depth, y, z]
    }
    return [point(-1, -0.004), point(-1, 0.002), point(-0.6, 0.002),
      point(0.75, 0.003), point(1, 0.005), point(1, -0.004)]
  }))
}

export function performance(car: T.Group, paint: T.Material): T.Group {
  car.updateMatrix()
  const shell = car.children.find(m => m instanceof T.Mesh && m.material === paint) as T.Mesh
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
  const duct = new T.MeshStandardMaterial({ color: '#08090b', roughness: 0.91, side: T.DoubleSide })
  const brake = new T.MeshStandardMaterial({ color: '#ed1818', roughness: 0.28, metalness: 0.28 })
  const alloy = new T.MeshStandardMaterial({ color: '#535861', roughness: 0.28, metalness: 0.82 })
  const add = (geometry: T.BufferGeometry, material = carbon) => car.add(new T.Mesh(geometry, material))
  // Measured cross-sections of the bumper and boot, sampled every 40 mm.
  // Both parts turn in sharply near the ends, so a parabolic fit floats clear
  // of the body at some angles and cuts into the paint at others.
  const lip = [2356, 2356, 2354, 2352, 2349, 2344, 2339, 2332, 2324, 2315, 2305, 2292, 2278, 2261, 2242, 2217, 2191, 2161]
  const boot = [2305, 2304, 2302, 2299, 2294, 2287, 2279, 2270, 2258, 2245, 2230, 2212, 2191, 2167, 2138, 2104]
  const edge = [1019, 1019, 1018, 1017, 1016, 1014, 1013, 1011, 1008, 1006, 1002, 998, 994, 987, 978, 969]
  const span = (n: number) => Array.from({ length: 2 * n + 1 }, (_, i) => i - n)
  const v = new T.Vector3()
  add(sweep(span(lip.length - 1).map((i): Section => {
    const z = 0.04 * i
    const end = T.MathUtils.clamp((Math.abs(z) - 0.56) / 0.12, 0, 1)
    const { x } = bumper(lip[Math.abs(i)] / 1000, 0.194, z, v)
    // Continue the dark centre grille down over the stock painted sill.
    // At each side its sloping edge returns behind the painted corner.
    const tip = x + 0.014 - 0.034 * end ** 4
    const floor = 0.15 - 0.036 * smoothstep(end, 0.06, 0.93)
    const top = 0.185 + 0.022 * smoothstep(Math.abs(z), 0.41, 0.57) - 0.081 * end
    return [
      [tip - 0.138, floor + 0.001, z], [tip - 0.011, floor, z],
      [tip - 0.002, floor + 0.002, z], [tip, floor + 0.009, z],
      [tip - 0.002, top - 0.007, z], [tip - 0.006, top - 0.005, z],
      [tip - 0.025, top, z], [tip - 0.113, top, z],
    ]
  })))
  // The diffuser flows in one continuous section into the outer returns.
  const rear = [2395, 2395, 2394, 2391, 2387, 2382, 2373, 2362, 2351,
    2339, 2325, 2310, 2294, 2271, 2246, 2217, 2195]
  add(sweep(span(rear.length - 1).map((i): Section => {
    const z = 0.04 * i, d = Math.abs(z)
    const turn = smoothstep(d, 0.56, 0.64)
    const x = -rear[Math.abs(i)] / 1000 - 0.018 + 0.007 * turn
    const y = 0.258 - 0.031 * smoothstep(d, 0.25, 0.36) - 0.028 * turn
    return [
      [x + 0.13, y - 0.035, z], [x + 0.045, y - 0.042, z],
      [x + 0.008, y - 0.021, z], [x, y - 0.013, z],
      [x + 0.001, y - 0.006, z], [x + 0.012, y, z],
      [x + 0.056, y + 0.01 + 0.023 * turn, z], [x + 0.105, y + 0.018, z],
    ]
  })))
  add(sweep(span(boot.length - 1).map((i): Section => {
    const z = 0.04 * i
    const x = -boot[Math.abs(i)] / 1000, y = edge[Math.abs(i)] / 1000
    const t = 1 - 0.85 * (i / 15) ** 4
    const h = 0.041 * t
    return [
      [x + 0.077 * t, y, z], [x + 0.013, y - 0.008 * t, z],
      [x - 0.003 * t, y, z], [x - 0.031 * t, y + h - 0.004 * t, z],
      [x - 0.029 * t, y + h, z], [x - 0.015 * t, y + h + 0.001, z],
      [x + 0.022 * t, y + 0.024 * t, z], [x + 0.077 * t, y + 0.013 * t, z],
    ]
  })))
  for (const side of [-1, 1]) {
    add(airCurtain(shell.geometry, side), duct)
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
