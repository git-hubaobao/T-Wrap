import fs from 'node:fs/promises'
import path from 'node:path'
import electron from 'electron'
import rcedit from 'rcedit'
import asar from '@electron/asar'
import { prepareOutput, releaseDir as out, releaseExe as file, version } from './release-paths.mjs'
if (process.platform !== 'win32') throw Error('Windows build only')
await prepareOutput(out)
const staging = await fs.mkdtemp('output-build-')
for (const p of ['desktop', 'dist', 'package.json', 'docs', 'README.md', 'CHANGELOG.md'])
  await fs.cp(p, path.join(staging, p), { recursive: true })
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
await asar.createPackage(staging, path.resolve(out, 'resources/app.asar'))
await fs.cp('docs', path.join(out, 'docs'), { recursive: true })
for (const f of ['README.md', 'CREDITS.md', 'CREDITS-TRUCK.md', 'manifest.json']) {
  await fs.cp('public/vehicle/' + f, path.join(out, 'docs/vehicle', f))
}
for (const pkg of ['react', 'react-dom', 'scheduler', 'three', 'lucide-react', 'electron']) {
  await fs.cp('node_modules/' + pkg + '/LICENSE', path.join(out, 'docs/licenses', pkg + '.txt'))
}
await fs.copyFile('README.md', path.join(out, '使用说明.md'))
await fs.copyFile('CHANGELOG.md', path.join(out, 'CHANGELOG.md'))
await fs.rm(staging, { recursive: true })
console.log(file)
