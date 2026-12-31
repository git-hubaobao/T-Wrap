import { loadMask } from '../templates'
import { fitWrapUV } from './wrapUV'
import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { fitBody } from './dimensions'
import { release } from './studio'

// The exported Godot scenes use extras.visible for optional parts. Invisible
// meshes still intercept Three.js raycasts, so detach them in the editor copy.
export async function loadScene(url: string) {
  // Accept a self-contained GLB only. No linked textures, external files or network requests.
  const manager = new T.LoadingManager()
  manager.setURLModifier(resource => {
    if (resource === url || resource.startsWith('blob:') || resource.startsWith('data:')) return resource
    throw Error('本地车型需要内嵌纹理')
  })
  const gltf = await new GLTFLoader(manager).loadAsync(url)
  const car = gltf.scene
  const omit: T.Object3D[] = []
  car.traverse(o => {
    if (o.userData.visible === false || /^(Floor|GroundPlane|Ground_Shadow2|Floor_LongRange)$/.test(o.name))
      omit.push(o)
  })
  for (const o of omit) o.removeFromParent()
  car.rotation.y = -Math.PI / 2
  const bounds = new T.Box3().setFromObject(car, true)
  bounds.getCenter(car.position).negate()
  car.position.y = -bounds.min.y
  car.updateMatrixWorld(true)
  return gltf
}

// Keep the original lens texture readable without the mobile lighting shader.
function finish(material: T.Material) {
  if (!(material instanceof T.MeshStandardMaterial)) return
  if (/^Glass_Lights(_Global)?$/.test(material.name)) {
    material.opacity = 0.26
    material.roughness = 0.19
    material.depthWrite = false
  } else if (/^Light(s|_Global)?$/.test(material.name) && material.map) {
    material.color.setScalar(0.68)
    material.roughness = 0.38
    material.metalness = 0.42
  } else if (/^Glass_?(Skybox|Tinted|Fade|WindowsDark|TopFade)/.test(material.name)) {
    // The extracted interior and exterior panes overlap. A solid exterior
    // tint keeps roof lining, hinges and seat edges from sorting over the sky.
    const tinted = /Tinted|WindowsDark|TopFade/.test(material.name)
    material.color.set(tinted ? '#141c27' : '#192431')
    material.roughness = tinted ? 0.28 : 0.3
    material.metalness = 0.17
    material.side = T.FrontSide
    material.opacity = tinted ? 1 : 0.94
    material.transparent = !tinted
    material.depthWrite = true
  }
}

export async function loadLocalVehicle(url: string, model: string, paint: T.Material) {
  const { scene } = await loadScene(url)
  try {
    const [mask, { regions }] = await Promise.all([loadMask(model), import('../parts')])
    const { data } = regions(mask)
    let panels = 0
    scene.traverse(mesh => {
      if (!(mesh instanceof T.Mesh)) return
      const { material, geometry } = mesh
      finish(material)
      const mirror = model === 'modely-2025-performance' && /^Skullcap_[LR]F_Perf$/.test(mesh.name)
      if (!mirror && !/^Paint(Skybox2?|Mix|Fade|_?Rough)$/.test(material.name)) return
      // UV0 holds ambient occlusion. The app samples its custom paint on UV2.
      if (!geometry.hasAttribute('uv1')) return
      const uv = fitWrapUV(geometry, data)
      mesh.geometry = geometry.index ? geometry.toNonIndexed() : geometry
      mesh.geometry.setAttribute('uv', new T.BufferAttribute(uv, 2))
      mesh.material = paint
      panels++
    })
    if (!panels) throw Error('车型缺少车衣贴图坐标')
    return fitBody(scene, model)
  } catch (error) {
    release(scene)
    throw error
  }
}
