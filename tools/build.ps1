param([string]$MakeNSIS = "makensis.exe")
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
New-Item -ItemType Directory -Force -Path 'build','dist' | Out-Null
node tools/icon.cjs
if ($LASTEXITCODE -ne 0) { throw 'Icon build failed' }
$flags = @('/nologo','/target:winexe','/optimize+','/codepage:65001','/win32icon:build\client.ico',
  '/r:System.Web.Extensions.dll','/r:System.Drawing.dll','/r:System.Windows.Forms.dll',
  'companion\Host.cs','companion\Dashboard.cs')
& $compiler '/out:build\HampusSE-Companion.exe' @flags
if ($LASTEXITCODE -ne 0) { throw 'Companion build failed' }
& $compiler '/define:TEST' '/out:build\HeadlessTest.exe' @flags
if ($LASTEXITCODE -ne 0) { throw 'Test host build failed' }
& $compiler '/main:DashboardTest' '/define:TEST' '/out:build\DashboardTest.exe' @flags 'tests\DashboardTest.cs'
if ($LASTEXITCODE -ne 0) { throw 'Dashboard test build failed' }
& $MakeNSIS '/V2' 'companion\installer.nsi'
if ($LASTEXITCODE -ne 0) { throw 'Installer build failed' }
