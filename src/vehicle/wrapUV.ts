import type { BufferGeometry } from 'three'

// The app and public template revisions differ slightly near seams. Preserve
// all interior UVs. Move only faces that actually sample a transparent texel.
export function fitWrapUV(geometry: BufferGeometry, rgba: Uint8ClampedArray) {
  const size = 1024
  const uv = geometry.attributes.uv1
  const inside = (x: number, y: number) => x >= 0 && x < size && y >= 0 && y < size &&
    rgba[((y | 0) * size + (x | 0)) * 4 + 3] >= 128
  const xy = new Float32Array(6)
  function crosses() {
    const bottom = Math.ceil(Math.max(xy[1], xy[3], xy[5]) - 0.5)
    for (let y = Math.ceil(Math.min(xy[1], xy[3], xy[5]) - 0.5); y < bottom; y++) {
      let lo = Infinity, hi = -Infinity
      for (let i = 0; i < 6; i += 2) {
        const j = (i + 2) % 6
        const a = xy[i + 1], b = xy[j + 1]
        if ((a > y + 0.5) === (b > y + 0.5)) continue
        const x = xy[i] + ((y + 0.5 - a) * (xy[j] - xy[i])) / (b - a)
        lo = Math.min(lo, x)
        hi = Math.max(hi, x)
      }
      for (let x = Math.ceil(lo - 0.5); x < Math.ceil(hi - 0.5); x++)
        if (!inside(x, y)) return true
    }
    return false
  }

  function nearest(x: number, y: number) {
    if (inside(x, y)) return [x, y]
    for (let r = 1; r < size; r++) {
      for (let i = 0; i <= r; i++) {
        for (const sign of [-1, 1]) {
          const dx = sign * i, dy = sign * r
          for (const [u, v] of [[dx, dy], [-dx, dy], [dy, dx], [dy, -dx]]) {
            if (inside(x + u, y + v)) return [Math.floor(x + u) + 0.5, Math.floor(y + v) + 0.5]
          }
        }
      }
    }
    throw Error('空车衣蒙版')
  }

  const count = geometry.index?.count ?? uv.count
  const out = new Float32Array(count * 2)
  const pixel = (v: number) => Math.min(size, Math.max(0, v * size))
  for (let i = 0; i < count; i += 3) {
    for (let k = 0; k < 3; k++) {
      const index = geometry.index ? geometry.index.getX(i + k) : i + k
      xy[2 * k] = pixel(uv.getX(index))
      xy[2 * k + 1] = pixel(uv.getY(index))
    }
    if (crosses()) {
      for (let k = 0; k < 6; k += 2) xy.set(nearest(xy[k], xy[k + 1]), k)
      // For concave boundaries, shorten just this triangle towards an interior sample.
      if (crosses()) {
        const [x, y] = nearest((xy[0] + xy[2] + xy[4]) / 3, (xy[1] + xy[3] + xy[5]) / 3)
        const initial = xy.slice()
        for (const step of [0.03, 0.07, 0.15, 0.3, 0.5, 0.75, 1]) {
          for (let k = 0; k < 6; k++) xy[k] = initial[k] * (1 - step) + (k % 2 ? y : x) * step
          if (!crosses()) break
        }
      }
    }
    for (let k = 0; k < 6; k++) out[i * 2 + k] = xy[k] / size
  }
  return out
}
