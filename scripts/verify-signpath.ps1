param([Parameter(Mandatory=$true)][string[]]$Files)
$ErrorActionPreference = 'Stop'
if ($env:DOAL_SIGNPATH_CERT_SHA256 -notmatch '^[a-fA-F0-9]{64}$') {
    throw 'Set DOAL_SIGNPATH_CERT_SHA256 to the certificate fingerprint independently confirmed with SignPath.'
}
$sha = [System.Security.Cryptography.SHA256]::Create()
try {
    foreach ($file in $Files) {
        $signature = Get-AuthenticodeSignature -LiteralPath $file
        if ($signature.Status -ne 'Valid' -or !$signature.TimeStamperCertificate) { throw "Invalid signature or missing timestamp on $file" }
        $fingerprint = [BitConverter]::ToString($sha.ComputeHash($signature.SignerCertificate.RawData)).Replace('-', '')
        if ($fingerprint -ne $env:DOAL_SIGNPATH_CERT_SHA256) { throw "Unexpected signing certificate on $file" }
        $info = (Get-Item -LiteralPath $file).VersionInfo
        $version = (Get-Content package.json -Raw | ConvertFrom-Json).version
        if ($info.ProductName -ne 'DOAL Server Management' -or $info.ProductVersion -ne $version) { throw "Unexpected product metadata on $file" }
        Write-Output "Verified Authenticode signature and timestamp on $file"
    }
} finally { $sha.Dispose() }
