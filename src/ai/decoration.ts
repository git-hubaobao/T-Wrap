import { canvas, newLayer, type Layer } from '../studio'
import { zoneOrder, type Zone, type zoneMap } from './zones'

type ZoneMap = Awaited<ReturnType<typeof zoneMap>>
type Area = Zone | 'all'
const titles: Record<Area, string> = { front: '车头', left: '左侧', right: '右侧', rear: '车尾', all: '全车' }
const size = 1024

export function trimArtwork(image: HTMLCanvasElement) {
  const { width, height } = image
  const source = image.getContext('2d')!.getImageData(0, 0, width, height)
  const pixels = source.data
  let l = width,
    r = -1,
    t = height,
    b = -1
  for (let i = 0; i < width * height; i++) {
    if (pixels[i * 4 + 3] < 8) continue
    const x = i % width,
      y = Math.floor(i / width)
    l = Math.min(l, x)
    r = Math.max(r, x)
    t = Math.min(t, y)
    b = Math.max(b, y)
  }
  if (r < l) throw Error('图像为空，请重新生成透明素材')
  const strip = canvas(r - l + 1, b - t + 1)
  strip.getContext('2d', { willReadFrequently: true })!.putImageData(source, -l, -t)
  return strip
}

// Locate the broadest contiguous strip below the hood or hatch. Working in
// the upright panel frame also handles the sideways Cybertruck front fascia.
function bumper(map: ZoneMap, owner: number, matrix: DOMMatrix, half: number) {
  let best = { y: 0, width: 0, height: 0, score: 0 }
  for (let y = Math.ceil(half) + 6; y < 430; y += 2) {
    const x0 = Math.round(matrix.e + matrix.c * y)
    const y0 = Math.round(matrix.f + matrix.d * y)
    if (x0 < 0 || y0 < 0 || x0 >= size || y0 >= size) break
    const index = y0 * size + x0
    const depth = map.distance[index]
    if (depth < 7 || map.owners[index] !== owner) continue
    let w = 0
    for (; w < 300; w += 2) {
      const step = Math.round(matrix.a * w) + Math.round(matrix.b * w) * size
      if (
        map.distance[index + step] < 3 ||
        map.distance[index - step] < 3 ||
        map.owners[index + step] !== owner ||
        map.owners[index - step] !== owner
      )
        break
    }
    const score = w * Math.min(depth, 32)
    if (score > best.score) best = { y, width: w * 2, height: depth * 1.78, score }
  }
  return best
}

/** Standard ribbons frame decals. Itasha artwork spans the panels behind portraits. */
export function decorationLayer(
  map: ZoneMap,
  area: Area,
  artwork: HTMLCanvasElement,
  truck: boolean,
  itasha = false,
): Layer {
  const ribbon = trimArtwork(artwork)
  const result = canvas()
  const output = result.getContext('2d', { willReadFrequently: true })!
  const temp = canvas()
  const mask = temp.getContext('2d', { willReadFrequently: true })!
  // Rotated thin lines alias when reduced in a single drawImage call.
  const high = canvas(2 * size)
  const ctx = high.getContext('2d', { willReadFrequently: true })!
  const sy = truck ? 0.75 : 1
  let visible = 0
  for (const [owner, zone] of zoneOrder.entries()) {
    if (area !== 'all' && area !== zone) continue
    const { x, y, w, h, angle } = map.frames[zone]
    const side = Math.min(w, h * sy)
    const frame = new DOMMatrix()
      .translate(x, y)
      .scale(1, 1 / sy)
      .rotate(angle)
    ctx.resetTransform()
    ctx.clearRect(0, 0, high.width, high.height)
    ctx.scale(2, 2)
    ctx.transform(frame.a, frame.b, frame.c, frame.d, frame.e, frame.f)
    ctx.imageSmoothingQuality = 'high'
    function draw(cx: number, cy: number, width: number, height: number, tilt = 0, mirror = false) {
      ctx.save()
      ctx.translate(cx, cy)
      ctx.rotate(tilt)
      if (mirror) ctx.scale(-1, 1)
      ctx.drawImage(ribbon, -width / 2, -height / 2, width, height)
      ctx.restore()
    }
    if (zone === 'left' || zone === 'right') {
      // Both long ribbons run from the front toward the rear wheel. One stroke
      // crosses the door seam, so it keeps its phase on the next panel.
      if (zone === 'right') ctx.scale(-1, 1)
      const length = truck ? w : h
      if (itasha) {
        const end = length * (truck ? 3.23 : 2.54)
        const start = -length * 1.62
        draw((end + start) / 2, 0, end - start, side * 1.35)
      } else {
        const end = length * (truck ? 2.12 : 1.66)
        const start = side * 0.51
        draw((end + start) / 2, 0, end - start, side * 0.7, -0.08)
        draw(-length * 0.84, -side * 0.11, length * 0.98, side * 0.39, 0.21)
      }
    } else {
      const strip = bumper(map, owner, frame, side / 2)
      if (strip.width > 76) {
        draw(0, strip.y, strip.width * 0.94, strip.height)
      }
      const half = (truck ? h * sy : w) / 2
      if (itasha) {
        draw(0, 0, Math.max(half * 2.22, zone === 'rear' ? 306 : 286), side * 1.08)
      } else {
        // Echo the motif at the two shoulders, outside the center emblem.
        const wing = Math.max(half - side / 2, truck ? 76 : zone === 'front' ? 67 : 61)
        for (const sign of [-1, 1]) {
          draw(
            sign * (side / 2 + wing * 0.43),
            0,
            wing,
            Math.min(wing * 0.52, side * 0.57),
            truck ? 0 : sign * (zone === 'front' ? -1.17 : -0.27),
            sign < 0,
          )
        }
      }
    }
    mask.clearRect(0, 0, size, size)
    mask.drawImage(high, 0, 0, size, size)
    const image = mask.getImageData(0, 0, size, size)
    const pixels = new Uint32Array(image.data.buffer)
    for (let i = 0; i < pixels.length; i++) {
      if (!pixels[i]) continue
      const dx = Math.abs((i % size) + 0.5 - x)
      const dy = Math.abs((i >> 10) + 0.5 - y) * sy
      if (map.owners[i] !== owner || (!itasha && Math.max(dx, dy) < side / 2 + 2)) {
        pixels[i] = 0
      } else if (map.distance[i]) {
        visible++
      }
    }
    // Keep the same-zone bleed between islands for continuous preview
    // sampling. The exported PNG is clipped by the exact Tesla template.
    mask.putImageData(image, 0, 0)
    output.drawImage(temp, 0, 0)
  }
  if (!visible) throw Error('配饰未覆盖可涂装区域，请换用横向饰带')
  return newLayer('image', (itasha ? '痛车配饰 · ' : '配饰 · ') + titles[area], {
    src: result.toDataURL('image/png'),
  })
}
