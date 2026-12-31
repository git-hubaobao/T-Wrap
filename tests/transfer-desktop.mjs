// After npm run build, run node tests/transfer-desktop.mjs [--pack].
// Synthetic inputs only. Exercise the real preload, main process and cancellation.
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { access, mkdir, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import electron from 'electron'
import { _electron } from 'playwright-core'
import sharp from 'sharp'
import { releaseExe } from '../scripts/release-paths.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const pack = process.argv.includes('--pack')
const executablePath = pack ? releaseExe : electron
const out = path.join(root, 'output/transfer-desktop', pack ? 'package' : 'dist')
const profile = path.join(out, 'profile-' + randomUUID())
await access(pack ? executablePath : path.join(root, 'dist/index.html'))
await mkdir(profile, { recursive: true })

// Independent counts of the official templates' connected paint regions.
const panels = {
  'model3-2024-base': 17,
  'model3-2024-performance': 17,
  model3: 16,
  'modely-2025-base': 18,
  'modely-2025-premium': 20,
  'modely-2025-performance': 22,
  modely: 16,
  'modely-l': 20,
  'models-2021': 19,
  'models-2025-plaid': 19,
  'modelx-2021': 19,
  cybertruck: 5,
}
const template = (id) => path.join(root, 'public/templates', id + '.png')
const alpha = (input) => sharp(input).extractChannel('alpha').raw().toBuffer()
const solid = (background, height = 1024) =>
  sharp({ create: { width: 1024, height, channels: 4, background } })
const upload = await solid('#14a2de')
  .composite([{ input: template('modely'), blend: 'dest-in' }])
  .png()
  .toBuffer()
// Send opaque orange even in template gaps to prove the app actually clips it.
const orange = await solid('#ff6914').png().toBuffer()
const truck = await solid('#ff6914', 768).png().toBuffer()
const empty = await solid('#00000000').png().toBuffer()
const key = 'fixture-' + randomUUID()
const started = Promise.withResolvers()
const disconnected = Promise.withResolvers()
async function wait(signal) {
  let timer
  try {
    await Promise.race([
      signal.promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(failure || Error('Mock request did not change state')), 15000)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

let expected, failure, requests = 0
const server = createServer(async (req, res) => {
  const job = expected
  expected = undefined
  requests++
  try {
    assert.ok(job, 'Extra provider request')
    assert.equal(req.method, 'POST')
    assert.equal(req.url, '/v1/images/edits')
    assert.ok(req.headers.authorization === 'Bearer ' + key)
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const form = await new Response(Buffer.concat(chunks), { headers: req.headers }).formData()
    assert.equal(form.get('n'), '1')
    assert.equal(form.get('size'), '1024x1024')
    assert.ok(form.get('prompt').includes('(' + job.id + ')'))
    assert.ok(form.get('prompt').includes('(' + job.source + ')'))
    const files = form.getAll('image[]')
    const names = ['source.png', 'target.png', 'map.png']
    assert.match(form.get('prompt'), /IMAGE 3/)
    assert.match(form.get('prompt'), /left front door/)
    assert.match(form.get('prompt'), /right rear door/)
    assert.deepEqual(files.map((f) => f.name), names)
    assert.equal([...form.values()].filter((v) => typeof v !== 'string').length, names.length)
    if (job.source === 'modely' && job.id === 'model3') {
      // Physical sides and UV islands independently checked against the two classic meshes.
      const pairs = [...form.get('prompt').matchAll(/source panel (\d+) → target panel (\d+) /g)]
      assert.deepEqual(pairs.map((m) => +m[1]), Array.from({ length: 16 }, (_, i) => i + 1))
      assert.deepEqual(pairs.map((m) => +m[2]), [1, 2, 3, 4, 5, 6, 8, 7, 11, 12, 14, 13, 15, 10, 9, 16])
    }
    for (const [index, file] of files.entries()) {
      assert.ok(Buffer.from(await file.arrayBuffer()).equals(job.images[index]), 'Wrong reference image')
    }
    if (job.action === 'cancel') {
      res.once('close', () => disconnected.resolve())
      started.resolve()
      return
    }
    res.setHeader('Content-Type', 'application/json')
    if (job.action === 'reject') {
      res.statusCode = 422
      return res.end(JSON.stringify({ error: { message: 'Fixture rejected dual images' } }))
    }
    const image = job.action === 'empty' ? empty : job.id === 'cybertruck' ? truck : orange
    res.end(JSON.stringify({ data: [{ b64_json: image.toString('base64') }] }))
  } catch (error) {
    failure ??= error
    res.writeHead(400).end()
  }
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const api = 'http://127.0.0.1:' + server.address().port + '/v1'
const errors = []
const results = []
let app, page
try {
  app = await _electron.launch({
    executablePath,
    args: ['--user-data-dir=' + profile, ...(pack ? [] : ['.'])],
    cwd: root,
  })
  assert.equal(path.resolve(await app.evaluate(({ app }) => app.getPath('userData'))), profile)
  page = await app.firstWindow()
  const modelsRead = new Set()
  page.on('response', response => {
    if (response.ok() && response.url().endsWith('.glb')) modelsRead.add(response.url())
  })
  page.setDefaultTimeout(20000)
  page.on('pageerror', (e) => errors.push(e.message))
  const button = (name) => page.getByRole('button', { name, exact: true })
  const vehicle = page.getByLabel('车型模板', { exact: true })
  const dialog = page.getByRole('dialog', { name: 'AI 换车型' })
  const imageData = async (alt) => {
    const src = await dialog.getByAltText(alt).getAttribute('src')
    return Buffer.from(src.split(',')[1], 'base64')
  }
  const snapshot = async () => ({
    model: await vehicle.inputValue(),
    names: await page.locator('.stack .layer > span').allTextContents(),
    visible: await page.locator('.stack .layer button[title="隐藏图层"]').count(),
    artwork: createHash('sha256')
      .update(await page.locator('.stack .layer img').evaluateAll((images) => images.map((i) => i.src).join('|')))
      .digest('hex'),
  })
  await button('API 设置').waitFor()
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0]
    win.webContents.setBackgroundThrottling(false)
    // A hidden native window may stop producing the frames used for WebGL screenshots.
    win.show()
  })
  await button('API 设置').click()
  const settings = page.getByRole('dialog', { name: 'API 设置' })
  await settings.getByPlaceholder('https://api.openai.com/v1').fill(api)
  await settings.locator('input[type=password]').fill(key)
  await button('保存设置').click()
  await settings.waitFor({ state: 'detached' })
  const original = await snapshot()
  assert.ok(original.visible > 0)
  assert.deepEqual(
    (await vehicle.locator('option').evaluateAll((nodes) => nodes.map((n) => n.value))).sort(),
    Object.keys(panels).sort(),
  )
  const submit = button('开始转换')
  for (const [i, id] of Object.keys(panels).entries()) {
    const current = i % 2 === 1 || id === 'modely'
    const source = current ? original.model : 'modely'
    const mask = await alpha(template(id))
    await button('AI 换车型').click()
    assert.ok(await submit.isDisabled())
    if (current) await button('当前涂装').click()
    else {
      await dialog.locator('input[aria-label="选择原车贴"]').setInputFiles({
        name: 'test.png', mimeType: 'image/png', buffer: upload,
      })
    }
    const target = dialog.getByLabel('目标车型')
    if ((await target.inputValue()) !== id) await target.selectOption(id)
    const images = await Promise.all(['原车贴展开图', '目标车型蒙版', '源车型与目标车型板件对应图'].map(imageData))
    const guide = await sharp(images[1]).extractChannel('red').raw().toBuffer()
    assert.ok(guide.equals(mask), id + ' incorrect target guide')
    assert.ok((await alpha(images[0])).equals(await alpha(template(source))), 'Wrong source template')
    let attempts = 0
    const run = async (action) => {
      expected = { id, images, source, action }
      await submit.click()
      attempts++
    }
    if (i === 0) {
      await run('cancel')
      await wait(started)
      assert.ok(await target.isDisabled())
      await button('取消转换').click()
      await wait(disconnected)
      await dialog.getByRole('alert').filter({ hasText: '已取消' }).waitFor()
      assert.deepEqual(await snapshot(), original)
      for (const [action, text] of [['reject', '422'], ['empty', '未覆盖']]) {
        await run(action)
        await dialog.getByRole('alert').filter({ hasText: text }).waitFor()
        assert.deepEqual(await snapshot(), original)
        assert.equal(requests, attempts)
      }
    }
    await run('success')
    const preview = await imageData('转换预览')
    assert.ok((await alpha(preview)).equals(mask), id + ' preview mask changed')
    assert.deepEqual(await snapshot(), original)
    await button('确认应用').click()
    await dialog.waitFor({ state: 'detached' })
    await page.locator('.workspace canvas').waitFor()
    const applied = await snapshot()
    assert.equal(applied.model, id)
    assert.equal(applied.visible, panels[id])
    assert.equal(applied.names.length, panels[id] + 1)
    assert.ok(applied.names.includes('AI 原始返回图'))
    await button('3D 预览').click()
    const canvas = page.locator('.stage.studio canvas')
    await canvas.waitFor()
    await page.locator('.stage.studio [role=status]').waitFor({ state: 'hidden' })
    assert.equal(await canvas.getAttribute('data-vehicle'), id)
    if (pack) assert.equal(await canvas.getAttribute('data-source'), process.argv.includes('--local') ? 'local' : 'bundled')
    if (pack && process.argv.includes('--local')) {
      assert.match(await page.locator('.stage .status').innerText(), /本地车型网格/)
      const loaded = [...modelsRead].some(url => url.endsWith('/resources/vehicles/' + id + '.glb'))
      assert.ok(loaded, id + ' local asset was not read: ' + [...modelsRead].join(', '))
    }
    const shot = await canvas.screenshot({ path: path.join(out, id + '.png') })
    const pixels = await sharp(shot).removeAlpha().raw().toBuffer()
    let painted = 0
    for (let j = 0; j < pixels.length; j += 3) {
      if (pixels[j] > 120 && pixels[j] > pixels[j + 1] + 40 && pixels[j + 1] > pixels[j + 2] + 18) painted++
    }
    assert.ok(painted > pixels.length / 300, id + ' missing orange wrap on the 3D canvas')
    await button('2D 编辑').click()
    await page.locator('button[title="撤销 Ctrl Z"]').click()
    await page.locator('.stack .layer > span').first().waitFor()
    assert.deepEqual(await snapshot(), original)
    assert.equal(requests, i + 4)
    results.push({ id, source, current, references: images.length, visible: applied.visible, painted, attempts })
    console.log(results.at(-1))
  }
  if (failure) throw failure
  assert.deepEqual(errors, [])
  assert.equal(requests, 15)
  await writeFile(path.join(out, 'report.json'), JSON.stringify({
    executablePath, requests, results, vehicles: [...modelsRead].map(url => url.split('/').slice(-2).join('/')),
    mock: true, cancelled: true, rejected: true, emptyRejected: true,
  }, null, 2))
} catch (error) {
  await page?.screenshot({ path: path.join(out, 'failure.png') }).catch(() => {})
  throw failure || error
} finally {
  await app?.close().catch(() => {})
  server.close()
  server.closeAllConnections()
}
