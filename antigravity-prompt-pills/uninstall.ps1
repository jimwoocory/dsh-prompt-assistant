param(
    [string]$TargetDir = (Join-Path $HOME ".gemini\config\plugins\prompt-pills")
)

Write-Host "==> 正在停止 PillOverlay 原生悬浮窗进程..." -ForegroundColor Cyan
Get-Process PillOverlay -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Milliseconds 150

if (Test-Path $TargetDir) {
    Write-Host "==> 正在移除插件目录: $TargetDir" -ForegroundColor Cyan
    Remove-Item -Recurse -Force $TargetDir
    Write-Host "已卸载 Antigravity 提示词追问药丸插件。" -ForegroundColor Green
} else {
    Write-Host "未找到已安装的插件目录: $TargetDir" -ForegroundColor Yellow
}
