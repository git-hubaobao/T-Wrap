export interface AiConfig {
  baseUrl: string
  apiKey: string
  model: string
  transparency?: 'auto' | 'native' | 'local'
}

export function localMatte(config: AiConfig) {
  return (
    config.transparency === 'local' ||
    (config.transparency !== 'native' && /^gpt-image-2(?:-\d{4}-\d{2}-\d{2})?$/i.test(config.model.trim()))
  )
}

// Gateways sometimes publish the short IDs. Send the chosen ID verbatim.
export const models = [
  'gpt-image-2.6-flare',
  'gpt-image-2.6-sunburst',
  'gpt-image-2.5-flare',
  'gpt-image-2.5-sunburst',
  'gpt-image-2',
  'gpt-image-2.5',
  'gpt-image-2.6',
]

type Action = 'models' | 'generations' | 'edits' | 'download'
interface Payload {
  id: string
  action: Action
  url: string
  apiKey?: string
  contentType?: string
  body?: ArrayBuffer
}
interface Reply {
  status: number
  bytes: ArrayBuffer
}
interface Bridge {
  request(payload: Payload): Promise<Reply | null>
  cancel(id: string): void
}
const maxBytes = 32 * 1024 * 1024

function endpoint(config: AiConfig, path: string) {
  let url: URL
  try {
    url = new URL(config.baseUrl.trim())
  } catch {
    throw new Error('请输入完整的 API 地址，例如 https://api.openai.com/v1')
  }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash)
    throw new Error('请填写 HTTP(S) 接口地址，移除账号、查询参数和锚点。')
  if (!/^[\x21-\x7e]+$/.test(config.apiKey.trim())) throw new Error('请填写有效的 API Key。')
  const base = url.pathname.replace(/\/+$/, '').replace(/\/(?:models|images\/(?:generations|edits))$/i, '')
  url.pathname = (base || '/v1') + '/' + path
  return url
}

async function transport(
  action: Action,
  url: URL,
  signal: AbortSignal,
  key?: string,
  body?: string | FormData,
) {
  const bridge = (globalThis as typeof globalThis & { tWrapAi?: Bridge }).tWrapAi
  const request = new Request(url, {
    method: body ? 'POST' : 'GET',
    body,
    signal,
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    headers: {
      ...(key && { Authorization: 'Bearer ' + key.trim() }),
      ...(typeof body === 'string' && { 'Content-Type': 'application/json' }),
    },
  })
  signal.throwIfAborted()
  try {
    if (bridge) {
      // Serialize multipart once. The boundary in the header must match the bytes sent by Electron.
      const payload: Payload = {
        id: crypto.randomUUID(),
        action,
        url: url.href,
        apiKey: key?.trim(),
      }
      if (body) {
        payload.body = await request.arrayBuffer()
        payload.contentType = request.headers.get('content-type')!
      }
      signal.throwIfAborted()
      const cancel = () => bridge.cancel(payload.id)
      signal.addEventListener('abort', cancel, { once: true })
      try {
        const reply = await bridge.request(payload)
        if (!reply) throw new Error()
        return reply
      } finally {
        signal.removeEventListener('abort', cancel)
      }
    }
    const response = await fetch(request)
    let size = 0
    const limited = response.body?.pipeThrough(
      new TransformStream({
        transform(chunk, controller) {
          size += chunk.byteLength
          if (size > maxBytes) controller.error(new RangeError())
          else controller.enqueue(chunk)
        },
      }),
    )
    return {
      status: response.status,
      bytes: await new Response(limited).arrayBuffer(),
    }
  } catch {
    signal.throwIfAborted()
    if (action === 'download')
      throw new Error('服务已返回图片链接，但下载失败。请先核对服务端记录，避免重复生成。')
    const hint = bridge ? '请检查接口地址和网络连接。' : '请检查接口地址、网络和跨域权限，或使用桌面版。'
    throw new Error(
      '无法读取接口响应。' + hint + (action === 'models' ? '' : '请先核对服务端记录，避免重复生成。'),
    )
  }
}

function json(reply: Reply, key: string, transfer = false) {
  let result
  try {
    result = JSON.parse(new TextDecoder().decode(reply.bytes))
  } catch {
    if (reply.status >= 200 && reply.status < 300)
      throw new Error('服务未返回 JSON，请确认填写的是 API 地址。')
  }
  if (reply.status < 200 || reply.status >= 300 || result?.error) {
    const hint: Record<number, string> = {
      401: '请检查 API Key',
      403: '请检查模型权限',
      404: '请检查接口路径和模型名称',
      429: '请检查额度和请求频率',
    }
    const message = result?.error?.message ?? result?.message
    // A gateway may echo the private prompt or image data in its error message.
    if (
      transfer &&
      ([400, 415, 422, 501].includes(reply.status) ||
        (result?.error && reply.status === 200) ||
        (typeof message === 'string' &&
          /image\[\]|multiple images|one image|single image|多图|单图/i.test(message)))
    )
      throw new Error(
        '接口错误 ' +
          reply.status +
          ' · 请确认接口和模型支持通过 image[] 同时提交车贴、目标蒙版和板件对应参考图。未自动重试。',
      )
    const detail =
      !transfer &&
      typeof message === 'string' &&
      !/ITASHA|Creative brief:|Placement metadata|ZONE:|DECORATION:/i.test(message)
        ? message
            .replaceAll(key.trim(), '***')
            .replace(/(?:Bearer\s+|sk-)[^\s"',]+/gi, '***')
            .slice(0, 240)
        : ''
    throw new Error(['接口错误 ' + reply.status, hint[reply.status], detail].filter(Boolean).join(' · '))
  }
  return result
}

async function timed<T>(
  signal: AbortSignal | undefined,
  timeout: number,
  run: (s: AbortSignal) => Promise<T>,
) {
  const timer = AbortSignal.timeout(timeout)
  const combined = signal ? AbortSignal.any([signal, timer]) : timer
  try {
    combined.throwIfAborted()
    const result = await run(combined)
    combined.throwIfAborted()
    return result
  } catch (error) {
    if (signal?.aborted) throw new DOMException('已取消请求', 'AbortError')
    if (timer.aborted)
      throw new Error(timeout > 30000 ? '等待生成超时，请先核对服务端记录，避免重复生成。' : '拉取模型超时。')
    throw error
  }
}

export function listModels(config: AiConfig, signal?: AbortSignal): Promise<string[]> {
  return timed(signal, 30000, async (s) => {
    const url = endpoint(config, 'models')
    const ids = new Set<string>()
    const cursors = new Set<string>()
    for (;;) {
      const result = json(await transport('models', url, s, config.apiKey), config.apiKey)
      const entries = result?.data ?? result?.models ?? result
      if (!Array.isArray(entries)) throw new Error('未识别模型列表格式，可手动填写模型 ID。')
      for (const item of entries) {
        const id = typeof item === 'string' ? item : item?.id
        if (typeof id === 'string' && id.trim()) ids.add(id.trim())
      }
      if (!result.has_more || !result.last_id || cursors.has(result.last_id)) break
      cursors.add(result.last_id)
      url.searchParams.set('after', result.last_id)
    }
    if (!ids.size) throw new Error('服务未返回可用模型，可手动填写模型 ID。')
    return Array.from(ids)
  })
}

function decodeImage(value: string) {
  try {
    const raw = value.replace(/^data:image\/(?:png|jpe?g|webp);base64,/i, '').replace(/\s/g, '')
    if (!raw || raw.length > maxBytes) throw new Error()
    const data = atob(raw)
    if (data.startsWith('\x89PNG\r\n\x1a\n')) return { data, ext: 'png' }
    if (data.startsWith('\xff\xd8\xff')) return { data, ext: 'jpeg' }
    if (data.startsWith('RIFF') && data.slice(8, 12) === 'WEBP') return { data, ext: 'webp' }
  } catch {
    /* Display a format error without exposing the data. */
  }
  throw new Error('图片数据无效或过大，请使用 PNG、JPEG 或 WebP。')
}

type Reference = string | [source: string, guide: string, panelMap?: string]

function editBody(fields: Record<string, string | number>, reference: Reference) {
  const form = new FormData()
  for (const [name, value] of Object.entries(fields)) form.set(name, String(value))
  const append = (value: string, name: 'wrap' | 'source' | 'target' | 'map') => {
    const { data, ext } = decodeImage(value)
    if ((name === 'target' || name === 'map') && ext !== 'png')
      throw new Error('目标模板和板件对应图必须为 PNG 图片。')
    const bytes = new Uint8Array(data.length)
    for (let i = 0; i < data.length; i++) bytes[i] = data.charCodeAt(i)
    const file = new Blob([bytes], { type: 'image/' + ext })
    form.append(name === 'wrap' ? 'image' : 'image[]', file, name + '.' + ext)
  }
  if (typeof reference === 'string') append(reference, 'wrap')
  else {
    append(reference[0], 'source')
    append(reference[1], 'target')
    if (reference[2]) append(reference[2], 'map')
  }
  return form
}

async function download(value: string, base: URL, signal: AbortSignal) {
  let url: URL
  try {
    url = new URL(value, base)
  } catch {
    throw new Error('图片链接格式无效。')
  }
  if (
    url.username ||
    url.password ||
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.origin === base.origin))
  )
    throw new Error('服务返回了不安全的图片链接。')
  // The signed image URL must never receive the provider's Authorization header.
  const reply = await transport('download', url, signal)
  if (reply.status < 200 || reply.status >= 300) throw new Error('图片下载失败，状态码 ' + reply.status)
  const bytes = new Uint8Array(reply.bytes)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768))
  return btoa(binary)
}

export function generate(
  config: AiConfig,
  prompt: string,
  reference?: string,
  signal?: AbortSignal,
): Promise<string> {
  return requestImage(config, prompt, reference, signal)
}

export function generateTransfer(
  config: AiConfig,
  prompt: string,
  source: string,
  guide: string,
  signal?: AbortSignal,
  panelMap?: string,
): Promise<string> {
  return requestImage(config, prompt, [source, guide, panelMap], signal)
}

function requestImage(
  config: AiConfig,
  prompt: string,
  reference?: Reference,
  signal?: AbortSignal,
): Promise<string> {
  return timed(signal, 300000, async (s) => {
    const transfer = Array.isArray(reference)
    const nativeAlpha = !transfer && !localMatte(config)
    const fields: Record<string, string | number> = {
      model: config.model.trim(),
      prompt: prompt.trim(),
      size: '1024x1024',
      n: 1,
    }
    if (nativeAlpha) {
      fields.background = 'transparent'
      fields.output_format = 'png'
    }
    if (!fields.model) throw new Error('请选择或填写图像模型 ID。')
    if (!fields.prompt) throw new Error('请描述想要的车身图案。')
    const action = reference ? 'edits' : 'generations'
    const url = endpoint(config, 'images/' + action)
    const body = reference ? editBody(fields, reference) : JSON.stringify(fields)
    const reply = await transport(action, url, s, config.apiKey, body)
    let result
    try {
      result = json(reply, config.apiKey, transfer)
    } catch (error) {
      if (nativeAlpha && error instanceof Error && /background|transparen|output_format/i.test(error.message))
        throw Error('接口不支持透明参数时，可在 API 设置中选择「本地去底」后重新生成。' + error.message)
      throw error
    }
    const image = result?.data?.[0]
    let value = image?.b64_json
    if (!value && typeof image?.url === 'string' && image.url)
      value = image.url.startsWith('data:') ? image.url : await download(image.url, url, s)
    if (typeof value !== 'string') throw new Error('服务未返回图片，请确认此模型支持图片接口。')
    const { data, ext } = decodeImage(value)
    const src = 'data:image/' + ext + ';base64,' + btoa(data)
    if (typeof Image !== 'undefined') {
      const probe = new Image()
      probe.src = src
      try {
        await probe.decode()
      } catch {
        throw new Error('服务返回的图片无法解码。')
      }
    }
    return src
  })
}
