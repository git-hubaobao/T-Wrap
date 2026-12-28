// Run after npm run build, or pass --pack to launch the versioned release or TWRAP_OUT.
// All model requests go to the loopback fixture.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { access, mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron } from 'playwright-core'
import executablePath from 'electron'
import sharp from 'sharp'
import { releaseExe } from '../scripts/release-paths.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const pack = process.argv.includes('--pack')
const target = pack ? releaseExe : executablePath
const out = path.resolve(root, 'output/provider-ui')
const profile = path.join(out, 'testProfile-' + randomUUID().slice(0, 8))
await access(pack ? target : path.resolve(root, 'dist/index.html'))
await mkdir(profile, { recursive: true })
const key = 'test-only-' + randomUUID()
const run = randomUUID().slice(0, 5)
const prompts = ['四区方向测试 ' + run, '更新左侧 ' + run, '局部失败测试 ' + run]
const model = 'gpt-image-2.5-flare'
const sedan = 'model3-2024-base'
const truck = 'cybertruck'
const available = [model, 'gpt-image-2.6-flare', 'gpt-image-2', 'local-only-' + run]
const labels = { front: '车头', left: '左侧', right: '右侧', rear: '车尾' }
const zones = Object.keys(labels)
// Test a four-zone generation, a single-zone edit, a reference-only
// four-zone edit, then a failing job that must stop after its second request.
const plan = [
  ...zones.map((zone) => ({ zone, id: sedan, source: 'text', prompt: prompts[0] })),
  { zone: 'left', id: sedan, source: 'canvas', prompt: prompts[1] },
  ...zones.map((zone) => ({ zone, id: truck, source: 'upload', prompt: '' })),
  { zone: 'front', id: truck, source: 'text', prompt: prompts[2] },
  { zone: 'left', id: truck, source: 'text', prompt: prompts[2], fail: true },
]
const cancelPrompt = '取消第二个区域 ' + run
const cancelJob = [
  { zone: 'front', id: truck, source: 'text', prompt: cancelPrompt },
  { zone: 'left', id: truck, source: 'text', prompt: cancelPrompt, hold: true },
]
const bothPrompt = '左侧箭头和独立橙色配饰 ' + run
const decorPrompt = '全车金色飘带 ' + run
const bothJob = [
  { zone: 'left', id: truck, source: 'text', prompt: bothPrompt },
  { zone: 'left', id: truck, source: 'text', prompt: bothPrompt, decor: true },
]
const decorJob = { zone: 'all', id: truck, source: 'text', prompt: decorPrompt, decor: true }
const styledBrief = '夜蓝机甲和霓虹飘带 ' + run
const styledJob = [
  { zone: 'left', id: truck, source: 'text', prompt: styledBrief, itasha: true },
  { zone: 'left', id: truck, source: 'text', prompt: styledBrief, itasha: true, decor: true },
]
// Reuse the same brief after switching off. Only the mode should change the style instructions.
const plainAfterStyle = { zone: 'right', id: truck, source: 'text', prompt: styledBrief, decor: true }
const leftStarted = Promise.withResolvers()
const leftDisconnected = Promise.withResolvers()
async function waitForSignal(signal, description) {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(failure || new Error(description)), 15000)
  })
  try {
    await Promise.race([signal.promise, timeout])
  } finally {
    clearTimeout(timer)
  }
}
// These asymmetric marks make flipped/rotated panels visible in 3D.
// The two colored bars also allow an automated orientation check on the edit input.
const patterns = await Promise.all(
  [...plan, ...cancelJob, ...bothJob, decorJob, ...styledJob, plainAfterStyle].map(
    async ({ zone, decor, itasha }, index) => {
      if (decor) {
        const stripe = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024">
        <path d="M-80 856L330 520L680 600L1130 120" stroke="${itasha ? '#ff459d' : zone === 'all' ? '#ffd534' : '#ff6e16'}"
          stroke-width="95" fill="none"/>
        <path d="M-80 966L330 630L680 710L1130 230" stroke="#ffffff" stroke-width="22" fill="none"/>
      </svg>`
        return sharp(Buffer.from(stripe)).png().toBuffer()
      }
      const color =
        [
          '#c7540c',
          '#2047c9',
          '#8a159e',
          '#007a50',
          '#801117',
          '#aa3216',
          '#154eb0',
          '#791c85',
          '#006741',
          '#476b00',
          '#6b2c34',
          '#bd3b90',
          '#26119a',
          '#104089',
        ][index] ?? '#c70075'
      const letter = { front: 'F', left: 'L', right: 'R', rear: 'B' }[zone]
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024">
    ${index === 0 ? '<rect width="1024" height="1024" fill="#32fb10"/>' : ''}
    <rect x="90" y="248" width="844" height="76" fill="#00ffff"/>
    <rect x="90" y="700" width="844" height="76" fill="#ff00ff"/>
    <path d="M512 125L814 451H655V851H369V451H210Z" fill="white" stroke="#0c1122" stroke-width="20"/>
    <text x="512" y="690" text-anchor="middle" fill="${color}" font-family="Arial" font-weight="900" font-size="330">${letter}</text>
    <text x="765" y="603" text-anchor="middle" fill="white" font-family="Arial" font-weight="bold" font-size="140">${index + 1}</text>
  </svg>`
      return sharp(Buffer.from(svg)).png().toBuffer()
    },
  ),
)
const requests = []
// Use a non-square PNG that cannot be confused with the current square composition.
const upload = await sharp(path.join(root, 'public/paint/4.webp')).resize(640, 384).png().toBuffer()
const templatePrompts = []
function checkPrompt(prompt, step) {
  assert.equal(typeof prompt, 'string')
  assert.ok(step, 'Unexpected extra image request')
  assert.ok(prompt.toLowerCase().includes(step.id), 'Missing current template ID ' + step.id)
  assert.match(prompt, /1024x1024/i)
  assert.match(prompt, /transparent/i)
  if (step.itasha) assert.match(prompt, /ITASHA/, 'Missing style instruction on an enabled request')
  else assert.doesNotMatch(prompt, /itasha/i, 'Style leaked into a standard request')
  if (step.decor) {
    assert.doesNotMatch(prompt, /ZONE:/)
    assert.deepEqual(
      [...prompt.matchAll(/DECORATION:\s*(all|front|left|right|rear)\b/g)].map((m) => m[1]),
      [step.zone],
    )
  } else {
    assert.doesNotMatch(prompt, /DECORATION:/)
    assert.match(prompt, /upright/i)
    assert.deepEqual(
      [...prompt.matchAll(/ZONE:\s*(front|left|right|rear)\b/g)].map((m) => m[1]),
      [step.zone],
    )
  }
  if (step.prompt) assert.ok(prompt.includes(step.prompt))
  else
    assert.ok(
      prompts.every((p) => !prompt.includes(p)),
      'Blank prompt reused a previous description',
    )
  templatePrompts.push({
    id: step.id,
    zone: step.zone,
    source: step.source,
    content: step.decor ? 'decor' : 'subject',
    itasha: Boolean(step.itasha),
  })
}
async function checkUpright(ref) {
  await writeFile(path.join(out, 'current-left-reference.png'), ref)
  const rgb = await sharp(ref).removeAlpha().raw().toBuffer()
  let top = 0,
    bottom = 0,
    yt = 0,
    yb = 0
  for (let i = 0; i < rgb.length; i += 3) {
    const y = Math.floor(i / (3 * 1024))
    if (rgb[i] < 40 && rgb[i + 1] > 215 && rgb[i + 2] > 215) {
      top++
      yt += y
    } else if (rgb[i] > 215 && rgb[i + 1] < 40 && rgb[i + 2] > 215) {
      bottom++
      yb += y
    }
  }
  assert.ok(top > 100 && bottom > 100, 'The current-zone reference did not contain the left artwork')
  assert.ok(yt / top + 60 < yb / bottom, 'The current-zone reference is rotated or upside down')
}
const uploadMeanErrors = []
let failure
const server = createServer(async (req, res) => {
  try {
    requests.push(req.method + ' ' + req.url)
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = Buffer.concat(chunks)
    if (req.url === '/fixture.png') {
      assert.equal(req.headers.authorization, undefined)
      res.setHeader('Content-Type', 'image/png')
      return res.end(patterns[4])
    }
    assert.ok(req.headers.authorization === 'Bearer ' + key, 'Expected the isolated test key')
    const reply = (obj) => {
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify(obj))
    }
    if (req.url === '/v1/models') return reply({ data: available.map((id) => ({ id })) })
    const index = templatePrompts.length
    const step = plan[index]
    assert.ok(step, 'Unexpected extra image request')
    assert.equal(req.method, 'POST')
    assert.equal(req.url, step.source === 'text' ? '/v1/images/generations' : '/v1/images/edits')
    const render = () => reply({ data: [{ b64_json: patterns[index].toString('base64') }] })
    if (req.url === '/v1/images/generations') {
      const json = JSON.parse(body)
      assert.equal(json.model, model)
      assert.equal(json.size, '1024x1024')
      assert.equal(json.n, 1)
      assert.equal(json.background, 'transparent')
      assert.equal(json.output_format, 'png')
      checkPrompt(json.prompt, step)
      if (step.fail) {
        res.statusCode = 429
        return reply({ error: { message: 'Mock limit on second zone' } })
      }
      if (step.hold) {
        // Deliberately never send a response. The UI cancellation must abort the underlying request.
        res.once('close', () => leftDisconnected.resolve())
        leftStarted.resolve()
        return
      }
      return render()
    }
    assert.equal(req.url, '/v1/images/edits')
    const form = await new Response(body, { headers: req.headers }).formData()
    assert.equal(form.get('model'), model)
    assert.equal(form.get('size'), '1024x1024')
    assert.equal(form.get('n'), '1')
    assert.equal(form.get('background'), 'transparent')
    assert.equal(form.get('output_format'), 'png')
    const files = [...form.values()].filter((v) => typeof v !== 'string')
    assert.equal(files.length, 1, 'Send exactly one reference file')
    assert.equal(form.getAll('image').length, 1)
    const ref = Buffer.from(await form.get('image').arrayBuffer())
    const { width, height, format } = await sharp(ref).metadata()
    const pixels = (buf) => sharp(buf).removeAlpha().raw().toBuffer()
    const prompt = form.get('prompt')
    checkPrompt(prompt, step)
    if (step.source === 'upload') {
      assert.deepEqual([width, height, format], [640, 384, 'png'])
      const [sent, original] = await Promise.all([pixels(ref), pixels(upload)])
      assert.equal(sent.length, original.length)
      let error = 0
      for (let i = 0; i < sent.length; i++) error += Math.abs(sent[i] - original[i])
      const uploadMeanError = error / original.length
      uploadMeanErrors.push(uploadMeanError)
      assert.ok(uploadMeanError < 1, 'Uploaded image differs from the reference file')
      return render()
    }
    assert.deepEqual([width, height, format], [1024, 1024, 'png'])
    await checkUpright(ref)
    reply({ data: [{ url: '/fixture.png' }] })
  } catch (error) {
    failure = error
    res.writeHead(400)
    res.end()
  }
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const baseUrl = 'http://127.0.0.1:' + server.address().port + '/v1'

let app, page
const uiErrors = []
async function launch() {
  app = await _electron.launch({
    executablePath: target,
    args: ['--user-data-dir=' + profile, ...(pack ? [] : ['.'])],
    cwd: root,
  })
  const actual = await app.evaluate(({ app }) => app.getPath('userData'))
  assert.equal(path.resolve(actual), profile, 'Refusing to run outside isolated test profile')
  page = await app.firstWindow()
  page.setDefaultTimeout(15000)
  page.on('pageerror', (err) => uiErrors.push(err.message))
  await page.getByRole('button', { name: 'API 设置', exact: true }).waitFor()
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0]
    win.webContents.setBackgroundThrottling(false)
    win.hide()
  })
}
const settings = () => page.getByRole('dialog', { name: 'API 设置' })
const open = () => page.getByRole('button', { name: 'API 设置', exact: true }).click()
const urlField = () => settings().getByPlaceholder('https://api.openai.com/v1')
const password = () => settings().locator('input[type="password"]')
const remember = () => settings().getByRole('checkbox')
const source = () => page.getByLabel('生成模型', { exact: true })
const area = () => page.getByLabel('生成区域', { exact: true })
const content = () => page.getByLabel('生成内容', { exact: true })
const styleButton = () => page.getByRole('button', { name: '痛车', exact: true })
const submit = () => page.getByRole('button', { name: '生成涂装', exact: true })
const vehicle = () => page.getByLabel('车型模板', { exact: true })
const currentRef = () => page.getByRole('checkbox', { name: /当前涂装/ })
const uploadButton = () => page.getByRole('button', { name: '上传参考图', exact: true })
const removeButton = () => page.getByRole('button', { name: '移除参考图', exact: true })
async function uploadReference() {
  await currentRef().check()
  const [picker] = await Promise.all([page.waitForEvent('filechooser'), uploadButton().click()])
  await picker.setFiles({ name: 'reference.png', mimeType: 'image/png', buffer: upload })
  await removeButton().waitFor()
  assert.equal(await currentRef().isChecked(), false, 'Uploaded and current references must be exclusive')
}
const layers = () => page.locator('.stack .layer > span').allTextContents()
const screenshot = (name) => page.screenshot({ path: path.join(out, name + '.png') })
const expected = []
const alphaChecks = []
async function checkStyleControls(enabled, selected, count) {
  assert.equal(await styleButton().getAttribute('aria-pressed'), String(enabled))
  assert.equal(await content().inputValue(), selected)
  assert.match(await page.locator('.ai-summary').innerText(), new RegExp('\\b' + count + '\\s*次请求'))
  assert.equal(await page.getByLabel('描述涂装').inputValue(), styledBrief, 'The user brief was overwritten')
  const display = await page
    .locator('body')
    .evaluate((body) =>
      [
        body.innerText,
        ...[...body.querySelectorAll('.ai [title], .ai [aria-label], .ai [placeholder]')].flatMap((node) =>
          ['title', 'aria-label', 'placeholder'].map((name) => node.getAttribute(name)),
        ),
      ].join('\n'),
    )
  assert.doesNotMatch(
    display,
    /(?:ITASHA|ZONE|DECORATION)\s*:|\bITASHA\s+\w|Creative brief:|Placement metadata|output_format|background=transparent/i,
    'Internal generation instructions should not be visible in the UI',
  )
}
async function checkAlpha(index, name, matte = false) {
  const src = await page.locator('.stack .layer').nth(index).locator('.thumb img').getAttribute('src')
  assert.ok(src?.startsWith('data:image/'), 'Expected an image layer for ' + name)
  const image = Buffer.from(src.split(',')[1], 'base64')
  const { data, info } = await sharp(image).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  let opaque = 0,
    transparent = 0,
    green = 0
  let x0 = info.width,
    y0 = info.height,
    x1 = -1,
    y1 = -1
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) transparent++
    if (data[i + 3] < 128) continue
    opaque++
    const x = (i / 4) % info.width
    const y = Math.floor(i / 4 / info.width)
    x0 = Math.min(x0, x)
    y0 = Math.min(y0, y)
    x1 = Math.max(x1, x)
    y1 = Math.max(y1, y)
    if (Math.abs(data[i] - 50) < 12 && data[i + 1] > 238 && data[i + 2] < 28) green++
  }
  assert.ok(opaque > 100 && transparent > 100, 'Missing artwork or transparent pixels on ' + name)
  const coverage = opaque / ((x1 - x0 + 1) * (y1 - y0 + 1))
  // Test transparency inside the artwork bounds, not just the unused portions of the template.
  assert.ok(coverage < 0.94, 'Opaque rectangular background remains on ' + name)
  if (matte) assert.ok(green / opaque < 0.02, 'The solid backdrop was not removed from the hood')
  alphaChecks.push({ name, opaque, transparent, coverage, green })
  await writeFile(path.join(out, name + '.png'), image)
}
async function waitForLayers(total, count) {
  assert.equal(await source().inputValue(), model)
  await submit().click()
  await page
    .locator('.stack .layer')
    .nth(total - 1)
    .waitFor({ state: 'attached', timeout: 30000 })
  await page.waitForFunction(
    () =>
      !document.querySelector('[aria-label="生成区域"]')?.disabled &&
      !document.querySelector('.ai')?.textContent.includes('取消'),
  )
  await page.getByText('已自动保存', { exact: true }).waitFor()
  if (failure) throw failure
  assert.equal(templatePrompts.length, count, 'Incorrect number of image requests')
  const updated = await layers()
  assert.equal(updated.length, total)
  return updated
}
async function generateZones(successes, count) {
  const updated = await waitForLayers(expected.length + successes.length, count)
  assert.deepEqual(updated.slice(successes.length), expected, 'Previous layers were changed')
  const inserted = updated.slice(0, successes.length)
  assert.deepEqual([...inserted].sort(), successes.map((zone) => 'AI · ' + labels[zone]).sort())
  expected.unshift(...inserted)
}
async function views(prefix) {
  await page.getByRole('button', { name: '3D 预览', exact: true }).click()
  await page.locator('.stage.studio canvas').waitFor()
  await page.locator('.stage.studio [role="status"]').waitFor({ state: 'hidden' })
  const close = page.getByRole('button', { name: '关闭提示' })
  if (await close.isVisible()) await close.click()
  for (const [name, label] of [
    ['side', '侧视'],
    ['front', '前视'],
    ['back', '后视'],
    ['top', '俯视'],
    ['perspective', '透视'],
  ]) {
    await page.getByRole('button', { name: label, exact: true }).click()
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
        ),
    )
    await screenshot(prefix + '-' + name)
  }
}

try {
  await launch()
  const original = await layers()
  assert.ok(original.length > 0)
  await open()
  await urlField().fill(baseUrl)
  await password().fill(key)
  assert.equal(await urlField().inputValue(), baseUrl)
  await settings().getByRole('button', { name: '拉取模型' }).click()
  await settings()
    .getByText(/已拉取 4 个模型/)
    .waitFor()
  const overflow = await page
    .locator('header button, .ai button, dialog button')
    .evaluateAll((nodes) =>
      nodes
        .filter((n) => n.textContent.trim() && n.scrollWidth > n.clientWidth + 1)
        .map((n) => n.textContent),
    )
  assert.deepEqual(overflow, [], 'Buttons with clipped labels')
  const selectable = settings().getByLabel('模型列表')
  assert.ok((await selectable.locator('option').allTextContents()).includes(available.at(-1)))
  await selectable.selectOption(model)
  await remember().check()
  await screenshot('01-models')
  await settings().getByRole('button', { name: '保存设置' }).click()
  await settings().waitFor({ state: 'detached' })
  const encrypted = await readFile(path.join(profile, 'provider.dat'))
  assert.ok(encrypted.length > 0 && !encrypted.includes(key), 'Cleartext key on disk')
  assert.ok(!(await page.evaluate(() => JSON.stringify(localStorage))).includes(key), 'Key in local storage')
  expected.push(...original)
  await vehicle().selectOption(sedan)
  assert.equal(await styleButton().getAttribute('aria-pressed'), 'false')
  assert.equal(await content().inputValue(), 'subject')
  assert.deepEqual(
    await content()
      .locator('option')
      .evaluateAll((nodes) => nodes.map((n) => n.value).sort()),
    ['both', 'decor', 'subject'],
  )
  assert.equal(await area().inputValue(), 'all')
  assert.deepEqual(
    await area()
      .locator('option')
      .evaluateAll((nodes) => nodes.map((n) => n.value).sort()),
    ['all', ...zones].sort(),
  )
  await page.getByLabel('描述涂装').fill(prompts[0])
  await currentRef().uncheck()
  await generateZones(zones, 4)
  await checkAlpha(expected.indexOf('AI · 车头'), '02-hood-solid-matte-removed', true)
  await checkAlpha(expected.indexOf('AI · 左侧'), '02-left-transparent')
  await views('02-sedan')
  await area().selectOption('left')
  await page.getByLabel('描述涂装').fill(prompts[1])
  await currentRef().check()
  await generateZones(['left'], 5)
  await screenshot('03-edit-left')
  await vehicle().selectOption(truck)
  await area().selectOption('all')
  await page.getByLabel('描述涂装').fill('')
  await uploadReference()
  await removeButton().click()
  await removeButton().waitFor({ state: 'hidden' })
  await uploadButton().waitFor()
  await uploadReference()
  assert.deepEqual(await layers(), expected, 'Adding a reference must not insert a design layer')
  assert.equal(await page.getByLabel('描述涂装').inputValue(), '')
  await screenshot('04-attachment')
  await generateZones(zones, 9)
  assert.equal(uploadMeanErrors.length, 4)
  await views('05-truck')
  // Even if the UI clears attachments after a successful run, leave a fresh one pending for restart.
  if (!(await removeButton().isVisible())) await uploadReference()
  await removeButton().waitFor()
  await app.close()
  app = page = null
  console.log('Opening isolated profile again')
  await launch()
  assert.deepEqual(await layers(), expected)
  assert.equal(await source().inputValue(), model)
  assert.equal(await vehicle().inputValue(), truck)
  await uploadButton().waitFor()
  assert.equal(await removeButton().isVisible(), false, 'An uploaded reference survived restart')
  assert.equal(await currentRef().isChecked(), false)
  await open()
  assert.equal(await urlField().inputValue(), baseUrl)
  assert.ok(await remember().isChecked())
  assert.ok((await password().inputValue()) === key, 'Encrypted test key did not survive restart')
  assert.ok(
    (await settings().getByLabel('模型列表').locator('option').allTextContents()).includes(available.at(-1)),
  )
  await settings().getByRole('button', { name: '拉取模型' }).click()
  await settings()
    .getByText(/已拉取 4 个模型/)
    .waitFor()
  await screenshot('06-restart')
  const restoredLayers = expected.length
  await settings().getByRole('button', { name: '取消' }).click()
  await area().selectOption('all')
  await page.getByLabel('描述涂装').fill(prompts[2])
  await generateZones(['front'], 11)
  await screenshot('07-partial-failure')
  assert.deepEqual(await layers(), expected)
  assert.equal(templatePrompts.length, plan.length)
  if (failure) throw failure
  assert.deepEqual(requests, [
    'GET /v1/models',
    ...zones.map(() => 'POST /v1/images/generations'),
    'POST /v1/images/edits',
    'GET /fixture.png',
    ...zones.map(() => 'POST /v1/images/edits'),
    'GET /v1/models',
    'POST /v1/images/generations',
    'POST /v1/images/generations',
  ])
  const partialFailureLayers = expected.length
  const requestOffset = requests.length
  plan.push(...cancelJob)
  await area().selectOption('all')
  await page.getByLabel('描述涂装').fill(cancelPrompt)
  await submit().click()
  await waitForSignal(leftStarted, 'Second zone did not reach the mock provider')
  const cancel = page.locator('.ai button').filter({ hasText: /取消/ })
  await cancel.waitFor()
  assert.equal(await area().isDisabled(), true, 'Zone selector remained enabled during generation')
  await screenshot('08-left-pending')
  await cancel.click()
  await waitForSignal(leftDisconnected, 'Cancellation did not close the pending provider request')
  await page.waitForFunction(() => document.querySelector('[aria-label="生成区域"]')?.disabled === false)
  await submit().waitFor()
  await page.locator('.stack .layer').nth(partialFailureLayers).waitFor({ state: 'attached' })
  await page.getByText('已自动保存', { exact: true }).waitFor()
  await screenshot('09-cancelled')
  if (failure) throw failure
  assert.deepEqual(await layers(), ['AI · 车头', ...expected], 'Cancel must preserve only the completed zone')
  assert.equal(templatePrompts.length, plan.length)
  assert.deepEqual(
    requests.slice(requestOffset),
    ['POST /v1/images/generations', 'POST /v1/images/generations'],
    'A cancelled job must not retry or send additional zones',
  )
  expected.unshift('AI · 车头')
  const cancelledLayers = expected.length
  const decorOffset = requests.length
  plan.push(...bothJob)
  await area().selectOption('left')
  await content().selectOption('both')
  await currentRef().uncheck()
  await page.getByLabel('描述涂装').fill(bothPrompt)
  const pair = await waitForLayers(cancelledLayers + 2, plan.length)
  const pairDecor = pair.indexOf('配饰 · 左侧')
  const pairSubject = pair.indexOf('AI · 左侧')
  assert.ok(pairSubject >= 0 && pairDecor > pairSubject, 'Left decoration must sit under its subject')
  assert.deepEqual(
    pair.filter((_, i) => i !== pairDecor && i !== pairSubject),
    expected,
  )
  assert.deepEqual(requests.slice(decorOffset), Array(2).fill('POST /v1/images/generations'))
  await checkAlpha(pairSubject, '10-left-subject')
  await checkAlpha(pairDecor, '10-left-decoration')
  await screenshot('10-both-left')
  plan.push(decorJob)
  await content().selectOption('decor')
  await area().selectOption('all')
  await page.getByLabel('描述涂装').fill(decorPrompt)
  const finalLayers = await waitForLayers(pair.length + 1, plan.length)
  const allDecor = finalLayers.indexOf('配饰 · 全车')
  assert.ok(allDecor >= 0, 'Missing all-vehicle decoration')
  assert.deepEqual(
    finalLayers.filter((_, i) => i !== allDecor),
    pair,
    'Earlier layer order changed',
  )
  assert.ok(
    finalLayers.every((name, i) => !name.startsWith('AI · ') || i < allDecor),
    'The all-vehicle decoration must sit below every subject',
  )
  await checkAlpha(allDecor, '11-all-decoration')
  const saved = path.join(profile, 'exported-decoration.png')
  await app.evaluate(
    ({ BrowserWindow }, dest) =>
      void BrowserWindow.getAllWindows()[0].webContents.session.once('will-download', (_event, item) =>
        item.setSavePath(dest),
      ),
    saved,
  )
  await page.getByRole('button', { name: '保存透明源图', exact: true }).click()
  for (let i = 0; i < 80; i++) {
    if ((await readFile(saved).catch(() => null))?.length) break
    await page.waitForTimeout(100)
  }
  assert.ok((await readFile(saved)).equals(await readFile(path.join(out, '11-all-decoration.png'))))
  await screenshot('11-decor-all')
  assert.deepEqual(requests.slice(decorOffset), Array(3).fill('POST /v1/images/generations'))
  if (failure) throw failure
  const styleOffset = requests.length
  await area().selectOption('left')
  await page.getByLabel('描述涂装').fill(styledBrief)
  await checkStyleControls(false, 'decor', 1)
  await styleButton().click()
  await checkStyleControls(true, 'both', 2)
  await content().selectOption('subject')
  await checkStyleControls(true, 'subject', 1)
  await content().selectOption('both')
  await checkStyleControls(true, 'both', 2)
  assert.equal(requests.length, styleOffset, 'Toggling style must not send a generation request')
  await screenshot('12-itasha-enabled')
  plan.push(...styledJob)
  const styledLayers = await waitForLayers(finalLayers.length + 2, plan.length)
  assert.deepEqual(requests.slice(styleOffset), Array(2).fill('POST /v1/images/generations'))
  const styledSubject = styledLayers.indexOf('痛车 · 左侧')
  const styledDecor = styledLayers.indexOf('痛车配饰 · 左侧')
  assert.ok(
    styledSubject >= 0 && styledDecor > styledSubject,
    'The styled subject must be above its ornament',
  )
  assert.deepEqual(
    styledLayers.filter((_, i) => i !== styledSubject && i !== styledDecor),
    finalLayers,
  )
  for (const [index, name] of [
    [styledSubject, 'subject'],
    [styledDecor, 'decoration'],
  ]) {
    const row = page.locator('.stack .layer').nth(index)
    assert.equal(await row.locator('button[title="隐藏图层"]').count(), 1, 'New styled layer must be visible')
    await checkAlpha(index, '13-itasha-' + name)
  }
  await checkStyleControls(true, 'both', 2)
  await screenshot('13-itasha-layers')
  await styleButton().click()
  await checkStyleControls(false, 'decor', 1)
  assert.deepEqual(await layers(), styledLayers, 'Turning off the style must preserve generated layers')
  assert.equal(requests.length, styleOffset + 2, 'Turning off the style must not generate images')
  await area().selectOption('right')
  plan.push(plainAfterStyle)
  const afterStyleLayers = await waitForLayers(styledLayers.length + 1, plan.length)
  const plainDecor = afterStyleLayers.indexOf('配饰 · 右侧')
  assert.ok(plainDecor >= 0, 'Expected a standard ornament after the style was turned off')
  assert.deepEqual(
    afterStyleLayers.filter((_, i) => i !== plainDecor),
    styledLayers,
  )
  assert.deepEqual(requests.slice(styleOffset), Array(3).fill('POST /v1/images/generations'))
  await checkStyleControls(false, 'decor', 1)
  await screenshot('14-itasha-off')
  if (failure) throw failure
  assert.deepEqual(uiErrors, [])
  const report = {
    target,
    profile,
    requests,
    templatePrompts,
    uploadMeanErrors,
    referenceOnlyGenerated: true,
    attachmentClearedOnRestart: true,
    originalLayers: original.length,
    restoredLayers,
    partialFailureLayers,
    cancelledLayers,
    pairLayers: pair.length,
    pairSubject,
    pairDecor,
    allDecor,
    standardLayers: finalLayers,
    styledSubject,
    styledDecor,
    restoredContent: await content().inputValue(),
    finalLayers: afterStyleLayers,
    alphaChecks,
    zoneSelectionLockedWhileGenerating: true,
    cancelledLeftRequestDisconnected: true,
    retainedFrontAfterCancel: true,
    retainedFrontAfterLeft429: true,
    currentReferenceUpright: true,
    encryptedKeyRestored: true,
    model,
    mock: true,
  }
  await writeFile(path.join(out, 'report.json'), JSON.stringify(report, null, 2))
  console.log(report)
} catch (error) {
  if (page && !page.isClosed()) await screenshot('failure').catch(() => {})
  throw failure || error
} finally {
  if (app) await app.close().catch(() => {})
  server.close()
  server.closeAllConnections()
}
