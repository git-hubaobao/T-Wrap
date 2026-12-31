import { splitParts } from './parts'
import { version } from '../package.json'
import { toggleProjection } from './projection'
import { lazy, Suspense, useState, useRef, useEffect, useReducer, useLayoutEffect } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Box,
  Scan,
  Undo2,
  Redo2,
  KeyRound,
  Download,
  FolderOpen,
  FilePlus,
  Save,
  Sparkles,
  Orbit,
  Plus,
  X,
  Images,
  Mouse,
  LoaderCircle,
  Play,
  Pause,
  ChevronDown,
  CarFront,
  Pencil,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  CircleHelp,
  Check,
  Rotate3D,
  SquareDashed,
  FileImage,
  Settings2,
  MousePointer2,
} from 'lucide-react'
import { templates, exportPng, pngFilename } from './templates'
import {
  starter,
  render,
  validate,
  newLayer,
  download,
  paints,
  draft,
  imageLayer,
  clamp,
  type Project,
  type Layer,
  type Kind,
} from './studio'
import { models, generate, localMatte } from './ai/client'
import { zoneMap, zoneOrder, type Zone } from './ai/zones'
import { artworkFrom, composeZone, zoneReference, titles } from './ai/composite'
import { decorationLayer } from './ai/decoration'
import { prepareReference, wrapPrompt, decorationPrompt, type Reference } from './ai/wrap'
import Settings, { loadConfig, options, Modal, type Profile } from './Settings'
import TransferDialog from './TransferDialog'
import Inspector from './Inspector'
import { Board, type Frame, type Tool } from './Board'
import type { VehicleProps } from './vehicle/Vehicle'
import type { PickPlacement } from './vehicle/interaction'
const Vehicle = lazy(() => import('./vehicle/Vehicle'))
import './style.css'

type History = {
  past: Project[]
  doc: Project
  future: Project[]
  key: string
  time: number
}
type Action = 'undo' | 'redo' | { update: (p: Project) => Project; key: string; time: number }
function reduce(h: History, a: Action): History {
  const { past, doc, future } = h
  if (a === 'undo')
    return past.length
      ? {
          past: past.slice(0, -1),
          doc: past.at(-1)!,
          future: [doc, ...future],
          key: '',
          time: 0,
        }
      : h
  if (a === 'redo')
    return future.length
      ? {
          past: [...past, doc],
          doc: future[0],
          future: future.slice(1),
          key: '',
          time: 0,
        }
      : h
  const next = a.update(doc)
  if (next === doc) return h
  const merge = a.key && h.key === a.key && a.time - h.time < 800
  return {
    past: merge ? past : [...past.slice(-49), doc],
    future: [],
    doc: next,
    key: a.key,
    time: a.time,
  }
}
const views = [
  ['perspective', '透视'],
  ['front', '前视'],
  ['side', '侧视'],
  ['back', '后视'],
  ['top', '俯视'],
] as const
const message = (e: unknown) => (e instanceof Error ? e.message : '操作失败，请重试')
const doors: Record<string, number[]> = {
  'model3-2024-base': [161, 865, 434],
  'model3-2024-performance': [161, 865, 434],
  model3: [143, 885, 490],
  modely: [117, 910, 416],
  'modely-2025-base': [225, 804, 452],
  'modely-2025-performance': [170, 850, 466],
  'modely-2025-premium': [170, 850, 466],
  'modely-l': [109, 921, 400],
  'models-2021': [176, 850, 390],
  'models-2025-plaid': [176, 850, 390],
  'modelx-2021': [235, 790, 406],
  cybertruck: [295, 295, 920],
}
function door(model: string, left: boolean) {
  const [x, r, y] = doors[model]
  const truck = model === 'cybertruck'
  return {
    x: left ? x : r,
    y: truck && !left ? 105 : y,
    angle: truck ? (left ? 0 : 180) : left ? 90 : -90,
  }
}
function switchModel(p: Project, model: string) {
  const layers = p.layers.map((l) => {
    if (l.stitch || l.kind !== 'text' || l.locked || !['左门编号', '右门编号'].includes(l.name)) return l
    const left = l.name === '左门编号'
    const old = door(p.model, left)
    return l.x === old.x && l.y === old.y && l.angle === old.angle ? { ...l, ...door(model, left) } : l
  })
  return { ...p, model, layers }
}
function Studio({ initial, profile, warning }: { initial: Project; profile: Profile; warning: string }) {
  const [h, dispatch] = useReducer(reduce, {
    past: [],
    doc: initial,
    future: [],
    key: '',
    time: 0,
  })
  const doc = h.doc,
    layers = doc.layers,
    model = templates.find((t) => t.id === doc.model)!
  const [id, setId] = useState(layers.find((l) => l.kind === 'paint')?.id || layers.at(-1)!.id)
  const layer = layers.find((l) => l.id === id) || layers.at(-1)!
  const [splitting, cut] = useState(false)
  const picker = useRef<PickPlacement>(undefined)
  const [three, mode] = useState(true),
    [editing, setEditing] = useState(false),
    [tool, setTool] = useState<Tool>('move'),
    [pen, setPen] = useState('#ceff32'),
    [size, setSize] = useState(26)
  const [frame, setFrame] = useState<Frame>(),
    [spin, play] = useState(false),
    [view, setView] = useState<VehicleProps['view']>('perspective'),
    [reset, reframe] = useState(0)
  const [left, showLeft] = useState(innerWidth > 880),
    [right, showRight] = useState(innerWidth > 880)
  const [modal, open] = useState(''),
    [menu, fileMenu] = useState(false)
  const [notice, notify] = useState(warning),
    timer = useRef<number>(0)
  const [status, saved] = useState('本地草稿'),
    [cfg, config] = useState(profile),
    [prompt, describe] = useState(''),
    [ref, refer] = useState(false)
  const [attachment, attach] = useState<Reference>()
  const [reading, setReading] = useState(false)
  const referencePicker = useRef<HTMLInputElement>(null)
  const readingId = useRef(0)
  function resetReference() {
    readingId.current++
    setReading(false)
    attach(undefined)
    refer(false)
  }
  async function chooseReference(file?: File) {
    if (!file || busy) return
    const token = ++readingId.current
    setReading(true)
    try {
      const next = await prepareReference(file)
      if (token !== readingId.current) return
      attach(next)
      refer(false)
    } catch (error) {
      if (token === readingId.current) toast(message(error))
    } finally {
      if (token === readingId.current) setReading(false)
    }
  }
  const [area, setArea] = useState<Zone | 'all'>('all')
  const [itasha, setItasha] = useState(false)
  type Content = 'subject' | 'decor' | 'both'
  const [regularContent, setRegularContent] = useState<Content>('subject')
  const [itashaContent, setItashaContent] = useState<Content>('both')
  const content = itasha ? itashaContent : regularContent
  const setContent = itasha ? setItashaContent : setRegularContent
  const [collection, setCollection] = useState('全部')
  const zones = content === 'decor' ? [] : area === 'all' ? zoneOrder : [area]
  const requests = zones.length + Number(content !== 'subject')
  const [progress, setProgress] = useState('')
  const busy = !!progress
  const req = useRef<AbortController | null>(null)
  const [filename, setName] = useState(''),
    [result, prepare] = useState<Awaited<ReturnType<typeof exportPng>>>()
  const pic = useRef<HTMLInputElement>(null),
    project = useRef<HTMLInputElement>(null),
    title = useRef<HTMLInputElement>(null)
  const toast = (s: string) => {
    notify(s)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => notify(''), 5500)
  }
  const change = (update: (p: Project) => Project, key = '') => dispatch({ update, key, time: Date.now() })
  const patch = (data: Partial<Layer>, key = '', target = layer.id) =>
    change(
      (p) => ({
        ...p,
        layers: p.layers.map((l) => (l.id === target ? { ...l, ...data } : l)),
      }),
      key,
    )
  const select = (v: string) => {
    setId(v)
    if (tool === 'brush' || tool === 'erase') setTool('move')
  }
  const insert = (l: Layer, above?: string) => {
    if (req.current && !l.generated) return toast('请在生成结束后再添加图层')
    if (layers.length >= 128) return toast('已达到 128 层上限')
    change((p) => {
      const job = l.generated
      // A new cutout leaves its surroundings clear. Hide earlier versions of
      // the same generated decal so their silhouettes cannot show through.
      const arr = p.layers.map((old) =>
        job &&
        !old.locked &&
        old.visible &&
        old.generated?.role === job.role &&
        old.generated.area === job.area &&
        old.generated.model === job.model
          ? { ...old, visible: false }
          : old,
      )
      const below =
        job?.role === 'decor'
          ? arr.findIndex((t) => t.generated?.role === 'subject')
          : l.kind === 'paint'
            ? arr.findIndex((t) => t.generated)
            : -1
      arr.splice(above ? arr.findIndex((t) => t.id === above) + 1 : below < 0 ? arr.length : below, 0, l)
      return { ...p, layers: arr }
    })
    select(l.id)
  }
  function remove() {
    if (layer.locked || layers.length === 1) return
    const arr = layers.filter((l) => l !== layer)
    change((p) => ({ ...p, layers: arr }))
    select(arr.at(-1)!.id)
  }
  const duplicate = () =>
    insert(
      {
        ...layer,
        generated: undefined,
        locked: false,
        id: crypto.randomUUID(),
        name: layer.name + ' 副本',
      },
      layer.id,
    )
  function move(i: number) {
    if (layer.locked || i === layers.indexOf(layer)) return
    const arr = layers.filter((l) => l !== layer)
    arr.splice(i, 0, layer)
    change((p) => ({ ...p, layers: arr }))
  }
  function startEditing(active: boolean) {
    if (active) play(false)
    setEditing(active)
  }
  function placement(drop?: { clientX: number; clientY: number }) {
    const anchor = picker.current?.(drop)
    if (anchor) return anchor
    if (view === 'side' || view === 'perspective') return { x: 181, y: 538, angle: 90 }
    if (view === 'back') return { x: 512, y: 889, angle: 0 }
    return { x: 512, y: view === 'front' ? 112 : 195, angle: 180 }
  }
  function add(k: Kind) {
    if (k === 'image') return pic.current?.click()
    const loc = three
      ? { ...placement(), stitch: true }
      : doc.model === 'cybertruck'
        ? { x: 195, y: 512, angle: 90 }
        : {
            y: doc.model === 'modelx-2021' ? 190 : doc.model.includes('2025') ? 214 : 276,
          }
    const l =
      k === 'text'
        ? newLayer(k, '文字', {
            ...loc,
            width: 230,
            height: 52,
            color: '#ffffff',
            italic: true,
          })
        : k === 'shape'
          ? newLayer(k, '形状', {
              shape: 'slash',
              width: 190,
              height: 58,
              ...loc,
            })
          : k === 'ink'
            ? newLayer(k, '手绘图层')
            : newLayer(k, '纯色填充', { color: '#0077ff' })
    insert(l)
    if (k === 'ink') {
      mode(false)
      setTool('brush')
    } else if (three && k !== 'fill') startEditing(true)
  }
  function activate(t: Tool) {
    if (t === 'brush' || t === 'erase') {
      if (layer.kind !== 'ink' || layer.locked || !layer.visible) {
        if (t === 'erase') return toast('请先选中可见且未锁定的手绘图层')
        return add('ink')
      }
    }
    setTool(t)
  }
  async function separate() {
    if (req.current) return toast('请在生成结束后再拆分图层')
    cut(true)
    try {
      const parts = await splitParts(doc, layer)
      change((p) => {
        const arr = [...p.layers],
          idx = arr.indexOf(layer)
        if (idx < 0) return p
        arr.splice(idx, 1, { ...layer, visible: false }, ...parts.reverse())
        return { ...p, layers: arr }
      })
      select(parts[0].id)
      mode(false)
      toast('已拆分为 ' + parts.length + ' 个部件，原图层已隐藏')
    } catch (e) {
      toast(message(e))
    } finally {
      cut(false)
      open('')
    }
  }
  function preset(i: number) {
    const current =
      layer.kind === 'paint'
        ? layer
        : layers
            .slice()
            .reverse()
            .find((l) => l.kind === 'paint' && !l.locked && l.visible)
    if (
      current &&
      !current.locked &&
      !layers
        .slice(layers.indexOf(current) + 1)
        .some((l) => l.visible && !l.generated && l.kind === 'image' && l.width >= 1024)
    ) {
      patch(
        {
          paint: i,
          name: paints[i],
          visible: true,
          stitch: current.stitch ?? true,
        },
        '',
        current.id,
      )
      select(current.id)
    } else insert(newLayer('paint', paints[i], { paint: i, stitch: true }))
  }
  useLayoutEffect(() => {
    let live = true
    render(doc)
      .then((f) => {
        if (live) setFrame(f)
      })
      .catch((e) => {
        if (live) toast(message(e))
      })
    return () => {
      live = false
    }
  }, [doc])
  useEffect(() => {
    let live = true
    saved('保存中…')
    const id = window.setTimeout(
      () =>
        draft(doc)
          .then(() => {
            if (live) saved('已自动保存')
          })
          .catch(() => {
            if (live) saved('草稿失败，请另存')
          }),
      330,
    )
    return () => {
      live = false
      clearTimeout(id)
    }
  }, [doc])
  useEffect(() => {
    if ((tool === 'brush' || tool === 'erase') && (layer.kind !== 'ink' || layer.locked || !layer.visible))
      setTool('move')
  }, [layer, tool])
  useEffect(() => {
    document.querySelector('.layer.selected')?.scrollIntoView({ block: 'nearest' })
  }, [layer.id])
  const [saveRequested, setSaveRequested] = useState(false)
  function save() {
    // Blur commits numeric edits. Serialize after React applies that edit.
    const active = document.activeElement
    if (active instanceof HTMLInputElement && active.type === 'number') active.blur()
    setSaveRequested(true)
  }
  useEffect(() => {
    if (!saveRequested) return
    setSaveRequested(false)
    download(new Blob([JSON.stringify(doc)], { type: 'application/json' }), (doc.name || 'T-Wrap') + '.twrap')
    fileMenu(false)
  }, [saveRequested, doc])
  async function load(file?: File) {
    if (!file) return
    if (busy) return toast('请等待当前生成结束或取消后再切换项目')
    try {
      if (file.size > 256 * 1024 * 1024) throw Error('项目文件超过 256 MB')
      const data = validate(JSON.parse(await file.text()))
      await render(data)
      if (req.current) return toast('请等待生成结束后再打开项目')
      resetReference()
      change(() => data)
      select(data.layers.at(-1)!.id)
      toast('已打开项目')
    } catch (e) {
      toast('打开失败 · ' + message(e))
    }
  }
  async function importFile(file?: File, drop?: { clientX: number; clientY: number }) {
    if (!file) return
    if (file.name.endsWith('.twrap')) return load(file)
    const anchor = three && placement(drop)
    try {
      if (!['image/png', 'image/webp', 'image/jpeg'].includes(file.type) || file.size > 32 * 1024 * 1024)
        throw Error('请使用不超过 32 MB 的 PNG、JPG 或 WebP 图片')
      const src = await new Promise<string>((yes, no) => {
        const r = new FileReader()
        r.onload = () => yes(String(r.result))
        r.onerror = no
        r.readAsDataURL(file)
      })
      const image = await imageLayer(src, file.name)
      if (anchor) {
        Object.assign(image, anchor)
        const bumper = anchor.y < 140 || anchor.y > 850
        image.scale = Math.min(100, Math.round((bumper ? 10500 : 16800) / image.height))
        startEditing(true)
      } else {
        image.angle = 180
        image.scale = 48
      }
      insert(image)
    } catch (e) {
      toast(message(e))
    }
  }
  async function ai() {
    if (req.current) {
      req.current.abort()
      return
    }
    if (!cfg.apiKey) return open('settings')
    if (reading) return
    if (!prompt.trim() && !ref && !attachment) return toast('请描述涂装，或点击「+」添加参考图')
    if (layers.length + requests > 128) return toast('请先整理图层，本次需要 ' + requests + ' 个空位')
    req.current = new AbortController()
    const { signal } = req.current
    let done = 0
    setProgress('准备中')
    try {
      const map = await zoneMap(model.id)
      const truck = model.id === 'cybertruck'
      const texture = ref ? (await render(doc)).texture : undefined
      const source = attachment ? 'upload' : ref ? 'canvas' : 'text'
      const referenceFor = (z: Zone) =>
        attachment?.src ?? (texture ? zoneReference(texture, map, z, truck, itasha) : undefined)
      let palette = ''
      for (const zone of zones) {
        signal.throwIfAborted()
        setProgress(titles[zone] + ' ' + (done + 1) + '/' + requests)
        const text = wrapPrompt(model, prompt, source, zone, palette, localMatte(cfg), itasha)
        const url = await generate(cfg, text, referenceFor(zone), signal)
        signal.throwIfAborted()
        const result = await composeZone(map, zone, url, truck, itasha)
        signal.throwIfAborted()
        palette ||= result.palette
        const subject = result.layer
        if (itasha && (zone === 'left' || zone === 'right')) {
          // The generated cutout is upright. Undo the truck's flat UV aspect
          // adjustment before fitting the same artwork on the continuous side.
          const ratio = subject.width / (subject.height * (truck ? 0.75 : 1))
          subject.height = Math.max(1, Math.min(142, (ratio >= 1.7 ? 415 : 206) / ratio))
          subject.width = clamp(subject.height * ratio, 1, 415)
          subject.stitch = true
          subject.angle = zone === 'left' ? 90 : -90
          subject.x = zone === 'left' ? 182 : 842
          subject.y = 446 + (ratio >= 1.7 ? subject.width * 0.24 : 0)
        }
        insert({
          ...subject,
          generated: { role: 'subject', area: zone, model: model.id },
        })
        done++
      }
      if (content !== 'subject') {
        signal.throwIfAborted()
        setProgress('装饰 ' + (done + 1) + '/' + requests)
        const url = await generate(
          cfg,
          decorationPrompt(model, prompt, source, area, palette, localMatte(cfg), itasha),
          referenceFor(area === 'all' ? 'front' : area),
          signal,
        )
        signal.throwIfAborted()
        const art = await artworkFrom(url)
        signal.throwIfAborted()
        const layer = decorationLayer(map, area, art, truck, itasha)
        insert({
          ...layer,
          generated: { role: 'decor', area, model: model.id },
        })
        done++
      }
      toast('已添加 ' + done + ' 个透明图层')
    } catch (e) {
      const retained = done ? '，已保留 ' + done + ' 个完成图层' : ''
      toast(
        signal.aborted
          ? '已取消生成' + retained
          : (titles[zones[done]] ?? '装饰') + '生成失败' + retained + ' · ' + message(e),
      )
    } finally {
      setProgress('')
      req.current = null
    }
  }
  async function output() {
    open('export')
    prepare(undefined)
    const file = pngFilename(
      /[a-zA-Z]/.test(doc.name) ? doc.name : 'T-Wrap-' + model.name.replaceAll(' ', ''),
    )
    setName(file.slice(0, -4))
    try {
      const { clipped } = await render(doc)
      const ctx = clipped.getContext('2d')!
      if (!ctx.getImageData(0, 0, 1024, 1024).data.some((v, i) => i % 4 === 3 && v > 0))
        throw Error('当前车身为空，请显示图层再导出')
      prepare(await exportPng(clipped, file, model.id))
    } catch (e) {
      open('')
      toast(message(e))
    }
  }
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (modal) return
      if (e.key === 'Escape') {
        fileMenu(false)
        setTool('move')
        setEditing(false)
        return
      }
      const cmd = e.ctrlKey || e.metaKey,
        k = e.key.toLowerCase()
      if (cmd && k === 's') {
        e.preventDefault()
        save()
        return
      }
      if ((e.target as HTMLElement)?.matches('input,textarea,select')) return
      if (cmd) {
        if (!['z', 'y', 'o', 'd', 'e'].includes(k)) return
        e.preventDefault()
        if (k === 'o') project.current?.click()
        else if (k === 'd') duplicate()
        else if (k === 'e') output()
        else if (!busy) dispatch(k === 'y' || e.shiftKey ? 'redo' : 'undo')
      } else if (e.key === 'Delete') remove()
      else if (e.key.startsWith('Arrow') && !layer.locked && layer.kind !== 'fill') {
        e.preventDefault()
        const s = e.shiftKey ? 10 : 1
        patch(
          {
            x: clamp(layer.x + (k === 'arrowleft' ? -s : k === 'arrowright' ? s : 0), -1024, 2048),
            y: clamp(layer.y + (k === 'arrowup' ? -s : k === 'arrowdown' ? s : 0), -1024, 2048),
          },
          id + 'move',
        )
      }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  })
  const activePaint = layers
    .slice()
    .reverse()
    .find((l) => l.visible && (l.kind === 'paint' || (!l.generated && l.kind === 'image' && l.width >= 1024)))
  return (
    <div
      className="app"
      onPointerDown={(e) => {
        if (!(e.target as HTMLElement).closest('.file')) fileMenu(false)
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault()
      }}
      onDrop={(e) => {
        if (e.dataTransfer.files.length) {
          e.preventDefault()
          if (modal) return
          importFile(e.dataTransfer.files[0], {
            clientX: e.clientX,
            clientY: e.clientY,
          })
        }
      }}
    >
      <input
        hidden
        type="file"
        accept="image/png,image/jpeg,image/webp"
        ref={pic}
        onChange={(e) => {
          importFile(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      <input
        hidden
        type="file"
        accept="image/png,image/jpeg,image/webp"
        ref={referencePicker}
        onChange={(e) => {
          chooseReference(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      <input
        hidden
        type="file"
        accept=".twrap"
        ref={project}
        onChange={(e) => {
          load(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      <header>
        <div className="row brand">
          <img src="./logo.svg" alt="" />
          T-Wrap
        </div>
        <i />
        <div className="file">
          <button onClick={() => fileMenu(!menu)}>
            文件
            <ChevronDown />
          </button>
          {menu && (
            <div className="fly">
              <button
                disabled={busy}
                onClick={() => {
                  fileMenu(false)
                  open('new')
                }}
              >
                <FilePlus />
                新建项目
              </button>
              <button
                onClick={() => {
                  fileMenu(false)
                  project.current?.click()
                }}
              >
                <FolderOpen />
                打开项目 <small>Ctrl O</small>
              </button>
              <button onClick={save}>
                <Save />
                保存项目 <small>Ctrl S</small>
              </button>
              <button
                onClick={() => {
                  fileMenu(false)
                  pic.current?.click()
                }}
              >
                <FileImage />
                导入图片
              </button>
            </div>
          )}
        </div>
        <div className="row name">
          <input
            aria-label="项目名称"
            ref={title}
            value={doc.name}
            onChange={(e) => {
              const name = e.target.value
              change((p) => ({ ...p, name }), 'name')
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
            }}
            maxLength={42}
            onBlur={() => {
              if (!doc.name.trim()) change((p) => ({ ...p, name: '未命名涂装' }))
            }}
          />
          <button title="重命名项目" onClick={() => title.current?.select()}>
            <Pencil />
          </button>
        </div>
        <div className="tabs">
          <button onClick={() => mode(false)} className={!three ? 'active' : ''}>
            <SquareDashed />
            2D 编辑
          </button>
          <button onClick={() => mode(true)} className={three ? 'active' : ''}>
            <Box />
            3D 预览
          </button>
        </div>
        <div className="row topActions">
          <button title="撤销 Ctrl Z" disabled={busy || !h.past.length} onClick={() => dispatch('undo')}>
            <Undo2 />
          </button>
          <button title="重做 Ctrl Y" disabled={busy || !h.future.length} onClick={() => dispatch('redo')}>
            <Redo2 />
          </button>
          <i />
          <button title="使用说明" onClick={() => open('help')}>
            <CircleHelp />
          </button>
          <button onClick={() => open('settings')}>
            <KeyRound />
            API 设置
          </button>
          <button className="primary" onClick={output}>
            <Download />
            导出 PNG
          </button>
        </div>
      </header>
      <main>
        {left && (
          <aside className="left">
            <section>
              <h2>
                <CarFront />
                车型模板
              </h2>
              <div className="model">
                <strong>{model.name}</strong>
                <span>{model.variant}</span>
                <ChevronDown />
                <select
                  aria-label="车型模板"
                  disabled={busy}
                  value={model.id}
                  onChange={(e) => {
                    const model = e.target.value
                    change((p) => switchModel(p, model))
                    toast('已切换模板，请检查贴纸和文字的位置')
                  }}
                >
                  {templates.map((m) => (
                    <option value={m.id} key={m.id}>
                      {m.name} · {m.variant}
                    </option>
                  ))}
                </select>
              </div>
              <button className="sub wide" disabled={busy || splitting} onClick={() => open('transfer')}>
                <Sparkles />
                AI 换车型
              </button>
            </section>
            <section className="ai">
              <div className="heading">
                <h2>
                  <Sparkles />
                  AI 生成
                </h2>
                <div className="row generation-actions">
                  <button
                    className="itasha-toggle"
                    aria-label="痛车"
                    aria-pressed={itasha}
                    disabled={busy}
                    title={
                      itasha ? '关闭痛车模式，恢复常规生成' : '开启痛车模式，按车身分区设计角色主视觉和配饰'
                    }
                    onClick={() => setItasha(!itasha)}
                  >
                    {itasha ? <Check /> : <Orbit />}
                    <span>痛车</span>
                  </button>
                  <button title="配置图像接口" onClick={() => open('settings')}>
                    <Settings2 />
                  </button>
                </div>
              </div>
              <div
                className="composer"
                onDragOver={(e) => {
                  if (e.dataTransfer.types.includes('Files')) e.preventDefault()
                }}
                onDrop={(e) => {
                  if (!e.dataTransfer.files.length) return
                  e.preventDefault()
                  e.stopPropagation()
                  chooseReference(e.dataTransfer.files[0])
                }}
                onPaste={(e) => {
                  const image = e.clipboardData.files[0]
                  if (!image?.type.startsWith('image/')) return
                  e.preventDefault()
                  chooseReference(image)
                }}
              >
                <textarea
                  aria-label="描述涂装"
                  disabled={busy}
                  value={prompt}
                  onChange={(e) => describe(e.target.value)}
                  maxLength={3000}
                  placeholder={
                    attachment || ref
                      ? '想改哪些细节？也可以直接生成'
                      : itasha
                        ? '描述角色与主题，或添加参考图…'
                        : '描述涂装风格，或添加参考图…'
                  }
                />
                <div className="row attachments">
                  <button
                    className="addRef"
                    aria-label="上传参考图"
                    title={attachment ? '替换参考图' : '上传参考图'}
                    disabled={reading || busy}
                    onClick={() => referencePicker.current?.click()}
                  >
                    {reading ? <LoaderCircle className="spin" /> : <Plus />}
                  </button>
                  {attachment && (
                    <div className="refThumb">
                      <img src={attachment.src} alt="参考图" title={attachment.name} />
                      <button
                        aria-label="移除参考图"
                        title="移除参考图"
                        disabled={busy || reading}
                        onClick={resetReference}
                      >
                        <X />
                      </button>
                    </div>
                  )}
                  <label
                    className="row reference"
                    title={attachment ? '移除上传的图片后可切换为当前涂装' : '发送当前涂装作为参考图'}
                  >
                    <input
                      type="checkbox"
                      checked={ref}
                      disabled={!!attachment || busy || reading}
                      onChange={(e) => refer(e.target.checked)}
                    />
                    参考当前涂装
                  </label>
                </div>
              </div>
              <select
                aria-label="生成模型"
                disabled={busy}
                value={cfg.model}
                onChange={(e) => config({ ...cfg, model: e.target.value })}
              >
                {options(cfg).map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
              <div className="row zone-picker">
                <select
                  aria-label="生成内容"
                  disabled={busy}
                  value={content}
                  onChange={(e) => setContent(e.target.value as typeof content)}
                >
                  <option value="subject">透明主体</option>
                  <option value="both">主体＋装饰</option>
                  <option value="decor">只做装饰</option>
                </select>
                <select
                  aria-label="生成区域"
                  disabled={busy}
                  value={area}
                  onChange={(e) => setArea(e.target.value as Zone | 'all')}
                >
                  <option value="all">全车分区</option>
                  {zoneOrder.map((z) => (
                    <option value={z} key={z}>
                      {titles[z]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="ai-summary">
                <span>
                  {itasha
                    ? content === 'both'
                      ? '痛车 · 分层构图'
                      : content === 'decor'
                        ? '痛车 · 主题装饰'
                        : '痛车 · 角色主图'
                    : content === 'both'
                      ? '主体与装饰分层'
                      : content === 'decor'
                        ? '透明装饰层'
                        : '保留原有背景'}
                </span>
                <span title="服务商可能按每次生成分别计费">{requests} 次请求 · 可能计费</span>
              </div>
              <button className="primary wide" disabled={reading || splitting} onClick={ai}>
                {busy ? (
                  <>
                    <LoaderCircle className="spin" />
                    {progress} · 取消
                  </>
                ) : (
                  <>
                    <Sparkles />
                    生成涂装
                  </>
                )}
              </button>
            </section>
            <section className="library">
              <div className="heading">
                <h2>
                  <Images />
                  涂装素材 <small>{paints.length}</small>
                </h2>
                <div className="collections" role="group" aria-label="筛选涂装素材">
                  {['全部', '柔彩', '炫酷'].map((name) => (
                    <button key={name} aria-pressed={collection === name} onClick={() => setCollection(name)}>
                      {name}
                    </button>
                  ))}
                </div>
              </div>
              <div className="paints">
                {paints.map(
                  (t, i) =>
                    (collection === '全部' || collection === (i < 8 ? '炫酷' : '柔彩')) && (
                      <button
                        key={i}
                        disabled={busy}
                        title={'应用' + t}
                        className={activePaint?.kind === 'paint' && activePaint.paint === i ? 'picked' : ''}
                        onClick={() => preset(i)}
                      >
                        <img src={'./paint/' + i + '.webp'} alt="" />
                        <span>{t}</span>
                        {activePaint?.kind === 'paint' && activePaint.paint === i && <Check />}
                      </button>
                    ),
                )}
              </div>
            </section>
          </aside>
        )}
        <div className={'stage ' + (three ? 'studio' : 'flat')}>
          {frame?.model === model.id && three && (
            <Suspense fallback={null}>
              <Vehicle
                picker={picker}
                model={model.id}
                texture={frame.texture}
                revision={h.time}
                view={view}
                spin={spin}
                edit={editing && frame.model === model.id ? { layers, layer, select, patch } : undefined}
                reset={reset}
              />
            </Suspense>
          )}
          {frame?.model === model.id && !three && (
            <Board
              frame={frame}
              doc={doc}
              layer={layer}
              tool={tool}
              change={activate}
              pen={pen}
              size={size}
              select={select}
              patch={patch}
            />
          )}
          <button className="panelSwitch ls" title="切换素材面板" onClick={() => showLeft(!left)}>
            {left ? <PanelLeftClose /> : <PanelLeftOpen />}
          </button>
          <button className="panelSwitch rs" title="切换图层面板" onClick={() => showRight(!right)}>
            {right ? <PanelRightClose /> : <PanelRightOpen />}
          </button>
          {three && (
            <>
              <div className="float surfaceTools">
                <button
                  className={!editing ? 'on' : ''}
                  aria-pressed={!editing}
                  onClick={() => startEditing(false)}
                >
                  <Rotate3D />
                  查看车身
                </button>
                <button
                  className={editing ? 'on' : ''}
                  aria-pressed={editing}
                  onClick={() => startEditing(true)}
                >
                  <MousePointer2 />
                  编辑贴图
                </button>
              </div>
              <div className="float dock">
                {views.map(([v, t]) => (
                  <button
                    key={v}
                    className={!spin && v === view ? 'on' : ''}
                    onClick={() => {
                      play(false)
                      setView(v)
                      reframe(reset + 1)
                    }}
                  >
                    {t}
                  </button>
                ))}
                <i />
                <button
                  title={spin ? '暂停旋转' : '自动旋转'}
                  className={spin ? 'on' : ''}
                  onClick={() => {
                    setEditing(false)
                    play(!spin)
                  }}
                >
                  {spin ? <Pause /> : <Play />}
                </button>
                <button
                  title="重置视角"
                  onClick={() => {
                    play(false)
                    setView('perspective')
                    reframe(reset + 1)
                  }}
                >
                  <Scan />
                </button>
              </div>
              {editing ? (
                <div className="hint editingHint">
                  拖动贴图 · 双击放置 · 滚轮缩放 · Shift + 滚轮旋转 · 右键转车
                </div>
              ) : (
                <div className="hint">
                  <Rotate3D />
                  拖动旋转 <Mouse />
                  滚轮缩放
                </div>
              )}
            </>
          )}
          <div className="status">
            <span>
              {status === '已自动保存' && <Check />}
              {status}
            </span>
            <span>
              {three
                ? model.name + ' ' + model.variant + (window.tWrapVehicles?.includes(model.id) ? ' · 本地车型网格' : ' · 3D 参考')
                : model.id === 'cybertruck'
                  ? '导出比例 4:3'
                  : '1024 × 1024 px'}
            </span>
          </div>
        </div>
        {right && (
          <Inspector
            toggleStitch={async () => {
              try {
                const update = await toggleProjection(layer, model.id)
                change((p) =>
                  p.model !== model.id || !p.layers.includes(layer)
                    ? p
                    : {
                        ...p,
                        layers: p.layers.map((l) => (l === layer ? { ...l, ...update } : l)),
                      },
                )
              } catch (e) {
                toast(message(e))
              }
            }}
            split={() => open('split')}
            l={layer}
            layers={layers}
            select={select}
            patch={patch}
            add={add}
            duplicate={duplicate}
            remove={remove}
            move={move}
            tool={tool}
            pen={pen}
            size={size}
            setPen={setPen}
            setSize={setSize}
          />
        )}
      </main>
      {notice && (
        <div role="status" className="toast">
          {notice}
          <button title="关闭提示" onClick={() => notify('')}>
            <X />
          </button>
        </div>
      )}
      {(modal === 'transfer' || modal === 'transfer-settings') && (
        <TransferDialog
          doc={doc}
          config={cfg}
          close={() => open('')}
          settings={() => open('transfer-settings')}
          apply={(next) => {
            change(() => next)
            select(next.layers.at(-1)!.id)
            mode(false)
            setEditing(false)
            setTool('move')
            showRight(true)
            open('')
            toast('已按目标车型拆分为 ' + next.layers.filter((l) => l.visible).length + ' 个部件，可撤销')
          }}
        />
      )}
      {(modal === 'settings' || modal === 'transfer-settings') && (
        <Settings
          config={cfg}
          close={() => open(modal === 'transfer-settings' ? 'transfer' : '')}
          done={(v) => {
            config(v)
            open(modal === 'transfer-settings' ? 'transfer' : '')
            toast('API 设置已保存')
          }}
        />
      )}
      {modal === 'export' && (
        <Modal title="导出车机涂装" close={() => open('')}>
          {result ? (
            <>
              <p>
                {model.name} · {model.variant}
              </p>
              <div className="output">
                <Preview source={result.blob} />
                <div>
                  <strong>PNG</strong>
                  <p>
                    {result.size} × {result.height} px
                    <br />
                    {(result.blob.size / 1000).toFixed(1)} KB
                  </p>
                  <span>
                    <Check />
                    小于 1 MB
                  </span>
                </div>
              </div>
              <label>
                文件名称
                <input
                  value={filename}
                  maxLength={26}
                  onChange={(e) => setName(e.target.value.replace(/[^a-zA-Z0-9 _-]/g, ''))}
                />
              </label>
              <p>
                仅使用英文字母、数字、空格、下划线或短横线。将 PNG 放入 U 盘的 Wraps 文件夹，或从 Tesla
                手机应用上传。
              </p>
              <footer>
                <button className="sub" onClick={() => open('')}>
                  取消
                </button>
                <button
                  className="primary"
                  disabled={!/[a-zA-Z0-9]/.test(filename)}
                  onClick={() => {
                    download(result.blob, pngFilename(filename))
                    open('')
                  }}
                >
                  <Download />
                  保存 PNG
                </button>
              </footer>
            </>
          ) : (
            <p>正在检查图像尺寸和文件大小…</p>
          )}
        </Modal>
      )}
      {modal === 'split' && (
        <Modal
          title="按车身部件拆分"
          close={() => {
            if (!splitting) open('')
          }}
        >
          <p>
            将当前图案按车型模板中分开的区域拆成独立图片图层。原图层会隐藏，可以重新显示或撤销。连在一起的部件会保留在同一层。
          </p>
          <footer>
            <button disabled={splitting} className="sub" onClick={() => open('')}>
              取消
            </button>
            <button disabled={splitting} className="primary" onClick={separate}>
              {splitting ? '正在拆分…' : '确认拆分'}
            </button>
          </footer>
        </Modal>
      )}
      {modal === 'new' && (
        <Modal title="新建项目" close={() => open('')}>
          <p>使用当前车型创建空白涂装，将替换本地草稿。需要保留当前项目时，请先保存项目文件。</p>
          <footer>
            <button className="sub" onClick={save}>
              保存当前项目
            </button>
            <button
              className="primary"
              onClick={() => {
                const next = starter(doc.model, true)
                resetReference()
                change(() => next)
                select(next.layers[0].id)
                open('')
              }}
            >
              新建空白项目
            </button>
          </footer>
        </Modal>
      )}
      {modal === 'help' && (
        <Modal title={'使用 T-Wrap ' + version} close={() => open('')}>
          <h3>设计与编辑</h3>
          <p>
            在 3D 预览点「编辑贴图」，拖动图案，滚轮缩放，Shift + 滚轮旋转。也可先选图层，再双击车漆放置。
            拖动背景或按住右键转动车身，Esc 返回查看。切换到 2D 可检查每块面板。
          </p>
          <p>
            新导入的图片和痛车两侧主体默认开启「自动拼接」，旧工程保留原排版。已按模板排好版的整车图请关闭此项，再点「铺满模板」。
            拼接图层的选框也会按面板裁切，角点不可见时可用属性栏缩放。
          </p>
          <p>
            先选车型，再应用涂装素材或生成新图层。2D
            模式下拖动图层，拖动角点缩放。中键平移，滚轮缩放。双击图层名可改名，拖动列表可排序。画笔与橡皮擦用于手绘图层。选中图片或涂装素材，在图层属性底部可按车身部件拆分。
          </p>
          <h3>分区生成</h3>
          <p>
            点「+」上传参考图，或直接描述涂装。透明主体保留下方设计，全车 4 次请求，单区 1
            次。「主体＋装饰」另用 1 次请求生成独立装饰层。每次可能单独计费。取消后保留已完成的图层。
          </p>
          <p>
            点亮「痛车」后，上传角色参考图或描述角色与主题。默认按「主体＋装饰」分层生成，车侧使用跨门构图。可以单选主体或装饰，也可以只重画某个区域。再次点击「痛车」恢复常规生成选项。
          </p>
          <h3>保存与预览</h3>
          <p>
            Ctrl + S 保存分层项目，Ctrl + O 打开。Ctrl + Z 撤销，Ctrl + Y
            重做。程序自动保存最近一份本地草稿。切换模板后请检查各部件位置。
          </p>
          <p>
            3D
            预览、车身编辑和自动拼接使用当前年款与版本的参考网格。模型和贴图坐标由第三方及本项目制作，接缝以车机显示为准。
          </p>
          <h3>传到车机</h3>
          <p>
            导出 PNG，使用 Tesla 手机应用的 Creations → Wrap → Upload，或将 PNG 放入 U 盘根目录的 Wraps
            文件夹。在车机玩具箱的喷漆车间中选择涂装。
          </p>
          <p>
            独立工具，与 Tesla 无隶属关系。模板来源 teslamotors/custom-wraps。3D 参考模型使用 CC BY 4.0 和 MIT
            许可。作者、来源及改动见 docs/vehicle。
          </p>
        </Modal>
      )}
    </div>
  )
}
function Preview({ source }: { source: Blob }) {
  const [url, set] = useState('')
  useEffect(() => {
    const v = URL.createObjectURL(source)
    set(v)
    return () => URL.revokeObjectURL(v)
  }, [source])
  return url ? <img src={url} alt="导出预览" /> : null
}
async function boot() {
  let initial = starter(),
    warning = '',
    profile: Profile = {
      baseUrl: 'https://api.openai.com/v1',
      apiKey: '',
      model: models[0],
      remote: [],
      remember: false,
    }
  try {
    const data = await draft()
    if (data) initial = validate(data)
  } catch {
    warning = '上一次草稿读取失败'
  }
  try {
    profile = await loadConfig()
  } catch {
    warning = '无法读取 API 配置，请重新设置'
  }
  createRoot(document.getElementById('root')!).render(
    <Studio initial={initial} profile={profile} warning={warning} />,
  )
}
boot()
