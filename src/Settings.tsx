import { useEffect, useRef, useState } from 'react'
import { Eye, EyeOff, RefreshCw, X, KeyRound, LoaderCircle } from 'lucide-react'
import { listModels, models, type AiConfig } from './ai/client'
declare global {
  interface Window {
    vault?: {
      read(): Promise<{ apiKey: string; baseUrl: string } | null>
      save(cfg: AiConfig): Promise<void>
      remove(): Promise<void>
    }
  }
}
export type Profile = AiConfig & { remote: string[]; remember: boolean }
export const options = (cfg: Profile) =>
  Array.from(new Set([cfg.model, ...cfg.remote, ...models].filter(Boolean)))
export async function loadConfig(): Promise<Profile> {
  const {
    baseUrl = 'https://api.openai.com/v1',
    model = models[0],
    transparency = 'auto',
    remote = [],
  } = JSON.parse(localStorage.getItem('t-wrap-api') || '{}')
  const credential = await window.vault?.read()
  const apiKey = credential?.baseUrl === baseUrl ? credential!.apiKey : ''
  return { baseUrl, model, remote, transparency, apiKey, remember: !!apiKey }
}
export function Modal({
  title,
  children,
  close,
}: {
  title: string
  children: React.ReactNode
  close: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog ref={ref} onCancel={close} aria-label={title}>
      <div className="heading">
        <h2>{title}</h2>
        <button title="关闭" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  )
}
export default function Settings({
  config,
  done,
  close,
}: {
  config: Profile
  done: (v: Profile) => void
  close: () => void
}) {
  const [cfg, set] = useState(config),
    [message, msg] = useState(''),
    [busy, wait] = useState(false),
    [show, toggle] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  const patch = (v: Partial<Profile>) => {
    set({ ...cfg, ...v })
    msg('')
  }
  const pull = async () => {
    request.current = new AbortController()
    wait(true)
    msg('')
    try {
      const remote = await listModels(cfg, request.current.signal)
      patch({
        remote,
        model: remote.includes(cfg.model)
          ? cfg.model
          : remote.find((m) => m.includes('image')) || remote[0] || cfg.model,
      })
      msg('已拉取 ' + remote.length + ' 个模型，请选择支持图像生成的模型。')
    } catch (e) {
      msg((e as Error).message)
    } finally {
      wait(false)
    }
  }
  const save = async () => {
    try {
      const u = new URL(cfg.baseUrl)
      if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || u.hash || u.search)
        throw Error()
    } catch {
      return msg('请填写有效的 HTTP 或 HTTPS 接口地址')
    }
    if (!cfg.model.trim()) return msg('请输入模型 ID')
    const c = {
      ...cfg,
      apiKey: cfg.apiKey.trim(),
      baseUrl: cfg.baseUrl.trim(),
      model: cfg.model.trim(),
      remember: cfg.remember && !!cfg.apiKey.trim(),
    }
    try {
      if (c.remember) await window.vault?.save(c)
      else await window.vault?.remove()
      localStorage.setItem(
        't-wrap-api',
        JSON.stringify({
          baseUrl: c.baseUrl,
          model: c.model,
          remote: c.remote,
          transparency: c.transparency,
        }),
      )
      done(c)
    } catch {
      msg('配置保存失败，请检查系统密钥存储或关闭记住密钥。')
    }
  }
  return (
    <Modal title="API 设置" close={close}>
      <p>使用 OpenAI 兼容的图像接口。请只向可信服务发送密钥，优先使用 HTTPS。</p>
      <fieldset disabled={busy}>
        <label>
          接口地址（Base URL）
          <input
            value={cfg.baseUrl}
            spellCheck={false}
            onChange={(e) =>
              patch({
                baseUrl: e.target.value,
                remote: [],
                apiKey: cfg.baseUrl === config.baseUrl ? '' : cfg.apiKey,
              })
            }
            placeholder="https://api.openai.com/v1"
          />
        </label>
        <label>
          API Key
          <div className="row">
            <input
              autoComplete="off"
              spellCheck={false}
              type={show ? 'text' : 'password'}
              value={cfg.apiKey}
              onChange={(e) => patch({ apiKey: e.target.value })}
              placeholder="输入密钥"
            />
            <button className="sub" title={show ? '隐藏密钥' : '显示密钥'} onClick={() => toggle(!show)}>
              {show ? <EyeOff /> : <Eye />}
            </button>
          </div>
        </label>
        <div className="row between">
          <span>图像模型</span>
          <button className="pull" onClick={pull}>
            {busy ? <LoaderCircle className="spin" /> : <RefreshCw />}拉取模型
          </button>
        </div>
        <select aria-label="模型列表" value={cfg.model} onChange={(e) => patch({ model: e.target.value })}>
          {options(cfg).map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
        <input
          aria-label="自定义模型 ID"
          placeholder="也可以手动填写模型 ID"
          value={cfg.model}
          onChange={(e) => patch({ model: e.target.value })}
        />
        <label>
          透明处理
          <select
            value={cfg.transparency ?? 'auto'}
            onChange={(e) => patch({ transparency: e.target.value as AiConfig['transparency'] })}
          >
            <option value="auto">自动适配模型</option>
            <option value="native">请求透明 PNG</option>
            <option value="local">本地去底（兼容接口）</option>
          </select>
        </label>
        {window.vault ? (
          <label className="row">
            <input
              type="checkbox"
              checked={cfg.remember}
              onChange={(e) => patch({ remember: e.target.checked })}
            />
            <KeyRound />
            在此电脑上加密保存密钥
          </label>
        ) : (
          <p>此浏览器仅在本次会话使用密钥。跨域受限时请使用桌面版。</p>
        )}
      </fieldset>
      {message && <p role="status">{message}</p>}
      <footer>
        <button className="sub" onClick={close}>
          取消
        </button>
        <button disabled={busy} className="primary" onClick={save}>
          保存设置
        </button>
      </footer>
    </Modal>
  )
}
