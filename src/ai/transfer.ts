import { generateTransfer, type AiConfig } from './client'
import { suspectUnmovedDoors } from './transferCheck'
import { transferPrompt } from './transferPrompt'
import { loadMask, templates } from '../templates'
import { canvas, decode, imageLayer, render, validate, type Project } from '../studio'
import { regions, splitParts } from '../parts'

export { transferPanelMap } from './panels/map'

export async function transferGuide(target: string) {
  const ctx = canvas().getContext('2d')!
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, 1024, 1024)
  ctx.drawImage(await loadMask(target), 0, 0, 1024, 1024)
  return ctx.canvas.toDataURL()
}

export async function currentWrap(doc: Project) {
  const { clipped } = await render(doc)
  if (doc.model !== 'cybertruck') return clipped.toDataURL()
  const ctx = canvas(1024, 768).getContext('2d')!
  ctx.drawImage(clipped, 0, 0, 1024, 768)
  return ctx.canvas.toDataURL()
}

// Use silhouettes only when one template clearly wins. Never classify artwork by hue.
export async function inferSourceVehicle(source: string) {
  const ctx = canvas(192).getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(await decode(source), 0, 0, 192, 192)
  const pixels = ctx.getImageData(0, 0, 192, 192).data
  const matte = pixels[3] < 64 ? 'alpha' : pixels[0] > 127 ? 'white' : 'black'
  const silhouette = new Uint8Array(192 * 192)
  for (let i = 0; i < silhouette.length; i++) {
    const [r, g, b, a] = pixels.subarray(i * 4, i * 4 + 4)
    silhouette[i] = Number(
      a > 127 &&
        (matte === 'alpha' || (matte === 'white' ? Math.min(r, g, b) < 230 : Math.max(r, g, b) > 25)),
    )
  }
  const scores = []
  for (const { id } of templates) {
    // An interrupted template setup must not discard a valid upload or
    // classify it against an incomplete set. Manual selection still works.
    const maskImage = await loadMask(id).catch(() => null)
    if (!maskImage) return ''
    ctx.clearRect(0, 0, 192, 192)
    ctx.drawImage(maskImage, 0, 0, 192, 192)
    const mask = ctx.getImageData(0, 0, 192, 192).data
    let intersection = 0,
      union = 0
    for (let i = 0; i < silhouette.length; i++) {
      const inside = Number(mask[i * 4 + 3] > 127)
      intersection += inside & silhouette[i]
      union += inside | silhouette[i]
    }
    scores.push({ id, ratio: intersection / union })
  }
  scores.sort((a, b) => b.ratio - a.ratio)
  return scores[0].ratio > 0.84 && scores[0].ratio - scores[1].ratio > 0.025 ? scores[0].id : ''
}

// Wholly transparent or missing panels cannot be recovered by extending an edge.
// Grow real colors inside the corresponding official island only. Keep a small
// bleed for the preview mesh without introducing giant invisible layer bounds.
function finishEdges(ctx: CanvasRenderingContext2D, mask: HTMLImageElement) {
  const { labels, count, data } = regions(mask)
  const image = ctx.getImageData(0, 0, 1024, 1024)
  const pixels = new Uint32Array(image.data.buffer)
  const queue = new Uint32Array(labels.length)
  const total = new Uint32Array(count + 1)
  const painted = new Uint32Array(count + 1)
  let end = 0
  for (let i = 0; i < pixels.length; i++) {
    const inside = data[i * 4 + 3] >= 128
    if (inside) total[labels[i]]++
    if (inside && image.data[i * 4 + 3] >= 160) {
      painted[labels[i]]++
      image.data[i * 4 + 3] = 255
      queue[end++] = i
    } else pixels[i] = 0
  }
  for (let n = 1; n <= count; n++) {
    if (painted[n] < total[n] * 0.55)
      throw Error('返回图未覆盖目标车型的第 ' + n + ' 个部件，已停止应用。请核对原图和服务商记录。')
  }
  function visit(i: number, j: number) {
    if (pixels[j] || labels[i] !== labels[j]) return
    pixels[j] = pixels[i]
    queue[end++] = j
  }
  for (let head = 0; head < end; head++) {
    const i = queue[head]
    if (i % 1024) visit(i, i - 1)
    if ((i + 1) % 1024) visit(i, i + 1)
    if (i >= 1024) visit(i, i - 1024)
    if (i < pixels.length - 1024) visit(i, i + 1024)
  }
  ctx.putImageData(image, 0, 0)
}

export async function prepareTransfer(target: string, src: string, signal: AbortSignal) {
  const mask = await loadMask(target)
  const img = await decode(src)
  signal.throwIfAborted()
  const aspect = img.naturalWidth / img.naturalHeight
  if (Math.abs(aspect - 1) > 0.01 && !(target === 'cybertruck' && Math.abs(aspect - 4 / 3) < 0.01))
    throw Error('返回图宽高比与目标模板不符，未修改当前工程。')
  const ctx = canvas().getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, 1024, 1024)
  finishEdges(ctx, mask)
  const project: Project = {
    version: 1,
    model: target,
    name: 'Wrap-' + target,
    layers: [],
  }
  const sheet = await imageLayer(ctx.canvas.toDataURL(), 'AI 换车型 · 整车', true)
  const parts = await splitParts(project, sheet)
  signal.throwIfAborted()
  const original = await imageLayer(src, 'AI 原始返回图', true)
  project.layers = [{ ...original, visible: false }, ...parts]
  const { clipped } = await render(project)
  signal.throwIfAborted()
  return { project: validate(project), preview: clipped.toDataURL() }
}

export async function convertWrap(
  config: AiConfig,
  source: string,
  sourceId: string,
  targetId: string,
  notes: string,
  signal: AbortSignal,
  references: { guide: string; panelMap: string },
) {
  // Submit the previewed references. An explicit blank source must stay blank.
  const { guide, panelMap } = references
  const prompt = transferPrompt(sourceId, targetId, notes)
  signal.throwIfAborted()
  const result = await generateTransfer(config, prompt, source, guide, signal, panelMap || undefined)
  signal.throwIfAborted()
  const prepared = await prepareTransfer(targetId, result, signal)
  const suspect = await suspectUnmovedDoors(sourceId, targetId, source, prepared.preview)
  signal.throwIfAborted()
  return { ...prepared, suspect }
}
