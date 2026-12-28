import { createServer } from 'vite'
import { chromium } from 'playwright-core'
import { writeFile } from 'node:fs/promises'
import sharp from 'sharp'
import { examplesDir as dir, prepareOutput } from './release-paths.mjs'
await prepareOutput(dir)
const server = await createServer({ server: { host: '127.0.0.1', port: 5707 } })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage()
  await page.goto(server.resolvedUrls.local[0])
  const { project, png } = await page.evaluate(async () => {
    const { starter, render } = await import('/src/studio.ts')
    const { exportPng } = await import('/src/templates.ts')
    const project = starter()
    const { clipped } = await render(project)
    const { blob } = await exportPng(clipped, 'Lime-07', project.model)
    const png = await new Promise((resolve) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result.split(',')[1])
      reader.readAsDataURL(blob)
    })
    return { project, png }
  })
  const bytes = Buffer.from(png, 'base64')
  const info = await sharp(bytes).metadata()
  if (info.height !== info.width || bytes.length > 1000000) throw Error('Unexpected size')
  await writeFile(dir + '/Lime-07.twrap', JSON.stringify(project))
  await writeFile(dir + '/Lime-07.png', bytes)
  console.log(project.model, info.width, info.height, bytes.length)
} finally {
  await browser.close()
  await server.close()
}
