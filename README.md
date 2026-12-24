<p align="center"><img src="src/assets/doal-logo.png" width="96" alt="DOAL dog logo"></p>

# DOAL Server Management

DOAL is a Windows desktop application for running Minecraft Java Edition servers. Create a server or import an existing folder, configure Java, monitor the console, manage worlds and players, and restore verified backups. Assign friends access to individual servers so they can start and manage their own servers through your running DOAL host.

## Contents

- [Features](#features)
- [Download and install](#download-and-install)
- [Quick start](#quick-start)
- [Compatibility](#compatibility)
- [Remote management and security](#remote-management-and-security)
- [Documentation](#documentation)
- [Build and verify](#build-and-verify)
- [License and acknowledgments](#license-and-acknowledgments)
- [Distribution policies](#distribution-policies)

## Features

| Area | What you can do |
| --- | --- |
| Servers | Create or import servers, select Java and server software, tune memory, control lifecycle, read logs, and configure bounded crash recovery. |
| Players | Review sessions, statistics, notes and moderation history. Use a compatible Companion for live actions, inventory and Ender Chest operations, and voluntary POV sharing where supported. |
| Worlds and storage | Switch, duplicate, import and export worlds, set seeds for new worlds, browse files, edit text, manage archives and restore compressed backups. |
| Software | Install releases, manage plugins and mods, search Modrinth for compatible projects, and use software upgrade recovery where supported. |
| Automation | Schedule operations, build action chains, set threshold alerts and connect a Discord bot or webhook. |
| Access | Manage accounts, assign per-server roles or overrides, revoke sessions and pair remote devices. |
| Desktop | Customize appearance, monitor health and activity, export a support report and check for updates in installations with a configured feed. |

![DOAL dashboard with example servers](docs/images/dashboard.png)

## Download and install

DOAL 1.0.4 is available as an unsigned Windows x64 prerelease. Access requires a GitHub account with permission to this private repository. Extract the portable archive before running `doal.exe`. [Release notes](https://github.com/CheeseDoodle303/DOAL-Server-Manager/releases/tag/v1.0.4) ? [Windows installer](https://github.com/CheeseDoodle303/DOAL-Server-Manager/releases/download/v1.0.4/DOAL-1.0.4-windows-x64-setup.exe) ? [Portable ZIP](https://github.com/CheeseDoodle303/DOAL-Server-Manager/releases/download/v1.0.4/DOAL-1.0.4-windows-x64-portable.zip) ? [SHA-256 checksums](https://github.com/CheeseDoodle303/DOAL-Server-Manager/releases/download/v1.0.4/SHA256SUMS.txt)

Use a 64-bit Windows desktop supported by the Electron runtime, a Java runtime compatible with the chosen Minecraft server, and enough RAM and disk space for the server and its backups. Internet access is needed for provider downloads, external integrations and a configured update service.

1. Verify the published checksum with `Get-FileHash -Algorithm SHA256 -LiteralPath "<installer path>"` in PowerShell.
2. Check the signature with `Get-AuthenticodeSignature -LiteralPath "<installer path>"`. Follow your organization’s Windows policy and the release notes. Unsigned prereleases may be blocked by Windows Application Control.
3. Run Setup. On first launch, create the local owner account. For an upgrade, keep the existing DOAL profile and server registrations. Back up worlds and keep an encrypted copy of application data before upgrading.

The 1.0.1 Setup.exe has a known splash-window decoding defect. Use the 1.0.4 download above. [Changelog](CHANGELOG.md)

## Quick start

1. Open **Servers** and choose **New server** or **Add existing**. Choose software and a release, or select the root directory of a server you already operate.
2. Open the server. In **Software**, select the startup JAR where needed. In **Console > Launch settings**, set compatible Java and memory limits.
3. Start the server. Review the Minecraft EULA when prompted and accept it only if you agree. Watch the console for startup completion and use the displayed host and game port to connect.
4. Stop the server before installing a Companion, changing software, or creating the first full backup. Check the Companion heartbeat after restarting.

## Compatibility

The software tools cover Vanilla, Paper, Purpur, Fabric, Forge and NeoForge. Minecraft versions and Java requirements vary by server and loader. Download choices come from the configured upstream providers. The Companion builds in this release target specific versions, including Paper and Purpur 1.20.4, Fabric 26.4.1, Forge 1.20.1 and NeoForge 1.21.1. Check the matrix before changing versions. [Companion compatibility and verification](docs/COMPANION-COMPATIBILITY.md)

## Remote management and security

Enable host mode as the owner, give each friend an account and only the server grants they need, then pair their device through a private connection. A remembered device can reconnect while the host is running and its authorization remains valid. Use a private LAN or VPN for direct access, or a separately deployed DOAL relay for internet connectivity. Treat pairing bundles, configuration backups and app data as private. [Remote management guide](docs/REMOTE-MANAGEMENT.md) · [Security policy](SECURITY.md)

## Documentation

| Guide | Covers |
| --- | --- |
| [User guide](docs/USER-GUIDE.md) | Setup, navigation and feature workflows |
| [Remote management](docs/REMOTE-MANAGEMENT.md) | Accounts, grants, host startup, pairing and revocation |
| [Relay deployment](docs/RELAY-DEPLOYMENT.md) | Optional private internet relay |
| [Companion compatibility](docs/COMPANION-COMPATIBILITY.md) | Server versions, installation, live actions and consent |
| [Building and packaging](docs/BUILDING.md) | Toolchains, regression tests, signing and updates |
| [Troubleshooting](docs/TROUBLESHOOTING.md) | Startup, Java, connectivity, permissions and restoration |
| [Performance](docs/PERFORMANCE.md) | Measurements, methodology and limitations |
| [Third-party notices](docs/THIRD-PARTY-NOTICES.md) | Redistribution and attribution |
| [Changelog](CHANGELOG.md) | Release changes and verification limits |
| [UI audit](docs/project/UI-AUDIT.md) | Rendered surfaces, interactions and Windows scale tests |
| [Development ledger](docs/project/DEVELOPMENT-LEDGER.md) | Detailed test evidence and checkpoints |

## Build and verify

From the repository root on Windows, run `npm.cmd ci`, build the Companion artifacts using their matching JDKs, then run `npm.cmd start`. Run `npm.cmd test` for regression tests. Use `npm.cmd run verify:windows -- --profile --ui --dev --package` for the full Windows verification flow. [Build prerequisites and release procedure](docs/BUILDING.md)

## License and acknowledgments

DOAL-owned source uses the [MIT license](LICENSE). Third-party components retain their own licenses. See the [license review](docs/distribution/LICENSE-REVIEW.md), [inventory icon attribution](src/assets/inventory/item-sprites/ATTRIBUTION.md) and [third-party notices](docs/THIRD-PARTY-NOTICES.md). Minecraft and its assets belong to their respective owners. DOAL is an independent project.

## Distribution policies

Windows releases are currently unsigned. The maintainer has submitted the SignPath Foundation application, which is under review. Signing remains disabled pending approval and verified configuration. See the [Code signing policy](docs/distribution/CODE-SIGNING.md), [Privacy policy](docs/distribution/PRIVACY.md) and [distribution preparation](docs/distribution/SIGNPATH.md).

The [documentation index](docs/README.md) groups user guides, build instructions and project records. Detailed development history, the UI audit and roadmap are under [docs/project](docs/project/).
