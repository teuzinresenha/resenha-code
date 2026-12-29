<#
.SYNOPSIS
  Assina os executaveis do release do Resenha Code com Authenticode.

.DESCRIPTION
  Sem assinatura, o SmartScreen avisa "editor desconhecido" e antivirus marcam o
  instalador grande como falso positivo. Este script assina, com timestamp RFC3161:

    dist\ResenhaCode-Setup.exe
    <install>\electron\ResenhaCode.exe
    <install>\uninstall.exe

  Fontes de certificado suportadas:
    - Certificado local por assunto (padrao): -Subject "Resenha Code" procura em
      Cert:\CurrentUser\My e Cert:\LocalMachine\My.
    - Thumbprint direto: -Thumbprint <sha1 do certificado>.
    - Azure Trusted Signing: informe -EndpointMetadata <arquivo JSON de metadados
      do Trusted Signing> e -CertName <nome da conta/certificado>; o signtool busca
      o certificado na nuvem (requer `signtool` recente do Windows SDK e login
      pela cadeia de confianca configurada na maquina).

  Nenhum driver de kernel e assinado aqui: o Resenha Code nao instala driver
  proprio. O driver do Cloudflare WARP ja vem assinado pela Cloudflare.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File tools\sign-release.ps1 -Subject "Resenha Code"
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File tools\sign-release.ps1 -EndpointMetadata .\trusted-signing.json -CertName resenha-code
#>
[CmdletBinding()]
param(
  [string]$Subject = '',
  [string]$Thumbprint = '',
  [string]$EndpointMetadata = '',
  [string]$CertName = '',
  [string]$TimestampUrl = 'http://timestamp.digicert.com',
  [string]$SetupExe = '',
  [string]$Install = ''
)

$ErrorActionPreference = 'Stop'

if (-not $SetupExe) { $SetupExe = Join-Path $PSScriptRoot '..\dist\ResenhaCode-Setup.exe' }
if (-not $Install) { $Install = Join-Path $env:LOCALAPPDATA 'Programs\ResenhaCode' }

function Find-SignTool {
  $cmd = Get-Command signtool.exe -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  $roots = @(
    (Join-Path ${env:ProgramFiles(x86)} 'Windows Kits\10\bin'),
    (Join-Path $env:ProgramFiles 'Windows Kits\10\bin')
  )
  foreach ($root in $roots) {
    if (Test-Path $root) {
      $hit = Get-ChildItem $root -Recurse -Filter signtool.exe -ErrorAction SilentlyContinue |
        Where-Object { $_.FullName -match '\\x64\\signtool\.exe$' } |
        Sort-Object FullName -Descending | Select-Object -First 1
      if ($hit) { return $hit.FullName }
    }
  }
  return $null
}

$signtool = Find-SignTool
if (-not $signtool) {
  throw 'signtool.exe nao encontrado. Instale o Windows SDK (componente Signing Tools) e rode de novo.'
}

$targets = @()
foreach ($candidate in @(
  $SetupExe,
  (Join-Path $Install 'electron\ResenhaCode.exe'),
  (Join-Path $Install 'uninstall.exe')
)) {
  if (Test-Path $candidate) { $targets += (Resolve-Path $candidate).Path }
  else { Write-Warning "ausente (ignorado): $candidate" }
}
if (-not $targets) { throw 'Nenhum executavel para assinar foi encontrado.' }

$signArgs = @('sign', '/fd', 'SHA256', '/tr', $TimestampUrl, '/td', 'SHA256', '/v')
if ($EndpointMetadata) {
  if (-not $CertName) { throw '-CertName e obrigatorio com Azure Trusted Signing (-EndpointMetadata).' }
  if (-not (Test-Path $EndpointMetadata)) { throw "Metadados do Trusted Signing nao encontrados: $EndpointMetadata" }
  $signArgs += @('/dlib', 'Azure.CodeSigning.Dll', '/dmdf', (Resolve-Path $EndpointMetadata).Path, '/ac', $CertName)
} elseif ($Thumbprint) {
  $signArgs += @('/sha1', $Thumbprint)
} elseif ($Subject) {
  $cert = Get-ChildItem Cert:\CurrentUser\My, Cert:\LocalMachine\My -ErrorAction SilentlyContinue |
    Where-Object { $_.Subject -match [regex]::Escape($Subject) -and $_.HasPrivateKey } |
    Select-Object -First 1
  if (-not $cert) { throw "Certificado com assunto contendo '$Subject' e chave privada nao encontrado em Cert:\CurrentUser\My ou Cert:\LocalMachine\My." }
  $signArgs += @('/sha1', $cert.Thumbprint)
  Write-Host "Certificado: $($cert.Subject) ($($cert.Thumbprint))"
} else {
  throw 'Informe -Subject, -Thumbprint ou -EndpointMetadata/-CertName (Azure Trusted Signing).'
}

foreach ($target in $targets) {
  Write-Host "Assinando: $target"
  & $signtool @signArgs $target
  if ($LASTEXITCODE -ne 0) { throw "signtool falhou em $target (codigo $LASTEXITCODE)." }
  $sig = Get-AuthenticodeSignature $target
  if ($sig.Status -ne 'Valid') { throw "Assinatura invalida em $target: $($sig.Status) $($sig.StatusMessage)" }
  Write-Host "  OK $($sig.SignerCertificate.Subject) ate $($sig.SignerCertificate.NotAfter)"
}

Write-Host 'Release assinado. Publique o SHA-256 dos arquivos assinados junto do release.'
