import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const makerRequire = createRequire(require.resolve('@electron-forge/maker-squirrel'));
const installer = makerRequire.resolve('electron-winstaller/package.json');
export const loadingGif = path.join(path.dirname(installer), 'resources', 'install-spinner.gif');
export const setupIcon = fileURLToPath(new URL('../assets/doal.ico', import.meta.url));

const validate = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName WindowsBase,PresentationCore,System.IO.Compression

function Test-Image([byte[]]$bytes, [string]$kind) {
  if ($kind -eq 'gif') {
    if ($bytes.Length -lt 14 -or $bytes.Length -gt 4194304 -or
        [Text.Encoding]::ASCII.GetString($bytes, 0, 6) -notin @('GIF87a', 'GIF89a') -or $bytes[-1] -ne 0x3b) {
      throw 'Loading image must be a complete GIF file.'
    }
    $expected = 'GifBitmapDecoder'
  } else {
    if ($bytes.Length -lt 22 -or [BitConverter]::ToUInt32($bytes, 0) -ne 0x00010000) {
      throw 'Splash icon must be a Windows ICO.'
    }
    $expected = 'IconBitmapDecoder'
  }
  $stream = [IO.MemoryStream]::new($bytes)
  try {
    $decoder = [Windows.Media.Imaging.BitmapDecoder]::Create(
      $stream, [Windows.Media.Imaging.BitmapCreateOptions]::PreservePixelFormat,
      [Windows.Media.Imaging.BitmapCacheOption]::OnLoad)
    if ($decoder.GetType().Name -ne $expected -or $decoder.Frames.Count -lt 1) {
      throw "Expected $expected."
    }
    foreach ($frame in $decoder.Frames) {
      if ($frame.PixelWidth -lt 1 -or $frame.PixelHeight -lt 1 -or
          $frame.PixelWidth -gt 1024 -or $frame.PixelHeight -gt 1024) {
        throw 'Unsupported installer image dimensions.'
      }
      $pixels = [Windows.Media.Imaging.FormatConvertedBitmap]::new(
        $frame, [Windows.Media.PixelFormats]::Bgra32, $null, 0)
      $stride = $frame.PixelWidth * 4
      $pixels.CopyPixels([byte[]]::new($stride * $frame.PixelHeight), $stride, 0)
    }
    Write-Output ("WPF decoded {0}, {1} frame(s)" -f $kind, $decoder.Frames.Count)
  } finally {
    $stream.Dispose()
  }
}

if (!$env:DOAL_ASSET_SETUP) {
  Test-Image ([IO.File]::ReadAllBytes($env:DOAL_ASSET_GIF)) 'gif'
  Test-Image ([IO.File]::ReadAllBytes($env:DOAL_ASSET_ICON)) 'ico'
  exit
}

Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
public static class InstallerResource {
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    private static extern IntPtr LoadLibraryEx(string file, IntPtr reserved, uint flags);
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    private static extern IntPtr FindResource(IntPtr module, IntPtr name, string type);
    [DllImport("kernel32.dll", SetLastError=true)]
    private static extern IntPtr LoadResource(IntPtr module, IntPtr resource);
    [DllImport("kernel32.dll")]
    private static extern IntPtr LockResource(IntPtr resource);
    [DllImport("kernel32.dll")]
    private static extern uint SizeofResource(IntPtr module, IntPtr resource);
    [DllImport("kernel32.dll")]
    private static extern bool FreeLibrary(IntPtr module);
    public static byte[] Read(string file) {
        // LOAD_LIBRARY_AS_DATAFILE reads resources without executing the installer.
        IntPtr module = LoadLibraryEx(file, IntPtr.Zero, 2);
        if (module == IntPtr.Zero) throw new Win32Exception();
        try {
            // Squirrel WriteZipToSetup stores the install ZIP as DATA resource 131.
            IntPtr id = FindResource(module, new IntPtr(131), "DATA");
            if (id == IntPtr.Zero) throw new Win32Exception();
            uint length = SizeofResource(module, id);
            if (length < 22 || length > 536870912) throw new InvalidOperationException("Invalid install ZIP size.");
            IntPtr data = LockResource(LoadResource(module, id));
            if (data == IntPtr.Zero) throw new Win32Exception();
            byte[] zip = new byte[length];
            Marshal.Copy(data, zip, 0, (int)length);
            return zip;
        } finally {
            FreeLibrary(module);
        }
    }
}
'@

$zipStream = [IO.MemoryStream]::new([InstallerResource]::Read($env:DOAL_ASSET_SETUP))
$zip = [IO.Compression.ZipArchive]::new($zipStream)
$failed = $false
try {
  foreach ($asset in @(
      @{Entry='background.gif'; Kind='gif'; Source=$env:DOAL_ASSET_GIF},
      @{Entry='setupIcon.ico'; Kind='ico'; Source=$env:DOAL_ASSET_ICON}
  )) {
    try {
      $entry = $zip.GetEntry($asset.Entry)
      if (!$entry -or $entry.Length -gt 4194304) { throw "Missing or oversized $($asset.Entry)." }
      $stream = $entry.Open()
      $buffer = [IO.MemoryStream]::new()
      try {
        $stream.CopyTo($buffer)
        $bytes = $buffer.ToArray()
      } finally {
        $stream.Dispose()
        $buffer.Dispose()
      }
      Test-Image $bytes $asset.Kind
      $sha = [Security.Cryptography.SHA256]::Create()
      try {
        $digest = [BitConverter]::ToString($sha.ComputeHash($bytes)).Replace('-', '')
        if ($env:DOAL_ASSET_MATCH -eq '1') {
          $sourceDigest = [BitConverter]::ToString($sha.ComputeHash([IO.File]::ReadAllBytes($asset.Source))).Replace('-', '')
        }
      }
      finally { $sha.Dispose() }
      Write-Output "$($asset.Entry) SHA-256 $digest"
      if ($env:DOAL_ASSET_MATCH -eq '1' -and $digest -ne $sourceDigest) {
        throw "$($asset.Entry) differs from the checked source asset."
      }
    } catch {
      [Console]::Error.WriteLine("$($asset.Entry): $($_.Exception.Message)")
      $failed = $true
    }
  }
} finally {
  $zip.Dispose()
}
if ($failed) { exit 1 }
`;

/** @param {string} [setup] */
export function verifyInstallerAssets(setup, { match = true } = {}) {
  if (process.platform !== 'win32') throw Error('Installer image verification requires Windows WPF.');
  const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-Command', validate], {
    env: { ...process.env, DOAL_ASSET_GIF: loadingGif, DOAL_ASSET_ICON: setupIcon,
      DOAL_ASSET_SETUP: setup ? path.resolve(setup) : '', DOAL_ASSET_MATCH: match ? '1' : '0' },
    stdio: 'inherit', windowsHide: true,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error('Installer asset validation failed.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  try { verifyInstallerAssets(args.find(arg => arg !== '--inspect'), { match: !args.includes('--inspect') }); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
