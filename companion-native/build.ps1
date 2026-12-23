param(
  [Parameter(Mandatory=$true)][ValidateSet('forge','neoforge')][string]$Loader,
  [Parameter(Mandatory=$true)][string]$Jdk,
  [string]$Gradle = 'gradle.bat'
)
$ErrorActionPreference = 'Stop'
$jdkRoot=(Resolve-Path -LiteralPath $Jdk).Path
if (!(Test-Path -LiteralPath (Join-Path $jdkRoot 'bin\javac.exe'))) { throw 'A full JDK is required.' }
$previous=$env:JAVA_HOME
$oldPath=$env:PATH
try {
  $env:JAVA_HOME=$jdkRoot
  $env:PATH=(Join-Path $jdkRoot 'bin')+';'+$oldPath
  & $Gradle -p (Join-Path $PSScriptRoot $Loader) --no-daemon clean build
  if ($LASTEXITCODE -ne 0) { throw 'Companion compilation failed.' }
  $name=if($Loader -eq 'forge'){'doal-companion-forge-1.20.1-1.0.0.jar'}else{'doal-companion-neoforge-1.21.1-1.0.0.jar'}
  $jar=Join-Path $PSScriptRoot "$Loader\build\libs\$name"
  if (!(Test-Path -LiteralPath $jar -PathType Leaf)) { throw "Expected JAR missing: $jar" }
  Write-Host "Built: $jar"
} finally { $env:JAVA_HOME=$previous; $env:PATH=$oldPath }
