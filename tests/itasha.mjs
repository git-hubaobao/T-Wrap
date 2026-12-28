// Run with node tests/itasha.mjs. All artwork is synthesized in the browser.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({
  appType: 'custom',
  configFile: false,
  server: { host: '127.0.0.1', port: 0, hmr: false },
  optimizeDeps: { noDiscovery: true },
})
server.middlewares.use('/itasha', (_, response) => {
  response.setHeader('Content-Type', 'text/html')
  response.end('<!doctype html>')
})
let browser
try {
  await server.listen()
  const origin = server.resolvedUrls.local[0]
  browser = await chromium.launch({ channel: 'chrome' })
  const page = await browser.newPage()
  await page.route('**/*', (route) => (route.request().url().startsWith(origin) ? route.continue() : route.abort()))
  await page.goto(origin + 'itasha')
  const report = await page.evaluate(async () => {
    const { templates } = await import('/src/templates.ts')
    const { canvas, decode, render, starter, validate } = await import('/src/studio.ts')
    const { zoneMap, zoneOrder } = await import('/src/ai/zones.ts')
    const { composeZone, zoneReference, titles } = await import('/src/ai/composite.ts')
    const { decorationLayer } = await import('/src/ai/decoration.ts')
    const stats = { templates: templates.length, subjects: 0, decorations: 0, bounds: 0 }
    const check = (ok, label) => {
      if (!ok) throw Error(label)
    }
    const size = 1024
    const scratch = canvas().getContext('2d', { willReadFrequently: true })
    async function read(src) {
      scratch.clearRect(0, 0, size, size)
      scratch.drawImage(await decode(src), 0, 0)
      return scratch.getImageData(0, 0, size, size).data
    }

    // Two landmarks stand in for eyes and a chin. The left panorama is inside
    // a square response, the right one is delivered at its native aspect.
    function marker(zone) {
      const side = zone === 'left' || zone === 'right'
      const art = canvas(side ? 942 : 314, 314)
      const ctx = art.getContext('2d')
      const anchor = zone === 'left' ? 0.26 : zone === 'right' ? 0.74 : 0.5
      const x = Math.round(art.width * anchor)
      ctx.fillStyle = '#234681'
      ctx.fillRect(0, 122, art.width, 95)
      ctx.fillRect(x - 76, 0, 152, 314)
      ctx.fillStyle = '#00ff00'
      ctx.fillRect(x - 60, 105, 120, 48)
      ctx.fillStyle = '#ff0000'
      ctx.fillRect(x - 39, 180, 78, 48)
      if (zone !== 'left') return art.toDataURL()
      const square = canvas()
      square.getContext('2d').drawImage(art, 41, 355)
      return square.toDataURL()
    }
    const subjects = Object.fromEntries(zoneOrder.map((zone) => [zone, marker(zone)]))
    const ribbon = canvas(360, 120)
    const brush = ribbon.getContext('2d')
    brush.fillStyle = '#2196f3'
    brush.fillRect(0, 35, 360, 50)
    brush.fillRect(200, 0, 60, 120)

    // A 2 px transparent border exercises alpha trimming via the public
    // compositor even for extreme 1 × 1000 and 1000 × 1 responses.
    const ratios = [
      0.001, 0.1, 0.5, 0.6, 0.75, 0.9, 1, 1.1, 1.25, 1.4, 1.69, 1.7, 1.8, 1.9, 2, 2.1, 2.2,
      2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 3, 3.25, 3.5, 3.75, 4, 5, 6, 8, 10, 1000,
    ]
    const samples = ratios.map((ratio) => {
      const h = ratio < 0.01 ? 1000 : ratio > 10 ? 1 : 100
      const w = Math.round(h * ratio)
      const art = canvas(w + 4, h + 4)
      const ctx = art.getContext('2d')
      ctx.fillStyle = '#f47620'
      ctx.fillRect(2, 2, w, h)
      return { ratio, src: art.toDataURL() }
    })
    for (const { id } of templates) {
      const map = await zoneMap(id)
      const truck = id === 'cybertruck'
      const sy = truck ? 0.75 : 1
      const angles = truck ? [90, 0, 180, -90] : [180, 90, -90, 0]
      for (const [owner, zone] of zoneOrder.entries()) {
        const label = id + ' ' + zone
        const f = map.frames[zone]
        const side = zone === 'left' || zone === 'right'
        const { layer } = await composeZone(map, zone, subjects[zone], truck, true)
        check(layer.name === '痛车 · ' + titles[zone] && layer.angle === angles[owner], label + ' orientation')
        const rotated = Math.abs(layer.angle) === 90
        const physicalAspect = (layer.width * (rotated ? sy : 1)) / (layer.height * (rotated ? 1 : sy))
        check(Math.abs(physicalAspect - (side ? 3 : 1)) < 0.001, label + ' physical proportions')
        const transform = new DOMMatrix()
          .translate(layer.x, layer.y)
          .rotate(layer.angle)
          .scale(layer.width, layer.height)
          .translate(-0.5, -0.5)
        // Test the entire intended face area, including its edge nearest the seam.
        for (let u = side ? 12 : 20; u <= (side ? 40 : 80); u++) {
          for (let v = 15; v <= 70; v++) {
            const p = transform.transformPoint({ x: (zone === 'right' ? 100 - u : u) / 100, y: v / 100 })
            const i = Math.floor(p.x) + size * Math.floor(p.y)
            check(map.owners[i] === owner && map.distance[i] > 0, label + ' face touches a seam')
          }
        }
        layer.generated = { role: 'subject', area: zone, model: id }
        const { texture } = await render(validate({ ...starter(id, true), layers: [layer] }))
        const data = texture.getContext('2d').getImageData(0, 0, size, size).data
        let back = 0
        for (let i = 0; i < map.owners.length; i++) {
          if (!data[i * 4 + 3]) continue
          if (map.owners[i] !== owner) throw Error(label + ' subject escaped zone')
          const offset = truck ? (i % size) - f.x : Math.floor(i / size) - f.y
          if (side && map.distance[i] && offset > (truck ? f.w : f.h) * 0.68) back++
        }
        check(!side || back > 120, label + ' missing rear door artwork')
        const ref = await read(zoneReference(texture, map, zone, truck, true))
        const mid = side ? 41 + Math.round((zone === 'left' ? 0.26 : 0.74) * 942) : 512
        const eye = 4 * (mid + size * (side ? 484 : 420))
        const chin = 4 * (mid + size * (side ? 559 : 665))
        check(ref[eye + 1] > 200 && ref[chin] > 200, label + ' upright reference landmarks')
        check(!side || ref[4 * (512 + size * 300) + 3] === 0, label + ' unexpected panorama padding')
        stats.subjects++

        for (const { ratio, src } of samples) {
          const { layer: l } = await composeZone(map, zone, src, truck, true)
          const w = rotated ? l.height : l.width
          const h = rotated ? l.width : l.height
          const left = Math.floor(l.x - w / 2 - 1)
          const top = Math.floor(l.y - h / 2 - 1)
          const right = Math.ceil(l.x + w / 2 + 1)
          const bottom = Math.ceil(l.y + h / 2 + 1)
          check(
            w >= 1 && h >= 1 && left >= 0 && top >= 0 && right <= size && bottom <= size,
            label + ' invalid bounds at ratio ' + ratio,
          )
          for (let y = top; y < bottom; y++) {
            for (let x = left; x < right; x++) {
              if (map.owners[x + size * y] !== owner) throw Error(label + ' crosses zone at ratio ' + ratio)
            }
          }
          stats.bounds++
        }
      }

      let total = 0
      for (const area of [...zoneOrder, 'all']) {
        const layer = decorationLayer(map, area, ribbon, truck, true)
        const label = id + ' ' + area
        check(layer.name === '痛车配饰 · ' + (titles[area] ?? '全车'), label + ' decoration name')
        const data = await read(layer.src)
        let count = 0
        let center = 0
        for (let i = 0; i < map.owners.length; i++) {
          if (!data[i * 4 + 3]) continue
          const zone = zoneOrder[map.owners[i]]
          if (area !== 'all' && area !== zone) throw Error(label + ' decoration escaped zone')
          count++
          const f = map.frames[zone]
          const dx = Math.abs((i % size) + 0.5 - f.x)
          const dy = Math.abs(Math.floor(i / size) + 0.5 - f.y) * sy
          if (map.distance[i] && Math.max(dx, dy) < Math.min(f.w, f.h * sy) / 2) center++
        }
        check(center > 0 && count < size * size, label + ' missing transparent underlay')
        if (area === 'all') check(count === total, label + ' merged decoration coverage')
        else total += count
        stats.decorations++
      }
    }
    return stats
  })
  assert.ok(report.templates >= 12)
  assert.equal(report.subjects, report.templates * 4)
  assert.equal(report.decorations, report.templates * 5)
  assert.equal(report.bounds, report.templates * 4 * 34)
  console.log('Itasha layout passed', report)
} finally {
  await browser?.close()
  await server.close()
}
