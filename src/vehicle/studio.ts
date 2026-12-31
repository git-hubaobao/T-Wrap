import * as T from 'three'

// Draw a local HDR studio panorama so previews never fetch an environment.
export function lighting(renderer: T.WebGLRenderer, scene: T.Scene) {
  const width = 1024,
    height = 512,
    texels = new Float32Array(width * height * 4)
  const soft = (v: number) => Math.min(1, Math.max(0, v))
  for (let i = 0; i < width * height; i++) {
    const x = (i % width) / width,
      y = Math.floor(i / width) / height
    const panel = (u: number, v: number, w: number, h: number, f: number) =>
      soft((w - Math.abs(x - u)) / f) * soft((h - Math.abs(y - v)) / f)
    const light =
      0.025 +
      0.08 * soft((y - 0.25) * 6) +
      0.15 * soft((y - 0.6) * 4) +
      1.5 * panel(0.46, 0.804, 0.28, 0.094, 0.08) +
      1.4 * panel(0.12, 0.69, 0.096, 0.04, 0.035) +
      2.6 * panel(0.863, 0.647, 0.065, 0.11, 0.06) +
      2.1 * panel(0.695, 0.564, 0.029, 0.08, 0.022) +
      2.5 * panel(0.28, 0.556, 0.077, 0.014, 0.006) +
      1.85 * panel(0.537, 0.57, 0.036, 0.047, 0.008) +
      0.52 * panel(0.5, 0.435, 0.5, 0.019, 0.018)
    texels.set([light * 0.956, light * 0.99, light * 1.064, 1], i * 4)
  }
  const env = new T.DataTexture(texels, width, height, T.RGBAFormat, T.FloatType)
  env.mapping = T.EquirectangularReflectionMapping
  env.needsUpdate = true
  const generator = new T.PMREMGenerator(renderer)
  const target = generator.fromEquirectangular(env)
  scene.environment = target.texture
  scene.environmentIntensity = 0.76
  generator.dispose()
  env.dispose()
  // Spread direct light across each softbox to avoid a clipped pinpoint
  // reflection on curved windshields and bumper shoulders at low angles.
  for (const [color, x, z, power] of [
    [0xfffdf9, 4, -4, 0.69],
    [0xe1eeff, -4, 3, 0.51],
  ]) {
    for (const offset of [-1, 0, 1]) {
      const light = new T.DirectionalLight(color, power / 3)
      light.position.set(x + offset, 4.5, z + offset)
      scene.add(light)
    }
  }
  scene.add(new T.HemisphereLight(0xf6f9ff, 0x898993, 0.85))
  return target
}

export function contactShadow(car: T.Group) {
  // Project the lowest tread vertices onto the floor so a long-wheelbase
  // variant, asymmetric overhangs or wider tracks don't shift the shadows.
  car.updateMatrixWorld(true)
  const wheels = Array.from({ length: 4 }, () => new T.Box3())
  const point = new T.Vector3()
  let halfLength = 0
  car.traverse((mesh) => {
    if (!(mesh instanceof T.Mesh)) return
    const pos = mesh.geometry.getAttribute('position')
    for (let i = 0; i < pos.count; i++) {
      point.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld)
      halfLength = Math.max(halfLength, Math.abs(point.x))
      if (point.y > 0.045 || Math.abs(point.z) < 0.5 || Math.abs(point.x) < 0.9) continue
      wheels[(point.x > 0 ? 2 : 0) + (point.z > 0 ? 1 : 0)].expandByPoint(point)
    }
  })
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 512
  const ctx = canvas.getContext('2d')!
  ctx.translate(512, 256)
  ctx.scale(128, 128)
  const blob = (x: number, y: number, w: number, h: number, strength: number) => {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(w, h)
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    g.addColorStop(0, 'rgba(0,0,0,' + strength + ')')
    g.addColorStop(0.52, 'rgba(0,0,0,' + strength * 0.83 + ')')
    g.addColorStop(0.82, 'rgba(0,0,0,' + strength * 0.28 + ')')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(-1, -1, 2, 2)
    ctx.restore()
  }
  blob(0, 0, halfLength * 1.12, 1.29, 0.63)
  for (const i of [-1, 1]) blob(i * halfLength * 0.51, 0, halfLength * 0.57, 1.04, 0.98)
  for (const box of wheels) {
    if (box.isEmpty()) continue
    const { x, z } = box.getCenter(point)
    blob(x, z, 0.48, 0.31, 0.96)
    blob(x, z, 0.225, 0.18, 1)
  }
  const material = new T.MeshBasicMaterial({
    map: new T.CanvasTexture(canvas),
    transparent: true,
    depthWrite: false,
  })
  const mesh = new T.Mesh(new T.PlaneGeometry(8, 4), material)
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = -0.003
  return mesh
}

export function release(root: T.Object3D) {
  const seen = new Set<T.Material>()
  root.traverse((o) => {
    if (!(o instanceof T.Mesh)) return
    o.geometry.dispose()
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (seen.has(m)) continue
      seen.add(m)
      for (const v of Object.values(m)) if (v instanceof T.Texture) v.dispose()
      m.dispose()
    }
  })
}
