# Cria os atalhos do Resenha Code (Desktop e Menu Iniciar), sem tocar em nenhum outro atalho do usuario.
param(
    [string]$InstallRoot = (Join-Path (Join-Path $env:LOCALAPPDATA 'Programs') 'ResenhaCode')
)
$ErrorActionPreference = 'Stop'
$desktop = [Environment]::GetFolderPath('Desktop')
$startMenu = [Environment]::GetFolderPath('Programs')
$shell = New-Object -ComObject WScript.Shell

function Set-ProductShortcut([string]$LinkPath, [string]$Root, [string]$VbsName, [string]$Label) {
    $vbs = Join-Path $Root ('shortcuts\' + $VbsName)
    $icon = Join-Path $Root 'shortcuts\icon.ico'
    if (-not (Test-Path -LiteralPath $vbs)) { return $false }
    $lnk = $shell.CreateShortcut($LinkPath)
    $lnk.TargetPath = Join-Path $env:WINDIR 'System32\wscript.exe'
    $lnk.Arguments = '"' + $vbs + '"'
    $lnk.WorkingDirectory = $Root
    $lnk.IconLocation = $icon + ',0'
    $lnk.Description = $Label
    $lnk.WindowStyle = 1
    $lnk.Save()
    return $true
}

$created = @()
$targets = @((Join-Path $desktop 'Resenha Code.lnk'), (Join-Path $startMenu 'Resenha Code.lnk'))
foreach ($t in $targets) { if (Set-ProductShortcut $t $InstallRoot 'ResenhaCode.vbs' 'Resenha Code') { $created += $t } }

Write-Host ('atalhos Resenha Code: ' + ($created -join ' | '))
