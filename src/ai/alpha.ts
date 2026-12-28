const unclear = '未能分离透明背景，已跳过此图。请在 API 设置中切换透明处理方式或更换模型。'
const empty = '生成图为空或主体过小，请重新生成清晰可见的主体或装饰。'

// Some gateways paint the transparency preview into the image, then add a
// uniform border. A perimeter-only check misses these alternating gray tiles.
function bakedCheckerboard(pixels: Uint8ClampedArray, w: number, h: number) {
  function neutral(i: number) {
    const p = i * 4
    const r = pixels[p]
    return pixels[p + 3] >= 245 && Math.abs(r - pixels[p + 1]) <= 6 && Math.abs(r - pixels[p + 2]) <= 6
      ? r
      : -1
  }
  const step = Math.max(1, Math.floor(Math.min(w, h) / 48))
  for (let gap = 1; gap <= Math.min(w, h) / 3; gap = Math.ceil(gap * 1.35)) {
    let matches = 0,
      samples = 0
    for (let y = 0; y < h - gap; y += step) {
      for (let x = 0; x < w - gap; x += step) {
        samples++
        const i = y * w + x
        const a = neutral(i),
          b = neutral(i + gap)
        if (a < 0 || b < 0 || Math.abs(a - b) < 5) continue
        const c = neutral(i + w * gap),
          d = neutral(i + w * gap + gap)
        if (c >= 0 && d >= 0 && Math.abs(b - c) <= 3 && Math.abs(a - d) <= 3) matches++
      }
    }
    if (matches >= 8 && matches > samples * 0.13) return true
  }
  return false
}

/** Accept native transparency unchanged. Only recover a matte when the raw image
 * has a single, reliably measurable background around its perimeter. */
export function transparentArtwork(input: HTMLCanvasElement): HTMLCanvasElement {
  const { width: w, height: h } = input
  const n = w * h
  if (!n) throw Error(empty)
  const image = input.getContext('2d')!.getImageData(0, 0, w, h)
  const pixels = image.data
  const edge: number[] = []
  let clear = 0,
    visible = 0,
    partial = 0,
    clearEdge = 0
  for (let i = 0; i < n; i++) {
    const a = pixels[i * 4 + 3]
    if (a <= 8) clear++
    if (a >= 24) visible++
    if (a < 255) partial++
    if (i < w || i >= n - w || i % w === 0 || i % w === w - 1) {
      edge.push(i)
      if (a <= 8) clearEdge++
    }
  }
  // No centering or minimum bounding-box requirements: thin edge decals are valid.
  const minimum = Math.max(2, Math.ceil(n / 100000))
  if (visible < minimum) throw Error(empty)
  if (bakedCheckerboard(pixels, w, h)) throw Error(unclear)
  if (partial) {
    if (clear < n * 0.025 || clearEdge < edge.length * 0.15) throw Error(unclear)
    return input
  }

  const bg = [0, 1, 2].map((k) => {
    const values = edge.map((i) => pixels[i * 4 + k]).sort((a, b) => a - b)
    return values[Math.floor(values.length / 2)]
  })
  function distance(i: number) {
    const p = 4 * i
    return Math.max(
      Math.abs(pixels[p] - bg[0]),
      Math.abs(pixels[p + 1] - bg[1]),
      Math.abs(pixels[p + 2] - bg[2]),
    )
  }
  // Two thresholds distinguish a clean matte with compression noise from a
  // gradient, check pattern, or scene that merely has similarly colored corners.
  if (
    edge.filter((i) => distance(i) <= 2).length < edge.length * 0.9 ||
    edge.filter((i) => distance(i) <= 6).length < edge.length * 0.97
  )
    throw Error(unclear)

  // Mark only the exterior. White details enclosed by dark outlines must survive.
  const exterior = new Uint8Array(n)
  const queue = new Uint32Array(n)
  let end = 0
  function visit(i: number) {
    if (exterior[i] || distance(i) > 6) return
    exterior[i] = 1
    queue[end++] = i
  }
  edge.forEach(visit)
  for (let at = 0; at < end; at++) {
    const i = queue[at]
    if (i % w) visit(i - 1)
    if (i % w !== w - 1) visit(i + 1)
    if (i >= w) visit(i - w)
    if (i < n - w) visit(i + w)
  }
  if (end < n * 0.025) throw Error(unclear)
  if (n - end < minimum) throw Error(empty)

  // Recover anti-aliased coverage only where the edge color can be explained
  // by a blend of the matte and a stronger foreground sample immediately inside.
  const out = document.createElement('canvas')
  out.width = w
  out.height = h
  const ctx = out.getContext('2d')!
  const result = ctx.createImageData(w, h)
  const data = result.data
  data.set(pixels)
  const directions = [-1, 1, -w, w]
  let strongest = 0
  let xmin = w,
    xmax = 0,
    ymin = h,
    ymax = 0
  for (let i = 0; i < n; i++) {
    const p = i * 4
    if (exterior[i]) {
      data[p + 3] = 0
      continue
    }
    const x = i % w,
      y = Math.floor(i / w)
    xmin = Math.min(xmin, x)
    xmax = Math.max(xmax, x)
    ymin = Math.min(ymin, y)
    ymax = Math.max(ymax, y)
    strongest = Math.max(strongest, distance(i))
    if (i < w || i >= n - w || !((i + 1) % w) || !(i % w)) continue
    for (const d of directions) {
      if (!exterior[i - d] || exterior[i + d]) continue
      const q = (i + d) * 4
      let dot = 0,
        length = 0
      for (let k = 0; k < 3; k++) {
        const delta = pixels[q + k] - bg[k]
        dot += delta * (pixels[p + k] - bg[k])
        length += delta * delta
      }
      if (length < 32 ** 2) continue
      const alpha = dot / length
      if (alpha <= 0 || alpha >= 0.99) continue
      if (bg.some((b, k) => Math.abs(pixels[p + k] - b - alpha * (pixels[q + k] - b)) > 4)) continue
      for (let k = 0; k < 3; k++) data[p + k] = pixels[q + k]
      data[p + 3] = Math.round(alpha * 255)
      break
    }
  }
  if (strongest < 24) throw Error(unclear)
  // A flat margin outside a full rectangular photograph is not a subject mask.
  // Distinguish that case from intentionally solid geometric decals by inspecting
  // color variation around the recovered rectangle, not its enclosed details.
  const area = (xmax - xmin + 1) * (ymax - ymin + 1)
  if (area >= n * 0.4 && n - end > area * 0.99) {
    const palette = new Set<number>()
    const sample = (x: number, y: number) => {
      const p = (y * w + x) * 4
      if (data[p + 3] >= 230)
        palette.add(((data[p] >> 4) << 8) | ((data[p + 1] >> 4) << 4) | (data[p + 2] >> 4))
    }
    for (let x = xmin; x <= xmax; x++) {
      sample(x, ymin)
      sample(x, ymax)
    }
    for (let y = ymin; y <= ymax; y++) {
      sample(xmin, y)
      sample(xmax, y)
    }
    if (palette.size > 8) throw Error(unclear)
  }
  ctx.putImageData(result, 0, 0)
  return out
}
