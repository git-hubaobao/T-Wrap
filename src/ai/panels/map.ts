import { regions } from '../../parts'
import { canvas } from '../../studio'
import { loadMask } from '../../templates'
import { numbers, panelDefinitions, panelPairs, sectionIndex, type Panel } from './index'

// Sides of a divided bumper, and smaller portions cut out of a larger role,
// keep the parent color. The label and the table identify the exact section.
const colors: Record<string, number[]> = {
  'front bumper': [0x9cdfc0],
  hood: [0xffdf74],
  'front fender': [0x94aeff, 0x487ac4],
  'roof-side rail': [0xff8ba0, 0xdd5078],
  'front door': [0xf6af59, 0x25c9b4],
  'rear door': [0xc09bea, 0x85c0e7],
  'rear quarter': [0xd860ae, 0x96d875],
  'side mirror': [0xffedb8, 0xbbeef3],
  sill: [0xe56b40, 0x42a18a],
  'rear lid': [0x64b36e],
  'rear bumper': [0xb068e1],
}
const family: Record<string, string> = {
  'rear roof-side rail': 'roof-side rail',
  'rear diffuser': 'rear bumper',
  'rear spoiler': 'rear lid',
  'rear pillar': 'rear lid',
  deck: 'rear lid',
}
function color({ part, side }: Pick<Panel, 'part' | 'side'>) {
  const palette = colors[family[part] || part]
  return palette[side === 'right' && palette.length > 1 ? 1 : 0]
}

// Only cache the downsampled, numbered diagrams. No uploaded images are cached.
const diagrams = new Map<string, Promise<HTMLCanvasElement>>()
async function diagram(id: string) {
  const panels = panelDefinitions(id)
  const { labels, count, data } = regions(await loadMask(id))
  const islands = Array.from({ length: count }, (_, i) => panels.filter((p) => p.island === i + 1))
  if (islands.some((list) => !list.length)) throw Error('车型模板板件数量已变化：' + id)
  const swatches = islands.map((list) => list.map(color))
  const layer = canvas().getContext('2d')!
  const image = layer.createImageData(1024, 1024)
  for (let i = 0; i < labels.length; i++) {
    const offset = 4 * i
    if (!data[offset + 3]) continue
    const island = labels[i]
    const palette = swatches[island - 1]
    const rgb = palette.length === 1 ? palette[0] : palette[sectionIndex(id, island, i % 1024, i >> 10)]
    image.data[offset] = rgb >> 16
    image.data[offset + 1] = (rgb >> 8) & 255
    image.data[offset + 2] = rgb & 255
    image.data[offset + 3] = data[offset + 3]
  }
  layer.putImageData(image, 0, 0)
  const ctx = canvas(456).getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(layer.canvas, 0, 0, 456, 456)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.strokeStyle = '#10141b'
  ctx.fillStyle = '#fff'
  ctx.lineJoin = 'round'
  ctx.lineWidth = 3
  for (const item of panels) {
    const { island, x, y, label } = item
    const at = y * 1024 + x
    if (
      data[at * 4 + 3] < 128 ||
      labels[at] !== island ||
      islands[island - 1][sectionIndex(id, island, x, y)] !== item
    )
      throw Error('车型板件标注与模板不符：' + id + ' #' + label)
    const px = (x * 456) / 1024
    const py = (y * 456) / 1024
    ctx.font = label.endsWith('s') ? 'bold 12px Arial' : 'bold 15px Arial'
    ctx.strokeText(label, px, py)
    ctx.fillText(label, px, py)
  }
  return ctx.canvas
}

function getDiagram(id: string) {
  if (!diagrams.has(id))
    diagrams.set(
      id,
      diagram(id).catch((error) => {
        diagrams.delete(id)
        throw error
      }),
    )
  return diagrams.get(id)!
}

export async function transferPanelMap(source: string, target: string) {
  const pairs = panelPairs(source, target)
  if (!pairs.length) return ''
  const ctx = canvas().getContext('2d')!
  ctx.fillStyle = '#11151b'
  ctx.fillRect(0, 0, 1024, 1024)
  const layers = await Promise.all([getDiagram(source), getDiagram(target)])
  for (const [i, id] of [source, target].entries()) {
    const x = 28 + 512 * i
    const name = id === 'model3' || id === 'modely' ? id + ' classic' : id
    ctx.fillStyle = '#aab9c9'
    ctx.font = 'bold 15px Arial'
    ctx.fillText(i ? 'TARGET   /   IMAGE 2' : 'SOURCE   /   IMAGE 1', x, 29)
    ctx.font = 'bold 21px Arial'
    ctx.fillStyle = '#fff'
    ctx.fillText(
      name
        .replace(/^model/, 'model ')
        .replaceAll('-', ' ')
        .toUpperCase(),
      x,
      57,
    )
    ctx.drawImage(layers[i], x, 66)
  }
  ctx.fillStyle = '#2b343f'
  ctx.fillRect(28, 533, 968, 1)
  ctx.fillStyle = '#c3cedc'
  ctx.font = 'bold 15px Arial'
  ctx.fillText('SOURCE  →  TARGET     /     MATCH PHYSICAL PART AND VEHICLE SIDE', 28, 562)
  const rows = Math.ceil(pairs.length / 2)
  const step = Math.min(43, 378 / rows)
  for (const [i, pair] of pairs.entries()) {
    const x = i < rows ? 28 : 540
    const y = 593 + (i % rows) * step
    ctx.fillStyle = '#' + color(pair).toString(16).padStart(6, '0')
    ctx.fillRect(x, y - 13, 17, 17)
    ctx.fillStyle = '#fff'
    ctx.font = 'bold 16px Arial'
    ctx.fillText(numbers(pair.from) + ' → ' + numbers(pair.to), x + 28, y, 138)
    ctx.font = '16px Arial'
    ctx.fillText(pair.name, x + 176, y, 272)
  }
  ctx.fillStyle = '#aab9c9'
  ctx.font = '14px Arial'
  ctx.fillText(
    'Repeated IDs share an island.    Letters mark subregions.    —  No matching paintable part.',
    28,
    977,
  )
  ctx.fillText('Reference only. Keep the original artwork. Do not paint these IDs or guide colors.', 28, 1001)
  return ctx.canvas.toDataURL()
}
