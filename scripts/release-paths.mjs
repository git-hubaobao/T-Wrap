import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
export const { version } = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'))
const defaultDir = path.join(root, 'release', 'T-Wrap-' + version)
export const releaseDir = path.resolve(root, process.env.TWRAP_OUT || defaultDir)
export const releaseExe = path.join(releaseDir, 'T-Wrap.exe')
export const examplesDir = path.join(releaseDir, 'Examples')

// Reserve new versioned destinations atomically. A separate TWRAP_OUT is
// reusable for local builds, including a pack followed by example generation.
export async function prepareOutput(dir) {
  if (path.relative(defaultDir, releaseDir)) {
    await mkdir(dir, { recursive: true })
    return
  }
  await mkdir(path.dirname(dir), { recursive: true })
  try {
    await mkdir(dir)
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
    throw new Error('已保留现有目录 ' + dir + '。请更新版本号，或设置 TWRAP_OUT 指向独立构建目录。')
  }
}
