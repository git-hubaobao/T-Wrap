import { useEffect, useRef, useState } from 'react'
import { Check, ImagePlus, LoaderCircle, Sparkles } from 'lucide-react'
import { Modal, type Profile } from './Settings'
import { transferGuide, convertWrap, currentWrap } from './ai/transfer'
import { prepareReference, type Reference } from './ai/wrap'
import type { Project } from './studio'
import { templates } from './templates'
import './transfer.css'

type Props = {
  doc: Project
  config: Profile
  apply: (p: Project) => void
  close: () => void
  settings: () => void
}

const vehicles = templates.map(({ id, name, variant }) => (
  <option key={id} value={id}>
    {name} {variant}
  </option>
))

export default function TransferDialog({ doc, config, apply, close, settings }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const request = useRef<AbortController | null>(null)
  const reading = useRef(0)
  const [source, setSource] = useState<Reference>()
  const [current, setCurrent] = useState(false)
  const [loading, setLoading] = useState(false)
  const [sourceId, setSourceId] = useState('')
  const [target, setTarget] = useState('model3')
  const [guide, setGuide] = useState('')
  const [guideError, setGuideError] = useState('')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [result, setResult] = useState<Awaited<ReturnType<typeof convertWrap>>>()
  const configured = !!(config.apiKey.trim() && config.model.trim() && config.baseUrl.trim())

  useEffect(() => {
    let active = true
    setGuideError('')
    transferGuide(target).then(
      (src) => active && setGuide(src),
      (e) => active && setGuideError(e.message),
    )
    return () => {
      active = false
    }
  }, [target])

  function stop() {
    reading.current++
    request.current?.abort()
    request.current = null
  }
  useEffect(() => stop, [])

  function resetPreview() {
    setResult(undefined)
    setMessage('')
  }

  async function choose(file?: File) {
    if (request.current) return
    const token = ++reading.current
    resetPreview()
    setLoading(true)
    setSource(undefined)
    setCurrent(!file)
    setSourceId(file ? '' : doc.model)
    try {
      const image = file ? await prepareReference(file) : { name: doc.name, src: await currentWrap(doc) }
      if (token === reading.current) setSource(image)
    } catch (e) {
      if (token === reading.current) setMessage((e as Error).message)
    } finally {
      if (token === reading.current) setLoading(false)
    }
  }

  async function convert() {
    if (!source || !guide || !configured || request.current) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    resetPreview()
    try {
      const next = await convertWrap(config, source.src, sourceId, target, notes, controller.signal)
      if (!controller.signal.aborted) setResult(next)
    } catch (e) {
      if (!controller.signal.aborted) setMessage((e as Error).message)
    } finally {
      if (request.current === controller) {
        request.current = null
        setBusy(false)
      }
    }
  }

  function dismiss() {
    stop()
    close()
  }

  return (
    <Modal title="AI 换车型" close={dismiss}>
      <div
        className="transfer"
        onDragOver={(e) => {
          e.preventDefault()
          e.stopPropagation()
          e.dataTransfer.dropEffect = busy ? 'none' : 'copy'
        }}
        onDrop={(e) => {
          e.preventDefault()
          e.stopPropagation()
          if (!busy && e.dataTransfer.files.length) choose(e.dataTransfer.files[0])
        }}
      >
        <fieldset disabled={busy}>
          <div className="transfer-pair">
            <div>
              原车贴
              <div className="transfer-modes">
                <button aria-pressed={!current} onClick={() => input.current?.click()}>
                  上传车贴
                </button>
                <button aria-pressed={current} onClick={() => choose()}>
                  当前涂装
                </button>
              </div>
              <input
                hidden
                ref={input}
                type="file"
                aria-label="选择原车贴"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) choose(file)
                }}
              />
              <button
                className="transfer-image"
                aria-label={source ? '更换原车贴' : '选择原车贴'}
                onClick={() => input.current?.click()}
              >
                {loading ? (
                  <LoaderCircle className="spin" />
                ) : source ? (
                  <img src={source.src} alt="原车贴展开图" />
                ) : (
                  <>
                    <ImagePlus />
                    点击或拖入车贴展开图
                    <small>JPG、PNG、WebP · 32 MB 内</small>
                  </>
                )}
              </button>
              <small title={source?.name}>{source?.name || '请选择已做好的车贴'}</small>
            </div>
            <div>
              <label>
                目标车型
                <select
                  aria-label="目标车型"
                  value={target}
                  onChange={(e) => {
                    if (e.target.value === target) return
                    resetPreview()
                    setGuide('')
                    setTarget(e.target.value)
                  }}
                >
                  {vehicles}
                </select>
              </label>
              <div className="transfer-image">
                {result || guide ? (
                  <img src={result?.preview || guide} alt={result ? '转换预览' : '目标车型蒙版'} />
                ) : (
                  guideError || <LoaderCircle className="spin" />
                )}
              </div>
              <small>{result ? '转换预览 · 已按目标模板裁切' : '目标模板 · 白色区域为车漆'}</small>
            </div>
          </div>
          <details>
            <summary>原车型与补充要求（选填）</summary>
            <label>
              原车型
              <select
                aria-label="原车型"
                disabled={current}
                value={sourceId}
                onChange={(e) => {
                  resetPreview()
                  setSourceId(e.target.value)
                }}
              >
                <option value="">不指定</option>
                {vehicles}
              </select>
            </label>
            <label>
              补充要求
              <textarea
                value={notes}
                placeholder="例如，保留两侧的 01 编号和前盖黑色中线"
                onChange={(e) => {
                  resetPreview()
                  setNotes(e.target.value)
                }}
              />
            </label>
          </details>
        </fieldset>
        {result ? (
          <p role="status">请核对文字和接缝。确认后会切换到目标车型，在 2D 编辑中按部件分层，可撤销。</p>
        ) : (
          <>
            <div className="row between transfer-model">
              <span>图像模型 · {config.model || '未选择'}</span>
              <button className="pull" disabled={busy} onClick={settings}>
                API 设置
              </button>
            </div>
            <p>将向服务商发送原车贴和目标模板两张图。共 1 次双图编辑请求，可能计费，不自动重试。</p>
            {!configured && <p role="status">请先在 API 设置中填写密钥并选择支持双图编辑的模型。</p>}
          </>
        )}
        {message && <p role="alert">{message}</p>}
        <footer>
          {busy ? (
            <>
              <span className="row" role="status">
                <LoaderCircle className="spin" />
                正在转换…
              </span>
              <button
                className="sub"
                onClick={() => {
                  stop()
                  setBusy(false)
                  setMessage('已取消转换，服务商仍可能计费。请先核对记录再重试。')
                }}
              >
                取消转换
              </button>
            </>
          ) : result ? (
            <>
              <button className="sub" onClick={resetPreview}>
                返回调整
              </button>
              <button className="primary" onClick={() => apply(result.project)}>
                <Check />
                确认应用
              </button>
            </>
          ) : (
            <>
              <button className="sub" onClick={dismiss}>
                取消
              </button>
              <button className="primary" disabled={!source || !guide || !configured} onClick={convert}>
                <Sparkles />
                开始转换
              </button>
            </>
          )}
        </footer>
      </div>
    </Modal>
  )
}
