import { transparentArtwork } from './alpha'
import { trimArtwork } from './decoration'
import { canvas, decode, newLayer } from '../studio'
import type { Zone, zoneMap } from './zones'

type ZoneMap = Awaited<ReturnType<typeof zoneMap>>
export const titles: Record<Zone, string> = { front: '车头', left: '左侧', right: '右侧', rear: '车尾' }

// Work in physical output pixels. Only the truck's square editor stretches the vertical axis.
function placement(map: ZoneMap, zone: Zone, truck: boolean) {
  const { x, y, w, h, angle } = map.frames[zone]
  const sy = truck ? 0.75 : 1
  const side = Math.min(w, h * sy)
  const transform = new DOMMatrix()
    .translate(x, y)
    .scale(1, 1 / sy)
    .rotate(angle)
    .scale(side / 1024)
    .translate(-512, -512)
  return { transform, side, x, y, sy }
}

// Use the same upright composition for canvas-to-image requests and for placement.
// A side panorama anchors its face at the front door center, leaving the seam
// for hair and costume details. A square portrait that ignores the panorama
// prompt stays on the front door instead of being stretched over both doors.
function itashaPlacement(map: ZoneMap, zone: Zone, truck: boolean, aspect: number) {
  const frame = map.frames[zone]
  const sy = truck ? 0.75 : 1
  const sideways = Math.abs(frame.angle) === 90
  const panelWidth = sideways ? frame.h * sy : frame.w
  const panelHeight = sideways ? frame.w : frame.h * sy
  const side = zone === 'left' || zone === 'right'
  const panorama = side && aspect >= 1.7
  const bleed = truck ? 1 : zone === 'front' ? 1.16 : 1.04
  // The outer sill is almost flush with the right edge on Model Y L.
  const height = panorama
    ? Math.min((panelWidth * 2.04) / aspect, panelHeight * (truck ? 1.38 : 1.27))
    : Math.min(panelWidth / aspect, panelHeight) * bleed
  const width = height * aspect
  const local = new DOMMatrix()
    .translate(frame.x, frame.y)
    .scale(1, 1 / sy)
    .rotate(frame.angle)
  if (panorama) local.translateSelf((zone === 'left' ? 0.24 : -0.24) * width, height * 0.04)
  return {
    x: local.e,
    y: local.f,
    angle: frame.angle,
    width: Math.max(1, width / (sideways ? sy : 1)),
    height: Math.max(1, height / (sideways ? 1 : sy)),
  }
}

export function zoneReference(
  texture: HTMLCanvasElement,
  map: ZoneMap,
  zone: Zone,
  truck: boolean,
  itasha = false,
) {
  const c = canvas()
  const ctx = c.getContext('2d')!
  if (itasha) {
    const side = zone === 'left' || zone === 'right'
    const { x, y, width, height, angle } = itashaPlacement(map, zone, truck, side ? 3 : 1)
    // The generator receives a square image with a centered 92%-wide panorama.
    const w = side ? 942 : 1024
    const h = side ? 314 : 1024
    ctx.translate(512, 512)
    ctx.beginPath()
    ctx.rect(-w / 2, -h / 2, w, h)
    ctx.clip()
    ctx.scale(w / width, h / height)
    ctx.rotate((-angle * Math.PI) / 180)
    ctx.translate(-x, -y)
  } else {
    ctx.setTransform(placement(map, zone, truck).transform.inverse())
  }
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(texture, 0, 0)
  return c.toDataURL()
}

// Validate the source before placing it. Padding a solid rectangle on a
// transparent sheet would otherwise look like genuine transparency.
export async function artworkFrom(url: string) {
  const image = await decode(url)
  const scale = Math.min(1, 1024 / Math.max(image.width, image.height))
  const c = canvas(
    Math.max(1, Math.round(image.width * scale)),
    Math.max(1, Math.round(image.height * scale)),
  )
  const ctx = c.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, 0, 0, c.width, c.height)
  return transparentArtwork(c)
}

// Capture a few representative opaque colors for subsequent requests, never a fill.
function paletteOf(c: HTMLCanvasElement) {
  const ctx = canvas(96).getContext('2d')!
  ctx.drawImage(c, 0, 0, 96, 96)
  const pixels = ctx.getImageData(0, 0, 96, 96).data
  const colors = new Map<number, number[]>()
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 180) continue
    const r = pixels[i],
      g = pixels[i + 1],
      b = pixels[i + 2]
    const key = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5)
    const bucket = colors.get(key) ?? [0, 0, 0, 0]
    bucket[0] += r
    bucket[1] += g
    bucket[2] += b
    bucket[3]++
    colors.set(key, bucket)
  }
  const result: number[][] = []
  for (const values of [...colors.values()].sort((a, b) => b[3] - a[3])) {
    const rgb = values.slice(0, 3).map((v) => Math.round(v / values[3]))
    if (result.some((prev) => rgb.every((v, i) => Math.abs(prev[i] - v) < 55))) continue
    result.push(rgb)
    if (result.length === 4) break
  }
  return result.map((rgb) => '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('')).join(', ')
}

export async function composeZone(map: ZoneMap, zone: Zone, url: string, truck: boolean, itasha = false) {
  const art = await artworkFrom(url)
  if (itasha) {
    const graphic = trimArtwork(art)
    const layer = newLayer('image', '痛车 · ' + titles[zone], {
      src: graphic.toDataURL('image/png'),
      ...itashaPlacement(map, zone, truck, graphic.width / graphic.height),
    })
    return { layer, palette: paletteOf(graphic) }
  }
  const { side, x, y, sy } = placement(map, zone, truck)
  const angle = map.frames[zone].angle
  const sideways = Math.abs(angle) === 90
  const fit = side / Math.max(art.width, art.height)
  // Store the full resolution upright PNG. Rotation and physical scaling are
  // editable layer properties, so the handles surround only this decal.
  const layer = newLayer('image', 'AI · ' + titles[zone], {
    src: art.toDataURL('image/png'),
    x,
    y,
    angle,
    width: Math.max(1, (art.width * fit) / (sideways ? sy : 1)),
    height: Math.max(1, (art.height * fit) / (sideways ? 1 : sy)),
  })
  return { layer, palette: paletteOf(art) }
}
