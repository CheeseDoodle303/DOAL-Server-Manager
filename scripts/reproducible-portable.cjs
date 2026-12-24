const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const {randomUUID} = require('node:crypto');
const {spawnSync} = require('node:child_process');

const compress = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
$stream = [IO.File]::Open($env:DOAL_ZIP_OUTPUT, [IO.FileMode]::CreateNew, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
try {
  $zip = [IO.Compression.ZipArchive]::new($stream, [IO.Compression.ZipArchiveMode]::Create, $false, [Text.Encoding]::UTF8)
  try {
    $date = [DateTimeOffset]::FromUnixTimeSeconds([long]$env:DOAL_ZIP_EPOCH)
    foreach ($name in [IO.File]::ReadAllLines($env:DOAL_ZIP_LIST, [Text.Encoding]::UTF8)) {
      $entry = $zip.CreateEntry($name, [IO.Compression.CompressionLevel]::Optimal)
      $entry.LastWriteTime = $date
      if ($name.EndsWith('/')) { $entry.ExternalAttributes = 16; continue }
      $entry.ExternalAttributes = 32
      $file = [IO.Path]::Combine($env:DOAL_ZIP_PARENT, $name.Replace('/', [IO.Path]::DirectorySeparatorChar))
      $input = [IO.File]::OpenRead($file)
      try {
        $output = $entry.Open()
        try { $input.CopyTo($output) } finally { $output.Dispose() }
      } finally { $input.Dispose() }
    }
  } finally { $zip.Dispose() }
} finally { $stream.Dispose() }
`;

exports.createPortableArchive = async function (application, destination, sourceDateEpoch) {
  if (process.platform !== 'win32') throw Error('Create the Windows portable archive on Windows.');
  if (!Number.isSafeInteger(sourceDateEpoch) || sourceDateEpoch < 315532802 || sourceDateEpoch > 4354819198) throw Error('Source date is outside ZIP timestamp limits.');
  const root = path.resolve(application), parent = path.dirname(root), basename = path.basename(root);
  const entries = [];
  async function visit(file, relative) {
    const stat = await fs.lstat(file);
    if (!stat.isFile() && !stat.isDirectory()) throw Error('Unexpected filesystem entry in portable application.');
    entries.push({file, relative: relative + (stat.isDirectory() ? '/' : '')});
    if (stat.isDirectory()) for (const child of (await fs.readdir(file)).sort()) await visit(path.join(file, child), relative + '/' + child);
  }
  await visit(root, basename);
  const list = path.join(os.tmpdir(), 'doal-portable-' + randomUUID() + '.list');
  await fs.writeFile(list, entries.map(entry => entry.relative).join('\n') + '\n', {flag: 'wx'});
  try {
    const powershell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe');
    const result = spawnSync(powershell, ['-NoProfile', '-NonInteractive', '-Command', compress],
      {windowsHide: true, encoding: 'utf8', env: {...process.env, DOAL_ZIP_PARENT: parent,
        DOAL_ZIP_OUTPUT: path.resolve(destination), DOAL_ZIP_LIST: list, DOAL_ZIP_EPOCH: String(sourceDateEpoch)}});
    if (result.error) throw result.error;
    if (result.status !== 0) throw Error('Portable archive creation failed: ' + result.stderr);
  } finally {
    await fs.unlink(list);
  }
};
