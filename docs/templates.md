# T-Wrap 1.5.0 车型模板与车机导出

## 模板来源

T-Wrap 使用 [Tesla 官方 custom-wraps 仓库](https://github.com/teslamotors/custom-wraps/tree/86c7d31454caf0f20af6f6af105f577643f13bce) 中各车型目录的 `template.png`。本次取用的提交为 `86c7d31454caf0f20af6f6af105f577643f13bce`。下表每行链接到对应的原模板。未打包示例车衣、车机截图或车辆宣传图。

| 车型 | 模板 | 原始宽高 |
| --- | --- | --- |
| Model 3 经典款 | [model3](https://github.com/teslamotors/custom-wraps/blob/86c7d31454caf0f20af6f6af105f577643f13bce/model3/template.png) | 1024 × 1024 |
| Model 3 2024+ 标准 / 高级版 | [model3-2024-base](https://github.com/teslamotors/custom-wraps/blob/86c7d31454caf0f20af6f6af105f577643f13bce/model3-2024-base/template.png) | 1024 × 1024 |
| Model 3 2024+ 高性能版 | [model3-2024-performance](https://github.com/teslamotors/custom-wraps/blob/86c7d31454caf0f20af6f6af105f577643f13bce/model3-2024-performance/template.png) | 1024 × 1024 |
| Model Y 经典款 | [modely](https://github.com/teslamotors/custom-wraps/blob/86c7d31454caf0f20af6f6af105f577643f13bce/modely/template.png) | 1024 × 1024 |
| Model Y 2025+ 标准版 | [modely-2025-base](https://github.com/teslamotors/custom-wraps/blob/86c7d31454caf0f20af6f6af105f577643f13bce/modely-2025-base/template.png) | 1024 × 1024 |
| Model Y 2025+ 高级版 | [modely-2025-premium](https://github.com/teslamotors/custom-wraps/blob/86c7d31454caf0f20af6f6af105f577643f13bce/modely-2025-premium/template.png) | 1024 × 1024 |
| Model Y 2025+ 高性能版 | [modely-2025-performance](https://github.com/teslamotors/custom-wraps/blob/86c7d31454caf0f20af6f6af105f577643f13bce/modely-2025-performance/template.png) | 1024 × 1024 |
| Model Y L | [modely-l](https://github.com/teslamotors/custom-wraps/blob/86c7d31454caf0f20af6f6af105f577643f13bce/modely-l/template.png) | 1024 × 1024 |
| Model S 2021+ | [models-2021](https://github.com/teslamotors/custom-wraps/blob/86c7d31454caf0f20af6f6af105f577643f13bce/models-2021/template.png) | 1024 × 1024 |
| Model S 2025+ Plaid | [models-2025-plaid](https://github.com/teslamotors/custom-wraps/blob/86c7d31454caf0f20af6f6af105f577643f13bce/models-2025-plaid/template.png) | 1024 × 1024 |
| Model X 2021+ | [modelx-2021](https://github.com/teslamotors/custom-wraps/blob/86c7d31454caf0f20af6f6af105f577643f13bce/modelx-2021/template.png) | 1024 × 1024 |
| Cybertruck | [cybertruck](https://github.com/teslamotors/custom-wraps/blob/86c7d31454caf0f20af6f6af105f577643f13bce/cybertruck/template.png) | 1024 × 768 |

本地 `public/templates/` 存放由模板白色区域提取出的透明蒙版。原图采用灰阶轮廓，处理方法为将原图红通道与透明度逐像素相乘后除以 255，结果作为白色蒙版的透明度。保留抗锯齿边缘，黑色辅助线与透明背景均不参与着色。Cybertruck 的车头朝左，其余车型车头朝上。编辑器将 Cybertruck 的纵向坐标归一化到 1024，导出时恢复 4∶3。

Tesla 提供这些模板用于制作个人车机皮肤。上述提交的仓库根目录没有单独的 LICENSE 文件。对外发布含这些模板或派生蒙版的软件前，请另行确认可用的分发许可。T-Wrap 是独立工具，与 Tesla 无隶属关系。

## 选择图层坐标

| 图案 | 建议操作 |
| --- | --- |
| 透明贴纸、跨门文字、连续纹理 | 开启「自动拼接」，在 3D 车漆上调整位置，切到 2D 检查分片。板件之间的透明空隙应保留 |
| 已按车机模板排版的整车 PNG | 关闭「自动拼接」，再点「铺满模板」。按平面坐标精确复刻旧工程时，也请关闭拼接 |
| 已按部件拆分的图片层 | 保留拆分后的模板坐标。需要整体重排时，回到隐藏的原始图层 |

12 套模板分别绑定对应的车漆网格和 UV。经典款 Model 3 和 Model Y 使用各自的旧款车身。2024+ Model 3 高性能版在同代基础上调整前后包围、轮圈与尾翼。Model Y 各版本、Model S 两个版本和 Model X 使用按模板分片的模型，Model X 2021+ 由早期车身改造。详见[模型来源与调整](../public/vehicle/README.md)。

3D 预览、点选和自动拼接共用同一组车漆面。拼接时先从网格反算各板件的取样位置，再把图案绘到模板上。网格未覆盖的像素使用同一分区的邻近坐标延展。导出按官方模板蒙版裁切。3D 映射依据公开展开图拟合，尚无车机原始网格可逐顶点核对。请在目标车机检查细线、文字和接缝。已开启拼接的旧工程会按新车身重新取样，升级前建议另存副本。

Cybertruck 的 4∶3 补偿由导出流程统一完成。只在关闭拼接、按平面像素绘制正圆时，才需要把未旋转的图形高度设为宽度的 4/3。开启拼接后，尺寸由连续车身坐标决定，请在 3D 中核对比例。

## 导出到车机

依据 [Tesla 的使用说明](https://github.com/teslamotors/custom-wraps/blob/86c7d31454caf0f20af6f6af105f577643f13bce/README.md)，按车辆年款与版本选择模板，再导出 PNG。车型即使同名，不同年份和版本的门板、保险杠位置也可能不同。

- 编辑器优先按原模板尺寸导出。若超过 1,000,000 字节，则从原始合成图逐级缩小，宽高均保持在 512 至 1024 像素内。不会将图像转成 JPEG 或减少色板。缩小可能使细字与纹理变糊，请保留可编辑工程。
- 文件名使用英文字母、数字、下划线、短横线与空格，连同 `.png` 最多 30 个字符。纯中文名将自动转换为以 `T-Wrap-` 开头的文件名。若自行改名，请继续遵循该规则。
- 手机端请在 Tesla App 4.59.0 或以上版本打开 **Creations → Wrap → Upload**。使用 U 盘时，请把 PNG 放在根目录的 `Wraps` 文件夹。可用 exFAT、FAT32、MS-DOS FAT、ext3、ext4。请避开 NTFS 和存有地图或固件更新的 U 盘。
- 两种来源各可导入最多 10 张。在车机 **Toybox → Paint Shop → Wraps** 中选用，最终效果以实车显示为准。
