import { createServer } from 'vite'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
const s = await createServer({ server: { host: '127.0.0.1', port: 5627 } })
await s.listen()
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await b.newPage({ viewport: { width: 1440, height: 900 } })
  await page.goto(s.resolvedUrls.local[0])
  await page.getByText('2D 编辑').click()
  await page.locator('.workspace canvas').waitFor()
  await page.getByText('按车身部件拆分', { exact: true }).click()
  await page.getByText('确认拆分').click()
  await page.getByText(/个部件，原图层已隐藏/).waitFor()
  await page.waitForTimeout(500)
  await mkdir('output/playwright', { recursive: true })
  await page.screenshot({ path: 'output/playwright/split.png' })
  await page.keyboard.press('Control+z')
  await page.waitForFunction(() => document.querySelectorAll('.layer').length === 4)
  assert.equal(await page.locator('.layer').count(), 4)
  const report = await page.evaluate(async () => {
    const { regions, splitParts } = await import('/src/parts.ts')
    const { templates, loadMask } = await import('/src/templates.ts')
    const { wrapPrompt, decorationPrompt } = await import('/src/ai/wrap.ts')
    const { zoneOrder, zoneMap } = await import('/src/ai/zones.ts')
    const { composeZone, zoneReference } = await import('/src/ai/composite.ts')
    const { decorationLayer } = await import('/src/ai/decoration.ts')
    const { starter, render, validate, imageLayer, decode, canvas } = await import('/src/studio.ts')
    const results = []
    const rgba = (c) => c.getContext('2d').getImageData(0, 0, 1024, 1024).data
    if (zoneOrder.join(',') !== 'front,left,right,rear') throw Error('Unexpected region order')

    // Asymmetric four-color marker. Both wide and tall responses should retain all four quadrants.
    function marker(w, h, reverse = false, color = '#353535') {
      const result = canvas(w, h)
      const ctx = result.getContext('2d')
      ctx.fillStyle = color
      ctx.fillRect(0, 0, w, h)
      const radius = Math.min(w, h) / 4
      const colors = ['#ff0000', '#00ff00', '#0000ff', '#ffff00']
      if (reverse) colors.reverse()
      colors.forEach((color, i) => {
        ctx.fillStyle = color
        ctx.fillRect(w / 2 - radius + (i % 2) * radius, h / 2 - radius + (i >> 1) * radius, radius, radius)
      })
      return result.toDataURL()
    }
    const wide = marker(768, 512)
    const tall = marker(512, 768, false, '#256394')
    const repaint = marker(512, 512, true)
    const ribbon = canvas()
    const pen = ribbon.getContext('2d')
    pen.fillStyle = '#ea8752'
    pen.fill(new Path2D('M20 450 L900 380 L1000 430 L75 625 Z'))

    // Verify orientation on the actual pixels independently of the inverse transform.
    function orientation(data, frame, angle, where) {
      const a = (angle * Math.PI) / 180
      const dx = Math.round(Math.cos(a))
      const dy = Math.round(Math.sin(a))
      const hits = [0, 0, 0, 0]
      for (let y = frame.y - frame.h / 2; y < frame.y + frame.h / 2; y++) {
        for (let x = frame.x - frame.w / 2; x < frame.x + frame.w / 2; x++) {
          const i = (y * 1024 + x) * 4
          const r = data[i],
            g = data[i + 1],
            b = data[i + 2]
          if (Math.max(r, g, b) < 210 || Math.min(r, g, b) > 55) continue
          const u = (x + 0.5 - frame.x) * dx + (y + 0.5 - frame.y) * dy
          const v = (y + 0.5 - frame.y) * dx - (x + 0.5 - frame.x) * dy
          if (Math.abs(u) < 1 || Math.abs(v) < 1) continue
          const quadrant = Number(u > 0) + Number(v > 0) * 2
          const color = r > 210 && g > 210 ? 3 : r > 210 ? 0 : g > 210 ? 1 : 2
          hits[quadrant] += color === quadrant ? 1 : -1
        }
      }
      if (hits.some((n) => n <= 0)) throw Error(where + ' wrong orientation or missing colors ' + hits)
      // A 256px square inside a 768px long edge should return as a ~341px square.
      // The extra tolerance accommodates resampling through the smallest trunk panels.
      if (frame.w === 1024 && hits.some((n) => n < 18000 || n > 37000))
        throw Error(where + ' non-square fit changed marker size ' + hits)
    }

    for (const template of templates) {
      const { id } = template
      const truck = id === 'cybertruck'
      const angles = truck ? [90, 0, 180, -90] : [180, 90, -90, 0]
      const map = await zoneMap(id)
      const { owners, frames } = map
      const { labels, data, count } = regions(await loadMask(id))
      const componentOwners = new Map()
      if (owners.length !== 1024 * 1024) throw Error(id + ' incomplete map')
      for (let i = 0; i < owners.length; i++) {
        const k = labels[i],
          zone = owners[i]
        if (zone > 3 || k < 1 || (componentOwners.has(k) && componentOwners.get(k) !== zone))
          throw Error(id + ' unassigned or split panel ' + k)
        componentOwners.set(k, zone)
      }
      if (componentOwners.size !== count) throw Error(id + ' missing component')
      const project = starter(id, true)
      project.layers = []
      const prompts = new Set()
      let base
      for (const [index, zone] of zoneOrder.entries()) {
        const label = id + ' ' + zone
        for (const mode of ['upload', 'text', 'canvas']) {
          const guide = wrapPrompt(template, '蓝色海浪', mode, zone, base)
          const expected = [
            id,
            template.variant,
            '蓝色海浪',
            '1024x1024',
            'upright',
            'transparent',
            'ZONE: ' + zone,
          ]
          if (base) expected.push(base)
          if (!expected.every((s) => guide.includes(s)) || guide.includes('undefined'))
            throw Error('Incomplete ' + mode + ' prompt for ' + label)
          if (guide.includes('ITASHA')) throw Error('Unexpected style in ordinary prompt')
          for (const matte of [true, false]) {
            const subject = wrapPrompt(template, '蓝色海浪', mode, zone, base, matte, true)
            const decor = decorationPrompt(template, '蓝色海浪', mode, zone, base, matte, true)
            for (const text of [subject, decor]) {
              if (
                ![
                  id,
                  'ITASHA',
                  '蓝色海浪',
                  matte ? 'solid key color' : 'genuinely transparent',
                  base || '1024x1024',
                ].every((word) => text.includes(word))
              )
                throw Error('Style ' + label)
            }
            if (
              !decor.includes('BACKGROUND GRAPHICS ONLY') ||
              !decor.includes('DECORATION: ' + zone) ||
              !subject.includes('ZONE: ' + zone) ||
              subject.includes('central 80%')
            )
              throw Error('Style roles ' + label)
            if (zone === 'left' || zone === 'right') {
              if (
                !subject.includes(zone === 'left' ? '26% from the left' : '74% from the left') ||
                !subject.includes('3:1') ||
                !subject.includes('door seam')
              )
                throw Error('Side design ' + label)
            }
          }
          prompts.add(guide)
        }
        const frame = frames[zone]
        const { x, y, w, h, angle } = frame
        if (angle !== angles[index]) throw Error(label + ' angle')
        const panel = labels[Math.floor(y) * 1024 + Math.floor(x)]
        for (let j = y - h / 2 - 3; j < y + h / 2 + 3; j++)
          for (let i = x - w / 2 - 3; i < x + w / 2 + 3; i++) {
            const k = j * 1024 + i
            if (labels[k] !== panel || owners[k] !== index || data[k * 4 + 3] !== 255)
              throw Error(label + ' unsafe frame')
          }
        const { layer, palette } = await composeZone(map, zone, index % 2 ? tall : wide, truck)
        if (!palette.includes('#ff0000') || palette.includes('#353535'))
          throw Error(label + ' invalid palette')
        base ??= palette
        project.layers.push(layer)
        const raw = rgba((await render({ ...project, layers: [layer] })).texture)
        const decor = decorationLayer(map, zone, ribbon, truck)
        const accents = rgba((await render({ ...project, layers: [decor] })).texture)
        let decorated = 0,
          subject = 0
        for (let i = 0; i < owners.length; i++) {
          if (raw[i * 4 + 3]) {
            if (owners[i] !== index || labels[i] !== panel || map.distance[i] <= 3)
              throw Error(label + ' escaped safe panel')
            subject++
          }
          if (accents[i * 4 + 3]) {
            if (owners[i] !== index || raw[i * 4 + 3])
              throw Error(label + ' decoration overlaps subject or adjacent area')
            decorated++
          }
        }
        if (!decorated || !subject || subject > 0.25 * w * h)
          throw Error(label + ' invalid artwork or transparent margin')
        orientation(raw, frame, angles[index], label)
      }
      if (prompts.size !== 12) throw Error(id + ' prompt missing zone or mode')
      const composed = await render(validate(JSON.parse(JSON.stringify(project))))
      const baseline = new Uint32Array(rgba(composed.texture).buffer)
      const under = starter(id).layers.slice(0, 2)
      const original = new Uint32Array(rgba((await render({ ...project, layers: under })).texture).buffer)
      const over = new Uint32Array(
        rgba((await render({ ...project, layers: [...under, ...project.layers] })).texture).buffer,
      )
      for (let i = 0; i < baseline.length; i++)
        if (!baseline[i] && original[i] !== over[i]) throw Error(id + ' previous artwork changed at ' + i)
      for (const [index, zone] of zoneOrder.entries()) {
        const reference = await decode(zoneReference(composed.texture, map, zone, truck))
        if (reference.width !== 1024 || reference.height !== 1024) throw Error(id + ' reference dimensions')
        const refCanvas = canvas()
        refCanvas.getContext('2d').drawImage(reference, 0, 0)
        orientation(rgba(refCanvas), { x: 512, y: 512, w: 1024, h: 1024 }, 0, id + ' inverse ' + zone)

        const { layer } = await composeZone(map, zone, repaint, truck)
        const updated = project.layers.map((l, i) => (i === index ? layer : l))
        const fresh = new Uint32Array(rgba((await render({ ...project, layers: updated })).texture).buffer)
        let changed = 0
        for (let i = 0; i < owners.length; i++) {
          if (baseline[i] === fresh[i]) continue
          if (owners[i] !== index) throw Error(id + ' repaint crossed ' + zone + ' boundary')
          if (data[i * 4 + 3] === 255) changed++
        }
        if (!changed) throw Error(id + ' unchanged ' + zone)
      }

      const p = starter(id)
      const l = p.layers[1]
      const raw = await render({ ...p, layers: [l] })
      const img = await imageLayer(raw.texture.toDataURL(), 'AI test', true)
      p.layers[1] = img
      const before = await render(p)
      const parts = await splitParts(p, img)
      p.layers.splice(1, 1, ...parts)
      const after = await render(validate(JSON.parse(JSON.stringify(p))))
      const a = rgba(before.clipped),
        b = rgba(after.clipped)
      let diff = 0
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diff++
      results.push({ id, prompts: prompts.size, zones: project.layers.length, count: parts.length, diff })
    }
    return results
  })
  console.table(report)
  await writeFile('output/playwright/parts.json', JSON.stringify(report, null, 2))
  assert.equal(report.length, 12)
  assert.ok(report.every((t) => t.diff === 0 && t.count >= 2 && t.zones === 4 && t.prompts === 12))
} finally {
  await b.close()
  await s.close()
}
