# Changelog

## 1.0.4 - Remove window menus

- Remove native menus from every window at creation, preserving the Windows title bar and DOAL navigation.


## 1.0.3 - Desktop menu fix

- Removed the default Electron menu bar from DOAL windows. Pressing Alt no longer reveals it.

## 1.0.2 — Windows installer hotfix

- Re-encoded the existing DOAL dog logo as a seven-size Windows ICO using bitmap frames compatible with Squirrel's WPF splash window.
- Pin Squirrel's original loading GIF and validate both images with Windows WPF before making the installer and after reading them back from Setup.exe.

## 1.0.1 — Release 13 prerelease

**Known Windows installer defect.** Setup can crash while decoding the splash icon. Use the 1.0.2 installer.

- Added Windows startup and preload recovery, branded startup and failure screens, and support-report export.
- Expanded account, invitation, session and server-role controls. Added remembered remote enrollment with encrypted transport, controlled file transfers, relay provisioning and reconnection.
- Integrated Vanilla, Paper, Purpur, Fabric, Forge and NeoForge workflows. Added software rollback, Modrinth dependency and update handling, world metadata, archive operations and compressed backup recovery.
- Added richer player statistics, session history, live inventory and Ender Chest actions, Paper/Purpur terrain preview and consent-based native viewer support for matching Forge and NeoForge clients.
- Added scheduling, event rules, monitoring history, threshold alerts, Discord bot and webhook settings, and update-feed configuration.
- Added background client reconnect, bounded retry and authenticated relay connection reuse. Signed GitHub packages are staged before explicit installation.
- Bundled third-party notices and Windows product metadata.
- Reduced repeated Java probes and foreground polling, deferred renderer work, bounded console display and improved archive and authenticated transfer handling.
- Refined focus and disabled states, form controls, selected actions, responsive navigation and the desktop branding. Added guides and a Windows visual audit.

**Known installer defect.** Squirrel can crash with a System.IO.FileFormatException when it opens the embedded setup icon. Use 1.0.2 or newer. The 1.0.1 portable ZIP is unaffected by the installer splash.

The baseline Release 13 Windows checkpoint passed all 118 named Release 12 Node tests and seven additional cases. Live Paper and Purpur inventory, Ender Chest and opt-in terrain preview checks passed. Fabric telemetry and compatible native installation fixtures passed. See the development ledger for current test results and packaging status.

The candidate remains subject to the release notes' signing and installation limits. Native gameplay capture, public relay deployment, external Discord delivery and an actual hosted upgrade remain open. [Development ledger](docs/project/DEVELOPMENT-LEDGER.md) · [UI audit](docs/project/UI-AUDIT.md)
