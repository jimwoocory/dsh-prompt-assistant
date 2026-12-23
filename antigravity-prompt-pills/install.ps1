param(
    [string]$TargetDir = (Join-Path $HOME ".gemini\config\plugins\prompt-pills"),
    [switch]$SkipNpmInstall
)

$ErrorActionPreference = "Stop"
$SourceDir = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "==> [1/4] 准备目标插件目录: $TargetDir" -ForegroundColor Cyan
New-Item -ItemType Directory -Force -Path $TargetDir | Out-Null

# 复制干净的插件源码与资源文件（跳过 node_modules、运行时临时 JSON 和旧 .exe）
$copyItems = @(
    "plugin.json",
    "hooks.json",
    "package.json",
    "package-lock.json",
    "server.mjs",
    "session-store.mjs",
    "hide-hook.mjs",
    "post-tool-hook.mjs",
    "stop-hook.mjs",
    "build.mjs",
    "README.md"
)
foreach ($f in $copyItems) {
    $src = Join-Path $SourceDir $f
    if (Test-Path $src) {
        Copy-Item -Force $src (Join-Path $TargetDir $f)
    }
}

foreach ($dir in @("assets", "dist", "overlay", "rules", "skills", "src")) {
    $srcSub = Join-Path $SourceDir $dir
    $dstSub = Join-Path $TargetDir $dir
    if (Test-Path $srcSub) {
        New-Item -ItemType Directory -Force -Path $dstSub | Out-Null
        Get-ChildItem -Path $srcSub -Recurse -File | Where-Object { $_.Extension -ne ".exe" } | ForEach-Object {
            $rel = $_.FullName.Substring($srcSub.Length).TrimStart('\', '/')
            $destFile = Join-Path $dstSub $rel
            New-Item -ItemType Directory -Force -Path (Split-Path -Parent $destFile) | Out-Null
            Copy-Item -Force $_.FullName $destFile
        }
    }
}

# 生成适配本机 node.exe 路径的 mcp_config.json（兼容未把 node 放进 GUI 全局 PATH 的环境）
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
$nodeExe = if ($nodeCmd) { $nodeCmd.Source } else { "node" }
$serverPath = Join-Path $TargetDir "server.mjs"
$mcpObj = @{
    mcpServers = @{
        "prompt-pills" = @{
            command = $nodeExe
            args    = @($serverPath)
        }
    }
}
$mcpJson = $mcpObj | ConvertTo-Json -Depth 5
[System.IO.File]::WriteAllText((Join-Path $TargetDir "mcp_config.json"), $mcpJson, (New-Object System.Text.UTF8Encoding $false))

Write-Host "==> [2/4] 安装依赖并构建单文件 MCP App (dist/app.html)..." -ForegroundColor Cyan
Push-Location $TargetDir
try {
    if (-not $SkipNpmInstall -or -not (Test-Path (Join-Path $TargetDir "node_modules"))) {
        & npm.cmd install --no-audit --no-fund
        if ($LASTEXITCODE -ne 0) { throw "npm install 执行失败 (exit=$LASTEXITCODE)" }
    }
    & $nodeExe build.mjs
    if ($LASTEXITCODE -ne 0) { throw "node build.mjs 构建失败 (exit=$LASTEXITCODE)" }
} finally {
    Pop-Location
}

Write-Host "==> [3/4] 使用系统内置 .NET Framework 编译器构建原生透明分层悬浮窗 PillOverlay.exe..." -ForegroundColor Cyan
$fwDir = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319"
$cscPath = Join-Path $fwDir "csc.exe"
$wpfDir = Join-Path $fwDir "WPF"
if (-not (Test-Path $cscPath)) {
    throw "未找到 Windows 内置 C# 编译器: $cscPath"
}

$csFile = Join-Path $TargetDir "overlay\PillOverlay.cs"
$nextExe = Join-Path $TargetDir "overlay\PillOverlay_next.exe"
$finalExe = Join-Path $TargetDir "overlay\PillOverlay.exe"

& $cscPath /nologo /optimize+ /target:winexe "/out:$nextExe" `
    /r:System.Web.Extensions.dll `
    /r:System.Windows.Forms.dll `
    /r:System.Drawing.dll `
    "/r:$(Join-Path $wpfDir 'UIAutomationClient.dll')" `
    "/r:$(Join-Path $wpfDir 'UIAutomationTypes.dll')" `
    "/r:$(Join-Path $wpfDir 'WindowsBase.dll')" `
    $csFile

if ($LASTEXITCODE -ne 0 -or -not (Test-Path $nextExe)) {
    throw "PillOverlay.cs 编译失败 (exit=$LASTEXITCODE)"
}

Get-Process PillOverlay -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Milliseconds 120
Move-Item -Force $nextExe $finalExe

# 初始化默认锁定配置（若首次安装尚未存在）
$layoutFile = Join-Path $TargetDir ".overlay-layout.json"
if (-not (Test-Path $layoutFile)) {
    [System.IO.File]::WriteAllText($layoutFile, '{"form":"capsule","pinned":true,"hasOffset":false,"relX":0.5,"topOffsetDip":2.0}', (New-Object System.Text.UTF8Encoding $false))
}

Write-Host "==> [4/4] 启动悬浮窗并尝试热重载运行中的 Antigravity MCP 服务..." -ForegroundColor Cyan
Start-Process -FilePath $finalExe -ArgumentList $TargetDir

if ($env:ANTIGRAVITY_LS_ADDRESS -and $env:ANTIGRAVITY_CSRF_TOKEN) {
    try {
        $headers = @{
            "Content-Type"             = "application/json"
            "Connect-Protocol-Version" = "1"
            "x-codeium-csrf-token"     = $env:ANTIGRAVITY_CSRF_TOKEN
        }
        Invoke-RestMethod -Method Post -Uri "http://$($env:ANTIGRAVITY_LS_ADDRESS)/exa.language_server_pb.LanguageServerService/RefreshMcpServers" -Headers $headers -Body '{"serverName":"prompt-pills_prompt-pills"}' | Out-Null
        Write-Host "    已热重载 Antigravity MCP 服务 (prompt-pills_prompt-pills)。" -ForegroundColor Green
    } catch {}
}

Write-Host "`n安装完成！插件已就绪: $TargetDir" -ForegroundColor Green
