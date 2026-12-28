import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({
  appType: 'custom',
  server: { host: '127.0.0.1', port: 0 },
  cacheDir: 'output/alpha/vite',
})
server.middlewares.use('/alpha', (_, res) => {
  res.setHeader('Content-Type', 'text/html')
  res.end('<!doctype html>')
})
await server.listen()
let browser
try {
  browser = await chromium.launch({ channel: 'chrome' })
  const page = await browser.newPage()
  await page.goto(server.resolvedUrls.local[0] + 'alpha')
  const passed = await page.evaluate(async () => {
    const { transparentArtwork } = await import('/src/ai/alpha.ts')
    const passed = []
    const art = (color, w = 128, h = w) => {
      const c = document.createElement('canvas')
      c.width = w
      c.height = h
      const ctx = c.getContext('2d', { willReadFrequently: true })
      if (color) {
        ctx.fillStyle = color
        ctx.fillRect(0, 0, w, h)
      }
      return ctx
    }
    function check(label, ok) {
      if (!ok) throw Error(label)
      passed.push(label)
    }
    function rejects(label, ctx) {
      let message = ''
      try {
        transparentArtwork(ctx.canvas)
      } catch (e) {
        message = e.message
      }
      check(label, /透明背景|主体过小/.test(message))
    }
    const pixel = (ctx, x, y) => Array.from(ctx.getImageData(x, y, 1, 1).data).join(',')
    const native = art(null, 1024, 512)
    native.fillStyle = 'rgba(52,120,255,0.45)'
    native.fillRect(1, 26, 1, 404)
    const original = native.canvas.toDataURL()
    check(
      'native off-center translucent pinstripe',
      transparentArtwork(native.canvas).toDataURL() === original,
    )
    native.fillStyle = '#ffffff'
    native.fillRect(50, 90, 300, 70)
    check(
      'native opaque and translucent pixels',
      transparentArtwork(native.canvas).toDataURL() === native.canvas.toDataURL(),
    )

    for (const color of ['#ffffff', '#00ff00', '#000000']) {
      const flat = art(color, 320, 192)
      flat.fillStyle = '#993366'
      flat.fillRect(31, 45, 170, 121)
      flat.fillStyle = color
      flat.fillRect(60, 67, 82, 53)
      flat.fillStyle = 'rgba(153,51,102,0.5)'
      flat.fillRect(30, 45, 1, 121)
      const raw = flat.canvas.toDataURL()
      const res = transparentArtwork(flat.canvas).getContext('2d')
      check(color + ' original unchanged', raw === flat.canvas.toDataURL())
      check(color + ' exterior removed', pixel(res, 0, 0) === '0,0,0,0' && pixel(res, 319, 191) === '0,0,0,0')
      check(color + ' enclosed detail preserved', pixel(res, 100, 90) === pixel(flat, 100, 90))
      check(color + ' full color preserved', pixel(res, 35, 92) === '153,51,102,255')
      const [r, g, b, alpha] = res.getImageData(30, 92, 1, 1).data
      check(
        color + ' antialias decontaminated',
        Math.max(Math.abs(r - 153), Math.abs(g - 51), Math.abs(b - 102), Math.abs(alpha - 128)) <= 3,
      )
    }

    const checker = art('white')
    checker.fillStyle = '#dedede'
    for (let x = 0; x < 128; x += 8)
      for (let y = 0; y < 128; y += 8) if ((x + y) % 16) checker.fillRect(x, y, 8, 8)
    checker.fillStyle = '#9f2514'
    checker.fillRect(34, 40, 72, 48)
    rejects('checkerboard', checker)
    const padded = art('#fff', 144)
    padded.drawImage(checker.canvas, 8, 8)
    rejects('checkerboard with solid frame', padded)
    const paddedAlpha = art(null, 144)
    paddedAlpha.drawImage(checker.canvas, 8, 8)
    rejects('checkerboard with transparent frame', paddedAlpha)
    const scene = art()
    const gradient = scene.createLinearGradient(0, 0, 128, 50)
    gradient.addColorStop(0, '#1155bb')
    gradient.addColorStop(1, '#ffffff')
    scene.fillStyle = gradient
    scene.fillRect(0, 0, 128, 128)
    rejects('gradient', scene)
    const framed = art('#00ff00', 144)
    framed.drawImage(scene.canvas, 8, 8)
    rejects('complex content inside a narrow solid frame', framed)
    rejects('empty canvas', art())
    rejects('only matte', art('white'))
    rejects('uniform semitransparent square', art('rgba(100,80,10,0.7)'))
    const nearlyOpaque = art('white')
    nearlyOpaque.fillStyle = '#333'
    nearlyOpaque.fillRect(26, 20, 60, 60)
    nearlyOpaque.clearRect(0, 0, 3, 3)
    rejects('stray transparent pixels', nearlyOpaque)
    const lowContrast = art('#ffffff')
    lowContrast.fillStyle = '#f5f5f5'
    lowContrast.fillRect(42, 42, 43, 43)
    rejects('indistinct foreground', lowContrast)
    return passed
  })
  assert.ok(passed.length >= 27)
  console.log(passed.length + ' transparent artwork checks passed')
} finally {
  await browser?.close()
  await server.close()
}
