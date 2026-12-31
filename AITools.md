# RapidRAW · AITools 智能初修

在 [RapidRAW](https://github.com/CyberTimon/RapidRAW) 1.7.5 源码 `7baf892` 上修改，2026-12-31。上游作者 Timon Käch 和贡献者，沿用 [AGPL-3.0](LICENSE)。本地分支 `aitools`，远端 `upstream`，保留上游版权和许可。此版本增加日常与人像初修、AI 分区、参考调色和自动化导出，使用独立应用标识 `local.aitools.rapidraw`。原版的图库、设置、已下载模型不会自动迁入。照片旁的编辑文件仍然共用。

## 先试三张

1. 从 [ToolDock](../ToolDock/out/ToolDock.exe) 影像系列或 [本地程序](out/RapidRAW.exe) 进入。也可以从 NikonFlow 导入到 PhotoMind，选中照片后点「RapidRAW」，同名配对的原片点「修 RAW」。
2. 选一张顺光、一张逆光、一张室内照，先用副本。进入编辑器，在右侧调整栏点魔法棒「智能初修」。日常随拍从「日常悦色」70% 开始，暖光人像可试「自然通透」70% 或「韩式柔白」60%。选择 AI 分区后点「应用」。
3. 右键点击编辑器工具栏的对比图标，选「左右分割」或「上下分割」，拖动分界线。默认快捷键 `B` 开关所选对比模式。退出裁切后查看白纱纹理、脸部亮度和黑色西服。白纱太亮先降高光，脸暗先调阴影，肤色偏黄略降色温。可用历史记录撤销，再换另一种方案。强度按应用时的比例设置，重复应用会重新计算并替换同名参数。
4. 满意后在图库多选照片，右键 → 效率 → 智能初修，检查菜单右上角的张数。逐张自适应分析，保留裁切、手动蒙版和其他未涉及的设置。智能初修按图计算，直接点击单张魔法棒不会自动同步到其他照片。编辑参数会更新照片旁的 `.rrdata`。已有精调的照片建议先创建虚拟副本，或备份编辑文件。
5. 导出到新目录，分享通常选 sRGB JPEG。原片留在原位，勿将导出目的地指向同名原片。

## AI 分区怎么选

风格管全图，分区管局部。分区默认关闭，打开后强度同时控制全图调整和局部蒙版的不透明度。

- 人像适合日常合照和婚纱照。轻柔处理皮肤，增强眼眉和头发细节，有明确前景时略压暗背景。多人同类区域共用蒙版。
- 主体适合宠物、花卉和静物。提高前景暗部和清晰度，以反选蒙版降低背景亮度与饱和度。
- 天空适合旅行风景。压高光、轻微去雾。没有匹配区域时只做全局调整。分区识别可能出错，可在蒙版面板检查边界。
- 在蒙版面板逐层开关和微调。重新应用会替换上次未手调的自动分区，关闭分区再点应用可清除这部分。编辑器内手调过的分区保留，同一区域不会再叠一层。复制出的蒙版作为普通蒙版保留。原有普通蒙版保留。超过 32 个可见蒙版时先整理图层。
- 分区复用 RapidRAW 的 BiRefNet、EfficientSAM3 与 MediaPipe。首次使用可能联网下载所需模型，后续本机推理。Windows 模型在 `%APPDATA%\local.aitools.rapidraw\models`，已校验模型无需重复下载。批量前先逐张确认效果。

## 用摄影公司初修过的照片作参考

点「提取参考色调」，按顺序选同一画面的原片与初修版。尽量使用相同构图和相同色彩空间的两张 JPEG，RAW 与 JPEG 的差异也会包含相机显影效果。成功后重新打开魔法棒菜单，选择「我的参考」并调整强度。重新提取会替换上次参考。

本地仅在 WebView 的 `portrait.reference.v1` 保存一组亮度、对比、黑位、冷暖、绿洋红和饱和度差异。参考提取流程不上传图片。会保留逐张曝光与高光控制。它只能近似全局色调，不能复原修图师的局部处理。

## 工作方式与边界

- 在工作色域缩小到最长边 512 像素，读取亮度分布的 10%、50%、99% 分位数。高光接近上限时限制增曝，阴影较重时提高阴影。参考色差在转回 sRGB 原色、归一化亮度之后估算。
- 「自然通透」和「韩式柔白」会从亮度较高、接近中性的像素估计偏色，降低过曝像素的权重。可参考的区域太少时减弱校正。已有显式白平衡基准时跳过自动偏色补偿，保留风格自带的色温与色调微调。象牙色婚纱和有色灯光也会影响判断，想保留现场暖意可以降低强度或调回少量色温。
- 这两种风格和「日常悦色」可用本机 YuNet 检测人脸位置。程序结合多张脸的平均亮度、最亮人脸和全图亮度调整曝光、亮度与阴影。没有模型或未检出人脸时只按全图测光。检测在本地完成，不识别身份，不保存人脸位置。
- 十种风格均生成可调的全局参数。分区为附加蒙版，不自动改变五官或单独分割婚纱。黑白在满强度时切换原生黑白模式，降低强度会保留部分色彩。已剪切的高光无法凭空恢复。
- 单张和多选沿用原有自动调整、历史及导出流程。参数会替换曝光、亮度、对比、高光、阴影、白色、黑色、清晰度、相对色温、色调、饱和度和黑白开关。显式白平衡基准、裁切及普通蒙版保留。

## 用脚本批量导出

在项目根目录打开 PowerShell，输入和输出使用不同目录。下面的选项会忽略已有编辑参数，按指定风格和强度从源图重新计算。省略 `--adjustments` 可按原有编辑记录导出。命令行读取旧版编辑文件时可能升级格式，请先在副本上操作。

```powershell
.\out\RapidRAW.exe export "D:\Photos\Test" --output "D:\Photos\FirstPass" --format jpeg --quality 95 --on-conflict skip --adjustments ".\portrait.json"
```

[示例参数](portrait.json) 的 `look` 依次可填 `daily`、`natural`、`pearl`、`french`、`airy`、`cream`、`film`、`forest`、`sunset`、`mono`。强度 `strength` 取 1 到 100 的整数。在 `portrait` 中可选填 `zones`，取 `off`、`people`、`subject` 或 `sky`。例如 `{"autoAdjust":{"portrait":{"look":"daily","strength":70,"zones":"subject"}}}`。旧配置不填时默认关闭分区。自动处理需要照片输出格式。

## 发布与更新

见 [从 GitHub Actions 到软件内更新的完整配置手册](RELEASING.zh-CN.md)。从 1.7.6 起，在设置的常规页面检查本仓库的正式版。初次安装用 Windows NSIS 安装包或把 Mac 应用拷入应用程序目录。便携版通过发布页更新。

## 在 Mac 上使用

在自己的 GitHub 仓库打开 [桌面构建](https://github.com/lifefortech/RapidRAW-AI/actions/workflows/aitools-macos.yml)，选择成功的运行，在 Artifacts 下载对应架构的压缩包。Apple 芯片选 darwin-aarch64，Intel 选 darwin-x86_64。解压后打开 DMG，将 RapidRAW 拖入「应用程序」。安装包采用临时签名，未经过 Apple 公证。如果系统拦截，建议从已检查的源码在自己的 Mac 上构建。

本地构建需要 Apple 芯片 macOS 14 以上或 Intel macOS 13 以上、Xcode 命令行工具、Node.js 22 和 rustup。在原生终端执行以下命令。

```bash
git clone --branch aitools https://github.com/lifefortech/RapidRAW-AI.git
cd RapidRAW-AI
bash src-tauri/scripts/build-aitools-macos.sh
open src-tauri/target/*-apple-darwin/release/bundle/
```

构建脚本读取项目的 Rust 版本，下载并核对 OpenCV YuNet 模型，安装前端依赖并打包。首次构建需要访问 GitHub、npm、Rust 和 Hugging Face。在 Actions 选择 RapidRAW AI · Desktop 并手动启动时，两种 Mac 架构分别构建，并用仓库的示例图执行初修导出检查。如果运行环境无 Metal 设备，构建摘要会标明跳过导出。手动构建的临时安装包保留 14 天。推送到 aitools 分支只检查，推送版本标签才会尝试创建 Release 草稿。

## 维护

- UI 在 `src/components/panel/right/PortraitMenu.tsx`。单图与批量入口见 `src/hooks/useEditorActions.ts` 和 `src/hooks/useAppContextMenus.ts`。后端见 `src-tauri/src/adjustments/portrait.rs`、`auto_adjust.rs`。批量及命令行共用参数合并逻辑。
- Windows 使用 Node、Rust MSVC 1.100 以上、Visual Studio C++ 工具和 WebView2。运行 `.\build-aitools.ps1` 输出 `out`。本机优先使用项目 `target` 下隔离的 Rust 和已校验运行库。前端依赖变动后先运行 `npm.cmd ci`。macOS 需另按上游流程构建并实机验证。
- Windows 构建脚本在本地存在 `../NikonApp/ai/models/face_detection_yunet_2023mar.onnx` 时将它复制到 `out/resources`。运行时从 ONNX Runtime 同目录读取，首次使用时加载。构建不会删除输出目录中已有的模型。更换模型后重启应用即可。日志中的 `Portrait metering` 可用于核对参与测光的人脸数。
- 合并上游改动前先保存本地提交和用户数据。运行类型检查、翻译检查、Rust 格式和构建，再用同一目录的副本对比单图、批量和导出。ToolDock 的路径清单在 `../ToolDock/catalog.json`，相册传递文件路径的实现位于 `../PhotoMind/main.go`。
