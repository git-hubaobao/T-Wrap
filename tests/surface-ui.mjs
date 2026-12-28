// Exercise the desktop renderer with an isolated profile and synthetic decal.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import electron from 'electron'
import { _electron } from 'playwright-core'
import sharp from 'sharp'
import { releaseExe } from '../scripts/release-paths.mjs'

const pack = process.argv.includes('--pack')
const out = path.resolve('output/playwright', pack ? 'surface-pack' : 'surface-dev')
await mkdir(out, { recursive: true })
const profile = await mkdtemp(path.join(out, 'profile-'))
const app = await _electron.launch({
  executablePath: pack ? releaseExe : electron,
  args: [...(pack ? [] : ['.']), '--user-data-dir=' + profile, '--enable-unsafe-swiftshader'],
})
try {
  const page = await app.firstWindow()
  page.setDefaultTimeout(12000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1440, 900))
  const btn = (name) => page.getByRole('button', { name, exact: true })
  const value = async (name) => Number(await page.getByLabel(name, { exact: true }).inputValue())
  const wait = async () => {
    await page.locator('.stage canvas').waitFor()
    await page.locator('.stage [role=status]').waitFor({ state: 'hidden' })
    await page.waitForTimeout(380)
  }
  const shot = async (name) => {
    await wait()
    await page.screenshot({ path: path.join(out, name + '.png') })
  }
  const download = async (name, trigger) => {
    const file = path.join(profile, name)
    await app.evaluate(({ BrowserWindow }, path) => {
      BrowserWindow.getAllWindows()[0].webContents.session.once('will-download', (_, item) =>
        item.setSavePath(path),
      )
    }, file)
    await trigger()
    for (let i = 0; i < 100; i++) {
      const data = await readFile(file).catch(() => undefined)
      if (data?.length) {
        await writeFile(path.join(out, name), data)
        return data
      }
      await page.waitForTimeout(80)
    }
    throw Error('Download failed ' + name)
  }
  await wait()
  const toggle = btn('自动拼接')
  assert.equal(await toggle.getAttribute('aria-pressed'), 'true')
  await toggle.click()
  await shot('before')
  await toggle.click()
  await shot('after')
  await btn('侧视').click()
  await btn('编辑贴图').click()
  await wait()
  const stage = await page.locator('.stage canvas').boundingBox()
  const cx = Math.round(stage.x + stage.width / 2),
    cy = Math.round(stage.y + stage.height / 2)
  const mouse = page.mouse
  const drag = async (x, y, dx, dy) => {
    await mouse.move(x, y)
    await mouse.down()
    await mouse.move(x + dx, y + dy, { steps: 6 })
    await mouse.up()
    await page.waitForTimeout(220)
  }
  // Windshield, tire and background are excluded from paint picking.
  for (const [x, y] of [
    [cx - 27, cy - 78],
    [cx - 247, cy + 45],
    [cx, cy - 190],
  ]) {
    await mouse.dblclick(x, y)
    assert.deepEqual([await value('X'), await value('Y')], [512, 512])
  }
  await drag(cx - 80, cy, 135, 10)
  assert.equal(await page.locator('.layer.selected > span').textContent(), '左门编号')
  const moved = await value('Y')
  assert.ok(moved > 550 && moved < 650, 'cross-door position ' + moved)
  await page.keyboard.press('Control+z')
  await page.waitForTimeout(240)
  assert.equal(await value('Y'), 446)
  await page.keyboard.press('Control+y')
  await page.waitForTimeout(240)
  assert.equal(await value('Y'), moved)
  await mouse.move(cx + 55, cy + 10)
  await mouse.wheel(0, -100)
  await page.waitForTimeout(280)
  assert.equal(await value('缩放'), 110)
  await page.keyboard.down('Shift')
  await mouse.wheel(0, -100)
  await page.keyboard.up('Shift')
  await page.waitForTimeout(280)
  assert.equal(await value('旋转'), 95)
  await page.locator('.layer.selected [title="锁定图层"]').click()
  await drag(cx + 55, cy + 10, 36, 0)
  assert.notEqual(await page.locator('.layer.selected > span').textContent(), '左门编号')
  await page.getByText('左门编号', { exact: true }).click()
  await page.locator('.layer.selected [title="解锁图层"]').click()
  assert.equal(await value('Y'), moved)
  await page.locator('.layer.selected [title="隐藏图层"]').click()
  await page.getByText('疾速青柠', { exact: true }).last().click()
  await page.locator('.layer.selected [title="隐藏图层"]').click()
  const buffer = await sharp(
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="880" height="260">
    <path d="M0 177L142 28H852L715 188Z" fill="#ceff32"/>
    <path d="M95 233L176 205L729 197L866 36L758 227Z" fill="#fff"/>
    <path d="M20 130L118 22H157L58 130M746 177L880 26L803 152Z" fill="#fff"/>
    <text x="194" y="154" font-size="142" font-family="Arial" font-weight="900" font-style="italic">T-WRAP</text>
    </svg>`),
  )
    .png()
    .toBuffer()
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name: 'Racing.png', mimeType: 'image/png', buffer })
  await page.getByText('Racing.png', { exact: true }).waitFor()
  assert.equal(await btn('编辑贴图').getAttribute('aria-pressed'), 'true')
  assert.equal(await toggle.getAttribute('aria-pressed'), 'true')
  assert.equal(await value('旋转'), 90)
  await mouse.dblclick(cx - 92, cy + 7)
  await wait()
  const placed = await value('Y')
  assert.ok(placed > 370 && placed < 435, 'double click ' + placed)
  await drag(cx - 92, cy + 7, 110, 2)
  const final = await value('Y')
  assert.ok(final > 505 && final < 560, 'image drag ' + final)
  await shot('edit')
  await btn('2D 编辑').click()
  await shot('flat')
  assert.equal(await value('Y'), final)
  const project = JSON.parse(await download('Racing.twrap', () => page.keyboard.press('Control+s')))
  assert.equal(project.layers.at(-1).stitch, true)
  assert.equal(project.layers.at(-1).y, final)
  await btn('导出 PNG').click()
  const png = await download('Racing.png', () => btn('保存 PNG').click())
  const pixels = await sharp(png).ensureAlpha().raw().toBuffer()
  let front = 0,
    back = 0
  for (let y = 320; y < 738; y++)
    for (let x = 105; x < 223; x++) {
      const i = (y * 1024 + x) * 4
      if (pixels[i + 1] > 220 && pixels[i + 2] < 100 && pixels[i + 3] === 255) y < 550 ? front++ : back++
    }
  assert.ok(front > 1000 && back > 1000, 'decal missing from exported door panels')
  await page.reload()
  await wait()
  await page.getByText('Racing.png', { exact: true }).click()
  await page.waitForTimeout(220)
  assert.equal(await value('Y'), final)
  assert.equal(await toggle.getAttribute('aria-pressed'), 'true')
  await btn('侧视').click()
  await wait()
  const transfer = await page.evaluateHandle(
    (data) => {
      const dt = new DataTransfer()
      dt.items.add(new File([Uint8Array.from(data)], 'Dropped.png', { type: 'image/png' }))
      return dt
    },
    [...buffer],
  )
  await page.locator('.stage canvas').dispatchEvent('drop', {
    dataTransfer: transfer,
    clientX: cx + 96,
    clientY: cy + 15,
  })
  await page.getByText('Dropped.png', { exact: true }).waitFor()
  await wait()
  assert.equal(await btn('编辑贴图').getAttribute('aria-pressed'), 'true')
  assert.ok((await value('Y')) > 590, 'drop should land on the rear door')
  await btn('前视').click()
  await wait()
  await mouse.dblclick(cx, cy + 30)
  await wait()
  assert.equal(Math.abs(await value('旋转')), 180)
  assert.ok((await value('Y')) < 180, 'double click should relocate from door to front')
  await page.keyboard.press('Escape')
  assert.equal(await btn('查看车身').getAttribute('aria-pressed'), 'true')
  assert.deepEqual(errors, [])
  console.log({ pack, moved, placed, final, front, back, bytes: png.length })
} finally {
  await app.close()
}
