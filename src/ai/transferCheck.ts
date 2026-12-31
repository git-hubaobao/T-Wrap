import { regions } from '../parts'
import { canvas, decode } from '../studio'
import { loadMask } from '../templates'
import { panelDefinitions, sectionIndex } from './panels'

// Only compare coordinates where two templates put different physical panels.
// The same stripe on a common door or an identical model is not evidence of error.
// Doors occupy IDs 1–4. On a rotated sheet they can overlap the hood or tailgate.
const roles = [
  'front door',
  'rear door',
  'front fender',
  'rear quarter',
  'hood',
  'rear lid',
  'front bumper',
  'rear bumper',
  'deck',
]
const cached = new Map<string, Uint8Array>()
async function roleGrid(id: string) {
  const existing = cached.get(id)
  if (existing) return existing
  const { labels, data, count } = regions(await loadMask(id))
  const parts = panelDefinitions(id)
  const ids = Array.from({ length: count }, (_, i) =>
    parts
      .filter((p) => p.island === i + 1)
      .map((p) => {
        const role = roles.indexOf(p.part)
        return role < 0 ? 0 : 2 * role + (p.side === 'left' ? 1 : 2)
      }),
  )
  const grid = new Uint8Array(256 * 256)
  for (let i = 0; i < grid.length; i++) {
    const x = (i % 256) * 4 + 2,
      y = (i >> 8) * 4 + 2
    const pixel = y * 1024 + x
    const island = labels[pixel]
    if (data[4 * pixel + 3] >= 200) grid[i] = ids[island - 1][sectionIndex(id, island, x, y)]
  }
  cached.set(id, grid)
  return grid
}

async function grayscale(src: string) {
  const ctx = canvas(256).getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(await decode(src), 0, 0, 256, 256)
  const rgba = ctx.getImageData(0, 0, 256, 256).data
  const values = new Float32Array(256 * 256)
  for (let i = 0; i < values.length; i++) {
    const j = i * 4
    values[i] = rgba[j + 3] < 200 ? NaN : (rgba[j] + rgba[j + 1] + rgba[j + 2]) / 3
  }
  return values
}

export async function suspectUnmovedDoors(from: string, to: string, source: string, preview: string) {
  if (!from || from === to) return false
  const [src, dst, a, b] = await Promise.all([
    roleGrid(from),
    roleGrid(to),
    grayscale(source),
    grayscale(preview),
  ])
  const groups = new Map<number, { aa: number; bb: number; ab: number; samples: number }>()
  const inset = [-514, -512, -510, -2, 2, 510, 512, 514]
  for (let i = 512; i < src.length - 512; i++) {
    const s = src[i],
      d = dst[i]
    if (!s || !d || s === d || Math.min(s, d) > 4 || i % 256 < 2 || i % 256 > 253) continue
    if (inset.some((offset) => src[i + offset] !== s || dst[i + offset] !== d)) continue
    const key = s * 256 + d
    const stats = groups.get(key) || { aa: 0, bb: 0, ab: 0, samples: 0 }
    for (const step of [1, 256]) {
      const u = a[i + step] - a[i - step]
      const v = b[i + step] - b[i - step]
      if (!Number.isFinite(u + v)) continue
      stats.aa += u * u
      stats.bb += v * v
      stats.ab += u * v
      stats.samples++
    }
    groups.set(key, stats)
  }
  // Require texture in both images and correlated gradients in two different
  // source/destination pairs. This is a warning, never a reason to retry.
  let matches = 0
  for (const { aa, bb, ab, samples } of groups.values()) {
    if (samples >= 100 && Math.min(aa, bb) > samples * 20 ** 2 && ab > 0.7 * Math.sqrt(aa * bb)) matches++
  }
  return matches >= 2
}
