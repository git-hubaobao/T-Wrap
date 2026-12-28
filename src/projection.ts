import type { Atlas } from './vehicle/atlas'
import type { Layer } from './studio'
import { loadMask } from './templates'

// Keep the large geometry loader off the flat-only path for legacy projects.
let peek: typeof import('./vehicle/atlas').peekAtlas | undefined
export async function prepareSurface(model: string) {
  const { loadAtlas, peekAtlas } = await import('./vehicle/atlas')
  peek = peekAtlas
  return loadAtlas(model)
}

export function layerPoint(l: Layer, model: string, u: number, v: number): [number, number] {
  const map = l.stitch && peek?.(model)
  if (!map) return [u, v]
  const i = Math.max(0, Math.min(1023, Math.floor(u))) + 1024 * Math.max(0, Math.min(1023, Math.floor(v)))
  return [map.x[i], map.y[i]]
}

// Retain the decal's anchor when switching coordinate systems. Full sheets
// keep their own origin so an imported UV layout can still be placed 1:1.
export async function toggleProjection(l: Layer, model: string): Promise<Partial<Layer>> {
  const stitch = !l.stitch
  if (l.kind === 'paint' || (l.width >= 1024 && l.height >= 1024)) return { stitch }
  const map = await prepareSurface(model)
  const angle = model === 'cybertruck' ? ((l.angle + (stitch ? 90 : -90) + 540) % 360) - 180 : l.angle
  if (stitch) {
    const [x, y] = layerPoint({ ...l, stitch }, model, l.x, l.y)
    return { stitch, x: Math.round(x), y: Math.round(y), angle }
  }
  const mask = await loadMask(model)
  const c = document.createElement('canvas')
  c.width = c.height = 1024
  const ctx = c.getContext('2d')!
  ctx.drawImage(mask, 0, 0)
  const data = ctx.getImageData(0, 0, 1024, 1024).data
  let best = Infinity,
    index = 0
  for (let i = 0; i < map.x.length; i++) {
    if (data[4 * i + 3] < 128) continue
    const d = (map.x[i] - l.x) ** 2 + (map.y[i] - l.y) ** 2
    if (d < best) {
      index = i
      best = d
    }
  }
  return { stitch, x: index % 1024, y: index >> 10, angle }
}

// Interpolate in premultiplied alpha so transparent sticker edges don't get
// dark fringes. The converted canvas is still a layer, before blending.
export function projectCanvas(source: HTMLCanvasElement, map: Atlas) {
  const input = source.getContext('2d')!.getImageData(0, 0, 1024, 1024).data
  const out = document.createElement('canvas')
  out.width = out.height = 1024
  const ctx = out.getContext('2d')!
  const image = ctx.createImageData(1024, 1024)
  const dest = image.data
  for (let i = 0; i < map.x.length; i++) {
    const u = map.x[i] - 0.5,
      v = map.y[i] - 0.5
    const x = u | 0,
      y = v | 0
    const a = (x + y * 1024) * 4
    const b = x < 1023 ? a + 4 : a
    const c = y < 1023 ? a + 4096 : a
    const d = c + b - a
    if (!(input[a + 3] | input[b + 3] | input[c + 3] | input[d + 3])) continue
    const fx = u - x,
      fy = v - y
    const wa = input[a + 3] * (1 - fx) * (1 - fy)
    const wb = input[b + 3] * fx * (1 - fy)
    const wc = input[c + 3] * (1 - fx) * fy
    const wd = input[d + 3] * fx * fy
    const alpha = wa + wb + wc + wd
    if (alpha < 0.5) continue
    dest[i * 4 + 3] = alpha
    for (let k = 0; k < 3; k++) {
      dest[i * 4 + k] =
        (input[a + k] * wa + input[b + k] * wb + input[c + k] * wc + input[d + k] * wd) / alpha
    }
  }
  ctx.putImageData(image, 0, 0)
  return out
}
