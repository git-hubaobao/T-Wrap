import fs from 'node:fs/promises'
import path from 'node:path'
import electron from 'electron'
import rcedit from 'rcedit'
import { prepareOutput, releaseDir as out, releaseExe as file, version } from './release-paths.mjs'
if (process.platform !== 'win32') throw Error('Windows build only')
await prepareOutput(out)
// The setup script writes to resources/app/dist/templates on first use.
const app = path.join(out, 'resources/app')
for (const target of [app, app + '.asar']) {
  if (await fs.stat(target).catch((error) => {
    if (error.code !== 'ENOENT') throw error
  })) throw Error('请选择全新的打包目录，避免混入旧资源或模板')
}
for (const p of ['desktop', 'dist', 'package.json', 'docs', 'README.md', 'CHANGELOG.md']) {
  await fs.cp(p, path.join(app, p), {
    recursive: true,
    filter: (src) => path.resolve(src) !== path.resolve('dist/templates') && !src.endsWith('.part'),
  })
}
await fs.cp(path.dirname(electron), out, {
  recursive: true,
  filter: (p) => path.basename(p) !== 'default_app.asar',
})
await fs.rename(path.join(out, 'electron.exe'), file)
await rcedit(file, {
  icon: path.resolve('desktop/T-Wrap.ico'),
  'version-string': {
    ProductName: 'T-Wrap',
    FileDescription: 'T-Wrap',
    OriginalFilename: 'T-Wrap.exe',
    InternalName: 'T-Wrap',
    CompanyName: 'T-Wrap',
    LegalCopyright: 'T-Wrap',
  },
  'product-version': version,
  'file-version': version,
})
await fs.copyFile('Setup-Templates.ps1', path.join(out, 'Setup-Templates.ps1'))
await fs.copyFile('LICENSE', path.join(out, 'T-Wrap-LICENSE.txt'))
await fs.cp('docs', path.join(out, 'docs'), { recursive: true })
for (const f of await fs.readdir('public/vehicle')) {
  if (!f.endsWith('.md') && f !== 'manifest.json') continue
  await fs.cp('public/vehicle/' + f, path.join(out, 'docs/vehicle', f))
}
for (const pkg of ['react', 'react-dom', 'scheduler', 'three', 'lucide-react', 'electron']) {
  await fs.cp('node_modules/' + pkg + '/LICENSE', path.join(out, 'docs/licenses', pkg + '.txt'))
}
await fs.copyFile('README.md', path.join(out, '使用说明.md'))
await fs.copyFile('CHANGELOG.md', path.join(out, 'CHANGELOG.md'))
console.log(file)
