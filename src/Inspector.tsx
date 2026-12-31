import { useEffect, useState } from 'react'
import {
  Lock,
  Unlock,
  Eye,
  EyeOff,
  Trash2,
  Copy,
  ArrowUp,
  ArrowDown,
  Layers3,
  SlidersHorizontal,
  RotateCcw,
  ImagePlus,
  Type,
  Shapes,
  PaintBucket,
  Brush,
  Bold,
  Italic,
  Scissors,
  Download,
  Combine,
  Check,
} from 'lucide-react'
import { blends, clamp, fonts, pathFor, type Layer, type Kind } from './studio'
import type { Tool } from './Board'
type NumericProps = {
  label: string
  value: number
  min: number
  max: number
  change: (n: number) => void
}

function NumericInput({ label, value, min, max, change }: NumericProps) {
  return (
    <input
      key={value}
      aria-label={label}
      type="number"
      min={min}
      max={max}
      defaultValue={value}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={({ currentTarget: input }) => {
        const n = input.valueAsNumber
        const next = Number.isFinite(n) && n !== value ? clamp(Math.round(n), min, max) : value
        input.value = String(next)
        if (next !== value) change(next)
      }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Escape') {
          e.stopPropagation()
          e.currentTarget.value = String(value)
        } else if (e.key !== 'Enter') return
        e.preventDefault()
        e.currentTarget.blur()
      }}
    />
  )
}

export function Value(props: NumericProps) {
  return (
    <label className="value">
      <span>{props.label}</span>
      <NumericInput {...props} />
    </label>
  )
}
export function Range({ unit, ...props }: NumericProps & { unit: string }) {
  const { label, value, min, max, change } = props
  return (
    <div className="range">
      <label htmlFor={'slider-' + label}>{label}</label>
      <input
        id={'slider-' + label}
        type="range"
        aria-label={label}
        min={min}
        max={max}
        value={value}
        onChange={(e) => change(+e.target.value)}
        style={{
          background:
            'linear-gradient(to right,var(--lime) ' + ((value - min) / (max - min)) * 100 + '%,#494c50 0)',
        }}
      />
      <label className="rangeValue">
        <NumericInput {...props} label={label + '数值'} />
        <span aria-hidden="true">{unit}</span>
      </label>
    </div>
  )
}
function Color({ value, change }: { value: string; change: (c: string) => void }) {
  const [s, set] = useState(value)
  useEffect(() => set(value), [value])
  return (
    <div className="row color">
      <input aria-label="拾色器" type="color" value={value} onChange={(e) => change(e.target.value)} />
      <input
        aria-label="颜色代码"
        value={s}
        onChange={(e) => {
          set(e.target.value)
          if (/^#[a-f0-9]{6}$/i.test(e.target.value)) change(e.target.value)
        }}
        onBlur={() => set(value)}
      />
      {['#ceff32', '#f7f8f9', '#11151a', '#ff5734', '#427aff'].map((c) => (
        <button key={c} title={c} style={{ background: c }} onClick={() => change(c)} />
      ))}
    </div>
  )
}
type Props = {
  toggleStitch: () => void
  layers: Layer[]
  l: Layer
  select: (id: string) => void
  patch: (v: Partial<Layer>, key?: string, id?: string) => void
  split: () => void
  add: (v: Kind) => void
  duplicate: () => void
  remove: () => void
  move: (n: number) => void
  tool: Tool
  pen: string
  size: number
  setPen: (v: string) => void
  setSize: (n: number) => void
}
export default function Inspector({
  toggleStitch,
  layers,
  l,
  select,
  patch,
  split,
  add,
  duplicate,
  remove,
  move,
  tool,
  pen,
  size,
  setPen,
  setSize,
}: Props) {
  const index = layers.indexOf(l)
  const field =
    <K extends keyof Layer>(k: K) =>
    (v: Layer[K]) =>
      patch({ [k]: v }, l.id + k)
  const [rename, edit] = useState('')
  const [from, drag] = useState('')
  const [over, at] = useState('')
  return (
    <aside className="right">
      <section className="stack">
        <div className="heading">
          <h2>
            <Layers3 />
            图层 <small>{layers.length}</small>
          </h2>
          <div className="row actions">
            <button
              disabled={index === layers.length - 1 || l.locked}
              title="上移一层"
              onClick={() => move(index + 1)}
            >
              <ArrowUp />
            </button>
            <button disabled={!index || l.locked} title="下移一层" onClick={() => move(index - 1)}>
              <ArrowDown />
            </button>
            <button title="复制图层" onClick={duplicate}>
              <Copy />
            </button>
            <button title="删除图层" disabled={layers.length === 1 || l.locked} onClick={remove}>
              <Trash2 />
            </button>
          </div>
        </div>
        <div className="add">
          {(
            [
              ['image', ImagePlus, '图片'],
              ['text', Type, '文字'],
              ['shape', Shapes, '形状'],
              ['fill', PaintBucket, '纯色'],
              ['ink', Brush, '画笔'],
            ] as const
          ).map(([k, I, t]) => (
            <button key={k} onClick={() => add(k)} title={'添加' + t}>
              <I />
              {t}
            </button>
          ))}
        </div>
        <div className="list">
          {layers
            .slice()
            .reverse()
            .map((a) => (
              <div
                key={a.id}
                draggable={!a.locked && rename !== a.id}
                onDragStart={() => {
                  drag(a.id)
                  select(a.id)
                }}
                onDragOver={(e) => {
                  if (from) {
                    e.preventDefault()
                    at(a.id)
                  }
                }}
                onDrop={(e) => {
                  if (from) {
                    e.preventDefault()
                    move(layers.indexOf(a))
                  }
                }}
                onDragEnd={() => {
                  drag('')
                  at('')
                }}
                onClick={() => select(a.id)}
                className={
                  'layer ' +
                  (l === a ? 'selected ' : '') +
                  (over === a.id ? 'target ' : '') +
                  (!a.visible ? 'muted' : '')
                }
              >
                <button
                  title={a.visible ? '隐藏图层' : '显示图层'}
                  onClick={(e) => {
                    e.stopPropagation()
                    patch({ visible: !a.visible }, '', a.id)
                  }}
                >
                  {a.visible ? <Eye /> : <EyeOff />}
                </button>
                <div
                  className="thumb"
                  style={a.kind === 'fill' || a.kind === 'shape' ? { background: a.color } : {}}
                >
                  {a.kind === 'text' ? (
                    <Type />
                  ) : a.kind === 'ink' ? (
                    <Brush />
                  ) : (
                    pathFor(a) && <img src={pathFor(a)} alt="" />
                  )}
                </div>
                {rename === a.id ? (
                  <input
                    autoFocus
                    defaultValue={a.name}
                    maxLength={42}
                    onBlur={(e) => {
                      patch({ name: e.target.value.trim() || a.name }, '', a.id)
                      edit('')
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.currentTarget.blur()
                    }}
                  />
                ) : (
                  <span title="双击重命名" onDoubleClick={() => edit(a.id)}>
                    {a.name}
                  </span>
                )}
                <button
                  title={a.locked ? '解锁图层' : '锁定图层'}
                  onClick={(e) => {
                    e.stopPropagation()
                    patch({ locked: !a.locked }, '', a.id)
                  }}
                >
                  {a.locked ? <Lock /> : <Unlock />}
                </button>
              </div>
            ))}
        </div>
      </section>
      <section className="props">
        <div className="heading">
          <h2>
            <SlidersHorizontal />
            图层属性
          </h2>
          <button
            disabled={l.locked}
            title="重置变换和混合"
            onClick={() =>
              patch({
                scale: 100,
                angle: 0,
                hue: 0,
                x: 512,
                y: 512,
                opacity: 100,
                blend: 'source-over',
                ...(l.stitch && l.kind !== 'paint' && l.width < 1024 ? { x: 182, y: 446, angle: 90 } : {}),
              })
            }
          >
            <RotateCcw />
          </button>
        </div>
        {l.locked ? (
          <button className="sub wide" onClick={() => patch({ locked: false })}>
            <Lock />
            解锁后编辑
          </button>
        ) : (
          <>
            {['image', 'paint', 'shape', 'text'].includes(l.kind) && (
              <button
                className={'stitchSwitch wide ' + (l.stitch ? 'on' : 'sub')}
                aria-pressed={!!l.stitch}
                title="按车身连续铺图，跨过模板空隙。已按模板排版的整车图请关闭"
                onClick={toggleStitch}
              >
                <Combine />
                自动拼接
                {l.stitch && <Check />}
              </button>
            )}
            {l.kind === 'ink' && (
              <>
                <Color value={pen} change={setPen} />
                <Range
                  label={tool === 'erase' ? '橡皮擦' : '笔刷'}
                  min={1}
                  max={160}
                  value={size}
                  unit="px"
                  change={setSize}
                />
              </>
            )}
            {l.kind === 'text' && (
              <>
                <input
                  aria-label="文字内容"
                  value={l.text}
                  maxLength={120}
                  onChange={(e) => field('text')(e.target.value)}
                />
                <div className="row">
                  <select aria-label="字体" value={l.font} onChange={(e) => field('font')(e.target.value)}>
                    {fonts.map((f) => (
                      <option key={f}>{f}</option>
                    ))}
                  </select>
                  <button
                    title="加粗"
                    className={l.bold ? 'on' : ''}
                    onClick={() => patch({ bold: !l.bold })}
                  >
                    <Bold />
                  </button>
                  <button
                    title="斜体"
                    className={l.italic ? 'on' : ''}
                    onClick={() => patch({ italic: !l.italic })}
                  >
                    <Italic />
                  </button>
                  <button
                    title="描边"
                    className={l.outline ? 'on' : ''}
                    onClick={() => patch({ outline: !l.outline })}
                  >
                    描边
                  </button>
                </div>
              </>
            )}
            {l.kind === 'shape' && (
              <select
                aria-label="形状"
                value={l.shape}
                onChange={(e) => field('shape')(e.target.value as Layer['shape'])}
              >
                <option value="rect">矩形</option>
                <option value="ellipse">椭圆</option>
                <option value="slash">斜纹</option>
              </select>
            )}
            {['text', 'shape', 'fill'].includes(l.kind) && <Color value={l.color} change={field('color')} />}
            <div className="row">
              <span>混合模式</span>
              <select
                aria-label="混合模式"
                value={l.blend}
                onChange={(e) => field('blend')(e.target.value as Layer['blend'])}
              >
                {Object.entries(blends).map(([v, t]) => (
                  <option key={v} value={v}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <Range label="不透明度" min={0} max={100} value={l.opacity} unit="%" change={field('opacity')} />
            {l.kind !== 'fill' && (
              <>
                <hr />
                <div className="pairs">
                  <Value label="X" value={l.x} change={field('x')} min={-1024} max={2048} />
                  <Value label="Y" value={l.y} change={field('y')} min={-1024} max={2048} />
                </div>
                {['image', 'text', 'shape'].includes(l.kind) && (
                  <div className="pairs">
                    <Value label="宽" value={l.width} change={field('width')} min={1} max={4096} />
                    <Value
                      label={l.kind === 'text' ? '字号' : '高'}
                      value={l.height}
                      change={field('height')}
                      min={1}
                      max={4096}
                    />
                  </div>
                )}
                {l.kind === 'image' && (
                  <button
                    className="sub wide"
                    onClick={() => patch({ x: 512, y: 512, width: 1024, height: 1024, angle: 0, scale: 100 })}
                  >
                    铺满模板
                  </button>
                )}
                {l.generated && (
                  <button
                    className="sub wide"
                    title="保存透明图层的 PNG 源图，不包含后续编辑和其他图层"
                    onClick={() => {
                      const link = document.createElement('a')
                      link.download = 'T-Wrap-' + l.generated!.role + '-' + l.generated!.area + '.png'
                      link.href = l.src
                      link.click()
                    }}
                  >
                    <Download />
                    保存透明源图
                  </button>
                )}
                <Range label="缩放" min={1} max={500} value={l.scale} unit="%" change={field('scale')} />
                <Range label="旋转" min={-180} max={180} value={l.angle} unit="°" change={field('angle')} />
                {['image', 'paint'].includes(l.kind) && (
                  <Range label="色相" min={-180} max={180} value={l.hue} unit="°" change={field('hue')} />
                )}
                {['image', 'paint'].includes(l.kind) && (
                  <button className="sub wide" disabled={!l.visible} onClick={split}>
                    <Scissors />
                    按车身部件拆分
                  </button>
                )}
              </>
            )}
          </>
        )}
      </section>
    </aside>
  )
}
