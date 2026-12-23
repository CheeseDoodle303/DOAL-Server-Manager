# DOAL development roadmap (historical)

For current implementation, verification and open deployment requirements see the [development ledger](DEVELOPMENT-LEDGER.md).

## Release 13 distribution checklist

The release candidate is DOAL 1.0.1. The detailed backlog retains earlier project requirements. For current verification, see the [development ledger](DEVELOPMENT-LEDGER.md) and [visual audit](UI-AUDIT.md).

- [x] Preserve the original 118-case regression inventory and rerun Windows integration against disposable profiles.
- [x] Exercise main interfaces at 100%, 125% and 150% Electron scaling and publish sanitized dashboard and console captures.
- [x] Connect remembered remote clients at startup and reuse authenticated relay connections. Verify reconnect and grants with local test hosts.
- [x] Implement signed GitHub update staging and explicit installation. Verify signatures, lengths, hashes and the busy-server guard with fixtures.
- [x] Document setup, operation, compatibility, security, performance and deployment requirements.
- [x] Publish the private Windows x64 prerelease with installer, portable ZIP, verified SHA-256 hashes and the source commit record. Verify the packaged launch, persistent owner sign-in and tray preference using disposable profiles. [Release 13](https://github.com/CheeseDoodle303/DOAL-Server-Manager/releases/tag/v1.0.1)
- [ ] Provision an internet relay and use a second device to verify remote connectivity under real network conditions.
- [ ] Verify matching native clients with live Forge and NeoForge worlds, capture and consent.
- [ ] Verify Discord delivery and hosted installed-to-installed updates with real deployment credentials.
- [ ] Validate a Windows installation and uninstallation under a trusted signing identity. Code signing and update publication keys are deployment inputs.
- [ ] Run a registry dependency audit with approval to send the dependency inventory to npm.

## Phase 1 audit and verification

Checked items have evidence for the stated scope. Open items include existing code awaiting integration or runtime tests. The detailed backlog below retains the requested scope.

- [x] Baseline and updated TypeScript checks, local Gradle build against Paper API 1.20.4 and Vite renderer build.
- [x] Hidden Electron test through the React Companion tab, preload and main IPC. Verified JAR installation, metadata display, update and configuration backups in temporary directories.
- [x] Verified a second Electron launch accepts the same plugin configuration. Verified rejection of missing and cross-server credentials, mismatched IDs and unsupported server names.
- [x] Verified heartbeat metrics and inventory rendering, stable retry IDs, session isolation, save acknowledgment, timeout and offline display using an HTTP fixture.
- [ ] Live Paper and Purpur tests with actual players. Check join/leave, inventory, permissions, canceled actions, performance, command deduplication during lost responses and reload. The Java implementation compiles but these live behaviors remain unverified.
- [x] Forced a configuration rename failure during update and verified that the prior JAR and YAML survived.
- [x] Built the Windows x64 package in `out/phase1-check`. The resource hash matches the built JAR and the ASAR contains only the app bundle and package metadata.
- [ ] Run the packaged installer workflow on clean Windows. Confirm real server software from metadata, including renamed JARs. Filename detection is provisional.
- [ ] Verify recovery after process termination during writes and after credential loss. Review credential storage, backup access and rotation before distribution.

## Phase 2 implementation and verification

Run `npm.cmd run typecheck`, `node --test tests/launch.test.mjs` and `npm.cmd run test:engine` with Java and javac on PATH. Run `npm.cmd run test:companion` for bridge regressions. The Electron tests use generated server folders and isolated profiles.

- [x] Ran two Java fixtures simultaneously. Checked custom Java selection, cancellation and confirmation of force-stop, continued operation of the other process and reconnection to a moved folder. The test replaces native dialog responses.

- [x] Per-server memory, JVM tuning and Java selection are connected to the console and stored in the application profile. JVM arguments are restricted to supported tuning flags. The Java requirement check uses provider metadata for matching downloads, when available.
- [x] Created an isolated registration through a test picker, changed its name and removed the registration while preserving the folder.
- [x] Exercised version selection, rejected an incorrect checksum, streamed a valid fixture JAR, rejected overwrite and retained the active JAR across Electron launches. The provider response was local.
- [x] Started a Java echo process from the UI, verified the configured processor count, rejected invalid restart options before stopping the running server, restarted and stopped it. Exit code 42 exercised crash detection, cancellation, one automatic retry and retry exhaustion.
- [x] Sent commands through the console and exercised keyboard recall and opt-in disk history. Read a compressed log, verified bounded output and a Java troubleshooting hint, and rejected an unrelated file.
- [x] Added console filtering, pause, timestamps, scroll control, export and saved command and alias controls. These controls need additional interactive coverage.
- [ ] Verify Vanilla, Paper, Purpur and Fabric with live providers and real server builds. Test Java compatibility where metadata is missing, updates on filesystems without hard links, and installation of additional software types.
- [ ] Complete outstanding engine tasks below, including process recovery and configuration duplication. Test the real EULA flow manually. No Minecraft server was launched in the fixture tests.

## Repository findings by phase

| Phase | Current evidence | Remaining work |
| --- | --- | --- |
| 1 | The old installer and loopback bridge had no React consumer. Port changes, shared renderer credentials and destructive polling were repaired. The plugin now captures Bukkit state on the server thread. | Finish the live and packaged checks above. |
| 2 | Launch settings, recovery, software, console and diagnostics are integrated. | Finish live compatibility and outstanding engine checks above. |
| 3 | Players, lists and Companion controls have UI. History, analytics, notes and temporary bans have backend code. | Verify persistence, connect analytics and complete safe inventory features. |
| 4 | World switch, backups, restore and properties have screens. General file management and world operations are partly IPC-only. | Test integrity, interrupted restores, symlinks and recovery before adding destructive UI. |
| 5 | Local plugin files and server properties have screens. Metadata scanning is separate. | Add repository integration, compatibility checks, scheduling and automation. |
| 6 | Dashboard and system stats exist. | Verify process metrics and implement notification, networking and Discord workflows. |
| 7 | Multiple preload operations lack consumers. | Map each remaining IPC handler to a tested workflow and improve empty/error states. |
| 8 | Context isolation, sandbox and some path guards exist. | Review IPC origins, CSP, storage, concurrency, logs and performance across the app. |
| 9 | Forge makers, fuses and a Companion resource are configured. | Verify installer, updates, signing, licensing, attribution and clean-machine behavior. |

## Detailed backlog

## 1. Server Management Engine

- [ ] Create new Minecraft servers.
- [ ] Import existing Minecraft servers.
- [ ] Automatically detect server software and Minecraft versions.
- [ ] Support Vanilla, Paper, Spigot, Purpur, Fabric, Forge, and NeoForge.
- [ ] Automatically download supported server software.
- [ ] Install and update server software.
- [x] Select active server JAR files.
- [ ] Detect installed Java versions.
- [ ] Validate Java compatibility.
- [x] Configure custom Java executable paths.
- [x] Configure minimum and maximum RAM.
- [x] Configure JVM arguments.
- [ ] Support startup presets.
- [ ] Support custom startup commands.
- [x] Start, stop, restart, and force-stop servers.
- [x] Manage multiple servers simultaneously.
- [x] Detect unexpected server shutdowns.
- [x] Automatically restart crashed servers when enabled.
- [x] Configure restart delays and retry limits.
- [ ] Recover server process information when possible.
- [ ] Display server uptime.
- [x] Rename servers.
- [ ] Add server descriptions and icons.
- [x] Reconnect moved server folders.
- [ ] Duplicate server configurations.
- [x] Remove servers without deleting their files by default.
- [ ] Provide clear startup and shutdown diagnostics.
- [ ] Handle Minecraft EULA acceptance properly.

## 2. Main Dashboard

- [ ] Display all managed servers.
- [ ] Show running, stopped, starting, stopping, and error states.
- [ ] Display online player counts.
- [ ] Display server uptime.
- [ ] Display Minecraft version and server software.
- [ ] Quick start, stop, and restart controls.
- [ ] Live system CPU usage.
- [ ] Live system RAM usage.
- [ ] Disk usage.
- [ ] Per-server CPU and RAM usage.
- [ ] Server resource usage graphs.
- [ ] Network usage statistics where available.
- [ ] TPS and MSPT monitoring through compatible integrations.
- [ ] Player activity graphs.
- [ ] Recent server activity feed.
- [ ] Recent crashes and warnings.
- [ ] Backup status.
- [ ] Companion plugin connection status.
- [ ] Customizable dashboard widgets.
- [ ] Useful empty states and loading states.

## 3. Advanced Server Console

- [x] Real-time console output.
- [ ] Standard output and error stream handling.
- [x] Command input.
- [x] Command history.
- [x] Keyboard navigation through previous commands.
- [ ] Command autocomplete where supported.
- [ ] Minecraft command suggestions.
- [ ] Saved commands.
- [ ] Custom command aliases.
- [ ] Favorite commands.
- [ ] Console search.
- [ ] Log filtering.
- [ ] Error and warning highlighting.
- [ ] Configurable timestamps.
- [ ] Automatic scrolling toggle.
- [ ] Pause console display.
- [ ] Clear console display.
- [ ] Copy selected output.
- [ ] Export console logs.
- [x] Open historical logs.
- [ ] Inspect crash reports.
- [x] Detect common startup errors.
- [x] Provide useful troubleshooting suggestions.
- [ ] Efficient rendering of large console histories.
- [ ] Limit memory consumption from console output.

## 4. Advanced Player Management

### Player directory

- [ ] Real-time online player list.
- [ ] Offline player directory.
- [ ] Player search.
- [ ] Player sorting and filtering.
- [ ] Minecraft usernames.
- [ ] Player UUIDs.
- [ ] Player head icons.
- [ ] First seen and last seen.
- [ ] Current online status.
- [ ] Current session duration.
- [ ] Total playtime.
- [ ] Previous sessions.
- [ ] Player activity timeline.
- [ ] Player notes.
- [ ] Player statistics.
- [ ] Player advancements.
- [ ] Player moderation history.

### Player administration

- [ ] Kick players.
- [ ] Ban and unban players.
- [ ] Temporary bans.
- [ ] Ban reasons.
- [ ] Ban expiration.
- [ ] Manage whitelist.
- [ ] Enable and disable whitelist.
- [ ] Grant and remove operator status.
- [ ] Manage operator levels where supported.
- [ ] Integrate with permission plugins such as LuckPerms where supported.
- [ ] Display permission groups.
- [ ] Assign and remove permission groups.
- [ ] Record administrative actions.

### Live player controls

Use the Companion plugin or another supported integration where necessary.

- [ ] Heal players.
- [ ] Feed players.
- [ ] Change game modes.
- [ ] Give items.
- [ ] Manage experience levels.
- [ ] Apply and remove potion effects.
- [ ] Teleport players.
- [ ] Teleport players to other players.
- [ ] Teleport players to coordinates.
- [ ] Display player coordinates.
- [ ] Display current dimensions.
- [ ] Display health, hunger, armor, and experience.
- [ ] Save frequently used teleport destinations.
- [ ] Execute supported player-specific administrative commands.

### Inventory management

- [ ] View player inventories.
- [ ] Display item icons.
- [ ] Display item quantities.
- [ ] Display item metadata.
- [ ] Display enchantments.
- [ ] View armor slots.
- [ ] View offhand items.
- [ ] View Ender Chest contents.
- [ ] Edit supported inventory contents.
- [ ] Add and remove items.
- [ ] Move items between supported slots.
- [ ] Provide confirmations for destructive inventory changes.
- [ ] Prevent inventory corruption.
- [ ] Handle offline inventory access only when safe and supported.

### Player observation

- [ ] Provide supported spectator and follow-player functionality.
- [ ] Explore a legitimate client-side companion mod for optional player-view streaming.
- [ ] Require clear authorization for player-view streaming.
- [ ] Do not claim that a server-side Paper plugin can render a player's actual screen.
- [ ] Clearly identify which features require additional client-side software.

### Optional fun administration tools

- [ ] Send titles and subtitles.
- [ ] Play in-game sounds.
- [ ] Display particles.
- [ ] Send announcements.
- [ ] Create harmless effect presets.
- [ ] Include permission controls and cooldowns.
- [ ] Avoid destructive or abusive actions.

## 5. Player Analytics

- [ ] Total unique players.
- [ ] Current online players.
- [ ] Peak concurrent players.
- [ ] Daily and weekly activity.
- [ ] Average session duration.
- [ ] Total playtime.
- [ ] Most active players.
- [ ] Recently active players.
- [ ] New and returning players.
- [ ] Player retention statistics.
- [ ] Join and leave history.
- [ ] Historical player count graphs.
- [ ] Searchable activity records.
- [ ] Export analytics data.

## 6. World Management

- [ ] Automatically discover Minecraft worlds.
- [ ] Detect Overworld, Nether, and End dimensions.
- [ ] Display active worlds.
- [ ] Display world folder sizes.
- [ ] Display available world information.
- [ ] Create new worlds.
- [ ] Import existing worlds.
- [ ] Export worlds.
- [ ] Duplicate worlds.
- [ ] Rename worlds where supported.
- [ ] Switch active worlds.
- [ ] Delete worlds with explicit confirmation.
- [ ] Configure world seeds.
- [ ] Configure world generation settings.
- [ ] Configure difficulty.
- [ ] Configure world borders where supported.
- [ ] Manage multiple worlds through compatible plugins.
- [ ] Create per-world backups.
- [ ] Restore individual worlds.
- [ ] Prevent unsafe world modifications while a server is running.

## 7. Backup and Recovery System

- [ ] Create manual server backups.
- [ ] Name backups.
- [ ] Add backup descriptions.
- [ ] Display backup creation dates.
- [ ] Display backup sizes.
- [ ] Display included file counts.
- [ ] Support full-server backups.
- [ ] Support world-only backups.
- [ ] Support configurable backup destinations.
- [ ] Scheduled automatic backups.
- [ ] Daily, weekly, and custom schedules.
- [ ] Backup retention policies.
- [ ] Automatic cleanup of expired backups.
- [ ] Automatic backups before server updates.
- [ ] Automatic backups before world changes.
- [ ] Backup integrity verification.
- [ ] File checksum verification.
- [ ] Backup progress indicators.
- [ ] Backup cancellation where safe.
- [ ] Restore backups.
- [ ] Restore progress indicators.
- [ ] Restore confirmation dialogs.
- [ ] Recovery from interrupted restores.
- [ ] Prevent incomplete backups from appearing successful.
- [ ] Prevent unrelated files from being overwritten.
- [ ] Use safe staging and rollback mechanisms.

## 8. Mods and Plugins Management

- [ ] Detect installed mods.
- [ ] Detect installed plugins.
- [ ] Display names, versions, authors, and descriptions.
- [ ] Display file sizes.
- [ ] Read JAR metadata.
- [ ] Detect duplicate mods and plugins.
- [ ] Detect missing dependencies where metadata supports it.
- [ ] Detect known incompatibilities where possible.
- [ ] Check Minecraft version compatibility.
- [ ] Check mod loader compatibility.
- [ ] Install local JAR files.
- [ ] Remove mods and plugins.
- [ ] Enable and disable mods and plugins.
- [ ] Update mods and plugins.
- [ ] Search Modrinth.
- [ ] Search Hangar.
- [ ] Integrate other legitimate repositories where supported.
- [ ] Display project icons and descriptions.
- [ ] Display available versions.
- [ ] Download compatible releases.
- [ ] Verify downloaded files where possible.
- [ ] Install dependencies when supported.
- [ ] Display installation progress.
- [ ] Provide update notifications.
- [ ] Prevent unsafe changes while servers are running.
- [ ] Support plugin configuration editing.

## 9. DOAL Companion Plugin

The existing Java Companion plugin and Electron Companion Bridge must be inspected and completed.

- [ ] Automatically install the bundled Companion plugin.
- [ ] Automatically generate per-server configuration.
- [ ] Detect supported server software.
- [x] Display installed plugin version.
- [x] Display connection status.
- [x] Display heartbeat status.
- [ ] Automatically reconnect.
- [x] Maintain a stable connection configuration across application restarts.
- [ ] Securely authenticate plugin connections.
- [x] Use server-specific credentials where practical.
- [ ] Prevent unauthorized connections.
- [x] Keep local connections restricted to loopback by default.
- [ ] Implement reliable command acknowledgments.
- [x] Implement command timeouts.
- [ ] Implement safe retry handling.
- [ ] Prevent duplicate command execution.
- [ ] Support structured command responses.
- [ ] Synchronize live player information.
- [ ] Synchronize player events.
- [ ] Synchronize player inventories.
- [ ] Synchronize server performance metrics.
- [ ] Support administrative player actions.
- [ ] Support TPS and MSPT reporting.
- [ ] Support server announcements.
- [ ] Support server save requests.
- [ ] Support plugin updates.
- [ ] Gracefully shut down the bridge.
- [x] Bundle the compiled plugin JAR in packaged DOAL releases.
- [ ] Verify plugin compatibility across supported Minecraft versions.
- [ ] Document which features require Paper or compatible server software.

Do not expose authentication tokens in logs or unnecessarily in the renderer.

## 10. Server File Manager

- [ ] Browse server directories.
- [ ] Display files and folders.
- [ ] Navigate using breadcrumbs.
- [ ] Display file sizes.
- [ ] Display modification dates.
- [ ] Search files.
- [ ] Sort files.
- [ ] Create files.
- [ ] Create folders.
- [ ] Rename files and folders.
- [ ] Delete files and folders.
- [ ] Copy and move files.
- [ ] Import files.
- [ ] Export files.
- [ ] Support drag-and-drop imports.
- [ ] Edit text files.
- [ ] Syntax highlighting.
- [ ] JSON editing.
- [ ] YAML editing.
- [ ] Properties file editing.
- [ ] Validate supported configuration formats.
- [ ] Detect unsaved changes.
- [ ] Confirm destructive operations.
- [ ] Prevent directory traversal.
- [ ] Prevent unauthorized access outside the selected server.
- [ ] Handle symbolic links safely.
- [ ] Prevent unsafe modifications to active server data.
- [ ] Display file operation progress.

## 11. Server Configuration

- [ ] Graphical server.properties editor.
- [ ] Advanced raw configuration editor.
- [ ] Server name and MOTD.
- [ ] Maximum players.
- [ ] Server port.
- [ ] Difficulty.
- [ ] Game mode.
- [ ] Online mode.
- [ ] Whitelist settings.
- [ ] PvP settings.
- [ ] Spawn protection.
- [ ] View distance.
- [ ] Simulation distance.
- [ ] World seed.
- [ ] World generation settings.
- [ ] Resource pack settings.
- [ ] Command block settings.
- [ ] Flight settings.
- [ ] RCON configuration with secure credential handling.
- [ ] Server startup arguments.
- [ ] Java executable configuration.
- [ ] Memory allocation.
- [ ] Startup command presets.
- [ ] Environment variables.
- [ ] Automatic restart settings.
- [ ] Scheduled restart settings.
- [ ] Validate configuration values.
- [ ] Indicate settings that require a restart.
- [ ] Preserve unknown configuration properties.

## 12. Server Scheduling and Automation

- [ ] Schedule server startup.
- [ ] Schedule server shutdown.
- [ ] Schedule restarts.
- [ ] Schedule backups.
- [ ] Schedule console commands.
- [ ] Schedule announcements.
- [ ] Recurring tasks.
- [ ] One-time tasks.
- [ ] Custom schedules.
- [ ] Enable and disable individual tasks.
- [ ] Display upcoming tasks.
- [ ] Display previous task results.
- [ ] Record task failures.
- [ ] Retry failed tasks where appropriate.
- [ ] Prevent conflicting operations.
- [ ] Provide graceful cancellation.

## 13. Discord Integration

- [ ] Connect a Discord bot.
- [ ] Securely store bot credentials.
- [ ] Configure Discord server and channels.
- [ ] Minecraft-to-Discord chat relay.
- [ ] Discord-to-Minecraft chat relay with permissions.
- [ ] Player join and leave notifications.
- [ ] Server startup notifications.
- [ ] Server shutdown notifications.
- [ ] Server crash notifications.
- [ ] Restart notifications.
- [ ] Backup notifications.
- [ ] Server status embeds.
- [ ] Online player count.
- [ ] Server uptime.
- [ ] Configurable notification categories.
- [ ] Automatic reconnection.
- [ ] Rate limiting.
- [ ] Discord permission checks.
- [ ] Optional authorized server administration commands.
- [ ] Clear integration setup instructions.

## 14. Network and Connectivity

- [ ] Display local server address.
- [ ] Display configured server port.
- [ ] Detect port conflicts.
- [ ] Test local server connectivity.
- [ ] Display connection instructions.
- [ ] Detect relevant firewall issues.
- [ ] Explain LAN and internet hosting requirements.
- [ ] Support configurable server binding addresses.
- [ ] Provide secure remote management only when explicitly enabled.
- [ ] Use authenticated and encrypted remote connections.
- [ ] Never automatically expose management interfaces to the internet.
- [ ] Do not automatically weaken firewall protections.
- [ ] Provide connection diagnostics.

## 15. Notifications and Activity Center

- [ ] In-app notifications.
- [ ] Optional Windows desktop notifications.
- [ ] Server startup and shutdown alerts.
- [ ] Crash alerts.
- [ ] Backup completion alerts.
- [ ] Backup failure alerts.
- [ ] Player activity alerts.
- [ ] Plugin update alerts.
- [ ] Server software update alerts.
- [ ] Companion connection alerts.
- [ ] Configurable notification preferences.
- [ ] Notification history.
- [ ] Read and unread states.
- [ ] Dismiss individual notifications.
- [ ] Clear notification history.
- [ ] Links from notifications to relevant application sections.

## 16. Application Settings

- [ ] Light and dark themes.
- [ ] Custom accent colors.
- [ ] Interface scaling.
- [ ] Sidebar preferences.
- [ ] Default server storage location.
- [ ] Default backup location.
- [ ] Default Java executable.
- [ ] Default memory allocation.
- [ ] Notification preferences.
- [ ] Startup behavior.
- [ ] Optional minimize to system tray.
- [ ] Optional launch on Windows startup.
- [ ] Confirmation preferences.
- [ ] Update preferences.
- [ ] Diagnostic settings.
- [ ] Import and export application settings.
- [ ] Reset settings with confirmation.
- [ ] About page.
- [ ] Application version information.
- [ ] Open application data folder.
- [ ] Open diagnostic logs.

## 17. User Interface and Design

Maintain the existing DOAL visual identity while improving consistency and usability.

- [ ] Professional desktop application appearance.
- [ ] Consistent typography.
- [ ] Consistent spacing.
- [ ] Consistent iconography.
- [ ] Clear visual hierarchy.
- [ ] Responsive layouts.
- [ ] Collapsible sidebar.
- [ ] Server navigation.
- [ ] Organized server management tabs.
- [ ] Reusable buttons.
- [ ] Reusable cards.
- [ ] Reusable tables.
- [ ] Reusable dialogs.
- [ ] Reusable form controls.
- [ ] Context menus.
- [ ] Tooltips.
- [ ] Search interfaces.
- [ ] Progress indicators.
- [ ] Loading skeletons.
- [ ] Helpful empty states.
- [ ] Accessible error messages.
- [ ] Confirmation dialogs.
- [ ] Toast notifications.
- [ ] Keyboard navigation.
- [ ] Keyboard shortcuts.
- [ ] Accessible contrast.
- [ ] Efficient rendering of large player lists and logs.
- [ ] No placeholder controls presented as working features.
- [ ] No unnecessary visual clutter.

## 18. Performance Optimization

- [ ] Reduce Electron memory usage where practical.
- [ ] Avoid unnecessary renderer processes.
- [ ] Avoid unnecessary React rerenders.
- [ ] Lazy-load expensive application sections.
- [ ] Virtualize large console histories.
- [ ] Virtualize large player lists.
- [ ] Limit retained log data.
- [ ] Use bounded caches.
- [ ] Clean up event listeners.
- [ ] Clean up timers.
- [ ] Avoid unnecessary polling.
- [ ] Prefer event-driven updates.
- [ ] Move expensive operations away from the renderer.
- [ ] Stream large files.
- [ ] Stream backup operations where practical.
- [ ] Avoid loading large files entirely into memory.
- [ ] Prevent UI freezes.
- [ ] Monitor application resource usage.
- [ ] Optimize application startup time.
- [ ] Keep application installation size reasonable.
- [ ] Exclude development-only Java and Gradle files from production builds.

## 19. Security and Reliability

- [ ] Keep Electron context isolation enabled.
- [ ] Keep Node integration disabled in the renderer.
- [ ] Maintain an appropriate Content Security Policy.
- [ ] Validate all IPC inputs.
- [ ] Restrict IPC operations to authorized application contexts.
- [ ] Use strongly typed IPC contracts.
- [ ] Avoid arbitrary filesystem access.
- [ ] Prevent path traversal.
- [ ] Prevent command injection.
- [ ] Avoid unsafe shell execution.
- [ ] Securely store credentials using appropriate OS-backed mechanisms.
- [ ] Never log passwords or authentication tokens.
- [ ] Validate downloaded files.
- [ ] Handle network failures.
- [ ] Handle corrupted configuration files.
- [ ] Use atomic file writes where practical.
- [ ] Prevent concurrent operations from corrupting data.
- [ ] Add operation locks.
- [ ] Add cancellation and timeout handling.
- [ ] Add structured application logging.
- [ ] Handle unexpected application crashes.
- [ ] Preserve user data during upgrades.
- [ ] Provide safe recovery mechanisms.
- [ ] Audit dependencies for security issues.
- [ ] Do not introduce unnecessary external services or telemetry.

## 20. Windows Distribution

- [ ] Configure the application name as DOAL Server Management.
- [ ] Create a professional application icon.
- [ ] Configure Windows executable metadata.
- [ ] Configure application versioning.
- [ ] Build a Windows installer.
- [ ] Bundle required application resources.
- [x] Bundle the compiled Companion plugin.
- [ ] Exclude unnecessary development files.
- [ ] Configure installation and uninstallation.
- [ ] Preserve user settings during updates.
- [ ] Preserve Minecraft server data during uninstallation by default.
- [ ] Implement a reliable update mechanism.
- [ ] Verify packaged application behavior.
- [ ] Verify the Companion plugin installer in packaged builds.
- [ ] Test installation on a clean Windows environment when available.
- [ ] Prepare release documentation.
- [ ] Prepare licensing and third-party attribution information.
- [ ] Prepare the application for code signing.

## 21. Testing and Quality Assurance

- [x] TypeScript type checking.
- [ ] Linting.
- [ ] Unit tests for critical utilities.
- [ ] IPC integration tests.
- [ ] Server lifecycle tests.
- [ ] File manager safety tests.
- [ ] Backup integrity tests.
- [ ] Restore recovery tests.
- [ ] Companion authentication tests.
- [ ] Companion command execution tests.
- [ ] Configuration validation tests.
- [ ] Renderer error handling tests.
- [ ] Test multiple simultaneous servers.
- [ ] Test invalid and missing server directories.
- [ ] Test corrupted configuration files.
- [ ] Test unexpected server crashes.
- [ ] Test failed downloads.
- [ ] Test interrupted operations.
- [ ] Test packaged application behavior.
- [ ] Verify existing functionality after every major implementation phase.
