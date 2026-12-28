import sharp from 'sharp'
import fs from 'node:fs/promises'
const sizes = [16, 24, 32, 48, 64, 128, 256]
const icons = await Promise.all(
  sizes.map((size) => sharp('public/logo.svg', { density: 600 }).resize(size, size).png().toBuffer()),
)
const header = Buffer.alloc(6 + sizes.length * 16)
header.writeUInt16LE(1, 2)
header.writeUInt16LE(sizes.length, 4)
let start = header.length
icons.forEach((b, i) => {
  const o = 6 + i * 16
  header[o] = header[o + 1] = sizes[i] % 256
  header.writeUInt16LE(1, o + 4)
  header.writeUInt16LE(32, o + 6)
  header.writeUInt32LE(b.length, o + 8)
  header.writeUInt32LE(start, o + 12)
  start += b.length
})
await fs.mkdir('desktop', { recursive: true })
await fs.writeFile('desktop/T-Wrap.ico', Buffer.concat([header, ...icons]))
await sharp('public/logo.svg', { density: 720 }).resize(512).png().toFile('public/logo.png')
