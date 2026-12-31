import React from 'react'
import { useEffect, useRef, useState } from 'react'
import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { loadVehicle } from './load'
import { contactShadow, lighting, release } from './studio'
import { vehicleInteraction, type VehicleEdit, type PickPlacement } from './interaction'

export type VehicleProps = {
  model: string
  texture: HTMLCanvasElement
  revision: number
  view: 'perspective' | 'side' | 'front' | 'back' | 'top'
  reset: number
  spin: boolean
  edit?: VehicleEdit
  picker?: React.RefObject<PickPlacement | undefined>
}
const directions = {
  perspective: [0.8, 0.207, -1],
  side: [0, 0.002, -1],
  front: [1, 0.002, 0],
  back: [-1, 0.002, 0],
  top: [0, 1, -0.0001],
}

function setup(container: HTMLDivElement, model: string, report: (s: string) => void) {
  const truck = model === 'cybertruck'
  const scene = new T.Scene()
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' })
  const camera = new T.PerspectiveCamera(25, 1, 0.05, 80)
  const long = model.startsWith('models') || model.startsWith('modelx') || model === 'modely-l'
  const distance = truck ? 12 : long ? 10.7 : 10
  const element = renderer.domElement
  Object.assign(element.style, { display: 'block', height: '100%', width: '100%', cursor: 'grab' })
  container.appendChild(element)
  const environment = lighting(renderer, scene)
  const controls = new OrbitControls(camera, element)
  controls.mouseButtons.RIGHT = T.MOUSE.ROTATE
  controls.enablePan = false
  controls.enableDamping = true
  controls.dampingFactor = 0.18
  controls.maxPolarAngle = Math.PI / 2
  controls.minDistance = distance * 0.23
  controls.maxDistance = distance * 1.95
  controls.autoRotateSpeed = 0.9
  controls.target.set(
    0,
    truck ? 0.76 : model.startsWith('modely') || model.startsWith('modelx') ? 0.69 : 0.602,
    0,
  )
  controls.addEventListener('start', () => (element.style.cursor = 'grabbing'))
  controls.addEventListener('end', () => (element.style.cursor = 'grab'))
  let dead = false,
    frame = 0,
    ready = false,
    current: VehicleProps['view'] = 'perspective'
  const request = () => {
    if (!frame && ready && !dead) frame = requestAnimationFrame(draw)
  }
  const clock = new T.Timer()
  function draw() {
    frame = 0
    clock.update()
    if (controls.enabled) controls.update(Math.min(clock.getDelta(), 0.1))
    renderer.render(scene, camera)
    if (controls.autoRotate) request()
  }
  controls.addEventListener('change', request)
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = container
    if (!w || !h) return
    camera.aspect = w / h
    const fitWidth = 5.55
    const fitHeight = current === 'top' ? 3.06 : 3.12
    camera.fov = T.MathUtils.radToDeg(2 * Math.atan(Math.max(fitHeight, fitWidth / camera.aspect) / 20))
    camera.updateProjectionMatrix()
    // Supersample thin chrome and glass edges on standard-density displays.
    // Limit the extra work on large monitors.
    const ratio = Math.min(2, Math.max(window.devicePixelRatio || 1, Math.min(1.4, Math.sqrt(2200000 / (w * h)))))
    renderer.setDrawingBufferSize(w, h, ratio)
    request()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(container)
  const map = new T.CanvasTexture(document.createElement('canvas'))
  map.colorSpace = T.SRGBColorSpace
  map.flipY = false
  map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
  const material = new T.MeshPhysicalMaterial({
    map,
    metalness: 0.18,
    roughness: 0.39,
    clearcoat: 0.65,
    clearcoatRoughness: 0.33,
    side: T.DoubleSide,
  })
  let edit: VehicleEdit | undefined
  let interaction: ReturnType<typeof vehicleInteraction> | undefined
  loadVehicle(model, material)
    .then((car) => {
      if (dead) {
        release(car)
        return
      }
      element.dataset.vehicle = model
      element.dataset.source = window.tWrapVehicles?.includes(model) ? 'local' : 'bundled'
      scene.add(car, contactShadow(car))
      interaction = vehicleInteraction(element, car, material, camera, controls, model)
      interaction.update(edit)
      ready = true
      request()
      report('')
    })
    .catch((error) => {
      if (!dead) {
        console.error(error)
        report('模型加载失败，请检查本地模型文件')
      }
    })
  const lost = () => report('3D 图形设备已断开，请重新打开预览')
  element.addEventListener('webglcontextlost', lost)
  return {
    placement: ((pointer) => interaction?.placement(pointer)) as PickPlacement,
    texture(value: HTMLCanvasElement) {
      map.image = value
      map.needsUpdate = true
      request()
    },
    view(value: VehicleProps['view']) {
      current = value
      controls.target.x = value === 'perspective' ? 0.14 : 0
      camera.position.fromArray(directions[value]).setLength(distance).add(controls.target)
      controls.update()
      resize()
    },
    mode(value: boolean, state?: VehicleEdit) {
      edit = state
      interaction?.update(state)
      const spinning = value && !state
      if (controls.autoRotate !== spinning) {
        controls.autoRotate = spinning
        request()
      }
    },
    dispose() {
      dead = true
      observer.disconnect()
      element.removeEventListener('webglcontextlost', lost)
      interaction?.dispose()
      controls.dispose()
      cancelAnimationFrame(frame)
      clock.dispose()
      release(scene)
      if (!ready) {
        map.dispose()
        material.dispose()
      }
      environment.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      element.remove()
    },
  }
}

export default function Vehicle({ model, texture, revision, view, reset, spin, edit, picker }: VehicleProps) {
  const host = useRef<HTMLDivElement>(null)
  const studio = useRef<ReturnType<typeof setup> | null>(null)
  const [message, setMessage] = useState('')
  useEffect(() => {
    setMessage('正在加载 3D 预览…')
    try {
      studio.current = setup(host.current!, model, setMessage)
      if (picker) picker.current = studio.current.placement
    } catch (error) {
      console.error(error)
      setMessage('无法启动 3D 预览，请开启 WebGL 2 硬件加速')
    }
    return () => {
      if (picker) picker.current = undefined
      studio.current?.dispose()
      studio.current = null
    }
  }, [model, picker])
  useEffect(() => studio.current?.texture(texture), [model, texture, revision])
  useEffect(() => studio.current?.view(view), [model, view, reset])
  useEffect(() => studio.current?.mode(spin, edit), [model, spin, edit])
  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      <div ref={host} style={{ width: '100%', height: '100%' }} />
      {!message && window.tWrapVehicles?.includes(model) && (
        <span style={{ position: 'absolute', left: 14, bottom: 12, color: '#abb6c3', fontSize: 12, pointerEvents: 'none' }}>
          本地车型网格
        </span>
      )}
      {message && (
        <span
          role="status"
          style={{
            position: 'absolute',
            inset: 0,
            display: 'grid',
            placeItems: 'center',
            color: '#c7cbd1',
            fontSize: 13,
            pointerEvents: 'none',
          }}
        >
          {message}
        </span>
      )}
    </div>
  )
}
