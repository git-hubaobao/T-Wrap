// Run explicitly with Electron. Node's test runner uses tests/ai.cjs.
if (process.versions.electron && process.type === 'renderer') {
  const { contextBridge, ipcRenderer } = require('electron')
  contextBridge.exposeInMainWorld('tWrapAi', {
    request: (payload) => ipcRenderer.invoke('t-wrap:ai', payload),
    cancel: (id) => ipcRenderer.send('t-wrap:ai-cancel', id),
  })
} else if (process.versions.electron) {
  const { app, BrowserWindow, ipcMain } = require('electron')
  const { createServer } = require('node:http')
  const { once } = require('node:events')
  const assert = require('node:assert/strict')
  const { readFileSync, existsSync } = require('node:fs')
  const path = require('node:path')
  const ts = require('typescript')
  const { registerAi } = require('../desktop/ai.cjs')
  const base64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADUlEQVQImWP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg=='

  app
    .whenReady()
    .then(async () => {
      const calls = []
      const server = createServer(async (req, res) => {
        if (req.url === '/') return res.end('<!doctype html><title>Local AI mock</title>')
        if (req.url === '/favicon.ico') return res.end()
        const chunks = []
        for await (const chunk of req) chunks.push(chunk)
        calls.push({ path: req.url, headers: req.headers, body: Buffer.concat(chunks) })
        res.setHeader('Content-Type', 'application/json')
        if (req.url === '/v1/models') return res.end(JSON.stringify({ data: [{ id: 'local' }] }))
        if (req.url === '/v1/images/edits') return res.end(JSON.stringify({ data: [{ url: '/image.png' }] }))
        if (req.url === '/image.png') return res.end(Buffer.from(base64, 'base64'))
        res.end(JSON.stringify({ data: [{ b64_json: base64 }] }))
      })
      server.listen(0, '127.0.0.1')
      await once(server, 'listening')
      const preload = path.join(__dirname, '../desktop/preload.cjs')
      const win = new BrowserWindow({
        show: false,
        webPreferences: {
          contextIsolation: true,
          sandbox: true,
          partition: 'ai-test',
          preload: existsSync(preload) ? preload : __filename,
        },
      })
      registerAi(ipcMain, win)
      await win.loadURL('http://127.0.0.1:' + server.address().port)
      const { outputText } = ts.transpileModule(
        readFileSync(path.join(__dirname, '../src/ai/client.ts'), 'utf8'),
        { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } },
      )
      const result = await win.webContents.executeJavaScript(`(async () => {
      const exports = {}
      ${outputText}
      if (!globalThis.tWrapAi) throw Error('AI bridge missing')
      const config = { baseUrl: location.origin, apiKey: 'test-only', model: 'local' }
      const ids = await exports.listModels(config)
      const src = await exports.generate(config, '测试')
      const edited = await exports.generate(config, '修改', src)
      return [ids, src, edited]
    })()`)
      const src = 'data:image/png;base64,' + base64
      assert.deepEqual(result, [['local'], src, src])
      assert.deepEqual(
        calls.map((c) => c.path),
        ['/v1/models', '/v1/images/generations', '/v1/images/edits', '/image.png'],
      )
      assert.equal(calls[3].headers.authorization, undefined)
      assert.equal(calls[1].headers.authorization, 'Bearer test-only')
      assert.equal(JSON.parse(calls[1].body).prompt, '测试')
      const form = await new Response(calls[2].body, { headers: calls[2].headers }).formData()
      assert.equal(form.get('prompt'), '修改')
      assert.equal(form.get('image').type, 'image/png')
      console.log('Electron AI IPC + image decode passed')
      win.destroy()
      server.close()
      app.exit(0)
    })
    .catch((error) => {
      console.error(error)
      app.exit(1)
    })
}
