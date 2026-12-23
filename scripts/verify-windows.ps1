param([switch]$IncludePackage,[switch]$ProfileApp,[switch]$Development,[switch]$Production,[switch]$UI)
$ErrorActionPreference = 'Stop'
$verifyOptions = @()
if ($UI) { $verifyOptions += '--ui' }
if ($IncludePackage) { $verifyOptions += '--package' }
if ($ProfileApp) { $verifyOptions += '--profile' }
if ($Development) { $verifyOptions += '--dev' }
if ($Production) { $verifyOptions += '--production' }
& node (Join-Path $PSScriptRoot 'verify-windows.cjs') @verifyOptions
exit $LASTEXITCODE
