# DOAL Server Management

DOAL is an Electron desktop manager for local and remote Minecraft servers. Register an existing server folder or create a server, configure Java and software, assign server roles, manage players and files, schedule tasks, monitor activity and restore backups. The [development ledger](DEVELOPMENT-LEDGER.md) lists verified versions, performance measurements and release limitations.

## Build on Windows

Use a recent Node.js release with native TypeScript stripping and npm (tested with Node 26). From the repository root run `npm.cmd ci`. Gradle, JDKs, Minecraft files, game licenses and compiled Companions are separate prerequisites. Select the matching JDK through JAVA_HOME and PATH for each Gradle invocation.

| Artifact | Build command | Target |
| --- | --- | --- |
| Paper / Purpur | `gradle -p companion-plugin build` | Gradle 8.7, JDK 17, Paper API 1.20.4 |
| Fabric | `node companion-fabric/build.cjs "<initialized Fabric server>" "<JDK directory>"` | Minecraft 26.4.1, loader 0.20.1, JDK 25+ |
| Forge | `gradle -p companion-native/forge build` | Gradle 8.7, JDK 17, Minecraft 1.20.1 / Forge 47.4.10 |
| NeoForge | `gradle -p companion-native/neoforge build` | Gradle 8.10.2, JDK 21, Minecraft 1.21.1 / NeoForge 21.1.200 |

Run `npm.cmd start` for development. The startup screen creates an owner on first use. Keep the DOAL user-data folder, bridge configuration and configuration backups private. Use the existing owner and server registrations for upgrades. Back up worlds before changing software.

## Companion and remote access

Stop the server and select the matching JAR in Software. Use Companion to install or repair the integration. Review regenerated configuration before restarting, then check the heartbeat. Verify the server state before repeating a command that timed out. Inventory and Ender Chest changes require a compatible live Companion, permission, current slot revisions and the appropriate player state. A server plugin alone cannot capture a player's game screen. See [native client consent and build instructions](companion-native/README.md).

Use Remote management to select the host interface and pair authorized devices privately. Verify the fingerprint separately. For internet connectivity, follow the [private relay deployment instructions](relay-service/README.md). No public relay, webhook credential or update service is bundled.

## Verification and packaging

- `npm.cmd test` runs all Node suites and checks the [Release 12 inventory](tests/release12-inventory.json). Use `npm.cmd test -- --verbose` for individual names.
- `npm.cmd run verify:windows -- --profile --ui --dev --package` checks TypeScript, regression tests, Electron flows, development launch, profiling, Squirrel contents, signatures and packaged launch/restart. Run from a clean checkout with built Companions, loopback access and a Windows desktop. Use `--artifacts-only` to check existing outputs. The optional PowerShell wrapper delegates to the same verifier. The --ui option opens disposable test windows at 100%, 125% and 150% Electron scale factors and writes screenshots and control inventories beneath .cache. Keep these private since local paths, interfaces and device fingerprints can appear. Set DOAL_CAPTURE_LIVE=1 with a Paper or Purpur test player to include opt-in terrain preview tests.
- For live tests set DOAL_FABRIC_TEST_SERVER to an initialized test fixture. For Paper or Purpur set DOAL_PLAYER_SERVER to the test JAR, DOAL_PLAYER_EULA to an existing accepted EULA file and DOAL_PLAYER_PROTOCOL to the absolute path of an installed minecraft-protocol module. Use dedicated fixtures only. See [live player setup](tests/live-player.cjs) for other options. Native installation checks simulate bridge traffic. Test native clients and actual capture separately.
- `npm.cmd run profile` measures Electron, authenticated TLS, backups and verified transfers. Keep the desktop and CPU load comparable across runs.
- `npm.cmd run make` creates local development artifacts in `out`. For production use `npm.cmd run verify:windows -- --production --profile` with all four builds, DOAL_SIGN_THUMBPRINT identifying the Windows signing certificate, and DOAL_UPDATE_FEED set to the HTTPS Squirrel directory without credentials, query or fragment. Use a clean release workspace. The production check requires matching trusted signatures on the application and setup executable.
- Publish the signed installer and versioned package to the controlled feed before publishing RELEASES. Test a real upgrade from the previous signed version on an isolated Windows profile. Automatic checks are opt-in under application settings. Do not disable Application Control or change policy to run a blocked artifact.
