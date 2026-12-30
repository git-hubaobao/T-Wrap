import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { pickup, sedan } from './surfaces'
import { performance } from './performance'
import { classic } from './classic'
import { bindPaint } from './y'
import { refineHighland } from './highlandUV'
import { release } from './studio'

// The WebGL preview, picking, and stitch rasterizer must use identical geometry.
// Never substitute a similar vehicle when a new template or an asset is missing.
export function vehicleAsset(model: string) {
  switch (model) {
    case 'cybertruck':
      return 'truck.glb'
    case 'model3-2024-base':
    case 'model3-2024-performance':
      return 'model.glb'
    case 'model3':
    case 'modely':
    case 'modely-2025-base':
    case 'modely-2025-premium':
    case 'modely-2025-performance':
    case 'modely-l':
    case 'models-2021':
    case 'models-2025-plaid':
    case 'modelx-2021':
      return model + '.glb'
    default:
      throw Error('缺少对应车型的 3D 模型')
  }
}

export async function loadVehicle(model: string, paint: T.Material): Promise<T.Group> {
  const url = import.meta.env.BASE_URL + 'vehicle/' + vehicleAsset(model)
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url)
  try {
    switch (model) {
      case 'cybertruck':
        return pickup(scene, paint)
      case 'model3':
        return classic(scene, paint)
      case 'model3-2024-base':
        return await refineHighland(sedan(scene, paint, model), paint, model)
      case 'model3-2024-performance':
        return await refineHighland(performance(sedan(scene, paint, model), paint), paint, model)
      default:
        return bindPaint(scene, paint, model)
    }
  } catch (error) {
    release(scene)
    throw error
  }
}
