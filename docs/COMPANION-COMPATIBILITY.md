# Companion compatibility

[README](../README.md) · [User guide](USER-GUIDE.md) · [Build instructions](BUILDING.md)

Choose the Companion build for the server's exact software and Minecraft version. Java requirements in this table apply to the indicated builds and fixtures.

| Server | Companion target | Java | Runtime evidence |
| --- | --- | --- | --- |
| Vanilla | No Companion required for basic DOAL management | Depends on Minecraft version | Lifecycle and installation mechanisms have fixture coverage |
| Paper | Minecraft 1.20.4, Paper API 1.20.4 | 17 | Live build 499 with a test player, inventory and Ender Chest changes, stale revision rejection, permissions and terrain preview opt-out |
| Purpur | Minecraft 1.20.4, Paper-compatible plugin | 17 | Live build 2176 with the same player checks |
| Fabric | Minecraft 26.4.1, Fabric Loader 0.20.1 | 25 or newer for this build | Actual server with Java 27, heartbeat, TPS/MSPT and graceful stop |
| Forge | Minecraft 1.20.1, Forge 47.4.10 | 17 | Compiled JAR and Electron installation fixture, simulated native heartbeat and frame handling |
| NeoForge | Minecraft 1.21.1, NeoForge 21.1.200 | 21 | Compiled JAR and Electron installation fixture, simulated native heartbeat and frame handling |

The Paper and Purpur builds use the same Companion JAR. Additional Minecraft versions and native clients require further live compatibility checks. [Test evidence](project/DEVELOPMENT-LEDGER.md)

## Install and verify

1. Back up the server, stop it, and confirm the startup software in **Software**.
2. In **Companion**, install or repair the matching integration. Preserve any application-specific configuration you need. Keep generated bridge configuration, tokens and backups private.
3. Start the server and wait for a heartbeat. Check the installed version, players and available metrics. Test a benign command on a disposable player before major operations.
4. Use displayed inventory actions on a compatible, online player with the appropriate DOAL permissions. Slot revisions prevent writes to a stale selection. Move operations have container and destination limits. Confirm quantities and check the server after a timeout.

## Consent and player view

Paper and Purpur use `/doalpov` to enable or revoke a server-side terrain preview. Forge and NeoForge use a separate player-side client mod for game framebuffer capture. Players press **F8**, accept the prompt and press **F1** to hide the HUD. Sharing pauses on menus and focus loss, and ends on revocation or disconnect. The viewer clears expired frames. Use the matching build on a test client and check opt-out before any production deployment. Native frame receipt is tested with fixtures. Live native capture remains open. [Native client setup](../companion-native/README.md)
