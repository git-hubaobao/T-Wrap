const { app, BrowserWindow, ipcMain, safeStorage, Menu } = require('electron')
const path = require('node:path')
const fs = require('node:fs/promises')
const { registerAi } = require('./ai.cjs')
app.setName('T-Wrap')
app.setAppUserModelId('studio.twrap.desktop')
app.whenReady().then(async () => {
  // Discover optional, user-owned models once per session. Only pass IDs to the sandbox.
  const localVehicles = app.isPackaged
    ? await fs.readdir(path.join(process.resourcesPath, 'vehicles'), { withFileTypes: true })
        .then(entries => entries.filter(e => e.isFile() && /^[a-z0-9-]+\.glb$/.test(e.name))
          .map(e => e.name.slice(0, -4)))
        .catch(error => {
          if (error.code !== 'ENOENT') console.warn('无法读取本地车型目录', error.code)
          return []
        })
    : []
  Menu.setApplicationMenu(null)
  const win = new BrowserWindow({
    width: 1540,
    height: 954,
    minWidth: 1060,
    minHeight: 700,
    backgroundColor: '#161819',
    show: false,
    icon: path.join(__dirname, 'T-Wrap.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      additionalArguments: ['--twrap-vehicles=' + localVehicles.join(',')],
    },
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.webContents.session.setPermissionRequestHandler((_wc, _perm, cb) => cb(false))
  win.webContents.session.on('will-download', (_event, item) => {
    item.setSaveDialogOptions({
      title: '另存为',
      defaultPath: path.join(app.getPath('downloads'), path.basename(item.getFilename())),
    })
  })
  registerAi(ipcMain, win)
  const keyFile = path.join(app.getPath('userData'), 'provider.dat')
  ipcMain.handle('t-wrap:vault', async (e, mode, value) => {
    if (e.sender !== win.webContents || e.senderFrame !== win.webContents.mainFrame) throw Error('Forbidden')
    if (mode === 'remove') {
      await fs.rm(keyFile, { force: true })
      return
    }
    if (!(await safeStorage.isAsyncEncryptionAvailable())) throw Error('Unavailable')
    if (mode === 'read') {
      try {
        return JSON.parse((await safeStorage.decryptStringAsync(await fs.readFile(keyFile))).result)
      } catch (err) {
        if (err.code === 'ENOENT') return null
        throw Error('Cannot read stored credential')
      }
    }
    if (mode === 'save' && typeof value?.apiKey === 'string' && typeof value.baseUrl === 'string') {
      const encrypted = await safeStorage.encryptStringAsync(
        JSON.stringify({ apiKey: value.apiKey, baseUrl: value.baseUrl }),
      )
      await fs.writeFile(keyFile + '.new', encrypted)
      await fs.rename(keyFile + '.new', keyFile)
    }
  })
  win.once('ready-to-show', () => win.show())
  win.loadFile(path.join(__dirname, '../dist/index.html'))
})
app.on('window-all-closed', () => app.quit())
