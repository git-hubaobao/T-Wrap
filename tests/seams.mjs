// Run with node tests/seams.mjs. Local templates, meshes, and synthetic artwork only.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({
  appType: 'custom',
  server: { host: '127.0.0.1', port: 0 },
  cacheDir: 'output/seams/vite',
})
server.middlewares.use('/seams', (_, res) => {
  res.setHeader('Content-Type', 'text/html')
  res.end('<!doctype html><title>Seams test</title>')
})
await server.listen()
let browser
try {
  browser = await chromium.launch({ channel: 'chrome' })
  const page = await browser.newPage()
  await page.goto(server.resolvedUrls.local[0] + 'seams')
  const report = await page.evaluate(async () => {
    const { templates, loadMask, exportPng } = await import('/src/templates.ts')
    const { canvas, draft, imageLayer, newLayer, render, starter, validate } = await import('/src/studio.ts')
    const { regions, splitParts } = await import('/src/parts.ts')
    const { loadAtlas } = await import('/src/vehicle/atlas.ts')
    const { layerPoint } = await import('/src/projection.ts')
    const read = (c) => c.getContext('2d').getImageData(0, 0, c.width, c.height).data
    const words = (c) => new Uint32Array(read(c).buffer)
    const roundTrip = (project) => validate(JSON.parse(JSON.stringify(project)))
    const require = (condition, message) => {
      if (!condition) throw Error(message)
    }
    function same(a, b, label) {
      require(a.length === b.length, label + ' size changed')
      for (let i = 0; i < a.length; i++)
        if (a[i] !== b[i]) throw Error(label + ' pixel ' + i + ' expected ' + a[i] + ', got ' + b[i])
    }

    // The two ramps encode position independently. The diagonal wave detects
    // discontinuities and subpixel shifts that quantized ramps alone can hide.
    const artwork = canvas()
    const ctx = artwork.getContext('2d')
    const source = ctx.createImageData(1024, 1024)
    const ramp = (t) => (t * 255) / 1024
    const wave = (x, y) => 128 + 98 * Math.sin((x + 2 * y) / 54)
    for (let i = 0; i < 1024 ** 2; i++) {
      const x = (i % 1024) + 0.5
      const y = (i >> 10) + 0.5
      source.data[4 * i] = ramp(x)
      source.data[4 * i + 1] = ramp(y)
      source.data[4 * i + 2] = wave(x, y)
      source.data[4 * i + 3] = 255
    }
    ctx.putImageData(source, 0, 0)
    const original = new Uint32Array(source.data.buffer)
    const layer = await imageLayer(artwork.toDataURL(), 'Coordinate field', true)
    delete layer.stitch
    const stitched = { ...layer, stitch: true }
    const rows = []

    for (const { id } of templates) {
      const legacy = { ...starter(id, true), layers: [layer] }
      const oldFile = roundTrip(legacy)
      require(!oldFile.layers[0].stitch, id + ' changed legacy image to stitched')
      same(original, words((await render(oldFile)).texture), id + ' old image')
      const oldPaint = newLayer('paint', 'Legacy preset')
      delete oldPaint.stitch
      require(!roundTrip({ ...legacy, layers: [oldPaint] }).layers[0].stitch, id + ' changed old preset')

      const project = { ...legacy, layers: [stitched] }
      const reopened = roundTrip(project)
      require(reopened.layers[0].stitch === true, id + ' lost stitching in project file')
      await draft(reopened)
      const saved = validate(await draft())
      require(saved.model === id && saved.layers[0].stitch === true, id + ' lost stitching in draft')
      for (const invalid of [null, 1, 'true']) {
        let failed = false
        try {
          roundTrip({ ...legacy, layers: [{ ...layer, stitch: invalid }] })
        } catch {
          failed = true
        }
        require(failed, id + ' accepted malformed stitch flag ' + invalid)
      }

      // Keep the same layer object across models to catch stale projection caches.
      const frame = await render(project)
      const texture = read(frame.texture)
      const clipped = read(frame.clipped)
      const { labels, data: mask, count } = regions(await loadMask(id))
      const { x, y } = await loadAtlas(id)
      const total = 1024 ** 2
      require(x.length === total && y.length === total, id + ' incomplete atlas')
      const first = new Int32Array(total).fill(-1)
      let samples = 0,
        changed = 0,
        pairs = 0,
        maxDelta = 0,
        maxError = 0
      for (let i = 0; i < total; i++) {
        const p = 4 * i
        if (clipped[p + 3] !== mask[p + 3]) throw Error(id + ' mask mismatch at ' + i)
        if (mask[p + 3] !== 255) continue
        samples++
        const u = x[i],
          v = y[i]
        if (!(u >= 0.5 && u <= 1023.5 && v >= 0.5 && v <= 1023.5))
          throw Error(id + ' invalid atlas at ' + i + ' = ' + [u, v])
        const error = Math.max(
          Math.abs(texture[p] - ramp(u)),
          Math.abs(texture[p + 1] - ramp(v)),
          Math.abs(texture[p + 2] - wave(u, v)),
        )
        if (error > 1.1) throw Error(id + ' wrong atlas color at ' + i + ', error ' + error)
        maxError = Math.max(maxError, error)
        if (Math.abs(texture[p] - source.data[p]) + Math.abs(texture[p + 1] - source.data[p + 1]) > 6)
          changed++
        if (!(i % 4093)) {
          const point = layerPoint(stitched, id, (i % 1024) + 0.5, (i >> 10) + 0.5)
          require(point[0] === u && point[1] === v, id + ' selection and rendering disagree at ' + i)
        }

        // Different UV islands may address the same source texel. Compare their
        // rendered colors directly, allowing for fractional offsets within it.
        const key = Math.floor(u) + Math.floor(v) * 1024
        const prev = first[key]
        if (prev < 0) first[key] = i
        else if (labels[prev] !== labels[i]) {
          const q = prev * 4
          const delta = Math.max(
            Math.abs(texture[p] - texture[q]),
            Math.abs(texture[p + 1] - texture[q + 1]),
            Math.abs(texture[p + 2] - texture[q + 2]),
          )
          // |d wave / d (x+2y)| <= 98/54. Allow two quantization steps.
          const limit = 2 + (98 / 54) * Math.abs(u - x[prev] + 2 * (v - y[prev]))
          if (delta > limit) throw Error(id + ' inconsistent samples at ' + prev + ' and ' + i)
          maxDelta = Math.max(maxDelta, delta)
          pairs++
        }
      }
      require(samples > 100000 && changed > samples * 0.1, id + ' projection did not change enough pixels')
      same(new Uint32Array(clipped.buffer), words((await render(saved)).clipped), id + ' reopened projection')

      const pieces = await splitParts(project, stitched)
      require(pieces.length === count && pieces.every((l) => !l.stitch), id +
        ' parts must be baked exactly once')
      const split = await render(roundTrip({ ...project, layers: pieces }))
      same(new Uint32Array(clipped.buffer), words(split.clipped), id + ' split projection')
      const off = roundTrip({ ...project, layers: [{ ...stitched, stitch: false }] })
      same(original, words((await render(off)).texture), id + ' disabling stitching')

      // Decode the actual exported PNG. Compute expected alpha from the original
      // mask alone, including the truck's 4:3 restoration and any size reduction.
      const { blob, size, height } = await exportPng(frame.clipped, id, id)
      require(blob.type === 'image/png' && blob.size <= 1_000_000, id + ' invalid export')
      const png = await createImageBitmap(blob)
      const ratio = id === 'cybertruck' ? 0.75 : 1
      require(size === png.width && height === png.height && height === size * ratio, id +
        ' export dimensions')
      function resize(image, width, h) {
        const dest = canvas(width, h)
        const pen = dest.getContext('2d')
        pen.imageSmoothingQuality = 'high'
        pen.drawImage(image, 0, 0, width, h)
        return dest
      }
      const unscaled = canvas()
      unscaled.getContext('2d').drawImage(frame.mask, 0, 0)
      let expected = resize(unscaled, 1024, 1024 * ratio)
      if (size !== 1024) expected = resize(expected, size, height)
      const alpha = read(expected)
      const pngPixels = read(resize(png, size, height))
      png.close()
      for (let i = 3; i < alpha.length; i += 4)
        if (Math.abs(pngPixels[i] - alpha[i]) > 1) throw Error(id + ' exported mask mismatch at ' + (i >> 2))
      rows.push({
        id,
        samples,
        changed,
        pairs,
        maxDelta,
        maxError: +maxError.toFixed(3),
        count,
        size,
        height,
      })
    }
    return rows
  })
  console.table(report)
  assert.equal(report.length, 12)
  assert.ok(
    report.some((row) => row.pairs > 0),
    'No cross-panel same-texel samples were tested',
  )
} finally {
  await browser?.close()
  await server.close()
}
