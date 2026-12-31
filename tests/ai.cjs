const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createServer } = require('node:http')
const { EventEmitter, once } = require('node:events')
const { registerAi } = require('../desktop/ai.cjs')

const png =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADUlEQVQImWP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg=='
const src = 'data:image/png;base64,' + png
const key = 'mock-provider-token'

// In-process substitute for the two IPC channels. All HTTP requests hit a real loopback server.
function connect(t) {
  const ipc = new EventEmitter()
  ipc.handle = (channel, fn) => (ipc.handler = fn)
  ipc.removeHandler = () => delete ipc.handler
  const win = Object.assign(new EventEmitter(), {
    isDestroyed: () => false,
    webContents: { mainFrame: {} },
  })
  const event = {
    sender: win.webContents,
    senderFrame: win.webContents.mainFrame,
  }
  registerAi(ipc, win)
  globalThis.tWrapAi = {
    request: (payload) => ipc.handler(event, structuredClone(payload)),
    cancel: (id) => ipc.emit('t-wrap:ai-cancel', event, id),
  }
  t.after(() => {
    delete globalThis.tWrapAi
    win.emit('closed')
    assert.equal(ipc.handler, undefined)
    assert.equal(ipc.listenerCount('t-wrap:ai-cancel'), 0)
  })
}

for (const desktop of [false, true]) {
  test(desktop ? 'Desktop IPC transport' : 'Direct fetch transport', async (t) => {
    const { listModels, generate, generateTransfer, models } = await import('../src/ai/client.ts')
    if (desktop) connect(t)
    const calls = []
    const waiting = Promise.withResolvers()
    const editing = Promise.withResolvers()
    const server = createServer(async (req, res) => {
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      const data = Buffer.concat(chunks)
      calls.push({
        method: req.method,
        path: req.url,
        auth: req.headers.authorization,
        data,
        headers: req.headers,
      })
      const reply = (obj) => res.end(JSON.stringify(obj))
      switch (req.url) {
        case '/v1/models':
          return reply({
            data: [{ id: 'gpt-image-2' }],
            has_more: true,
            last_id: 'gpt-image-2',
          })
        case '/v1/models?after=gpt-image-2':
          return reply({ data: [{ id: 'gpt-image-2' }, 'local-model'] })
        case '/v1/images/generations':
          return reply({ data: [{ b64_json: png }] })
        case '/v1/images/edits':
          return reply({ data: [{ url: '/preview.png' }] })
        case '/single/images/edits':
          res.statusCode = 422
          return reply({
            error: {
              message: 'Only one image allowed. ' + key + ' private prompt',
            },
          })
        case '/slow/images/edits':
          editing.resolve()
          return
        case '/preview.png':
          return res.end(Buffer.from(png, 'base64'))
        case '/deny/models':
          res.statusCode = 401
          return reply({ error: { message: 'Rejected ' + key } })
        case '/echo/images/generations':
          res.statusCode = 400
          return reply({
            error: { message: 'Rejected ' + JSON.parse(data).prompt },
          })
        case '/slow/images/generations':
          waiting.resolve()
          return
        case '/unsafe/images/generations':
          return reply({ data: [{ url: 'http://example.invalid/private' }] })
        case '/redirect/images/generations':
          res.writeHead(307, { Location: '/v1/images/generations' })
          return res.end()
        default:
          res.statusCode = 404
          return res.end()
      }
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    t.after(() => {
      server.close()
      server.closeAllConnections()
    })
    const base = 'http://127.0.0.1:' + server.address().port
    const cfg = (path = '', model = models[0]) => ({
      baseUrl: base + path,
      apiKey: key,
      model,
    })

    await t.test('list, normalize paths, paginate and deduplicate', async () => {
      assert.deepEqual(await listModels(cfg('/v1/images/generations/')), ['gpt-image-2', 'local-model'])
      assert.equal(calls[0].auth, 'Bearer ' + key)
      assert.equal(calls[0].method, 'GET')
    })
    await t.test('all presets plus arbitrary model IDs are sent verbatim', async () => {
      for (const model of [...models, 'local-model']) {
        assert.equal(await generate(cfg('', model), '银黑色赛车条纹'), src)
        const call = calls.at(-1)
        assert.equal(call.method, 'POST')
        assert.equal(call.auth, 'Bearer ' + key)
        const transparency =
          model === 'gpt-image-2' ? {} : { background: 'transparent', output_format: 'png' }
        assert.deepEqual(JSON.parse(call.data), {
          model,
          prompt: '银黑色赛车条纹',
          size: '1024x1024',
          n: 1,
          ...transparency,
        })
      }
    })
    await t.test(
      'explicit matte mode omits unsupported image fields and native mode overrides auto',
      async () => {
        await generate({ ...cfg(), transparency: 'local' }, '纯色抠图', src)
        const post = calls.at(-2)
        const form = await new Response(post.data, {
          headers: post.headers,
        }).formData()
        assert.equal(form.has('background'), false)
        assert.equal(form.has('output_format'), false)
        await generate({ ...cfg('', 'gpt-image-2'), transparency: 'native' }, '透明背景')
        assert.equal(JSON.parse(calls.at(-1).data).background, 'transparent')
      },
    )
    await t.test('multipart image input, URL response and no credentials on image download', async () => {
      assert.equal(await generate(cfg('/v1/'), '重绘', src), src)
      const call = calls.at(-2)
      const form = await new Response(call.data, {
        headers: call.headers,
      }).formData()
      assert.equal(call.path, '/v1/images/edits')
      assert.equal(form.get('prompt'), '重绘')
      assert.equal(form.get('model'), models[0])
      assert.equal(form.get('background'), 'transparent')
      assert.equal(form.get('output_format'), 'png')
      assert.equal(form.get('image').type, 'image/png')
      assert.equal(form.get('image').name, 'wrap.png')
      assert.equal(form.has('image[]'), false)
      assert.equal(Buffer.from(await form.get('image').arrayBuffer()).toString('base64'), png)
      assert.equal(calls.at(-1).path, '/preview.png')
      assert.equal(calls.at(-1).auth, undefined)
    })
    await t.test('transfer sends the artwork and target guide as ordered image[] files', async () => {
      const jpeg = await require('sharp')(Buffer.from(png, 'base64')).jpeg().toBuffer()
      const source = 'data:image/jpeg;base64,' + jpeg.toString('base64')
      const panelMap = src
      const before = calls.length
      const config = { ...cfg('/v1/images/edits'), transparency: 'native' }
      assert.equal(await generateTransfer(config, ' 转换车贴 ', source, src, undefined, panelMap), src)
      assert.equal(calls.length - before, 2)
      const post = calls[before]
      assert.equal(post.method, 'POST')
      assert.equal(post.path, '/v1/images/edits')
      assert.equal(post.auth, 'Bearer ' + key)
      const form = await new Response(post.data, {
        headers: post.headers,
      }).formData()
      assert.deepEqual([...form.keys()], ['model', 'prompt', 'size', 'n', 'image[]', 'image[]', 'image[]'])
      assert.equal(form.get('model'), models[0])
      assert.equal(form.get('prompt'), '转换车贴')
      assert.equal(form.get('size'), '1024x1024')
      assert.equal(form.get('n'), '1')
      const [art, target, map] = form.getAll('image[]')
      assert.deepEqual([art.name, art.type], ['source.jpeg', 'image/jpeg'])
      assert.deepEqual([target.name, target.type], ['target.png', 'image/png'])
      assert.deepEqual([map.name, map.type], ['map.png', 'image/png'])
      assert.deepEqual(Buffer.from(await art.arrayBuffer()), jpeg)
      assert.equal(Buffer.from(await target.arrayBuffer()).toString('base64'), png)
      assert.equal(Buffer.from(await map.arrayBuffer()).toString('base64'), png)
      assert.equal(calls.at(-1).path, '/preview.png')
      assert.equal(calls.at(-1).auth, undefined)
      await assert.rejects(generateTransfer(config, 'a', src, source), /PNG/)
      await assert.rejects(generateTransfer(config, 'a', '', src), /图片数据/)
      assert.equal(calls.length - before, 2)
    })
    await t.test('transfer rejection is redacted and never falls back to a paid retry', async () => {
      const before = calls.length
      await assert.rejects(
        generateTransfer(cfg('/single'), 'private prompt', src, src),
        (e) =>
          e.message.includes('422') &&
          e.message.includes('image[]') &&
          !e.message.includes(key) &&
          !e.message.includes('private prompt'),
      )
      assert.equal(calls.length - before, 1)
    })
    await t.test('cancel transfer before send and while awaiting a reply', { timeout: 4000 }, async () => {
      const before = calls.length
      await assert.rejects(generateTransfer(cfg(), 'a', src, src, AbortSignal.abort()), {
        name: 'AbortError',
      })
      assert.equal(calls.length, before)
      const controller = new AbortController()
      const result = generateTransfer(cfg('/slow'), 'a', src, src, controller.signal)
      await editing.promise
      controller.abort()
      await assert.rejects(result, { name: 'AbortError' })
      assert.equal(calls.length - before, 1)
    })
    await t.test('redact echoed API keys, reject invalid references and insecure image URLs', async () => {
      await assert.rejects(
        listModels(cfg('/deny')),
        (e) => e.message.includes('401') && !e.message.includes(key),
      )
      await assert.rejects(generate(cfg('/unsafe'), 'a'), /图片链接/)
      await assert.rejects(
        generate(cfg('/echo'), 'ITASHA / internal prompt'),
        (e) => e.message.includes('400') && !e.message.includes('internal prompt'),
      )
      await assert.rejects(generate(cfg(), 'a', 'data:image/png;base64,invalid'), /图片数据/)
      await assert.rejects(listModels(cfg('/?key=bad')), /地址/)
    })
    await t.test('refuse redirects without retrying paid image requests', async () => {
      const before = calls.length
      await assert.rejects(generate(cfg('/redirect'), 'a'), /避免重复生成/)
      assert.equal(calls.length - before, 1)
    })
    await t.test('cancel before send and while generation is pending', { timeout: 4000 }, async () => {
      const before = calls.length
      await assert.rejects(listModels(cfg(), AbortSignal.abort()), {
        name: 'AbortError',
      })
      assert.equal(calls.length, before)
      const controller = new AbortController()
      const result = generate(cfg('/slow'), 'a', undefined, controller.signal)
      await waiting.promise
      controller.abort()
      await assert.rejects(result, { name: 'AbortError' })
      assert.equal(calls.length - before, 1)
    })
  })
}
