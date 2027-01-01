# RapidRAW AI 发布与更新手册

这份手册对应 `lifefortech/RapidRAW-AI` 的 `aitools` 分支。以 1.7.6 为例。文中的发布步骤描述如何操作，是否实际上线请以 [Releases](https://github.com/lifefortech/RapidRAW-AI/releases) 和 [Actions](https://github.com/lifefortech/RapidRAW-AI/actions) 为准。

## 1. 从提交到用户收到更新

```mermaid
flowchart LR
  A[提交 aitools] --> B[前端检查和构建]
  C[手动 Run workflow] --> B
  D[推送版本标签] --> B
  B -->|手动或标签| E[Windows 和两种 Mac 打包]
  E --> F[Artifacts 保留 14 天]
  F -->|标签| G[签名并生成 latest.json]
  G --> H[Release 草稿]
  H -->|人审后发布| I[Latest 正式版]
  I --> J[应用检查、下载并验签]
  J -->|用户确认| K[安装并重启]
```

| 你做的事 | GitHub 做的事 | 如何判断成功 |
| --- | --- | --- |
| 普通推送 `aitools` | Ubuntu 运行类型检查、ESLint、翻译运行检查、Vite 构建和发布配置检查 | check 通过。package 和 draft 显示跳过是正常的 |
| 在 Actions 选 **RapidRAW AI · Desktop → Run workflow → aitools**，或在推送到 `aitools` 的最后一条提交消息中加 `[package]` | 通过检查后分别构建三种安装包 | 运行页底部有三个 Artifacts。不会创建版本或使用签名私钥 |
| 推送 `v1.7.6` 标签 | 三个平台都成功后签名、生成清单和 SHA256SUMS.txt、上传 Release 草稿 | 维护者在 Releases 看到 Draft |
| 在草稿检查附件并点击 **Publish release** | 稳定版对外可见，设为 Latest 后客户端才通过固定地址找到它 | 在退出登录的浏览器能打开清单和安装包链接 |

工作流文件保留原来的文件名 [aitools-macos.yml](.github/workflows/aitools-macos.yml)，界面名字已改成 Desktop。原项目的 [ci.yml](.github/workflows/ci.yml) 改为手动执行，旧 [release.yml](.github/workflows/release.yml) 仅供显式调用。正常发版不再启动 Android、Linux 等任务。

## 2. 第一次配置

在 Windows PowerShell 7 中进入自己的 RapidRAW 仓库。维护机需要 Git for Windows、Node.js 22、Rust MSVC、Visual Studio C++ 构建工具和 GitHub CLI。先确认远端和分支，既有仓库不用重新初始化。

```powershell
Set-Location D:\AITools\RapidRAW
git remote -v
git status -sb
npm.cmd ci
pwsh -File .\release-aitools.ps1 Check
```

`origin` 应是你自己的 RapidRAW-AI，`upstream` 是 CyberTimon/RapidRAW。只向自己的 origin 推送。Check 不联网写密钥。它会比对本机公钥和应用内公钥，确认当前 Windows 账号可以解开密码并检查配置。独立的实际签名验证仍需下面的 Windows 打包步骤。

### 更新密钥的作用

Tauri 在构建软件时把公钥放入程序。发布新版本时用对应的私钥给升级文件签名，客户端用公钥验签，并通过 `requireSignedVersion` 检查签名中记录的版本。Windows Authenticode、Apple Developer ID 和 Apple 公证是另外的系统信任机制，这里没有配置。macOS 使用临时签名。不要要求用户关闭系统安全校验。

本机已创建一组，以下三个文件都在用户目录下。不要给这条更新渠道重新生成密钥。

| 路径 | 用途 |
| --- | --- |
| `$HOME\.tauri\rapidraw-ai.key` | 加密私钥，不能提交到 Git |
| `$HOME\.tauri\rapidraw-ai.key.pub` | 公钥，内容写入 [tauri.conf.json](src-tauri/tauri.conf.json) 的 plugins.updater.pubkey |
| `$HOME\.tauri\rapidraw-ai.key.dpapi` | 随机密码的 Windows DPAPI 加密副本，依赖原 Windows 用户和机器 |

**换机前先备份。** 把私钥和公钥保存在加密备份中，另将密码安全保存到密码管理器。仅复制 DPAPI 文件不能保证在新电脑上解密。不要在聊天、日志、截图或 Git 里保存密码。丢失原私钥或密码时，旧客户端无法信任一把新密钥，需要通过手工安装迁移。

要理解第一次如何生成密钥，可在全新项目使用 Tauri 的 `npm.cmd run tauri -- signer generate -w "$HOME\.tauri\other-app.key"`。本项目用系统随机数生成密码，调用本地 Tauri CLI 的 signer generate，再以 PowerShell 的 ConvertFrom-SecureString 保存密码。新项目必须换文件名、标识符、公钥和仓库地址。

### 两种签名方式，选一种

**方案 A，GitHub 签名。** 适合希望仅推标签就拿到草稿的维护者。先确认 GitHub 账号有管理本仓库 Actions Secrets 的权限，并核对仓库可写成员、工作流和标签保护。仓库级 Secrets 对具备相应权限的工作流可用。不要给不受信任的分支或拉取请求授予密钥。命令会向本仓库写入两个仓库级 Secret，只有确定采用此方案时才执行。

```powershell
gh auth login
gh auth status
pwsh -File .\release-aitools.ps1 ConfigureGitHub
```

[本仓库的 Actions Secrets](https://github.com/lifefortech/RapidRAW-AI/settings/secrets/actions) 应出现 `TAURI_SIGNING_PRIVATE_KEY` 和 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`。脚本通过标准输入传给 gh，不把明文写入命令行。若已有同名项，脚本会停止，防止覆盖。Git 能推送不代表 gh 已登录。仅签名步骤接收这两个值。创建草稿使用 GitHub 按任务提供的 GITHUB_TOKEN，权限为 contents: write。

**方案 B，私钥只在本机。** 不配置 Secrets。先推送分支，手动打包，再下载同一次运行的三个 Artifacts。将其中的五个文件直接解压到一个新的 `deliver` 目录。该目录受 .gitignore 保护。此模式不要推送 v 标签来触发云端签名。确认运行的 commit 与将要发布的 commit 完全相同。

```powershell
pwsh -File .\release-aitools.ps1 Sign -Directory deliver
Get-Content .\deliver\latest.json
Get-Content .\deliver\SHA256SUMS.txt
```

然后在 [新建 Release](https://github.com/lifefortech/RapidRAW-AI/releases/new) 选择准确的提交和新标签，上传 deliver 里的十个文件，先保存草稿。也可用下文的 gh 命令。签名不检查应用内容是否符合预期，签名前应先试运行并确认文件来源。

```powershell
$commit = git rev-parse HEAD
$files = (Get-ChildItem .\deliver -File).FullName
gh release create v1.7.6 @files --repo lifefortech/RapidRAW-AI --target $commit --draft --generate-notes --title 'RapidRAW AI v1.7.6'
```

## 3. 发布一次更新

### 在本机验证 Windows 安装包

```powershell
pwsh -File .\release-aitools.ps1 Windows
Get-ChildItem .\src-tauri\target\release\bundle\nsis
```

Windows 命令使用 [tauri.release.conf.json](src-tauri/tauri.release.conf.json) 开启 createUpdaterArtifacts。可得到安装器和 .sig。普通开发版依然可以运行 `build-aitools.ps1`，不需要私钥。签名构建只在你信任的源码和依赖上进行。

### 创建版本标签，适用于方案 A

1. 在 [tauri.conf.json](src-tauri/tauri.conf.json) 修改 version。使用三个数字段，保持标识符 local.aitools.rapidraw 和公钥不变。首次 1.7.6，后续可以用 1.7.7。先提交源码、配置和说明，核对暂存区。标签只指向已验证的提交。
2. 推送分支并确认检查成功。首次使用建议在 Actions 手动打包一次，先试用安装包。
3. 确认两项 Secrets 已配置，再执行标签步骤。请勿重复使用已有标签。

```powershell
git status -sb
git push origin aitools
$version = (Get-Content src-tauri/tauri.conf.json -Raw | ConvertFrom-Json).version
$tag = "v$version"
git tag -a $tag -m "RapidRAW AI $version"
git push origin $tag
```

工作流检查标签和版本，Windows 生成 NSIS，Mac 生成 DMG、打包 .app.tar.gz，并检查架构、临时签名、磁盘映像、YuNet 和样片导出。若运行器没有 Metal，摘要明确标记跳过。三个构建完成后，[release.mjs](src-tauri/scripts/release.mjs) 用 Tauri CLI 分别签名，记录版本和公钥标识，汇总一个 latest.json。不同架构各自的更新文件名不同，避免覆盖。

### 草稿验收

| 文件 | 数量 | 给谁用 |
| --- | --- | --- |
| Windows x64 的 -setup.exe 和两份 Mac DMG | 3 | 首次安装。Windows 的 EXE 同时用于更新 |
| 两份 Mac .app.tar.gz | 2 | Mac 自动更新 |
| 三份 .sig | 3 | 每个更新文件的签名，内容也写进清单 |
| latest.json 和 SHA256SUMS.txt | 2 | 客户端发现版本、维护者核对文件 |

核对更新说明，确认不是预发布版，确认版本高于当前正式版，再点发布并设为 Latest。不要单独替换安装包或手工修改清单中的版本。Release 草稿无法供普通客户端检查。正式发布后可做公开地址检查。

```powershell
$url = 'https://github.com/lifefortech/RapidRAW-AI/releases/latest/download/latest.json'
$m = Invoke-RestMethod $url
$m.version
$m.platforms.PSObject.Properties.Name
$m.platforms.'windows-x86_64'.url
```

平台必须包含 windows-x86_64、darwin-aarch64 和 darwin-x86_64。用户直接下载 [正式版](https://github.com/lifefortech/RapidRAW-AI/releases/latest)，日常开发用 [Actions](https://github.com/lifefortech/RapidRAW-AI/actions/workflows/aitools-macos.yml) 的临时包。

## 4. 客户端的工作方式

- 首次手动安装带更新器的 1.7.6。原版及旧的 1.7.5 不会自动迁移。Mac 将应用拷到“应用程序”后启动。Windows 用 NSIS 安装，避免覆盖源码目录下的 out。
- 在 **设置 → 常规 → 检查更新** 中，默认启动检查、默认关闭自动下载。可关闭自动检查后手动检查。自动下载需安装版，下载后依然要确认安装。更新文件在本次进程中保留，退出后可能需要重新下载。
- [更新状态](src/store/useUpdateStore.ts) 使用 Tauri 官方插件检查固定的 GitHub 正式版清单。发现新版显示提醒，下载后由插件验证签名和版本。回到图库、完成导入导出和 AI 任务、处理待应用设置后点“安装并重启”。不要在安装中启动新任务。
- Windows 便携程序、开发环境、挂载的 DMG 等不直接替换文件。通过发布页手动升级。ToolDock 的 SystemScope 按当前启动入口的 EXE 文件版本查询，不会在后台安装，也不会自动把入口改到新安装目录。
- 端到端验收需两个含更新器的版本。建议先在独立测试仓库用独立测试密钥和独立 identifier 验证 1.7.6 升到 1.7.7，避免用正式用户测试。确认设置、图库和 .rrdata 保留，导出进行中不能安装，重启后显示新版本。未实际完成这些步骤前，不应将签名成功视为完整升级成功。

## 5. 常见问题

| 现象 | 排查方式 |
| --- | --- |
| 推送代码没有安装包 | 普通分支推送只检查。可以手动 Run workflow，选 aitools，或用 git commit -m "调整导出 [package]" 提交实际修改后再推送。只有最后一条提交消息会触发 |
| 看到旧的 macOS 工作流 | 确认新工作流已推到默认分支。网页显示远端状态，文件名沿用旧名 |
| 检查更新不可用 | 首次发布前、只有草稿、缺少 latest.json 或 GitHub 网络异常都可能出现。检查清单地址 |
| Sign 失败 | 核对五个原始文件、同一版本、公钥、密码和标签。失败后用干净目录重新汇集五个文件 |
| 生成草稿失败 | 检查仓库 Actions 权限、同名标签和已有草稿。不要强推标签或覆盖发布版本 |
| 发现问题版本 | 暂停分发，修复后发布更高版本。客户端不会自动降级。需要回退时备份用户数据并手工安装已知可用版本 |
| Mac 或 Windows 提示未验证开发者 | 更新签名不能代替系统签名。面向公众分发前补齐平台签名、公证与实际安装验证 |

## 6. 本地验收与排错记录

在项目根目录可以重跑下面的检查。Windows 的 target 下还有隔离 Rust 工具链，因此本地 lint 要排除下载的第三方源文件。干净的 Actions 检出目录直接运行 npm run lint。

```powershell
npm.cmd run typecheck
npm.cmd run lint -- --ignore-pattern "target/**"
npm.cmd run i18n:runtime-check
npm.cmd run i18n:check
go run github.com/rhysd/actionlint/cmd/actionlint@v1.7.9 .github/workflows/aitools-macos.yml .github/workflows/ci.yml .github/workflows/release.yml
```

1.7.6 本地打包时，TypeScript、ESLint、Rust 格式、21 种语言的占位符和复数检查、工作流静态检查均已通过。单独的 i18n:check 因键排序差异返回非零。已在临时目录执行提取，将结果与仓库中 21 份 JSON 逐一解析后做深度比较，内容一致。为了不混入大范围格式改动，保留原排序。若新增翻译键时报告缺失或值变化，需要另行处理。

实际用仓库的 public/splash-dark.jpg 和 portrait.json 做了 Windows 命令行初修，并用与更新插件相同的 minisign-verify 库验证了 NSIS 安装包签名和绑定版本。本次三平台清单演练中，Windows 使用真实安装器，Mac 文件只是临时占位，不能用于发布。本地签名演练与下方云端打包是两次独立验证。

### 1.7.6 的真实运行记录

| 提交 | 查看 Actions | 结果 |
| --- | --- | --- |
| 33dac660 | [普通推送](https://github.com/lifefortech/RapidRAW-AI/actions/runs/53088367756) | check 通过，package 和 draft 跳过 |
| a329cc6b | [指定测试打包](https://github.com/lifefortech/RapidRAW-AI/actions/runs/53088516029) | check 和三种架构的 package 通过，draft 跳过 |

打开第二个链接，点每个 Package 查看具体步骤。Windows 生成了 RapidRAW_1.7.6_x64-setup.exe。两台 Mac 的临时签名、DMG 和 YuNet 校验都通过，样片导出均产生 2918 × 2917 的 JPEG。Mac 压缩包中的 DMG 用于首次安装，.app.tar.gz 用于制作更新。三个临时包预计于 2027 年 1 月 15 日到期，过期后可以重新手动构建。

此次未向 GitHub 写入签名私钥，未推送版本标签。没有创建 Release，也没有进行新旧版本覆盖安装。测试包可用并不代表 latest.json 已经上线。

## 参考

[Tauri 更新插件](https://v2.tauri.app/plugin/updater/) · [GitHub 管理版本](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository) · [Actions 密钥](https://docs.github.com/en/actions/security-for-github-actions/security-guides/using-secrets-in-github-actions) · [安装包与构建产物](https://docs.github.com/en/actions/concepts/workflows-and-actions/workflow-artifacts)
