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
      2.4 * panel(0.46, 0.804, 0.28, 0.075, 0.045) +
      2 * panel(0.12, 0.69, 0.096, 0.04, 0.019) +
      3.8 * panel(0.863, 0.647, 0.065, 0.11, 0.042) +
      2.8 * panel(0.695, 0.564, 0.029, 0.08, 0.015) +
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
  scene.environmentIntensity = 0.86
  generator.dispose()
  env.dispose()
  const key = new T.DirectionalLight(0xfffdf6, 1.39)
  key.position.set(4, 6, -4)
  const rim = new T.DirectionalLight(0xe1eeff, 1.22)
  rim.position.set(-4, 4, 3)
  scene.add(key, rim, new T.HemisphereLight(0xf6f9ff, 0x827f83, 0.55))
  return target
}

export function contactShadow(truck: boolean) {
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
  const stretch = truck ? 1.23 : 1
  blob(0, 0, 3.2 * stretch, 1.82, 0.55)
  for (const i of [-1, 1]) {
    blob(i * 1.14 * stretch, 0, 1.48 * stretch, 1.29, 0.91)
    for (const j of [-1, 1]) {
      const x = truck ? i * 1.82 + 0.14 : i * 1.435 + 0.04,
        y = j * (truck ? 0.855 : 0.797)
      blob(x, y, 0.67, 0.36, 0.95)
      blob(x, y, 0.29, 0.226, 1)
    }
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
