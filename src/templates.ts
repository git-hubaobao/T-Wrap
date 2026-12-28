// IDs are the exact folder names in teslamotors/custom-wraps. See docs/templates.md.
export const templates = [
  { id: 'model3-2024-base', name: 'Model 3', variant: '2024+ 标准 / 高级版' },
  { id: 'model3-2024-performance', name: 'Model 3', variant: '2024+ 高性能版' },
  { id: 'model3', name: 'Model 3', variant: '经典款' },
  { id: 'modely-2025-base', name: 'Model Y', variant: '2025+ 标准版' },
  { id: 'modely-2025-premium', name: 'Model Y', variant: '2025+ 高级版' },
  { id: 'modely-2025-performance', name: 'Model Y', variant: '2025+ 高性能版' },
  { id: 'modely', name: 'Model Y', variant: '经典款' },
  { id: 'modely-l', name: 'Model Y L', variant: '长轴版' },
  { id: 'models-2021', name: 'Model S', variant: '2021+' },
  { id: 'models-2025-plaid', name: 'Model S', variant: '2025+ Plaid' },
  { id: 'modelx-2021', name: 'Model X', variant: '2021+' },
  { id: 'cybertruck', name: 'Cybertruck', variant: '皮卡' },
]

const masks = new Map<string, Promise<HTMLImageElement>>()

export async function loadMask(id: string): Promise<HTMLImageElement> {
  const model = templates.find((t) => t.id === id)
  if (!model) throw new Error('无法识别此车型，请重新选择模板。')
  const cached = masks.get(id)
  if (cached) return cached
  const image = new Image()
  image.src = `${import.meta.env.BASE_URL}templates/${id}.png`
  const pending = image
    .decode()
    .then(() => image)
    .catch(() => {
      masks.delete(id)
      throw new Error(`${model.name} 模板加载失败，请检查安装文件。`)
    })
  masks.set(id, pending)
  return pending
}

// Count the extension in the 30-character limit and avoid Windows device names.
export function pngFilename(name: string): string {
  let stem = name
    .replace(/\.png$/i, '')
    .replace(/[^a-zA-Z0-9 _-]+/g, ' ')
    .trim()
    .replace(/ +/g, ' ')
    .slice(0, 26)
    .trim()
  if (!/[a-zA-Z0-9]/.test(stem)) stem = `T-Wrap-${Date.now().toString(36)}`
  if (/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i.test(stem)) stem = '_' + stem
  return stem + '.png'
}

function resize(source: HTMLCanvasElement, width: number, height: number) {
  const result = document.createElement('canvas')
  result.width = width
  result.height = height
  const ctx = result.getContext('2d')
  if (!ctx) throw new Error('无法创建导出画布。')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, 0, 0, width, height)
  return result
}

/** Input is the clipped 1024×1024 composition without editing guides. */
export async function exportPng(canvas: HTMLCanvasElement, name: string, id?: string) {
  if (!canvas.width || !canvas.height) throw new Error('画布尚未就绪。')
  const filename = pngFilename(name)
  // Cybertruck alone uses a 1024×768 UV map. Keep both axes >= 512.
  const truck = id === 'cybertruck'
  const original = resize(canvas, 1024, truck ? 768 : 1024)
  const widths = truck ? [1024, 960, 896, 832, 768, 704, 684] : [1024, 960, 896, 832, 768, 704, 640, 576, 512]
  for (const size of widths) {
    const image = size === 1024 ? original : resize(original, size, truck ? (size * 3) / 4 : size)
    const blob = await new Promise<Blob | null>((resolve) => image.toBlob(resolve, 'image/png'))
    if (!blob) throw new Error('PNG 编码失败，请重试。')
    if (blob.size <= 1_000_000) return { blob, filename, size, height: image.height }
  }
  throw new Error('PNG 仍超过 1 MB，请减少纹理细节后重新导出。')
}
