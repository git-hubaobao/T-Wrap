import { loadMask, templates } from './templates'
import { layerPoint, prepareSurface, projectCanvas } from './projection'
export { layerPoint }
import type { Zone } from './ai/zones'

export const paints = [
  '疾速青柠',
  '深海电流',
  '熔岩红',
  '星云紫',
  '鎏金夜色',
  '翡翠潮汐',
  '水银黑',
  '暮色山峦',
  '春日樱枝',
  '缎带珍珠',
  '薄荷樱桃',
  '虹彩贝母',
  '丝绒山茶',
  '星月云梦',
  '青花缠枝',
  '蜜糖雏菊',
]
export const blends = {
  'source-over': '正常',
  multiply: '正片叠底',
  screen: '滤色',
  overlay: '叠加',
  'soft-light': '柔光',
  difference: '差值',
}
export type Kind = 'fill' | 'paint' | 'image' | 'text' | 'shape' | 'ink'
export type Stroke = { color: string; width: number; erase: boolean; points: number[] }
export type Layer = {
  stitch?: boolean
  generated?: { role: 'subject' | 'decor'; area: Zone | 'all'; model: string }
  id: string
  kind: Kind
  name: string
  visible: boolean
  locked: boolean
  opacity: number
  blend: keyof typeof blends
  x: number
  y: number
  angle: number
  scale: number
  color: string
  width: number
  height: number
  hue: number
  text: string
  src: string
  paint: number
  shape: 'rect' | 'ellipse' | 'slash'
  font: string
  bold: boolean
  italic: boolean
  outline: boolean
  strokes: Stroke[]
}
export type Project = { version: 1; name: string; model: string; layers: Layer[] }
export const fonts = [
  'Arial',
  'Arial Black',
  'Impact',
  'Georgia',
  'Courier New',
  'Microsoft YaHei',
  'SimHei',
  'SimSun',
  'KaiTi',
]
export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))
export const newLayer = (kind: Kind, name: string, options: Partial<Layer> = {}): Layer => ({
  id: crypto.randomUUID(),
  kind,
  name,
  visible: true,
  locked: false,
  opacity: 100,
  blend: 'source-over',
  x: 512,
  y: 512,
  angle: 0,
  scale: 100,
  color: '#ceff32',
  width: 1024,
  height: 1024,
  hue: 0,
  text: 'T-WRAP',
  src: '',
  paint: 0,
  shape: 'rect',
  font: 'Arial',
  bold: true,
  italic: false,
  outline: false,
  strokes: [],
  ...options,
})
export function starter(model = templates[0].id, blank = false): Project {
  const number = {
    stitch: true,
    text: '07',
    color: '#ffffff',
    font: 'Arial Black',
    italic: true,
    outline: true,
    width: 136,
    height: 78,
  }
  return {
    version: 1,
    name: blank ? '未命名涂装' : '疾速青柠 07',
    model,
    layers: [
      newLayer('fill', '车身底色', { color: blank ? '#d7dadc' : '#171a21', locked: !blank }),
      ...(blank
        ? []
        : [
            newLayer('paint', paints[0], { opacity: 96, stitch: true }),
            newLayer('text', '左门编号', { ...number, x: 182, y: 446, angle: 90 }),
            newLayer('text', '右门编号', { ...number, x: 842, y: 446, angle: -90 }),
          ]),
    ],
  }
}
const imgs = new Map<string, HTMLImageElement>()
export const pathFor = (l: Layer) => (l.kind === 'paint' ? './paint/' + l.paint + '.webp' : l.src)
export async function decode(src: string) {
  if (imgs.has(src)) return imgs.get(src)!
  const image = new Image()
  image.src = src
  await image.decode().catch(() => {
    throw Error('无法解码图片，请使用 PNG、JPEG 或 WebP')
  })
  if (imgs.size >= 36) imgs.delete(imgs.keys().next().value!)
  imgs.set(src, image)
  return image
}
export const canvas = (w = 1024, h = w) =>
  Object.assign(document.createElement('canvas'), { width: w, height: h })
export async function imageLayer(src: string, name: string, full = false) {
  const im = await decode(src)
  const ratio = (full ? 1024 : 440) / Math.max(im.width, im.height)
  const width = full ? 1024 : Math.round(im.width * ratio) || 1,
    height = full ? 1024 : Math.round(im.height * ratio) || 1
  const f = Math.min(1, 2048 / Math.max(im.width, im.height))
  if (f < 1 || src.length > 8000000) {
    const c = canvas(Math.max(1, Math.round(im.width * f)), Math.max(1, Math.round(im.height * f)))
    c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height)
    src = c.toDataURL('image/webp', 0.96)
  }
  return newLayer('image', name, { src, width, height, ...(full ? {} : { y: 204, stitch: true }) })
}
export function stroke(ctx: CanvasRenderingContext2D, s: Stroke) {
  const p = s.points
  ctx.save()
  ctx.globalCompositeOperation = s.erase ? 'destination-out' : 'source-over'
  ctx.strokeStyle = s.color
  ctx.lineWidth = s.width
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(p[0], p[1])
  if (p.length === 2) ctx.lineTo(p[0] + 0.01, p[1])
  for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1])
  ctx.stroke()
  ctx.restore()
}
function draw(ctx: CanvasRenderingContext2D, l: Layer, img?: HTMLImageElement) {
  const { width: w, height: h } = l
  ctx.save()
  ctx.translate(l.x, l.y)
  ctx.rotate((l.angle * Math.PI) / 180)
  ctx.scale(l.scale / 100, l.scale / 100)
  if (l.generated?.role === 'subject') ctx.imageSmoothingQuality = 'high'
  ctx.fillStyle = l.color
  if (img && l.hue) ctx.filter = 'hue-rotate(' + l.hue + 'deg)'
  if (img) ctx.drawImage(img, -w / 2, -h / 2, w, h)
  if (l.kind === 'fill') ctx.fillRect(-512, -512, 1024, 1024)
  if (l.kind === 'text') {
    ctx.font = [
      l.italic ? 'italic' : '',
      l.bold ? '900' : '400',
      h + 'px',
      '"' + l.font + '"',
      ' ,sans-serif',
    ].join(' ')
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'center'
    if (l.outline) {
      ctx.lineJoin = 'round'
      ctx.lineWidth = 8
      ctx.strokeStyle = '#10131b'
      ctx.strokeText(l.text, 0, 2, w * 0.92)
    }
    ctx.fillText(l.text, 0, 2, w * 0.92)
  }
  if (l.kind === 'shape') {
    ctx.beginPath()
    if (l.shape === 'ellipse') ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2)
    else if (l.shape === 'slash') {
      ctx.moveTo(-w / 2, h / 2)
      ctx.lineTo(-w * 0.25, -h / 2)
      ctx.lineTo(w / 2, -h / 2)
      ctx.lineTo(w * 0.25, h / 2)
    } else ctx.rect(-w / 2, -h / 2, w, h)
    ctx.fill()
  }
  if (l.kind === 'ink') {
    ctx.translate(-512, -512)
    for (const line of l.strokes) stroke(ctx, line)
  }
  ctx.restore()
}
// Immutable layer references are shared by consecutive editor snapshots.
// Only reproject changed artwork, and bound the cache independently of undo.
const baked = new Map<string, { layer: Layer; model: string; canvas: HTMLCanvasElement }>()
export async function render(p: Project) {
  const mask = await loadMask(p.model)
  const layers = p.layers.filter((l) => l.visible && l.opacity)
  const [images, atlas] = await Promise.all([
    Promise.all(layers.map((l) => (['paint', 'image'].includes(l.kind) ? decode(pathFor(l)) : undefined))),
    layers.some((l) => l.stitch) ? prepareSurface(p.model) : undefined,
  ])
  const c = canvas(),
    ctx = c.getContext('2d')!
  const scratch = canvas(),
    s = scratch.getContext('2d', { willReadFrequently: true })!
  for (const [i, l] of layers.entries()) {
    ctx.globalAlpha = l.opacity / 100
    ctx.globalCompositeOperation = l.blend
    if (l.stitch && atlas) {
      let entry = baked.get(l.id)
      if (entry?.layer !== l || entry.model !== p.model) {
        s.clearRect(0, 0, 1024, 1024)
        draw(s, l, images[i])
        entry = { layer: l, model: p.model, canvas: projectCanvas(scratch, atlas) }
        baked.set(l.id, entry)
        if (baked.size > 12) baked.delete(baked.keys().next().value!)
      }
      ctx.drawImage(entry.canvas, 0, 0)
    } else if (l.kind === 'ink') {
      s.clearRect(0, 0, 1024, 1024)
      draw(s, l)
      ctx.drawImage(scratch, 0, 0)
    } else draw(ctx, l, images[i])
  }
  const texture = canvas()
  texture.getContext('2d')!.drawImage(c, 0, 0)
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'destination-in'
  ctx.drawImage(mask, 0, 0, 1024, 1024)
  return { texture, clipped: c, mask, atlas, model: p.model }
}
const hitMap = new WeakMap<HTMLImageElement | Layer, Uint8ClampedArray>()
export function opaque(l: Layer, x: number, y: number) {
  if (l.kind !== 'image' && l.kind !== 'ink') return true
  const im = l.kind === 'ink' ? l : imgs.get(l.src)
  if (!im) return true
  let pixels = hitMap.get(im)
  if (!pixels) {
    const ctx = canvas(256).getContext('2d')!
    if (im instanceof HTMLImageElement) ctx.drawImage(im, 0, 0, 256, 256)
    else {
      ctx.scale(0.25, 0.25)
      for (const line of im.strokes) stroke(ctx, line)
    }
    pixels = ctx.getImageData(0, 0, 256, 256).data
    hitMap.set(im, pixels)
  }
  const u = clamp(Math.floor((x / l.width + 0.5) * 256), 0, 255),
    v = clamp(Math.floor((y / l.height + 0.5) * 256), 0, 255)
  return pixels[(u + 256 * v) * 4 + 3] > 12
}
export function local(l: Layer, x: number, y: number) {
  const a = (-l.angle * Math.PI) / 180,
    dx = x - l.x,
    dy = y - l.y
  return [
    ((dx * Math.cos(a) - dy * Math.sin(a)) * 100) / l.scale,
    ((dy * Math.cos(a) + dx * Math.sin(a)) * 100) / l.scale,
  ]
}
export function hitLayer(l: Layer, model: string, u: number, v: number) {
  if (l.locked || !l.visible || !l.opacity || l.kind === 'fill') return false
  const [x, y] = local(l, ...layerPoint(l, model, u, v))
  if (Math.abs(x) > l.width / 2 + 2 || Math.abs(y) > l.height / 2 + 2) return false
  if (l.kind === 'shape') {
    if (l.shape === 'ellipse') return ((2 * x) / l.width) ** 2 + ((2 * y) / l.height) ** 2 <= 1
    if (l.shape === 'slash') return Math.abs(x / l.width + (0.25 * y) / l.height) <= 0.375
  }
  return opaque(l, x, y)
}
export function validate(p: Project): Project {
  const fail = () => {
    throw Error('项目格式或内容不受支持')
  }
  if (
    p?.version !== 1 ||
    !templates.some((t) => t.id === p.model) ||
    typeof p.name !== 'string' ||
    !Array.isArray(p.layers) ||
    !p.layers.length ||
    p.layers.length > 128
  )
    fail()
  const ids = new Set()
  const okColor = (v: string) => /^#[0-9a-f]{6}$/i.test(v)
  const layers = p.layers.map((l) => {
    if (
      !l ||
      typeof l.id !== 'string' ||
      ids.has(l.id) ||
      !['fill', 'image', 'text', 'paint', 'ink', 'shape'].includes(l.kind)
    )
      fail()
    ids.add(l.id)
    const result = newLayer(l.kind, '')
    if (l.stitch !== undefined) {
      if (typeof l.stitch !== 'boolean' || !['image', 'text', 'shape', 'paint'].includes(l.kind)) fail()
      result.stitch = l.stitch
    }
    if (l.generated !== undefined) {
      const meta = l.generated
      if (
        !meta ||
        l.kind !== 'image' ||
        !['subject', 'decor'].includes(meta.role) ||
        !['all', 'left', 'right', 'front', 'rear'].includes(meta.area) ||
        !templates.some((t) => t.id === meta.model)
      )
        fail()
      result.generated = { role: meta.role, area: meta.area, model: meta.model }
    }
    for (const k of Object.keys(result) as (keyof Layer)[]) {
      const val = k === 'hue' && l[k] === undefined ? 0 : l[k]
      if (
        typeof val !== typeof result[k] ||
        (typeof val === 'number' && (!Number.isFinite(val) || Math.abs(val) > 10000))
      )
        fail()
      Object.assign(result, { [k]: val })
    }
    if (
      !okColor(l.color) ||
      !fonts.includes(l.font) ||
      !Object.hasOwn(blends, l.blend) ||
      !Number.isInteger(l.paint) ||
      !paints[l.paint] ||
      l.width < 1 ||
      l.height < 1 ||
      l.scale < 1 ||
      !Array.isArray(l.strokes)
    )
      fail()
    if (l.kind === 'image' ? !/^data:image\/(png|jpeg|webp);base64,/i.test(l.src) : l.src !== '') fail()
    for (const s of l.strokes)
      if (
        !okColor(s.color) ||
        typeof s.erase !== 'boolean' ||
        !Number.isFinite(s.width) ||
        !Array.isArray(s.points) ||
        s.points.length % 2 ||
        !s.points.every(Number.isFinite)
      )
        fail()
    return result
  })
  return { version: 1, model: p.model, name: p.name, layers }
}
export function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.download = name
  a.href = URL.createObjectURL(blob)
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}
export function draft(p?: Project): Promise<Project | undefined> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('t-wrap', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('studio')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result,
        tx = db.transaction('studio', p ? 'readwrite' : 'readonly'),
        store = tx.objectStore('studio')
      const op = p ? store.put(p, 'last') : store.get('last')
      tx.oncomplete = () => {
        db.close()
        resolve(p ? undefined : op.result)
      }
      tx.onabort = () => {
        db.close()
        reject(tx.error)
      }
    }
  })
}
