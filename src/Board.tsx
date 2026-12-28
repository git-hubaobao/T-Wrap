import { useState, useRef, useLayoutEffect } from 'react'
import { Minus, Plus, Scan, MousePointer2, Hand, Brush, Eraser, Grid2X2 } from 'lucide-react'
import {
  canvas,
  clamp,
  hitLayer,
  layerPoint,
  local,
  type Layer,
  type Project,
  type Stroke,
  type render,
} from './studio'
import { projectCanvas } from './projection'
export type Frame = Awaited<ReturnType<typeof render>>
export type Tool = 'move' | 'pan' | 'brush' | 'erase'
type Props = {
  frame: Frame
  doc: Project
  layer: Layer
  select: (id: string) => void
  patch: (p: Partial<Layer>, key?: string, id?: string) => void
  tool: Tool
  change: (v: Tool) => void
  pen: string
  size: number
}
export function Board({ frame, doc, layer, select, patch, tool, change, pen, size }: Props) {
  const [zoom, z] = useState(1),
    [offset, pan] = useState([0, 0]),
    [guide, show] = useState(true)
  const ref = useRef<HTMLCanvasElement>(null)
  const mask = useRef<Uint8ClampedArray>(undefined)
  const drag = useRef<((e: React.PointerEvent) => void) | null>(null)
  const [hover, point] = useState<number[]>([])
  const drawing = tool === 'brush' || tool === 'erase'
  useLayoutEffect(() => {
    const ctx = canvas().getContext('2d')!
    ctx.drawImage(frame.mask, 0, 0)
    mask.current = ctx.getImageData(0, 0, 1024, 1024).data
  }, [frame.mask])
  useLayoutEffect(() => {
    const ctx = ref.current!.getContext('2d')!
    ctx.clearRect(0, 0, 1024, 1024)
    if (guide) {
      ctx.save()
      ctx.globalAlpha = 0.62
      for (const [x, y] of [
        [2, 0],
        [-2, 0],
        [0, 2],
        [0, -2],
      ])
        ctx.drawImage(frame.mask, x, y)
      ctx.globalCompositeOperation = 'destination-out'
      ctx.globalAlpha = 1
      ctx.drawImage(frame.mask, 0, 0)
      ctx.restore()
    }
    ctx.drawImage(frame.clipped, 0, 0)
    if (!drawing && !layer.locked && layer.visible && layer.kind !== 'fill' && tool === 'move') {
      const outline = layer.stitch && frame.atlas ? canvas() : undefined
      const pen = outline?.getContext('2d') ?? ctx
      pen.save()
      pen.translate(layer.x, layer.y)
      pen.rotate((layer.angle * Math.PI) / 180)
      const w = (layer.width * layer.scale) / 100,
        h = (layer.height * layer.scale) / 100
      pen.strokeStyle = '#ceff32'
      pen.fillStyle = '#fff'
      pen.lineWidth = 2 / zoom
      pen.setLineDash([9 / zoom, 6 / zoom])
      pen.strokeRect(-w / 2, -h / 2, w, h)
      for (const x of [-w / 2, w / 2])
        for (const y of [-h / 2, h / 2]) pen.fillRect(x - 5 / zoom, y - 5 / zoom, 10 / zoom, 10 / zoom)
      pen.restore()
      if (outline && frame.atlas) {
        const projected = projectCanvas(outline, frame.atlas)
        const overlay = projected.getContext('2d')!
        overlay.globalCompositeOperation = 'destination-in'
        overlay.drawImage(frame.mask, 0, 0)
        ctx.drawImage(projected, 0, 0)
      }
    }
    if (drawing && hover.length) {
      ctx.beginPath()
      ctx.arc(hover[0], hover[1], size / 2, 0, Math.PI * 2)
      ctx.strokeStyle = '#000'
      ctx.lineWidth = 4 / zoom
      ctx.stroke()
      ctx.strokeStyle = '#fff'
      ctx.lineWidth = 2 / zoom
      ctx.stroke()
    }
  }, [frame, guide, layer, zoom, tool, hover, size])
  const pos = (e: React.PointerEvent) => {
    const rect = ref.current!.getBoundingClientRect()
    return [((e.clientX - rect.left) * 1024) / rect.width, ((e.clientY - rect.top) * 1024) / rect.height]
  }
  function down(e: React.PointerEvent) {
    if (drag.current || e.button === 2) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const [x, y] = pos(e),
      key = crypto.randomUUID()
    const px = e.clientX,
      py = e.clientY
    if (tool === 'pan' || e.button === 1) {
      drag.current = (m) => pan([offset[0] + m.clientX - px, offset[1] + m.clientY - py])
      return
    }
    if (drawing) {
      if (layer.kind !== 'ink' || layer.locked || !layer.visible) return
      let line: Stroke = {
        color: pen,
        width: (size * 100) / layer.scale,
        erase: tool === 'erase',
        points: [],
      }
      drag.current = (m) => {
        const [cx, cy] = pos(m)
        const p = local(layer, cx, cy).map((v) => Math.round(v + 512))
        line = { ...line, points: [...line.points, ...p] }
        patch({ strokes: [...layer.strokes, line] }, key, layer.id)
      }
      drag.current(e)
      return
    }
    // Handles on a transparent decal are usually on fully clear pixels.
    const onBody = (u: number, v: number) =>
      u >= 0 &&
      v >= 0 &&
      u < 1024 &&
      v < 1024 &&
      !!mask.current?.[4 * (Math.floor(u) + 1024 * Math.floor(v)) + 3]
    const corner = (l: Layer) => {
      if (l.stitch && !onBody(x, y)) return false
      const [a, b] = local(l, ...layerPoint(l, doc.model, x, y))
      const tolerance = ((12 / zoom) * 100) / l.scale
      return (
        l.visible &&
        !l.locked &&
        l.kind !== 'fill' &&
        Math.abs(Math.abs(a) - l.width / 2) < tolerance &&
        Math.abs(Math.abs(b) - l.height / 2) < tolerance
      )
    }
    const hit = (l: Layer) => (!l.stitch || onBody(x, y)) && hitLayer(l, doc.model, x, y)
    const active = corner(layer)
      ? layer
      : (doc.layers
          .slice()
          .reverse()
          .find((l) => hit(l) && ['text', 'shape', 'image'].includes(l.kind) && l.width < 1024) ??
        (hit(layer) ? layer : doc.layers.slice().reverse().find(hit)))
    if (!active) return
    select(active.id)
    const resizing = corner(active)
    const [sx, sy] = layerPoint(active, doc.model, x, y)
    drag.current = (m) => {
      const [u, v] = pos(m)
      if (active.stitch && !onBody(u, v)) return
      const [cx, cy] = layerPoint(active, doc.model, u, v)
      patch(
        resizing
          ? {
              scale: clamp(
                Math.round(
                  (active.scale * Math.hypot(cx - active.x, cy - active.y)) /
                    Math.max(1, Math.hypot(sx - active.x, sy - active.y)),
                ),
                1,
                500,
              ),
            }
          : {
              x: clamp(Math.round(active.x + cx - sx), -1024, 2048),
              y: clamp(Math.round(active.y + cy - sy), -1024, 2048),
            },
        key,
        active.id,
      )
    }
  }
  const fit = () => {
    z(1)
    pan([0, 0])
  }
  const adjust = (s: number) => z((v) => clamp(v * s, 0.25, 6))
  return (
    <>
      <div
        className={'workspace ' + tool}
        onWheel={(e) => adjust(e.deltaY < 0 ? 1.12 : 1 / 1.12)}
        onPointerDown={down}
        onPointerMove={(e) => {
          drag.current?.(e)
          if (drawing) point(pos(e))
        }}
        onPointerLeave={() => point([])}
        onLostPointerCapture={() => (drag.current = null)}
        onPointerUp={() => (drag.current = null)}
      >
        <canvas
          ref={ref}
          width={1024}
          height={1024}
          style={{ transform: 'translate(' + offset[0] + 'px,' + offset[1] + 'px) scale(' + zoom + ')' }}
        />
      </div>
      <div className="float tools">
        {(
          [
            ['move', MousePointer2, '选择和移动'],
            ['pan', Hand, '平移画布'],
            ['brush', Brush, '画笔'],
            ['erase', Eraser, '擦除笔迹'],
          ] as const
        ).map(([k, I, t]) => (
          <button title={t} key={k} className={tool === k ? 'on' : ''} onClick={() => change(k)}>
            <I />
          </button>
        ))}
        <i />
        <button title="模板轮廓" className={guide ? 'on' : ''} onClick={() => show(!guide)}>
          <Grid2X2 />
        </button>
      </div>
      <div className="float dock">
        <button title="缩小" onClick={() => adjust(1 / 1.25)}>
          <Minus />
        </button>
        <button title="适应窗口" onClick={fit}>
          {Math.round(zoom * 100)}%
        </button>
        <button title="放大" onClick={() => adjust(1.25)}>
          <Plus />
        </button>
        <i />
        <button title="重置画布" onClick={fit}>
          <Scan />
        </button>
      </div>
    </>
  )
}
