import { regions } from '../parts'
import { loadMask } from '../templates'

export type Zone = 'front' | 'left' | 'right' | 'rear'
export const zoneOrder: Zone[] = ['front', 'left', 'right', 'rear']
type Frame = { x: number; y: number; w: number; h: number; angle: number }
type Rect = [left: number, top: number, width: number, height: number]

// In zoneOrder. Largest axis-aligned rectangles on the hood and front doors.
// At the rear, favor a tall central hatch area over a long, thin bumper strip.
// The fully opaque mask was inset by 3px before measuring.
// Cybertruck has connected sides, so restrict each door to x=232…438 first.
const safe: Record<string, [Rect, Rect, Rect, Rect]> = {
  'model3-2024-base': [
    [428, 193, 171, 171],
    [101, 327, 125, 215],
    [803, 327, 125, 215],
    [440, 676, 146, 91],
  ],
  'model3-2024-performance': [
    [427, 193, 172, 171],
    [100, 327, 126, 216],
    [802, 327, 126, 216],
    [440, 676, 146, 91],
  ],
  model3: [
    [431, 213, 163, 148],
    [90, 389, 115, 204],
    [825, 387, 112, 203],
    [444, 751, 134, 135],
  ],
  'models-2021': [
    [394, 195, 235, 137],
    [119, 310, 111, 166],
    [795, 313, 110, 164],
    [463, 790, 96, 59],
  ],
  'models-2025-plaid': [
    [394, 195, 235, 137],
    [119, 310, 111, 166],
    [795, 313, 110, 164],
    [463, 790, 96, 59],
  ],
  'modelx-2021': [
    [398, 162, 228, 102],
    [177, 319, 95, 165],
    [752, 319, 95, 165],
    [473, 909, 78, 51],
  ],
  'modely-2025-base': [
    [428, 118, 165, 169],
    [163, 356, 126, 182],
    [740, 362, 127, 182],
    [480, 887, 70, 43],
  ],
  'modely-2025-premium': [
    [419, 124, 185, 182],
    [110, 365, 125, 194],
    [785, 367, 126, 194],
    [474, 880, 72, 44],
  ],
  'modely-2025-performance': [
    [418, 125, 186, 180],
    [110, 365, 124, 193],
    [785, 366, 125, 194],
    [473, 880, 72, 44],
  ],
  'modely-l': [
    [418, 164, 191, 187],
    [37, 291, 144, 205],
    [849, 292, 145, 205],
    [455, 916, 122, 76],
  ],
  modely: [
    [415, 196, 194, 166],
    [37, 297, 158, 225],
    [830, 297, 158, 224],
    [434, 771, 156, 160],
  ],
  cybertruck: [
    [161, 325, 82, 374],
    [235, 852, 200, 120],
    [236, 52, 199, 122],
    [922, 293, 92, 438],
  ],
}

// Classify whole islands by the centroid of their original mask pixels.
// Detached bumper corners on the newer Y templates also belong to the rear.
function panelZone(x: number, y: number, truck: boolean): Zone {
  if (truck) {
    if (y < 330) return 'right'
    if (y > 700) return 'left'
    return x < 512 ? 'front' : 'rear'
  }
  if (Math.abs(x - 512) < 80) return y < 512 ? 'front' : 'rear'
  if (y > 900) return 'rear'
  return x < 512 ? 'left' : 'right'
}

// Distance in editor pixels to unpainted space. Every island converges on the
// same color at its perimeter, even when its neighbors live elsewhere in UV.
function edgeDistance(data: Uint8ClampedArray) {
  const distance = new Uint8Array(1024 * 1024)
  for (let i = 0; i < distance.length; i++) {
    if (data[4 * i + 3] !== 255 || i < 1024 || i % 1024 === 0) continue
    distance[i] = Math.min(64, 1 + distance[i - 1], 1 + distance[i - 1024])
  }
  for (let i = distance.length - 1; i >= 0; i--) {
    distance[i] =
      i >= distance.length - 1024 || i % 1024 === 1023
        ? 0
        : Math.min(distance[i], 1 + distance[i + 1], 1 + distance[i + 1024])
  }
  return distance
}

export async function zoneMap(id: string) {
  if (!Object.hasOwn(safe, id)) throw Error('当前车型缺少分区信息')
  const truck = id === 'cybertruck'
  const { labels, count, data } = regions(await loadMask(id))
  const sums = Array.from({ length: count + 1 }, () => ({ x: 0, y: 0, n: 0 }))
  for (let i = 0; i < labels.length; i++) {
    if (data[i * 4 + 3] < 128) continue
    const s = sums[labels[i]]
    s.x += i % 1024
    s.y += i >> 10
    s.n++
  }
  const panelOwners = new Uint8Array(count + 1)
  for (let i = 1; i <= count; i++) {
    const { x, y, n } = sums[i]
    panelOwners[i] = zoneOrder.indexOf(panelZone(x / n, y / n, truck))
  }
  // regions() already expanded each island into its nearest transparent pixels.
  const owners = new Uint8Array(labels.length)
  for (let i = 0; i < labels.length; i++) owners[i] = panelOwners[labels[i]]

  const angles = truck ? [90, 0, 180, -90] : [180, 90, -90, 0]
  const frames = {} as Record<Zone, Frame>
  zoneOrder.forEach((zone, i) => {
    const [left, top, w, h] = safe[id][i]
    frames[zone] = { x: left + w / 2, y: top + h / 2, w, h, angle: angles[i] }
  })
  return { owners, frames, distance: edgeDistance(data) }
}
