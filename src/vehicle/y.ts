import * as T from 'three'

// UVs, panel boundaries and wheel options are baked per variant. Both picking
// and atlas rasterization must use the same paint material on these panels.
export function bindPaint(root: T.Group, paint: T.Material, model: string): T.Group {
  if (root.userData.template !== model) throw Error('模型与模板不匹配')
  const panels: T.Mesh[] = []
  const previous = new Set<T.Material>()
  root.traverse((mesh) => {
    if (!(mesh instanceof T.Mesh)) return
    const mat = mesh.material as T.MeshStandardMaterial
    if (mat.name === 'Glass' || mat.name === 'GlassRoof') {
      // Paired faces in the panoramic windscreen otherwise blend and sort
      // against the cabin twice, creating dark patches in the Model X.
      mat.color.set('#1c2330')
      mat.roughness = 0.22
      mat.metalness = 0.24
      mat.side = T.FrontSide
      mat.transparent = false
      mat.opacity = 1
      mat.depthWrite = true
    } else if (mat.name === 'Rim') {
      // Keep each wheel option's baked finish and soften the reflections.
      mat.metalness = 0.65
      mat.roughness = 0.38
    } else if (mat.name === 'HeadLight') {
      mat.emissiveIntensity = 0.27
      mat.color.set('#868fa0')
    } else if (mat.name === 'GlassLamp') {
      mat.color.set('#1f252d')
      mat.opacity = 0.57
    }
    if (mat.name !== 'Paint') return
    if (!mesh.geometry.hasAttribute('uv')) throw Error('车漆面缺少贴图坐标')
    panels.push(mesh)
    previous.add(mesh.material)
  })
  if (!panels.length) throw Error('未找到车漆面')
  for (const mesh of panels) mesh.material = paint
  for (const material of previous) if (material !== paint) material.dispose()
  return root
}
