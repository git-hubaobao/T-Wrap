import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { readFile, writeFile, stat, mkdir } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const dst = 'output/playwright/transfer-panels/'
await mkdir(dst, { recursive: true })
const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } })
let browser
try {
  await server.listen()
  const base = server.resolvedUrls.local[0]
  browser = await chromium.launch({ channel: 'chrome' })
  const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 1320, height: 940 } })
  await page.route('**/*', (route) => {
    const url = route.request().url()
    if (url === base)
      return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Maps</title>' })
    if (url.startsWith(base)) return route.continue()
    return route.abort()
  })
  await page.goto(base)
  const cars = await page.evaluate(async () => (await import('/src/templates.ts')).templates)
  const pairs = {}
  for (const { id: source } of cars)
    for (const { id: target } of cars)
      if (source !== target) {
        const key = source + '-to-' + target
        pairs[key] = await page.evaluate(
          async ([a, b]) => {
            const { transferPanelMap } = await import('/src/ai/transfer.ts')
            const { transferPrompt } = await import('/src/ai/transferPrompt.ts')
            return { map: await transferPanelMap(a, b), text: transferPrompt(a, b, '') }
          },
          [source, target],
        )
      }
  const file = dst + 'all-models.html'
  await writeFile(
    file,
    (await readFile('scripts/transfer-review.html', 'utf8')).replace('DATA_HERE', () =>
      JSON.stringify({ cars, pairs }).replaceAll('<', '\\u003c'),
    ),
  )
  const offline = await browser.newPage({ viewport: { width: 1320, height: 940 }, offline: true })
  offline.on('pageerror', (e) => console.log(e))
  await offline.goto(pathToFileURL(file).href)
  await offline.screenshot({ path: dst + 'all-models.png', fullPage: true })
  await offline.click('#swap')
  assert.equal(await offline.inputValue('#from'), 'model3')
  assert.equal(await offline.inputValue('#to'), 'modely')
  const n = await offline.evaluate(async () => {
    let count = 0
    for (const { id: source } of cars)
      for (const { id: target } of cars)
        if (source !== target) {
          a.value = source
          b.value = target
          update()
          await $('guide').decode()
          if (
            $('guide').width === 0 ||
            $('guide').naturalWidth !== 1024 ||
            !$('words').textContent.includes('(' + source + ')') ||
            !$('words').textContent.includes('(' + target + ')') ||
            $('png').download !== source + '-to-' + target + '.png'
          )
            throw Error(source + ' ' + target)
          count++
        }
    return count
  })
  assert.equal(n, 132)
  console.log(n, 'offline entries checked', (await stat(file)).size)
} finally {
  await browser?.close()
  await server.close()
}
