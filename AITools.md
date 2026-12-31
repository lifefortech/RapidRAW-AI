# RapidRAW · AITools 婚纱初修

在 [RapidRAW](https://github.com/CyberTimon/RapidRAW) 1.7.5 源码 `7baf892` 上修改，2026-12-31。上游作者 Timon Käch 和贡献者，沿用 [AGPL-3.0](LICENSE)。本地分支 `aitools`，远端 `upstream`，保留上游版权和许可。此版本增加人像初修、参考调色、自动化导出，使用独立应用标识 `local.aitools.rapidraw`。原版的图库、设置、已下载模型不会自动迁入。照片旁的编辑文件仍然共用。

## 先试三张

1. 从 [ToolDock](../ToolDock/out/ToolDock.exe) 影像系列或 [本地程序](out/RapidRAW.exe) 进入。也可以从 NikonFlow 导入到 PhotoMind，选中照片后点「RapidRAW」，同名配对的原片点「修 RAW」。
2. 选一张顺光、一张逆光、一张室内照，先用副本。进入编辑器，在右侧调整栏点心形「婚纱初修」。推荐先用「自然通透」70% 或「韩式柔白」60%，再点「应用」。
3. 用原有对比功能查看白纱纹理、脸部亮度和黑色西服。白纱太亮先降高光，脸暗先调阴影，肤色偏黄略降色温。可用历史记录撤销，再换另一种方案。强度按应用时的比例设置，重复应用会重新计算并替换同名参数。
4. 满意后在图库多选照片，右键 → 效率 → 婚纱初修，检查菜单右上角的张数。逐张自适应分析，保留裁切、蒙版和其他未涉及的设置。编辑参数会更新照片旁的 `.rrdata`。已有精调的照片建议先创建虚拟副本，或备份编辑文件。
5. 导出到新目录，分享通常选 sRGB JPEG。原片留在原位，勿将导出目的地指向同名原片。

## 用摄影公司初修过的照片作参考

点「提取参考色调」，按顺序选同一画面的原片与初修版。尽量使用相同构图和相同色彩空间的两张 JPEG，RAW 与 JPEG 的差异也会包含相机显影效果。成功后重新打开心形菜单，选择「我的参考」并调整强度。重新提取会替换上次参考。

本地仅在 WebView 的 `portrait.reference.v1` 保存一组亮度、对比、黑位、冷暖、绿洋红和饱和度差异。参考提取流程不上传图片。会保留逐张曝光与高光控制。它只能近似全局色调，不能复原修图师的局部处理。

## 工作方式与边界

- 在工作色域缩小到最长边 512 像素，读取亮度分布的 10%、50%、99% 分位数。高光接近上限时限制增曝，阴影较重时提高阴影。参考色差在转回 sRGB 原色、归一化亮度之后估算。
- 「自然通透」和「韩式柔白」会从亮度较高、接近中性的像素估计偏色，降低过曝像素的权重。可参考的区域太少时减弱校正。已有显式白平衡基准时跳过自动偏色补偿，保留风格自带的色温与色调微调。象牙色婚纱和有色灯光也会影响判断，想保留现场暖意可以降低强度或调回少量色温。
- 这两种风格可用本机 YuNet 检测人脸位置。程序结合多张脸的平均亮度、最亮人脸和全图亮度调整曝光、亮度与阴影。没有模型或未检出人脸时只按全图测光。检测在本地完成，不识别身份，不保存人脸位置。
- 九种风格均生成可调的全局参数，不单独提亮某张脸，不分割婚纱或磨皮。黑白在满强度时切换原生黑白模式，降低强度会保留部分色彩。已剪切的高光无法凭空恢复。
- 单张和多选沿用原有自动调整、历史及导出流程。参数会替换曝光、亮度、对比、高光、阴影、白色、黑色、清晰度、相对色温、色调、饱和度和黑白开关。显式白平衡基准、裁切及蒙版保留。

## 用脚本批量导出

在项目根目录打开 PowerShell，输入和输出使用不同目录。下面的选项会忽略已有编辑参数，按指定风格和强度从源图重新计算。省略 `--adjustments` 可按原有编辑记录导出。命令行读取旧版编辑文件时可能升级格式，请先在副本上操作。

```powershell
.\out\RapidRAW.exe export "D:\Photos\Test" --output "D:\Photos\FirstPass" --format jpeg --quality 95 --on-conflict skip --adjustments ".\portrait.json"
```

[示例参数](portrait.json) 的 `look` 依次可填 `natural`、`pearl`、`french`、`airy`、`cream`、`film`、`forest`、`sunset`、`mono`。强度 `strength` 取 1 到 100 的整数。自动处理需要照片输出格式。

## 维护

- UI 在 `src/components/panel/right/PortraitMenu.tsx`。单图与批量入口见 `src/hooks/useEditorActions.ts` 和 `src/hooks/useAppContextMenus.ts`。后端见 `src-tauri/src/adjustments/portrait.rs`、`auto_adjust.rs`。批量及命令行共用参数合并逻辑。
- Windows 使用 Node、Rust MSVC 1.100 以上、Visual Studio C++ 工具和 WebView2。运行 `.\build-aitools.ps1` 输出 `out`。本机优先使用项目 `target` 下隔离的 Rust 和已校验运行库。前端依赖变动后先运行 `npm.cmd ci`。macOS 需另按上游流程构建并实机验证。
- Windows 构建脚本在本地存在 `../NikonApp/ai/models/face_detection_yunet_2023mar.onnx` 时将它复制到 `out/resources`。运行时从 ONNX Runtime 同目录读取，首次使用时加载。构建不会删除输出目录中已有的模型。更换模型后重启应用即可。日志中的 `Portrait metering` 可用于核对参与测光的人脸数。
- 合并上游改动前先保存本地提交和用户数据。运行类型检查、翻译检查、Rust 格式和构建，再用同一目录的副本对比单图、批量和导出。ToolDock 的路径清单在 `../ToolDock/catalog.json`，相册传递文件路径的实现位于 `../PhotoMind/main.go`。
