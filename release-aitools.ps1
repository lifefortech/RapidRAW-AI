#requires -Version 7.0
[CmdletBinding()]
param(
    [ValidateSet('Check','Windows','Sign','ConfigureGitHub')]
    [string]$Action = 'Check',
    [string]$Directory = 'deliver'
)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$repo = 'lifefortech/RapidRAW-AI'
$key = Join-Path $HOME '.tauri\rapidraw-ai.key'
$config = Get-Content src-tauri/tauri.conf.json -Raw | ConvertFrom-Json
if (!(Test-Path -LiteralPath $key) -or
    (Get-Content "$key.pub" -Raw).Trim() -ne $config.plugins.updater.pubkey) {
    throw '缺少本机签名密钥或公钥与应用不匹配。请恢复原密钥。'
}
$protected = (Get-Content "$key.dpapi" -Raw).Trim() | ConvertTo-SecureString
if ($Action -eq 'Check') {
    node src-tauri/scripts/release.mjs check
    if ($LASTEXITCODE) { throw '发布配置检查失败' }
    Write-Output '本机密钥、公钥配置及 Windows 加密密码可用。未上传任何内容。'
    return
}
if ($Action -eq 'ConfigureGitHub') {
    $existing = gh secret list --repo $repo --json name --jq '.[].name'
    if ($LASTEXITCODE) { throw '请先用 gh auth login 登录有权限的 GitHub 账号' }
    if ($existing -contains 'TAURI_SIGNING_PRIVATE_KEY' -or $existing -contains 'TAURI_SIGNING_PRIVATE_KEY_PASSWORD') {
        throw '仓库已有签名配置，请先核对。为避免破坏已安装客户端，此命令不覆盖现有密钥。'
    }
    [Net.NetworkCredential]::new('', $protected).Password | gh secret set TAURI_SIGNING_PRIVATE_KEY_PASSWORD --repo $repo
    if ($LASTEXITCODE) { throw '保存密码失败' }
    (Get-Content $key -Raw).Trim() | gh secret set TAURI_SIGNING_PRIVATE_KEY --repo $repo
    if ($LASTEXITCODE) { throw '私钥保存失败。仓库已有本次新增的密码项，请核对后再操作。' }
    gh secret list --repo $repo --json name --jq '.[].name'
    return
}
if ($Action -eq 'Windows') {
    if (Test-Path 'target\cargo\bin\cargo.exe') {
        $env:CARGO_HOME = "$PWD\target\cargo"
        $env:RUSTUP_HOME = "$PWD\target\rustup"
        $env:Path = "$env:CARGO_HOME\bin;$env:Path"
    }
    if (Test-Path 'target\runtime') { $env:RAPIDRAW_RUNTIME_DIR = "$PWD\target\runtime" }
    $env:CARGO_PROFILE_RELEASE_LTO = 'false'
    $env:CARGO_PROFILE_RELEASE_CODEGEN_UNITS = '16'
    $gitRoot = Split-Path (Split-Path (Get-Command git.exe).Source)
    & (Join-Path $gitRoot 'bin\bash.exe') src-tauri/scripts/prepare-yunet.sh
    if ($LASTEXITCODE) { throw 'YuNet 校验失败' }
    npm.cmd run typecheck
    if ($LASTEXITCODE) { throw '类型检查失败' }
}
try {
    $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = [Net.NetworkCredential]::new('', $protected).Password
    if ($Action -eq 'Windows') {
        $env:TAURI_SIGNING_PRIVATE_KEY = $key
        npm.cmd run tauri -- build --ci --bundles nsis --config src-tauri/tauri.release.conf.json
    } else {
        $env:TAURI_SIGNING_PRIVATE_KEY_PATH = $key
        node src-tauri/scripts/release.mjs sign $Directory
    }
    if ($LASTEXITCODE) { throw '本机签名失败' }
} finally {
    Remove-Item Env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD,Env:TAURI_SIGNING_PRIVATE_KEY_PATH,Env:TAURI_SIGNING_PRIVATE_KEY -ErrorAction SilentlyContinue
}
