import { _electron } from 'playwright-core'
import electron from 'electron'
import path from 'node:path'
import fs from 'node:fs/promises'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { releaseExe } from '../scripts/release-paths.mjs'
const pack = process.argv.includes('--pack')
const out = path.resolve('output/playwright/' + (pack ? 'pack' : 'dev'))
await fs.mkdir(out, { recursive: true })
const profile = await fs.mkdtemp(path.join(out, 'data-'))
const app = await _electron.launch({
  executablePath: pack ? releaseExe : electron,
  args: [...(pack ? [] : ['.']), '--user-data-dir=' + profile, '--enable-unsafe-swiftshader'],
})
try {
  const page = await app.firstWindow()
  page.setDefaultTimeout(9000)
  const errors = []
  page.on('console', (m) => {
    if (m.type() === 'error') {
      errors.push(m.text())
      console.log(m.text().slice(0, 200))
    }
  })
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e.message)
  })
  const btn = (name) => page.getByRole('button', { name, exact: true })
  const shot = async (name) => {
    await page.waitForTimeout(300)
    await page.screenshot({ path: path.join(out, name + '.png') })
  }
  const size = async (w, h) =>
    app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h), [w, h])
  const ready = async () => {
    await page.locator('.stage canvas').first().waitFor()
    await page.locator('.stage [role=status]').waitFor({ state: 'hidden' })
  }
  await size(1440, 900)
  await shot('initial')
  await ready()
  await shot('studio')
  await size(1120, 670)
  await shot('compact')
  await size(1440, 900)
  await btn('侧视').click()
  await shot('side')
  const paint = page.locator('.layer').nth(2)
  await paint.click()
  const number = (name) => page.getByRole('spinbutton', { name: name + '数值', exact: true })
  const slider = (name) => page.getByRole('slider', { name, exact: true })
  const enter = async (name, text, expected, key = 'Enter') => {
    await number(name).click()
    await page.keyboard.type(text)
    await page.keyboard.press(key)
    assert.equal(await number(name).inputValue(), expected)
    assert.equal(await slider(name).inputValue(), expected)
  }
  const opacity = await slider('不透明度').inputValue()
  await enter('不透明度', '73', '73')
  await page.keyboard.press('Control+z')
  assert.equal(await number('不透明度').inputValue(), opacity)
  await enter('缩放', '125', '125', 'Tab')
  await enter('旋转', '-25', '-25')
  await enter('色相', '-300', '-180')
  await enter('旋转', '42', '-25', 'Escape')
  await number('旋转').fill('')
  await number('色相').click()
  assert.equal(await number('旋转').inputValue(), '-25')
  await slider('色相').press('ArrowRight')
  assert.equal(await number('色相').inputValue(), '-179')
  await number('旋转').click()
  await shot('numeric-input')
  await btn('重置变换和混合').click()
  assert.equal(await number('旋转').inputValue(), '0')
  await enter('不透明度', opacity, opacity)
  await page.locator('.layer').first().click()
  await btn('2D 编辑').click()
  await shot('board')
  await btn('文字').click()
  await page.getByLabel('文字内容').fill('T-WRAP')
  const board = page.locator('.workspace canvas')
  const r = await board.boundingBox()
  const drag = async (x, y, dx, dy) => {
    await page.mouse.move(r.x + (x * r.width) / 1024, r.y + (y * r.height) / 1024)
    await page.mouse.down()
    await page.mouse.move(r.x + ((x + dx) * r.width) / 1024, r.y + ((y + dy) * r.height) / 1024, { steps: 8 })
    await page.mouse.up()
  }
  await drag(512, 276, 30, 40)
  assert(Math.abs(Number(await page.getByLabel('X', { exact: true }).inputValue()) - 542) < 3)
  await shot('text')
  await page.keyboard.press('Control+z')
  await page.waitForFunction(() => document.querySelector('input[aria-label="X"]')?.value === '512')
  assert.equal(await page.getByLabel('X', { exact: true }).inputValue(), '512')
  await page.keyboard.press('Control+y')
  await page.getByTitle('添加画笔').click()
  await enter('笔刷', '12', '12')
  await drag(475, 202, 110, 136)
  await page.getByTitle('擦除笔迹').click()
  await enter('橡皮擦', '18', '18')
  await drag(488, 266, 120, 0)
  await shot('ink')
  await page.getByTitle('添加形状').click()
  await page.getByLabel('形状', { exact: true }).selectOption('ellipse')
  await page.getByTitle('复制图层').click()
  await page.getByTitle('删除图层').click()
  await page.locator('input[type=file]').first().setInputFiles('public/logo.png')
  await page.getByText('logo.png', { exact: true }).waitFor()
  await page.locator('.layer').first().dragTo(page.locator('.layer').nth(2))
  await shot('image')
  const download = async (name, trigger) => {
    const dest = path.join(profile, name)
    await app.evaluate(
      ({ BrowserWindow }, p) =>
        void BrowserWindow.getAllWindows()[0].webContents.session.once('will-download', (_e, item) =>
          item.setSavePath(p),
        ),
      dest,
    )
    await trigger()
    for (let i = 0; i < 80; i++) {
      try {
        const data = await fs.readFile(dest)
        await fs.writeFile(path.join(out, name), data)
        return data
      } catch {
        await page.waitForTimeout(100)
      }
    }
    throw Error('Download timeout ' + name)
  }
  await page.getByText('logo.png', { exact: true }).click()
  await number('不透明度').fill('63')
  const data = JSON.parse(await download('project.twrap', () => page.keyboard.press('Control+s')))
  assert.equal(data.layers.length, 8)
  assert.equal(data.layers.at(-3).name, 'logo.png')
  assert.equal(data.layers.at(-3).opacity, 63)
  assert.equal(data.layers.find((l) => l.kind === 'ink').strokes.length, 2)
  await page.getByLabel('车型模板').selectOption('cybertruck')
  await btn('3D 预览').click()
  await ready()
  await shot('truck-preview')
  await btn('导出 PNG').click()
  await btn('保存 PNG').waitFor()
  await shot('export')
  const png = await download('truck.png', () => btn('保存 PNG').click())
  const info = await sharp(png).metadata()
  assert(info.width / info.height === 4 / 3 && png.length <= 1000000)
  await page.locator('input[type=file]').last().setInputFiles(path.join(out, 'project.twrap'))
  await page.waitForFunction(() => document.querySelector('.model strong').textContent === 'Model 3')
  await ready()
  await page.locator('.layer').nth(7).waitFor()
  await page.waitForTimeout(600)
  await page.reload()
  await ready()
  assert.equal(await page.locator('.layer').count(), 8)
  await page.getByText('logo.png', { exact: true }).click()
  assert.equal(await number('不透明度').inputValue(), '63')
  await btn('API 设置').click()
  await shot('settings')
  await btn('取消').click()
  assert.deepEqual(errors, [])
  console.log(
    'Studio test passed. ' +
      info.width +
      'x' +
      info.height +
      ', ' +
      png.length +
      ' bytes, 8 layers restored.',
  )
} finally {
  await app.close()
}
