# Changelog

## 1.0.1 — Release 13 prerelease

- Added Windows startup and preload recovery, branded startup and failure screens, and support-report export.
- Expanded account, invitation, session and server-role controls. Added remembered remote enrollment with encrypted transport, controlled file transfers, relay provisioning and reconnection.
- Integrated Vanilla, Paper, Purpur, Fabric, Forge and NeoForge workflows. Added software rollback, Modrinth dependency and update handling, world metadata, archive operations and compressed backup recovery.
- Added richer player statistics, session history, live inventory and Ender Chest actions, Paper/Purpur terrain preview and consent-based native viewer support for matching Forge and NeoForge clients.
- Added scheduling, event rules, monitoring history, threshold alerts, Discord bot and webhook settings, and update-feed configuration.
- Added background client reconnect, bounded retry and authenticated relay connection reuse. Signed GitHub packages are staged before explicit installation.
- Bundled third-party notices and Windows product metadata.
- Reduced repeated Java probes and foreground polling, deferred renderer work, bounded console display and improved archive and authenticated transfer handling.
- Refined focus and disabled states, form controls, selected actions, responsive navigation and the desktop branding. Added guides and a Windows visual audit.

The baseline Release 13 Windows checkpoint passed all 118 named Release 12 Node tests and seven additional cases. Live Paper and Purpur inventory, Ender Chest and opt-in terrain preview checks passed. Fabric telemetry and compatible native installation fixtures passed. See the development ledger for current test results and packaging status.

The candidate remains subject to the release notes' signing and installation limits. Native gameplay capture, public relay deployment, external Discord delivery and an actual hosted upgrade remain open. [Development ledger](DEVELOPMENT-LEDGER.md) · [UI audit](UI-AUDIT.md)
