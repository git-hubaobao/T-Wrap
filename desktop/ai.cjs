'use strict'

const maxBytes = 32 * 1024 * 1024
const channel = 't-wrap:ai'
const cancelChannel = channel + '-cancel'

// The renderer specifies the provider, not arbitrary request methods or headers.
async function request(payload, signal) {
  const { action, apiKey, contentType, body } = payload
  const url = new URL(payload.url)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.hash)
    throw new Error('Invalid provider URL')
  const post = action === 'generations' || action === 'edits'
  const headers = {}
  if (action !== 'download') {
    if ((!post && action !== 'models') || !url.pathname.endsWith(post ? '/images/' + action : '/models'))
      throw new Error('Unsupported AI endpoint')
    if (typeof apiKey !== 'string' || !apiKey.trim()) throw new Error('Missing API key')
    headers.Authorization = 'Bearer ' + apiKey
    if (post) {
      if (!(body instanceof ArrayBuffer) || !body.byteLength || body.byteLength > maxBytes)
        throw new Error('Invalid AI request size')
      if (
        action === 'generations'
          ? contentType !== 'application/json'
          : !/^multipart\/form-data; boundary=[\w-]{1,100}$/.test(contentType)
      )
        throw new Error('Invalid content type')
      headers['Content-Type'] = contentType
    }
  }
  const response = await fetch(url, {
    method: post ? 'POST' : 'GET',
    headers,
    body: post ? body : undefined,
    redirect: 'error',
    credentials: 'omit',
    signal,
  })
  let length = 0
  const chunks = []
  if (response.body) {
    for await (const chunk of response.body) {
      length += chunk.byteLength
      if (length > maxBytes) throw new Error('AI response too large')
      chunks.push(chunk)
    }
  }
  const bytes = new Uint8Array(length)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return { status: response.status, bytes: bytes.buffer }
}

function registerAi(ipcMain, win) {
  const pending = new Map()
  const isOwner = (event) =>
    !win.isDestroyed() && event.sender === win.webContents && event.senderFrame === win.webContents.mainFrame
  const cancel = (event, id) => {
    if (isOwner(event)) pending.get(id)?.abort()
  }
  ipcMain.on(cancelChannel, cancel)
  ipcMain.handle(channel, async (event, payload) => {
    if (!isOwner(event) || typeof payload?.id !== 'string' || pending.has(payload.id))
      throw new Error('Invalid AI request')
    const controller = new AbortController()
    pending.set(payload.id, controller)
    try {
      return await request(payload, AbortSignal.any([controller.signal, AbortSignal.timeout(310000)]))
    } catch {
      // Do not log provider messages, signed URLs or request headers in Electron.
      return null
    } finally {
      pending.delete(payload.id)
    }
  })
  win.once('closed', () => {
    for (const controller of pending.values()) controller.abort()
    ipcMain.removeHandler(channel)
    ipcMain.removeListener(cancelChannel, cancel)
  })
}

module.exports = { registerAi }
