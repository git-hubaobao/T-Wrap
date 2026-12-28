import { canvas, newLayer, render, type Project, type Layer } from './studio'

const width = 1024
// Connected components are found on the official template, independent of artwork colors.
// Nearest component extension also partitions the margin sampled by the preview meshes.
export function regions(mask: HTMLImageElement) {
  const ctx = canvas().getContext('2d')!
  ctx.drawImage(mask, 0, 0)
  const data = ctx.getImageData(0, 0, width, width).data
  const labels = new Int32Array(width * width)
  const queue = new Uint32Array(labels.length)
  let count = 0,
    end = 0
  function visit(i: number, label: number, extend: boolean) {
    if (labels[i] > 0 || (!extend && (labels[i] === -1 || data[i * 4 + 3] < 128))) return
    labels[i] = label
    queue[end++] = i
  }
  function flood(extend = false) {
    for (let head = 0; head < end; head++) {
      const i = queue[head],
        label = labels[i]
      if (i % width) visit(i - 1, label, extend)
      if ((i + 1) % width) visit(i + 1, label, extend)
      if (i >= width) visit(i - width, label, extend)
      if (i < width * (width - 1)) visit(i + width, label, extend)
    }
  }
  for (let i = 0; i < labels.length; i++) {
    if (labels[i] || data[i * 4 + 3] < 128) continue
    end = 0
    visit(i, count + 1, false)
    flood()
    if (end >= 220) count++
    else for (let j = 0; j < end; j++) labels[queue[j]] = -1
  }
  if (count < 2 || count > 48) throw Error('模板连通区域不足，无法拆分')
  end = 0
  for (let i = 0; i < labels.length; i++) if (labels[i] > 0) queue[end++] = i
  flood(true)
  return { labels, count, data }
}

export async function splitParts(p: Project, l: Layer) {
  const { texture, mask } = await render({
    ...p,
    layers: [{ ...l, visible: true, blend: 'source-over', opacity: 100 }],
  })
  const { labels, count, data } = regions(mask)
  const pixels = texture.getContext('2d')!.getImageData(0, 0, width, width).data
  const bounds = Array.from({ length: count }, () => ({
    x: width,
    y: width,
    x2: -1,
    y2: -1,
    sx: 0,
    sy: 0,
    n: 0,
  }))
  for (let i = 0; i < labels.length; i++) {
    if (!pixels[i * 4 + 3]) continue
    const b = bounds[labels[i] - 1],
      x = i % width,
      y = i >> 10
    b.x = Math.min(x, b.x)
    b.x2 = Math.max(x, b.x2)
    b.y = Math.min(y, b.y)
    b.y2 = Math.max(y, b.y2)
    if (data[i * 4 + 3] > 127) {
      b.sx += x
      b.sy += y
      b.n++
    }
  }
  const result: Layer[] = []
  for (const [idx, b] of bounds.entries()) {
    if (!b.n) continue
    const w = b.x2 - b.x + 1,
      h = b.y2 - b.y + 1
    const c = canvas(w, h),
      ctx = c.getContext('2d')!
    const image = ctx.createImageData(w, h)
    const input = new Uint32Array(pixels.buffer),
      dest = new Uint32Array(image.data.buffer)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = b.x + x + (b.y + y) * width
        if (labels[i] === idx + 1) dest[x + y * w] = input[i]
      }
    ctx.putImageData(image, 0, 0)
    const cx = b.sx / b.n,
      cy = b.sy / b.n
    const position =
      p.model === 'cybertruck'
        ? cy < 300
          ? '上侧'
          : cy > 710
            ? '下侧'
            : cx < 512
              ? '前部'
              : '后部'
        : (cx < 380 ? '左' : cx > 644 ? '右' : '中') + (cy < 310 ? '前部' : cy > 680 ? '后部' : '中部')
    result.push(
      newLayer('image', position + ' · ' + String(idx + 1).padStart(2, '0'), {
        x: b.x + w / 2,
        y: b.y + h / 2,
        width: w,
        height: h,
        opacity: l.opacity,
        blend: l.blend,
        src: c.toDataURL(),
      }),
    )
  }
  if (result.length < 2) throw Error('图案只覆盖一个部件，无需拆分')
  if (result.length + p.layers.length > 128) throw Error('拆分后超过 128 层，请先整理项目')
  return result
}
