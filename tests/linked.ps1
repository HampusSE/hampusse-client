param([switch]$Brave)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$env:HSE_TEST_HOST = 'se.hampusse.test_' + [guid]::NewGuid().ToString('N')
$env:HSE_LINK_TEST = (New-Item -ItemType Directory -Force -Path "test-results\$env:HSE_TEST_HOST").FullName
$hostFile = Join-Path $env:HSE_LINK_TEST 'host.json'
$manifest = Get-Content -Raw -LiteralPath 'companion/host.json' | ConvertFrom-Json
$manifest.name = $env:HSE_TEST_HOST
Copy-Item -LiteralPath 'build/HeadlessTest.exe' -Destination (Join-Path $env:HSE_LINK_TEST $manifest.path)
[IO.File]::WriteAllText($hostFile, ($manifest | ConvertTo-Json))
$registry = 'Google\Chrome'
if ($Brave) {
  $registry = 'Chromium'
  $env:CHROMIUM = Join-Path $env:ProgramFiles 'BraveSoftware\Brave-Browser\Application\brave.exe'
  if (!(Test-Path -LiteralPath $env:CHROMIUM)) { throw 'Brave not found in Program Files' }
}
$testKey = "HKCU:\Software\$registry\NativeMessagingHosts\$env:HSE_TEST_HOST"
if (Test-Path -LiteralPath $testKey) { throw 'Test registration already exists' }
try {
  New-Item -Path $testKey -Force -Value $hostFile | Out-Null
  node tests/linked.cjs
  if ($LASTEXITCODE -ne 0) { throw 'Connection test failed' }
} finally {
  if ((Test-Path -LiteralPath $testKey) -and (Get-Item -LiteralPath $testKey).GetValue('') -eq $hostFile) {
    Remove-Item -LiteralPath $testKey
  }
  Remove-Item Env:HSE_LINK_TEST, Env:HSE_TEST_HOST
}
