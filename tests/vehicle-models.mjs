// node tests/vehicle-models.mjs — mount the actual preview, use local artwork only.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import sharp from 'sharp'
import { createServer } from 'vite'

const detail = process.argv.includes('--detail')
const out = detail ? 'output/playwright/vehicle-detail' : 'output/model-check'
const views = ['perspective', 'side', 'front', 'back']
await mkdir(out, { recursive: true })
const server = await createServer({
  appType: 'custom',
  server: { host: '127.0.0.1', port: 0 },
  cacheDir: out + '/vite',
})
server.middlewares.use('/vehicles', async (_, res, next) => {
  try {
    const html = await server.transformIndexHtml('/vehicles.html', `
      <!doctype html><meta charset="UTF-8">
      <style>
        body { margin:0; background:radial-gradient(ellipse at bottom,#475363,#15191f); }
        main { height:100vh }
        header { position:fixed; top:18px; left:22px; color:#eff6ff; font:600 20px "Microsoft YaHei",sans-serif }
      </style>
      <main></main><header></header>
      <script type="module">
        import { createElement } from 'react'
        import { createRoot } from 'react-dom/client'
        import * as T from 'three'
        import Vehicle from '/src/vehicle/Vehicle.tsx'
        import { templates } from '/src/templates.ts'
        const root = createRoot(document.querySelector('main'))
        window.mount = props => root.render(createElement(Vehicle, props))
        // Inspect the scene actually drawn to the visible canvas, ignoring PMREM passes.
        T.Scene.prototype.onAfterRender = function (renderer, scene, camera) {
          if (renderer.domElement.isConnected && camera.isPerspectiveCamera && !renderer.getRenderTarget()) {
            window.drawn = this
            window.capture = { renderer, camera }
          }
        }
        window.models = { templates, T }
      </script>`)
    res.setHeader('Content-Type', 'text/html')
    res.end(html)
  } catch (e) {
    next(e)
  }
})
await server.listen()
let browser
try {
  browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: detail ? 1200 : 800, height: detail ? 660 : 440 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(server.resolvedUrls.local[0] + 'vehicles')
  await page.waitForFunction(() => window.models)
  const templates = await page.evaluate(async (detail) => {
    const { T, templates } = window.models
    const { canvas, render, starter } = await import('/src/studio.ts')
    const { exportPng } = await import('/src/templates.ts')
    const { regions } = await import('/src/parts.ts')
    const { surfacePoint } = await import('/src/vehicle/surfacePoint.ts')
    const { vehicleAsset } = await import('/src/vehicle/load.ts')
    let rejected = false
    try {
      vehicleAsset('unknown-model')
    } catch {
      rejected = true
    }
    if (!rejected) throw Error('Unknown vehicle must not fall back to another car')
    let frame
    window.preview = async ({ id, name, variant }, view) => {
      if (frame?.model !== id) {
        const project = starter(id, detail)
        // A constant finish makes differences in bodywork easier to review.
        project.layers[0].color = detail ? '#d7dadc' : '#a2cae6'
        project.layers = project.layers.filter((l) => l.kind !== 'paint')
        frame = await render(project)
        if (detail) frame.atlas = await (await import('/src/vehicle/atlas.ts')).loadAtlas(id)
      }
      document.querySelector('header').textContent = view === 'perspective' ? name + '  ' + variant : ''
      window.drawn = undefined
      window.mount({ model: id, texture: frame.texture, revision: 1, view, reset: 0, spin: false })
    }
    window.inspect = async () => {
      const { model, atlas, texture, clipped } = frame
      const truck = model === 'cybertruck'
      const mask = new Image()
      mask.src = '/templates/' + model + '.png'
      await mask.decode()
      const read = (image, h = 1024) => {
        const ctx = canvas(1024, h).getContext('2d')
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(image, 0, 0, 1024, h)
        return ctx.getImageData(0, 0, 1024, h).data
      }
      const { data, labels, count } = regions(mask)
      const png = await exportPng(clipped, model, model)
      const image = await createImageBitmap(png.blob)
      const height = truck ? 768 : 1024
      if (image.width !== 1024 || image.height !== height || png.blob.size > 1_000_000)
        throw Error(model + ' unexpected PNG size')
      const actual = read(image, height)
      image.close()
      const expected = truck ? read(mask, height) : data
      for (let i = 3; i < actual.length; i += 4)
        if (Math.abs(actual[i] - expected[i]) > 1) throw Error(model + ' exported mask mismatch at ' + (i >> 2))

      // Ignore ordering, face duplication, position and overall scaling when
      // comparing the painted panels. A renamed or stretched copy should fail.
      const vertices = []
      // Union of UV triangles at texel centres, before the atlas fills the
      // gaps. Scan both windings without antialiasing or double-counting.
      const covered = new Uint8Array(labels.length)
      function triangle(ax, ay, bx, by, cx, cy) {
        const bottom = Math.ceil(Math.max(ay, by, cy) - 0.5)
        for (let row = Math.ceil(Math.min(ay, by, cy) - 0.5); row < bottom; row++) {
          const y = row + 0.5
          let left = Infinity, right = -Infinity
          function edge(x1, y1, x2, y2) {
            if ((y1 > y) === (y2 > y)) return
            const x = x1 + ((y - y1) * (x2 - x1)) / (y2 - y1)
            left = Math.min(left, x)
            right = Math.max(right, x)
          }
          edge(ax, ay, bx, by)
          edge(bx, by, cx, cy)
          edge(cx, cy, ax, ay)
          if (left < right)
            covered.fill(1, 1024 * row + Math.ceil(left - 0.5), 1024 * row + Math.ceil(right - 0.5))
        }
      }
      const bounds = new T.Box3()
      const point = new T.Vector3()
      const car = window.drawn.children.find((child) => child.isGroup)
      const painted = (mesh, index) =>
        (Array.isArray(mesh.material) ? mesh.material[index] : mesh.material)?.map?.image === texture
      car.traverse((mesh) => {
        if (!mesh.isMesh) return
        const { attributes, index, groups } = mesh.geometry
        const runs = Array.isArray(mesh.material)
          ? groups
          : [{ start: 0, count: index?.count ?? attributes.position.count }]
        for (const group of runs) {
          if (!painted(mesh, group.materialIndex)) continue
          const face = Array(6)
          for (let i = group.start; i < group.start + group.count; i++) {
            const k = index ? index.getX(i) : i
            point.fromBufferAttribute(attributes.position, k).applyMatrix4(mesh.matrixWorld)
            bounds.expandByPoint(point)
            vertices.push(point.x, point.y, point.z)
            const u = attributes.uv.getX(k) * 1024
            const v = attributes.uv.getY(k) * 1024
            if (!(u >= 0 && u <= 1024 && v >= 0 && v <= 1024)) throw Error(model + ' UV outside canvas')
            const j = i % 3
            face[2 * j] = u
            face[2 * j + 1] = v
            if (j === 2) triangle(...face)
          }
        }
      })
      const islands = Array.from({ length: count }, (_, i) => ({ panel: i + 1, hit: 0, missed: 0 }))
      const diff = canvas().getContext('2d')
      const pixels = diff.createImageData(1024, 1024)
      const colors = new Uint32Array(pixels.data.buffer)
      let hit = 0, missed = 0, extra = 0
      for (let i = 0; i < labels.length; i++) {
        if (data[4 * i + 3] >= 128) {
          const island = islands[labels[i] - 1]
          if (covered[i]) {
            island.hit++
            hit++
            colors[i] = 0xffb1cc3f
          } else {
            island.missed++
            missed++
            colors[i] = 0xff5342ed
          }
        } else if (covered[i]) {
          extra++
          colors[i] = 0xffff8640
        }
      }
      diff.putImageData(pixels, 0, 0)
      const percentage = (n, d) => +(100 * n / d).toFixed(2)
      const coverage = {
        hit, missed, extra,
        iouPct: percentage(hit, hit + missed + extra),
        missedPct: percentage(missed, hit + missed),
        outsidePct: percentage(extra, hit + extra),
      }
      const size = bounds.getSize(new T.Vector3())
      if (!(size.x > 3 && size.y > 0.6 && size.z > 1)) throw Error(model + ' missing body')
      const { referenceDimensions } = await import('/src/vehicle/dimensions.ts')
      const body = new T.Box3()
      // Compare trim geometry independently at both ends. A new UV or extra
      // spoiler alone cannot substitute for a different lower bumper.
      const fascias = [new Set(), new Set()]
      const axles = [new T.Box3(), new T.Box3()]
      car.traverse(mesh => {
        if (!mesh.isMesh) return
        const normals = mesh.geometry.attributes.normal
        if (normals) {
          for (let i = 0; i < normals.count; i++) {
            if (!Number.isFinite(point.fromBufferAttribute(normals, i).lengthSq()))
              throw Error(model + ' invalid normal')
          }
        }
        const attr = mesh.geometry.attributes.position
        for (let i = 0; i < attr.count; i++) {
          point.fromBufferAttribute(attr, i).applyMatrix4(mesh.matrixWorld)
          body.expandByPoint(point)
          if (point.y < 0.055 && Math.abs(point.z) > 0.5 && Math.abs(point.x) > 0.9)
            axles[point.x > 0 ? 1 : 0].expandByPoint(point)
        }
      })
      car.traverse(mesh => {
        if (!mesh.isMesh) return
        const pos = mesh.geometry.attributes.position
        for (let i = 0; i < pos.count; i++) {
          point.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld)
          if (point.y < 0.10 || point.y > 0.54) continue
          const d = point.x > 0 ? body.max.x - point.x : point.x - body.min.x
          if (d > 0.33) continue
          const cell = Math.round(d * 100) + Math.round(point.y * 100) * 100 +
            Math.round((point.z + 2) * 100) * 10000
          fascias[point.x > 0 ? 0 : 1].add(cell)
        }
      })
      const [rear, front] = axles.map(box => box.getCenter(point).x)
      const mm = value => Math.round(value * 1000)
      const dimensions = {
        length: mm(body.max.x - body.min.x), height: mm(body.max.y - body.min.y),
        wheelbase: mm(front - rear), front: mm(body.max.x - front), rear: mm(rear - body.min.x),
      }
      const measured = [dimensions.front, dimensions.wheelbase, dimensions.rear, dimensions.height]
      if (measured.some((n, i) => !Number.isFinite(n) || Math.abs(n - referenceDimensions[model][i]) > 3))
        throw Error(model + ' axle or body extent mismatch: ' + measured)
      const points = new Set()
      for (let i = 0; i < vertices.length; i += 3) {
        point.fromArray(vertices, i).sub(bounds.min).divide(size).multiplyScalar(1023).round()
        points.add(point.x + 1024 * point.y + 1024 ** 2 * point.z)
      }
      async function fingerprint(values) {
        const digest = await crypto.subtle.digest('SHA-256', Uint32Array.from(values).sort())
        return Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('')
      }

      // Use the first visible hit, as in the editor. Compare independently
      // sampled world positions against the reverse projection at their UVs.
      function sample(origin, direction) {
        const ray = new T.Raycaster(new T.Vector3(...origin), new T.Vector3(...direction))
        const hit = ray.intersectObject(car, true)[0]
        if (!hit?.uv || !painted(hit.object, hit.face.materialIndex))
          throw Error(model + ' missed paint from ' + origin)
        const u = Math.floor(hit.uv.x * 1024)
        const v = Math.floor(hit.uv.y * 1024)
        const k = u + 1024 * v
        const [x, y] = surfacePoint(model, ...hit.point.toArray())
        const error = Math.hypot(x - atlas.x[k], y - atlas.y[k])
        return { u, v, panel: labels[k], alpha: data[4 * k + 3], error: +error.toFixed(2) }
      }
      const roof = []
      for (const x of [-0.72, -0.36, 0, 0.25]) {
        for (const z of [-0.4, 0, 0.4]) {
          const ray = new T.Raycaster(new T.Vector3(x, 3, z), new T.Vector3(0, -1, 0))
          const hit = ray.intersectObject(car, true)[0]
          if (!hit || hit.point.y < body.max.y - 0.32 || painted(hit.object, hit.face.materialIndex))
            throw Error(model + ' missing roof or paint on glass at ' + x + ',' + z)
          roof.push(mm(hit.point.y))
        }
      }
      const probes = []
      for (const side of [-1, 1]) {
        for (const x of [0.36, -0.63])
          probes.push(sample([x, truck ? 0.93 : 0.62, side * 3], [0, 0, -side]))
      }
      probes.push(sample([truck ? 2.25 : 1.65, 3, 0.12], [0, -1, 0]))
      probes.push(sample([3, truck ? 0.846 : 0.477, 0.264], [-1, 0, 0]))
      return {
        frontBumper: await fingerprint(fascias[0]), rearBumper: await fingerprint(fascias[1]),
        model, dimensions, roof, points: points.size, shape: await fingerprint(points), layout: await fingerprint(covered.keys().filter(i => covered[i])),
        coverage, islands, probes, height, bytes: png.blob.size, diff: diff.canvas.toDataURL().split(',')[1],
      }
    }
    return templates
  }, detail)
  assert.equal(templates.length, 12)
  const reports = []
  const tiles = []
  const width = 416
  const height = 229
  for (const [row, template] of templates.entries()) {
    for (const [col, view] of views.entries()) {
      await page.evaluate(([t, v]) => window.preview(t, v), [template, view])
      await page.waitForFunction(() => window.drawn && !document.querySelector('[role=status]'))
      if (col === 0) {
        const { diff, ...report } = await page.evaluate(() => window.inspect())
        await writeFile(`${out}/${template.id}-coverage.png`, Buffer.from(diff, 'base64'))
        reports.push(report)
        console.log(report.model, report.coverage)
      }
      const shot = await page.screenshot({ path: `${out}/${template.id}-${view}.png` })
      const input = await sharp(shot).resize(width, height).png().toBuffer()
      tiles.push({ left: col * width, top: row * height, input })
    }
    if (detail) {
      // Render close-ups in the same scene as the editor, after the normal UV/ray tests.
      const captures = await page.evaluate(() => {
        const { camera, renderer } = window.capture
        const cam = camera.clone()
        const capture = (x, y, z, tx, ty, tz) => {
          cam.position.set(x, y, z)
          cam.lookAt(tx, ty, tz)
          renderer.render(window.drawn, cam)
          return renderer.domElement.toDataURL().split(',')[1]
        }
        return {
          roof: capture(-1.2, 5.8, -4.4, -0.16, 1.15, 0),
          top: capture(0, 11.85, -0.001, 0, 1, 0),
          nose: capture(6.85, 0.65, 0, 2.35, 0.57, 0),
          left: capture(5.12, 0.62, -2.18, 2.09, 0.52, -0.42),
          right: capture(4.65, 1.09, 2.96, 2.03, 0.55, 0.49),
          tail: capture(-7.06, 0.76, 0, -2.25, 0.7, 0),
          quarter: capture(-4.85, 0.71, -4.05, -1.49, 0.78, -0.58),
          sideGlass: capture(-2.81, 1.04, 4.33, -0.52, 0.95, 0.83),
          otherGlass: capture(2.64, 1.28, -4.39, -0.33, 1.13, -0.85),
        }
      })
      for (const [key, image] of Object.entries(captures))
        await writeFile(`${out}/${template.id}-${key}.png`, Buffer.from(image, 'base64'))
    }
  }
  await sharp({ create: { width: views.length * width, height: templates.length * height, channels: 3, background: '#15191f' } })
    .composite(tiles)
    .png()
    .toFile(out + '/overview.png')
  await writeFile(out + '/report.json', JSON.stringify(reports, null, 2))
  assert.deepEqual(errors, [])
  assert.equal(new Set(reports.map((r) => r.shape)).size, 12, 'duplicate painted body geometry')
  assert.equal(new Set(reports.map((r) => r.layout)).size, 12, 'duplicate paint UV layouts')
  for (const variants of [
    ['model3-2024-base', 'model3-2024-performance'],
    ['modely-2025-base', 'modely-2025-premium', 'modely-2025-performance'],
    ['models-2021', 'models-2025-plaid'],
  ]) {
    const trims = reports.filter(r => variants.includes(r.model))
    for (const end of ['frontBumper', 'rearBumper'])
      assert.equal(new Set(trims.map(r => r[end])).size, variants.length, variants + ' duplicate ' + end)
  }
  for (const { model, probes, islands, coverage } of reports) {
    // Test actual UV triangles before the atlas fills unsampled edges.
    assert.equal(coverage.extra, 0, model + ' samples outside its template')
    const minimum = model.startsWith('models') || model.startsWith('modelx') ? 85 : 90
    assert.ok(coverage.iouPct >= minimum, model + ' template coverage decreased')
    const truck = model === 'cybertruck'
    for (const island of islands)
      assert.ok(island.hit > island.missed, model + ' insufficient coverage of panel ' + island.panel)
    assert.equal(new Set(probes.map((p) => p.panel)).size, truck ? 4 : 6, model + ' wrong panel count')
    for (const [i, point] of probes.entries()) {
      assert.ok(point.alpha > 127 && point.error < 1.5, model + ' projection mismatch at ' + i)
      if (i >= 4) continue
      assert.equal(truck ? point.v > 512 : point.u < 512, i < 2, model + ' mirrored side')
      const axis = truck ? 'u' : 'v'
      if (i % 2) assert.ok(point[axis] > probes[i - 1][axis], model + ' reversed doors')
    }
  }
} finally {
  await browser?.close()
  await server.close()
}
