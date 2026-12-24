param([string]$OutputDirectory = 'out/signed')
$ErrorActionPreference = 'Stop'
$thumbprint = $env:DOAL_SIGN_THUMBPRINT
if ($thumbprint -notmatch '^[a-fA-F0-9]{40}$') { throw 'Set DOAL_SIGN_THUMBPRINT to an existing trusted code-signing identity.' }
$certificate = Get-Item -LiteralPath "Cert:\CurrentUser\My\$thumbprint" -ErrorAction Stop
if (!$certificate.HasPrivateKey -or $certificate.NotAfter -le (Get-Date)) { throw 'A current certificate with an accessible private key is required.' }
if (!($certificate.EnhancedKeyUsageList.ObjectId -contains '1.3.6.1.5.5.7.3.3')) { throw 'Certificate does not permit code signing.' }
$chain = New-Object System.Security.Cryptography.X509Certificates.X509Chain
$chain.ChainPolicy.RevocationMode = 'Online'
if (!$chain.Build($certificate)) { throw 'Signing certificate chain validation failed.' }
node scripts/make-windows.mjs $OutputDirectory
if ($LASTEXITCODE) { throw 'Signed build failed.' }
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
$app = Join-Path $OutputDirectory 'doal-win32-x64'
$setup = Join-Path $OutputDirectory "make/squirrel.windows/x64/doal-$version Setup.exe"
$files = @(Get-ChildItem -LiteralPath $app -Recurse -File | Where-Object Extension -in '.exe','.dll','.node') + @(Get-Item -LiteralPath $setup)
$report = foreach ($file in $files) {
    $signature = Get-AuthenticodeSignature -LiteralPath $file.FullName
    if ($signature.Status -ne 'Valid') { throw "Invalid or missing Authenticode signature on $($file.FullName)" }
    if ($file.FullName -eq (Join-Path (Resolve-Path $app) 'doal.exe') -or $file.FullName -eq (Resolve-Path $setup).Path) {
        if ($signature.SignerCertificate.Thumbprint -ne $thumbprint) { throw "Unexpected publisher on $($file.FullName)" }
        if (!$signature.TimeStamperCertificate) { throw "Missing trusted timestamp on $($file.FullName)" }
    }
    [pscustomobject]@{File=$file.FullName;SHA256=(Get-FileHash -LiteralPath $file.FullName).Hash;Signer=$signature.SignerCertificate.Subject;Status=[string]$signature.Status}
}
$report | ConvertTo-Json | Set-Content (Join-Path $OutputDirectory 'authenticode.json')
Write-Output 'Signed artifacts verified. Run security-enabled installation and startup tests before collecting checksums or publishing.'
