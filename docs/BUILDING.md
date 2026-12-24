# Build, test and package DOAL

[README](../README.md) · [Companion compatibility](COMPANION-COMPATIBILITY.md) · [Third-party notices](THIRD-PARTY-NOTICES.md)

Use a clean Windows checkout and a recent Node.js release that strips TypeScript, with npm. The verification environment used Node 26 and Electron 45.8.2. Run commands from the repository root in PowerShell.

## Build for development

```powershell
npm.cmd ci
npm.cmd run typecheck
npm.cmd start
```

Set `JAVA_HOME` and `PATH` for the selected build. Build each applicable Companion before testing its installation or packaging. The Java server files, licenses and initialized test worlds are separate prerequisites.

| Artifact | Command | Toolchain |
| --- | --- | --- |
| Paper/Purpur | `gradle -p companion-plugin build` | Gradle 8.7, JDK 17 |
| Fabric | `node companion-fabric/build.cjs "<initialized Fabric server>" "<JDK directory>"` | Minecraft 26.4.1, loader 0.20.1, JDK 25+ |
| Forge | `gradle -p companion-native/forge build` | Gradle 8.7, JDK 17 |
| NeoForge | `gradle -p companion-native/neoforge build` | Gradle 8.10.2, JDK 21 |

## Verify

```powershell
npm.cmd test
npm.cmd run verify:windows -- --profile --ui --dev --package
```

The Node runner checks the 118-case Release 12 inventory in addition to newer tests. The Windows verifier uses isolated profiles and runs Electron against disposable servers. `--ui` exercises 100%, 125% and 150% Electron scale factors. Screenshot sets under `.cache` can contain local paths, addresses and fingerprints. Review them before sharing.

For live tests, set `DOAL_FABRIC_TEST_SERVER` to an initialized test server. For Paper or Purpur, set `DOAL_PLAYER_SERVER` to the test JAR, `DOAL_PLAYER_EULA` to an already-accepted EULA file and `DOAL_PLAYER_PROTOCOL` to the absolute path of an installed `minecraft-protocol` module. Use `DOAL_CAPTURE_LIVE=1` only for a disposable consenting player. See the live test source for its remaining variables. [Live fixture runner](../tests/live-player.cjs)

## Make Windows artifacts

1. Build the four Companions and run `npm.cmd run make` from a clean checkout. The Windows package is written to `out/doal-win32-x64`. The Squirrel installer, package and manifest are under `out/make/squirrel.windows/x64`. An optional local Electron archive cache can be selected with `DOAL_ELECTRON_ZIP_DIR`.
2. Run `npm.cmd run verify:windows -- --artifacts-only`. Verify that the packaged JARs match the intended builds and that the executable and installer contain the correct icon and version.
3. On a signed production build, record `Get-AuthenticodeSignature` for the executable and installer and compare certificates. For public distribution, test Setup, direct launch, uninstall and an upgrade from the previous signed version in a disposable Windows installation. Keep application data and Minecraft server directories out of the distribution artifacts.
The Windows maker decodes the configured Squirrel GIF and ICO before building and again from the embedded Setup.exe payload. Run `node scripts/windows-installer-assets.mjs` for source validation or pass the path to Setup.exe for embedded checks.

4. From the built, committed checkout, run `node scripts/collect-windows-release.cjs` for the portable ZIP, setup executable, SHA-256 checksums and source commit record. Use the exact verified output and an unused versioned tag. Label prereleases and disclose unsigned artifacts and installation limits.

## Signing and updates

Application changes pushed to main and version tags start unsigned builds automatically. The workflow uses pinned toolchains and dependency checksums, checks two unsigned builds for matching application payloads, and records source and artifact provenance. Complete installer and Squirrel archive byte equality is reported separately. Update dependency lockfiles and verification metadata only as a deliberate reviewed dependency update. Local Gradle builds now enforce the committed checksum metadata. Fabric builds use fixed archive timestamps and the CI build verifies its compile-input lockfile.

The prepared [GitHub Actions workflow](../.github/workflows/windows-release.yml) builds all Companions and Windows packages from source on GitHub-hosted runners. It defaults to unsigned output. See the [SignPath integration guide](distribution/SIGNPATH.md) for review status, signing scopes, approval requirements and validation limits. Signing support is prepared, and no successful SignPath signature has been obtained.

The production verifier expects `DOAL_SIGN_THUMBPRINT` for the certificate available to the current Windows signing identity and all four Companion builds. Select one update source at build time.

| Source | Configuration and artifacts |
| --- | --- |
| Hosted Squirrel feed | Set `DOAL_UPDATE_FEED` to its HTTPS directory. Publish the versioned signed full package before the matching `RELEASES` manifest. |
| GitHub release | Set `DOAL_UPDATE_PUBLIC_KEY` to the base64 DER/SPKI Ed25519 public key for the release-signing identity. On the trusted release machine, provide the matching PKCS#8 PEM private key only on standard input of `node scripts/sign-update.mjs`. Upload the full `doal-<version>-full.nupkg` and generated `doal-update.json` together on the stable `v<version>` release. Use the Authenticode signing flow as well. |

Run `npm.cmd run verify:windows -- --production --profile` on the signing machine. The GitHub updater applies to Squirrel-installed Windows x64 copies. Add a fine-grained token with **Contents: Read-only** access to this repository under **Settings > Private releases** if it is private. Public releases need no token. The update check verifies the signed metadata, package length and SHA-256 before staging the download. The GitHub updater applies it only after **Install and restart**. The legacy HTTPS Squirrel updater can stage an update for the next restart. GitHub draft and prerelease assets are for manual testing. Test a real hosted update and restart before enabling it for users. Keep signing keys, credentials and generated profiles outside the source tree. [Security](../SECURITY.md)
