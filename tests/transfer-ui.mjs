// Run with node tests/transfer-ui.mjs. Only the local Vite server and synthetic images are used.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import sharp from 'sharp'
import { createServer } from 'vite'

const fixture = (model) =>
  sharp({
    create: { width: 1024, height: 1024, channels: 4, background: '#ffcc00' },
  })
    .composite([{ input: 'public/templates/' + model + '.png', blend: 'dest-in' }])
    .png()
    .toBuffer()
const source = await fixture('modely')
const result = await fixture('model3')
const server = await createServer({
  server: { host: '127.0.0.1', port: 5786, hmr: false },
})
let browser
try {
  await server.listen()
  const base = server.resolvedUrls.local[0]
  const api = base + 'mock/v1'
  browser = await chromium.launch({
    channel: 'chrome',
    args: ['--enable-unsafe-swiftshader'],
  })
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    serviceWorkers: 'block',
  })
  const calls = []
  const errors = []
  await context.route('**/*', (route) => {
    const req = route.request()
    if (req.url() === api + '/images/edits' && req.method() === 'POST') {
      calls.push(req)
      if (calls.length === 1)
        return route.fulfill({
          status: 422,
          json: { error: { message: 'Single image only' } },
        })
      return route.fulfill({
        json: { data: [{ b64_json: result.toString('base64') }] },
      })
    }
    if (req.url().startsWith(base) && req.method() === 'GET') return route.continue()
    errors.push('Unexpected request outside the local fixture')
    return route.abort()
  })
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  page.on('pageerror', (error) => errors.push(error.message))
  const button = (name) => page.getByRole('button', { name, exact: true })
  const vehicle = page.locator('select[aria-label="车型模板"]')
  const state = async () => ({
    model: await vehicle.inputValue(),
    names: await page.locator('.stack .layer > span').allTextContents(),
    visible: await page.locator('.stack .layer button[title="隐藏图层"]').count(),
  })
  await page.goto(base)
  await button('API 设置').click()
  const settings = page.getByRole('dialog', { name: 'API 设置' })
  await settings.getByPlaceholder('https://api.openai.com/v1').fill(api)
  await settings.locator('input[type=password]').fill('mock-only-transfer')
  await button('保存设置').click()
  const original = await state()
  assert.notEqual(original.model, 'model3')
  assert.ok(original.visible > 0 && original.names.length >= original.visible)

  await button('AI 换车型').click()
  const dialog = page.getByRole('dialog', { name: 'AI 换车型' })
  const start = button('开始转换')
  assert.equal(await start.isDisabled(), true)
  // Incomplete public setup: a missing unrelated mask must not lose the upload.
  const missing = '**/templates/cybertruck.png'
  await page.route(missing, (route) => route.abort())
  await dialog.locator('input[aria-label="选择原车贴"]').setInputFiles({
    name: 'partial-setup.png',
    mimeType: 'image/png',
    buffer: source,
  })
  await dialog.getByAltText('原车贴展开图').waitFor()
  const originalVehicle = dialog.getByLabel('原车型', { exact: true })
  assert.equal(await originalVehicle.inputValue(), '')
  await originalVehicle.selectOption('modely')
  await dialog.getByText(/共 3 张图/).waitFor()
  assert.equal(await start.isDisabled(), false)
  await page.unroute(missing)
  await dialog.locator('input[aria-label="选择原车贴"]').setInputFiles({
    name: 'fixture.png',
    mimeType: 'image/png',
    buffer: source,
  })
  const target = dialog.getByLabel('目标车型')
  await target.selectOption('modely')
  await target.selectOption('model3')
  await dialog.getByAltText('目标车型蒙版').waitFor()
  // Reselecting the current target must leave its validated mask intact.
  await target.selectOption('model3')
  await dialog.getByAltText('目标车型蒙版').waitFor()
  await dialog.getByAltText('原车贴展开图').waitFor()
  assert.equal(await originalVehicle.inputValue(), 'modely')
  await originalVehicle.selectOption('')
  await dialog.getByText(/共 2 张图/).waitFor()
  assert.equal(await dialog.getByAltText('源车型与目标车型板件对应图').count(), 0)
  await originalVehicle.selectOption('modely')
  await dialog.getByText(/共 3 张图/).waitFor()
  const expected = await Promise.all(
    ['原车贴展开图', '目标车型蒙版', '源车型与目标车型板件对应图'].map(async (alt) => {
      const url = await dialog.getByAltText(alt).getAttribute('src')
      return Buffer.from(url.split(',')[1], 'base64')
    }),
  )
  assert.equal(calls.length, 0)
  await start.click()
  await dialog.getByRole('alert').filter({ hasText: '422' }).waitFor()
  assert.equal(calls.length, 1)
  assert.deepEqual(await state(), original)
  await start.click()
  const preview = await dialog.getByAltText('转换预览').getAttribute('src')
  const alpha = (image) => sharp(image).extractChannel('alpha').raw().toBuffer()
  const previewMask = await alpha(Buffer.from(preview.split(',')[1], 'base64'))
  assert.ok(previewMask.equals(await alpha('public/templates/model3.png')))
  assert.deepEqual(await state(), original)
  assert.equal(calls.length, 2)
  for (const req of calls) {
    const form = await new Response(req.postDataBuffer(), {
      headers: req.headers(),
    }).formData()
    const files = form.getAll('image[]')
    assert.deepEqual(
      files.map((f) => f.name),
      ['source.png', 'target.png', 'map.png'],
    )
    for (const [i, file] of files.entries())
      assert.ok(Buffer.from(await file.arrayBuffer()).equals(expected[i]))
    assert.equal(form.get('n'), '1')
    assert.equal(form.get('size'), '1024x1024')
    assert.match(form.get('prompt'), /\bmodely\b/)
    assert.match(form.get('prompt'), /\bmodel3\b/)
    assert.match(form.get('prompt'), /source panel 7 → target panel 8/)
    assert.match(form.get('prompt'), /source panel 8 → target panel 7/)
    assert.match(form.get('prompt'), /source panel 11 → target panel 14/)
    assert.match(form.get('prompt'), /Never place door graphics on a fender/)
  }
  await button('确认应用').click()
  await dialog.waitFor({ state: 'detached' })
  await page.locator('.workspace canvas').waitFor()
  const applied = await state()
  assert.equal(applied.model, 'model3')
  assert.equal(applied.visible, 16)
  await page.keyboard.press('Control+z')
  await page.waitForFunction(
    (id) => document.querySelector('select[aria-label="车型模板"]').value === id,
    original.model,
  )
  assert.deepEqual(await state(), original)
  assert.equal(calls.length, 2)
  // Clearing an inferred model is intentional. The request must not silently
  // infer it again and attach a guide the user did not preview.
  await button('AI 换车型').click()
  await dialog.locator('input[aria-label="选择原车贴"]').setInputFiles({
    name: 'fixture.png',
    mimeType: 'image/png',
    buffer: source,
  })
  await dialog.getByText(/共 3 张图/).waitFor()
  await originalVehicle.selectOption('')
  await dialog.getByText(/共 2 张图/).waitFor()
  await start.click()
  await dialog.getByAltText('转换预览').waitFor()
  assert.equal(calls.length, 3)
  const form = await new Response(calls[2].postDataBuffer(), { headers: calls[2].headers() }).formData()
  assert.deepEqual(
    form.getAll('image[]').map((f) => f.name),
    ['source.png', 'target.png'],
  )
  assert.doesNotMatch(form.get('prompt'), /IMAGE 3|source panel|\(modely\)/)
  await button('返回调整').click()
  await button('取消').click()
  assert.deepEqual(await state(), original)
  assert.deepEqual(errors, [])
  console.log(
    'Mock transfer passed: source override, three ordered references, failure, preview, 16 classic panels, undo',
  )
} finally {
  await browser?.close()
  await server.close()
}
