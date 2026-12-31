import * as T from 'three'

// The pre-refresh 2018 mesh has its own sixteen UV islands. Its source axes
// are -Z forward and +X passenger side, with the origin above the road.
export function classic(root: T.Group, paint: T.Material): T.Group {
  const car = new T.Group()
  root.rotation.y = -Math.PI / 2
  root.scale.set(1.85 / 218.32, 1.443 / 157.802, 4.694 / 525.827)
  root.position.set(-0.967 * root.scale.z, 75.155 * root.scale.y, -0.026 * root.scale.x)
  car.add(root)

  let panels = 0
  const oldPaint = new Set<T.MeshStandardMaterial>()
  root.traverse((mesh) => {
    if (!(mesh instanceof T.Mesh)) return
    const mat = mesh.material as T.MeshStandardMaterial
    if (mat.name === 'Model3ClassicPaint') {
      oldPaint.add(mat)
      mesh.material = paint
      panels++
    } else if (mat.name.startsWith('glass.')) {
      mat.color.set('#101723')
      mat.roughness = 0.29
      mat.metalness = 0.22
      // Use one opaque tinted surface so the inner pane cannot blend through the outer glass.
      mat.opacity = 1
      mat.transparent = false
      mat.depthWrite = true
      mat.side = T.FrontSide
      mat.envMapIntensity = 0.57
    } else if (mat.name === 'tembus_red.0') {
      mat.color.set('#222632')
      mat.opacity = 0.84
      mat.roughness = 0.17
      mat.depthWrite = false
    } else if (mesh.name.startsWith('platnomor_platnomor')) {
      mesh.material = new T.MeshStandardMaterial({ color: '#303135', roughness: 0.42 })
    } else if (mat.name === 'light_pantulan.0') {
      mat.emissiveIntensity = 0
      mat.color.set('#3d2627')
    } else if (mat.name.startsWith('hub_')) {
      mat.color.set('#31353b')
    } else if (mat.name === 'wheels.4') {
      mat.color.set('#3b4047')
      mat.roughness = 0.63
    } else if (mat.name === 'wheels.6') {
      mat.color.set('#333741')
      mat.metalness = 0.46
      mat.roughness = 0.35
    } else if (mat.name === 'movsteer_1.0.1') {
      mat.color.set('#1c1f25')
      mat.roughness = 0.34
      mat.metalness = 0.45
    }
  })
  for (const mat of oldPaint) mat.dispose()
  if (panels !== 14) throw Error('Model 3 经典款车漆网格不完整')
  return car
}
