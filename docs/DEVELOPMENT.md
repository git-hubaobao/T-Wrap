# 从源码开发 T-Wrap 1.6.1

当前稳定版标签为 `v1.6.1`。本地 `main` 作为持续开发的起点，新功能分支使用 `codex/` 前缀。应用版本由 `package.json` 管理，工程格式版本仍为 1。

## 首次启动

在 Windows x64 和 Node.js 24 环境中，从项目根目录运行。首次安装需要可用的 npm 包及 Electron 运行时下载来源或本地缓存。浏览器测试使用已安装的 Chrome。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Setup-Templates.ps1
npm ci
npm run dev
```

首次初始化会下载并校验官方模板。源码版写入 public/templates，解压后的发行版写入 resources/app/dist/templates。公开 ZIP 不包含模板或下载缓存，请先压缩干净的包，再在独立解压目录运行初始化和测试。

关闭开发服务器后可运行 `npm run desktop` 构建并启动 Electron。普通启动会使用本机 T-Wrap 配置，自动化回归采用独立用户目录。

## 代码导航

| 路径 | 用途 |
| --- | --- |
| `src/main.tsx`、`Board.tsx`、`Inspector.tsx` | 编辑器状态、画布交互和图层属性 |
| `src/studio.ts`、`templates.ts`、`parts.ts` | 工程校验、图层合成、蒙版与导出 |
| `src/ai/`、`src/Settings.tsx` | 请求、提示词、透明处理、分区与配饰排版 |
| `desktop/` | 窗口、预加载、凭据存储及网络请求 |
| `src/vehicle/`、`public/vehicle/` | 预览映射、模型与署名 |
| `src/vehicle/atlas.ts`、`surfacePoint.ts`、`src/projection.ts` | 从车漆网格反算模板像素，按连续车身坐标取样，补齐未覆盖区域 |
| `src/vehicle/interaction.ts` | 最近车漆射线命中、拖动、双击放置与视角交互 |
| `public/templates/`、`public/paint/` | 车型蒙版和内置涂装，构建时直接复制 |

同一车型的模板 ID、正立方向和车门坐标应保持一致。更新图案资源时检查旧工程的索引。图标和柔彩生成脚本分别为 `scripts/icons.mjs` 和 `scripts/pastel.mjs`。早期纹理脚本 `scripts/patterns.py` 依赖 Python、NumPy、OpenCV 和 Pillow。资源脚本会写入已有文件，日常构建直接使用已收录资源。

## 常规回归

```powershell
npm test
npx --no-install electron tests/ai-electron.cjs
node tests/alpha.mjs
node tests/parts.mjs
node tests/itasha.mjs
node tests/seams.mjs
node tests/vehicle-models.mjs
node tests/vehicle-models.mjs --detail
node tests/transfer-ui.mjs
node tests/transfer-panels.mjs
```

以上分别覆盖接口、Electron 进程通信、透明像素、模板及图层拆分、痛车构图、连续取样与导出、12 款车型的多视角与 UV 验证、换车型界面和 132 个转换方向的板件对应图与提示词。模型服务使用本地模拟响应。更改生成流程后检查请求次数、附件清空、取消、失败后图层保留和 API 密钥保护。

细节模式在 output/playwright/vehicle-detail 输出 12 辆车各 13 个视角（含正上方、斜俯视和车顶遮挡检测）、车漆覆盖图及 report.json。尺寸断言只验证校正后的几何符合参数表。若桌面包已配置全部 12 个本机文件，请用 node tests/transfer-desktop.mjs --pack --local 核对每个 GLB 的实际加载响应。

工程沿用 version 1。缺失 stitch 字段时以原模板坐标合成。开启后先在连续坐标系绘制图层，以预乘透明度插值回模板，最后按图层正常混合并裁切。坐标映射以 GLB 和本地近似 UV 为依据，不代表车机的原始三维数据。检查材质分组、网格位置或 UV 变化时，同时复测双门、前盖和侧裙。拆分得到的层已在模板坐标系，不能再次自动拼接。

运行 `node scripts/transfer-review.mjs` 可以在本地生成 `output/playwright/transfer-panels/all-models.html`，离线对照不同车型的板件编号和完整提示词。此工具只读取模板，不调用图像服务。

可选的 `python tests/transfer-artwork-audit.py source.jpg target.png --json` 使用 Pillow、NumPy 和支持 SIFT 的 OpenCV 检查经典款 Model Y 转经典款 Model 3 的车门图案。重复文字可能引发误报，缺少特征时可能无法判断。它无法确认拼写、接缝或车机显示效果。

## 不影响已发布版本的桌面验证

以下命令在 PowerShell 子作用域临时设置独立路径。每次用新的目录。脚本出错即停止，最后恢复环境变量。

```powershell
& {
  $previous = $env:TWRAP_OUT
  $env:TWRAP_OUT = 'output/verify-' + [guid]::NewGuid().ToString('N')
  try {
    npm run pack
    if ($LASTEXITCODE) { throw '打包失败' }
    node scripts/examples.mjs
    if ($LASTEXITCODE) { throw '示例生成失败' }
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $env:TWRAP_OUT 'Setup-Templates.ps1')
    if ($LASTEXITCODE) { throw '验证包初始化失败' }
    node tests/studio.mjs --pack
    if ($LASTEXITCODE) { throw '编辑器验证失败' }
    node tests/surface-ui.mjs --pack
    if ($LASTEXITCODE) { throw '三维贴图编辑验证失败' }
    node tests/transfer-desktop.mjs --pack
    if ($LASTEXITCODE) { throw '全车型转换验证失败' }
    node tests/provider-ui.mjs --pack
    if ($LASTEXITCODE) { throw '生成面板验证失败' }
  } finally {
    $env:TWRAP_OUT = $previous
  }
}
```

## 版本管理

定版前检查版本号、锁文件、[更新记录](../CHANGELOG.md)、使用说明、模型署名与应用内帮助。未设置 `TWRAP_OUT` 时，`npm run pack` 默认创建 `release/T-Wrap-<版本>`，目标已存在则终止。随后运行 `node scripts/examples.mjs` 添加 Examples。打包和生成示例均不会自动生成 ZIP。创建压缩包时包含整个版本目录，并验证解压后的文件与原目录一致。

当前发行目录为 `release/T-Wrap-1.6.1/`，压缩包为 `release/T-Wrap-1.6.1-Windows-x64.zip`。包内的 `使用说明.md`、`CHANGELOG.md` 和 `docs/` 从源码同步。更正随包说明时也应重新打包并验证。独立测试产生的截图、临时用户目录和草稿位于 `output/`，清理前需区分自动化产物与个人作品。

源码由 Git 管理。独立设计、密钥、软件发行包、测试用户目录与缓存均不提交。可用 `git switch -c codex/restore-1.6.1 v1.6.1` 从当前稳定版创建独立分支。个人作品需要单独备份。切勿把服务商密钥写入示例或工程。
