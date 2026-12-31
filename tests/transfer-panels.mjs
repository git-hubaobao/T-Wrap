// Run node tests/transfer-panels.mjs from the repository root. No provider calls.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const out = 'output/playwright/transfer-panels'
await mkdir(out, { recursive: true })
const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } })
let browser
try {
  await server.listen()
  const base = server.resolvedUrls.local[0]
  browser = await chromium.launch({ channel: 'chrome' })
  const page = await browser.newPage({ serviceWorkers: 'block' })
  await page.route('**/*', (route) => {
    if (route.request().url() === base)
      return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Panel QA</title>' })
    if (route.request().url().startsWith(base) && route.request().method() === 'GET') return route.continue()
    return route.abort()
  })
  await page.goto(base)
  const cases = await page.evaluate(async () => {
    const { templates, loadMask } = await import('/src/templates.ts')
    const { panelPairs, panelDefinitions, numbers } = await import('/src/ai/panels/index.ts')
    const { transferPanelMap, inferSourceVehicle } = await import('/src/ai/transfer.ts')
    const { transferPrompt, panelCorrespondence } = await import('/src/ai/transferPrompt.ts')
    const { regions } = await import('/src/parts.ts')
    const results = [],
      detection = {}
    const check = (ok, message) => {
      if (!ok) throw Error(message)
    }
    for (const { id: source } of templates) {
      const mask = await loadMask(source)
      const { count } = regions(mask)
      const parts = panelDefinitions(source)
      check(new Set(parts.map((p) => p.island)).size === count, source + ' coverage')
      check(new Set(parts.map((p) => p.label)).size === parts.length, source + ' duplicate labels')
      detection[source] = await inferSourceVehicle(mask.src)
      check(detection[source] === source, source + ' misidentified')
      for (const { id: target } of templates) {
        if (source === target) continue
        const key = source + ' → ' + target
        const pairs = panelPairs(source, target)
        const text = transferPrompt(source, target, '')
        const lines = panelCorrespondence(source, target)
        check(pairs.length === lines.length && lines.every((line) => text.includes(line)), key + ' prompt')
        check(!/undefined|NaN|panel 0\b/.test(text), key + ' malformed text')
        const rearEdge = (id) => {
          if (id === 'modely') return '13'
          if (id === 'model3') return '15'
          if (id === 'cybertruck') return '4'
          if (id.startsWith('model3-')) return '16'
          if (id === 'modely-2025-performance') return '22'
          if (id === 'modely-l' || id === 'modely-2025-premium') return '20'
          return '18'
        }
        check(
          text.includes(
            `tailgate on source panel ${rearEdge(source)} entirely inside target panel ${rearEdge(target)}.`,
          ),
          key + ' lower tailgate must stay off bumper',
        )
        for (const [vehicle, field] of [
          [source, 'from'],
          [target, 'to'],
        ]) {
          const seen = new Set(pairs.flatMap((p) => p[field].map((item) => item.label)))
          check(
            panelDefinitions(vehicle).every((p) => seen.has(p.label)),
            key + ' missing ' + field,
          )
          for (const { part, side, [field]: list } of pairs) {
            if (part === 'sill') {
              const separate = vehicle.startsWith('model3') || vehicle.startsWith('models-')
              check(
                list.length === Number(separate) && list.every((p) => p.part === 'sill' && p.side === side),
                key + ' incorrect sill mapping on ' + vehicle,
              )
            } else if (!list.length) {
              check(
                vehicle === 'cybertruck' &&
                  ['rear bumper', 'rear diffuser', 'side mirror', 'rear pillar', 'rear spoiler'].includes(
                    part,
                  ),
                key + ' missing ' + part,
              )
            }
            if (/door|fender|quarter/.test(part)) {
              check(
                list.length === 1 && list[0].part === part && list[0].side === side,
                key + ' wrong ' + side + ' ' + part,
              )
            }
            check(
              list.every((p) => p.side === side || p.side === 'center'),
              key + ' switched sides',
            )
          }
        }
        if (source === 'modely' && target === 'model3') {
          const sills = pairs.filter((pair) => pair.part === 'sill')
          check(
            sills.every((pair) => !pair.from.length) &&
              sills
                .flatMap((pair) => pair.to.map((p) => p.label))
                .sort()
                .join('+') === '10s+9s',
            key + ' must not map whole Model Y doors to Model 3 sill',
          )
        }
        const reverse = panelPairs(target, source)
        check(
          pairs.every((p) =>
            reverse.some(
              (q) =>
                p.side === q.side &&
                p.part === q.part &&
                numbers(p.from) === numbers(q.to) &&
                numbers(p.to) === numbers(q.from),
            ),
          ),
          key + ' reverse',
        )
        const map = await transferPanelMap(source, target)
        const image = new Image()
        image.src = map
        await image.decode()
        check(image.width === 1024 && image.height === 1024, key + ' PNG')
        results.push({ source, target, rows: pairs.length, lines })
      }
    }
    check(!(await transferPanelMap('', 'model3')), 'unknown source')
    check(!transferPrompt('', 'model3', '').includes('IMAGE 3'), 'absent guide')
    const { suspectUnmovedDoors } = await import('/src/ai/transferCheck.ts')
    const { canvas } = await import('/src/studio.ts')
    async function striped(id, offset) {
      const ctx = canvas().getContext('2d')
      ctx.fillStyle = '#fd0'
      ctx.fillRect(0, 0, 1024, 1024)
      ctx.fillStyle = '#141414'
      for (let x = offset; x < 1024; x += 28) ctx.fillRect(x, 0, 13, 1024)
      ctx.globalCompositeOperation = 'destination-in'
      ctx.drawImage(await loadMask(id), 0, 0)
      return ctx.canvas.toDataURL()
    }
    for (const [a, b] of [
      ['modely', 'model3'],
      ['models-2021', 'cybertruck'],
    ]) {
      const source = await striped(a, 0)
      check(await suspectUnmovedDoors(a, b, source, await striped(b, 0)), a + ' missed unchanged stripes')
      check(!(await suspectUnmovedDoors(a, b, source, await striped(b, 14))), a + ' false alarm')
    }
    return { detection, results }
  })
  assert.equal(cases.results.length, 132)
  await writeFile(out + '/matrix.json', JSON.stringify(cases, null, 2))
  const samples = [
    ['modely', 'model3'],
    ['model3-2024-performance', 'modely-2025-performance'],
    ['modelx-2021', 'models-2025-plaid'],
    ['modely-l', 'cybertruck'],
    ['cybertruck', 'model3-2024-base'],
    ['modely-2025-base', 'modely-2025-premium'],
    ['models-2021', 'modelx-2021'],
  ]
  for (const pair of samples) {
    const data = await page.evaluate(
      async ([a, b]) => (await import('/src/ai/transfer.ts')).transferPanelMap(a, b),
      pair,
    )
    await writeFile(out + '/' + pair.join('-to-') + '.png', Buffer.from(data.split(',')[1], 'base64'))
  }
  console.log(cases.detection, cases.results.length, 'directed pairs verified')
} finally {
  await browser?.close()
  await server.close()
}
