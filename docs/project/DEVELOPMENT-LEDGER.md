# DOAL development ledger

## Release 13 publication | December 23, 2026

The private GitHub repository now has the unsigned 1.0.1 Windows x64 prerelease. The release records source commit `876a94d1183e827a1096f17713287f3513bbd6b0`. GitHub returned matching SHA-256 digests for the installer, portable ZIP, check file and source record. [GitHub prerelease](https://github.com/CheeseDoodle303/DOAL-Server-Manager/releases/tag/v1.0.1)

- Built from an archive of the tagged commit with an offline install of the locked Node dependencies. Verified application archive contents, the four Companion JARs, licenses and Squirrel manifest. Windows reports file and product version 1.0.1 and product name DOAL Server Management.
- The exact packaged executable passed first launch, owner setup, persistent sign-in, and native tray creation and preference restoration on restart with a disposable profile. The executable and Setup.exe are unsigned. Setup installation and uninstallation need a disposable Windows installation. Windows Sandbox was unavailable on this host.
- Rebuilt all four Companions. Real Paper 1.20.4 build 499 and Purpur 1.20.4 build 2176 passed inventory, equipment, Ender Chest, permission and terrain preview consent tests with a local client. Real Fabric 26.4.1 with Loader 0.20.1 reported live telemetry and stopped cleanly. Forge and NeoForge installation and bridge fixtures passed, with native client gameplay still outstanding.
- The npm advisory request remains subject to approval to transmit dependency metadata. The release does not enable unsigned updates. Public relay provisioning, cross-device internet testing, Discord delivery, publisher signing and a hosted upgrade remain deployment checks.

## Release 13 final assignment pass | December 23, 2026

- The authorized Windows run passed 19 stages, including TypeScript, the 118-case baseline with 11 additional cases at that checkpoint, the production renderer, five Electron smoke suites, both native Companion installers, desktop profiling, navigation retention, three UI scales, interactive forms and development startup.
- Final regression rerun after reconnect and update integration passed 137 cases, including all 118 original cases.
- Added background reconnect for remembered devices, bounded retry, relay connection reuse, serialized status refreshes and clean connection shutdown. Added signature and release binding to the GitHub updater and split checking from explicit application. Standalone update tests use a fixture signing key and native update events.
- Added a support-report export, bundled attribution texts, Windows product metadata, sanitized documentation captures and a release collection command. Stored the captures after visual inspection. Internal audit reports remain local.
- The 319 repeated UI captures passed the audit's width and label checks. This covers the 309 main captures across three scales plus 10 interactive captures. Existing live multiplayer results are recorded below.
- The separate npm advisory request was denied by automatic approval review because it would transmit the project dependency inventory to the registry. No registry audit pass is claimed. GitHub reports the designated repository is private.
- Signing identity, a publisher-held update key, public relay infrastructure, a real Discord destination and hosted install-to-install upgrade verification remain deployment inputs. Keep unsigned artifacts labeled as prerelease candidates.

## Release 13 current verification | December 23, 2026

This section supersedes the older checkpoint totals below. Release candidate 1.0.1 keeps the Electron application identity and advances the Squirrel version from 1.0.0. Public production distribution remains conditional on signing, feed hosting and installation testing. The [UI audit](UI-AUDIT.md) separates inspected surfaces from external and destructive flows.

### Test inventory

The original Release 12 TEST-RESULTS.txt has SHA-256 `51F235BDCF94290EBE7BF7E79EAE908C2D2DA8AC01A24CB1CECEA133D47DA121`. The distribution's apply.ps1 and recorded names resolved the discrepancy.

| Runner scope | Cases |
| --- | ---: |
| Original recorded names | 118 |
| Excluded by tests/*.test.mjs, account-security CommonJS | -5 |
| Excluded by that glob, 08g and 08h CommonJS permission suites | -7 |
| Two players.test.mjs additions | +2 |
| Historical narrower result | 108 |
| Restore all twelve CommonJS cases and include the separate monitor case | 121 |
| Three desktop updater and preference tests plus one relay preflight test | 125 |

All 118 historical names and all seven additions passed. The runner checks [the name inventory](../../tests/release12-inventory.json) against successful TAP cases. The monitor harness now resolves its scheduler import. No baseline cases were dropped. The initial TLS failures occurred under sandbox loopback restrictions. The authorized Windows rerun passed local TLS, relay, transfer, connectivity and revocation tests. A later native compatibility text regression was fixed and retested with the old assertion retained.

### Scope and current results

- [x] Preserved the startup shell, preload failure handling, bounded development retry and crash boundary. Tested owner setup in development. An earlier candidate passed direct packaged Windows startup and sign-in persistence after restart. The final candidate was blocked by Windows before the application could start. Verified recovery without a bridge in an isolated second window.
- [x] TypeScript, Vite, Node and Electron accounts, dashboard, player, lifecycle, diagnostics and Companion checks. The Electron suites use generated profiles and exercise fresh and repeated launches. Expected negative-path IPC errors appear in test logs.
- [x] Improved labels, native dialogs, keyboard focus, preferences, disabled states, server creation feedback, remote software details, console buffering, diagnostics and monitoring. Server-specific role and grant checks, invitation single use, protected player data and file traversal checks remain in place.
- [x] Built Paper/Purpur 1.1.0 with Java 17. Live Paper 1.20.4 build 499 and Purpur build 2176 with a connected local protocol client passed inventory, equipment, Ender Chest changes, permission redaction, stale revisions and audit checks. The test player toggled its own terrain sharing on and off. Captured viewer transitions. This is the terrain preview.
- [x] Built the Fabric 26.4.1 mod with Java 27 targeting Java 25. Real server with loader 0.20.1 connected, sent telemetry and stopped. Built Forge 1.20.1 / 47.4.10 on JDK 17 and NeoForge 1.21.1 / 21.1.200 on a checksum-verified JDK 21. Electron installed both compiled native JARs into fixtures and passed simulated heartbeat, frame and stop tests. Bridge heartbeats follow new snapshots, and the viewer clears stale, hidden or revoked frames.
- [ ] Native Forge and NeoForge gameplay with matching modded clients and F8 consent, actual framebuffer capture and full cross-version multiplayer coverage are still unverified. The native installer fixtures use a simulated selected installer and real mod JARs. Gradle reported no separate native Java test sources.
- [x] Local authenticated paired host/client, reconnect controls, disconnection, encrypted transfers, roles and relay tests. Relay config preflight checks key pairing, certificate dates, host coverage, port and allowed routes. Added a dedicated service unit and bounded rate tracking. See [relay operations](../../relay-service/README.md).
- [ ] No provisioned internet relay, public certificate, DNS endpoint, independent remote device or real Discord destination supplied. Public latency, firewall traversal, scale and Discord delivery remain open.
- [x] Clean staged-source checkout, npm ci, Squirrel make, package hash and size validation, all four bundled JAR comparisons and direct packaged startup. Earlier Code Integrity events 3033 and 3077 at 14:26 on December 22 named the prior out/doal-win32-x64/doal.exe and enterprise signing level. An earlier clean build launched under the existing policy. The later UI verification run passed 20 of 21 stages with packaged launch blocked. Code Integrity recorded 3033 and 3077 on December 23 at 01:29 and again at 01:31 for the final executable under policy 0283ac0f-fff1-49ae-ada1-8a933130cad6. Node reported spawn UNKNOWN, errno -4094. The blocked process never entered Electron. Development startup, both live client runs and separate interactive form tests passed. The final setup SHA-256 is `ff2e378d1e171506e1e15cf66c7efcf4b1aed4587b3c4b084e65cdd4361dc7ff`. The native Oxlint module was separately blocked by Application Control. No security setting was changed.
- [ ] The Windows executable and installer are unsigned. No current-user code signing certificate was available. Production checks require a valid matching signature, four JARs and an HTTPS feed. Verified rejected feed formats, update retry, coalescing, busy-server guard and settings rollback with a test updater. A signed installation, real hosted upgrade and rollback need release infrastructure and a disposable installation. The installer was never run over a user's installation.
- [x] Reproduction entry point is `npm.cmd run verify:windows -- --profile --ui --dev --package`. See the [build prerequisites and optional live fixtures](../../README.md). Local screenshot sets stay out of source control. Packaging products, historical backups and local handoff files are excluded.

### Performance measurements

Measured on this Windows host with Electron 45.8.2. The baseline preceded the performance changes. The after sample is the Windows verification run with the revised UI. The final standalone startup background style was tested separately. Actual timings fluctuate. Each column is a single run unless stated otherwise.

| Metric | Fresh before | Fresh after | Returning before | Returning after |
| --- | ---: | ---: | ---: | ---: |
| Main entry to observed dashboard row, ms | 334.90 | 339.11 | 297.65 | 335.29 |
| Idle sum of working sets, MiB | 443.02 | 441.64 | 443.14 | 439.98 |
| Idle process CPU sum, % | 0.228 | 0.070 | 0.121 | 0.021 |
| Dashboard to console DOM, ms | 32.56 | 19.70 | 23.38 | 20.74 |
| 1,200 IPC messages to last rendered line, ms | 56.54 | 45.07 | 57.23 | 39.65 |
| Filter to last line, ms | 6.20 | 6.40 | 8.40 | 6.50 |

[Electron harness](../../tests/profile.cjs) uses two stopped test servers and a visible window. Startup excludes process creation and test compilation. The fresh profile includes owner setup. Dashboard detection polls at 100 ms. Idle is the mean of seven one-second app.getAppMetrics samples. Shared pages can count more than once. Navigation and filtering observe DOM changes, not monitor presentation. CPU and memory differences need longer controlled sampling. The final startup samples were slower. No startup speed gain or leak-free soak is claimed.

- Load styles and app concurrently, defer server tools, and keep the startup guard. Vite index plus App JavaScript changed from 223.13 + 235.85 to 223.53 + 170.12 kB before compression. Eight repeated Java discoveries took 2,220.84 ms before and 268.60 ms after the bounded metadata cache. Custom flags still probe Java.
- Reduce history payloads, limit chart requests, reuse sample lookups, skip clean history writes, pause hidden polls, bound retained console text, snapshot per render and use stable row keys. A run immediately before the console snapshot adjustment measured 61.51 / 87.66 ms for fresh / returning bursts and 48.08 / 59.95 ms immediately afterwards. A slower timer batching experiment was discarded.
- [Authenticated loopback](../../tests/profile-io.mjs) for pairing plus 50 requests used 51 TLS handshakes before and 2 after per-client connection reuse. Median request latency moved from 2.000 to 0.341 ms and p95 from 2.559 to 0.533 ms. Certificate verification, request authorization and connection teardown remain enforced.
- Three 16 MiB archive cycles using mixed random and zero-filled data, with restored bytes checked, had median creation time 188.48 to 172.64 ms and extraction time 86.38 to 44.70 ms after reducing copying and changing compression buffers.
- [Transfer harness](../../tests/profile-transfer.mjs) alternates new versus reused sockets, three rounds per mode, 8 MiB plus 137 bytes and hash validation. Median upload was 63.14 to 70.79 MiB/s and download 62.26 to 63.02 MiB/s. These measure direct loopback on this host. Download gains varied across runs.

## Historical checkpoints

The following entries record earlier conditions and superseded results. Use the dated verification above for the current candidate.

## Earlier verification attempt — 2026-12-22

### Follow-on optimization

- Dashboard monitor sample lookup now builds one ID map per poll instead of scanning all samples for every server. A standalone Node synthetic comparison using 1,000 servers for 100 iterations measured 186.36 ms for repeated `find` and 6.71 ms for map construction plus lookup. This is a microbenchmark of the lookup pattern, not an application-wide latency or CPU measurement. TypeScript checking passed after the change.
- Companion POV frame polling now pauses when the window is hidden and refreshes when it becomes visible. At its 500 ms interval, the hidden-window request bound changes from up to 120 frame requests per minute to zero. Actual memory and CPU impact is unmeasured.

- A subsequent implementation reduced `useDirectory` status polling: the previous fixed 2-second timer issued up to 30 requests/minute even for a stopped server or hidden window. The new timer issues zero in those states and prevents overlapping requests. These are request-rate bounds from the code, not measured RAM/CPU or latency benchmarks. TypeScript checking passed and seven non-network player/Companion/statistics tests passed.
- `scripts/verify-windows.ps1` now runs TypeScript, Node regression, account, engine and Companion integration checks, with an optional Windows package build. Run it on a Windows host with loopback access. The shell's PowerShell execution policy blocked `npm.ps1`, while `npm.cmd run typecheck` passed; the script uses `cmd.exe` for npm commands.
- `git ls-tree HEAD tests` returned no tracked baseline tests, and the Release 12 backup has no documented 118-test manifest. The 118-to-108 discrepancy therefore remains an unverified comparison of unlike or undocumented inventories. No tests were removed in this change.

- The historical Release 13 checkpoint below reports 108 passing Node tests for `tests/*.test.mjs` in an environment with localhost access. That is a historical result, not a current pass. The asserted earlier 118-test total is not documented with a file list or test runner in this ledger, so its ten-test difference cannot be assigned reliably to removed tests. The current tree also contains `.test.cjs` files and Electron smoke runners outside that glob; totals from different runners are not directly comparable.
- A fresh `node --test tests/*.test.mjs` run was started here. Several automatic-connectivity tests failed while opening loopback TLS connections and the relay tests timed out. The run did not provide a passing regression result. These failures need a localhost-capable run before deciding whether they are environment restrictions or product defects.
- Application-wide idle RAM, idle CPU, startup, navigation, console and remote overhead were not measured in this attempt. No before-and-after performance claim is made. Installer, automatic updates, relay deployment, Companion compatibility and Windows Application Control remain unverified blockers.

## Release 13 checkpoint — 2026-12-22

### Urgent white-window regression

- The reported launch path was `npm start`. A cold first load reproduced a non-interactive window while Vite reoptimized dependencies. DevTools showed the Vite client connect, but React had not mounted. The original blank root provided no explanation. A stopped development server separately produced `ERR_CONNECTION_REFUSED`; a missing or stale preload bridge could fail before React mounted. The packaged renderer assets themselves were present and loaded from the relative file URL.
- The page now displays a dark startup status before React runs. Renderer initialization checks the desktop bridge and displays a readable failure with a reload button. A React error boundary catches render failures. The main window displays a recovery page when its initial load fails and uses a bounded retry on development loads that remain on the startup status. `ERR_ABORTED` from a canceled load is ignored so an ordinary reload does not revoke IPC access.
- The exact `npm start` path passed first-load owner setup in an isolated profile after the fix. The rebuilt packaged app archive passed owner setup, actual dashboard rendering and restart with persistent sign-in in a separate Electron desktop runtime. TypeScript checking and Windows packaging passed. The 108 Node tests in `tests/*.test.mjs` passed with localhost access; the sandboxed run had failed because its loopback policy returned `EACCES`.
- The Companion smoke runner initially failed because transpiled CommonJS modules still imported `.ts` filenames. Its import rewriting now targets the emitted `.js` files. A stale unsupported-server assertion was updated for the current Paper, Purpur, Fabric, Forge and NeoForge list. The full `npm run test:companion` suite then passed in both fresh and replay profiles.
- The engine smoke test needed the renamed Software version control and the expected confirmation dialog. After updating the test, `npm run test:engine` passed in fresh and replay profiles, including Java lifecycle, console, diagnostics, concurrent processes, force stop, custom Java and folder reconnection.
- Windows Application Control blocked direct launch of `out/doal-win32-x64/doal.exe` before Electron started. Setup.exe installation, direct packaged EXE interaction and signing remain unverified. No existing DOAL account or server profile was changed by these tests.

### Release 13 and performance status

- The requested Release 13 scope has been audited against the current code. Existing settings, update controls, remote management, backups, companion packaging and error handling remain in place. This checkpoint implements startup recovery. It does not certify the installer, automatic updates, relay deployment, full Companion matrix, or production readiness.
- No whole-app before-and-after CPU or memory benchmark was completed in this checkpoint. The earlier player analytics microbenchmark below remains the only recorded measured improvement. Further performance work requires representative idle, large-log and remote-client measurements before claims of improvement.
- The working tree already contained extensive uncommitted Release 12 code and historical patch backups. This checkpoint did not rewrite, reset, or commit that preexisting state; preserve it before any broad refactor.

## Earlier checkpoint — Phase 1 player management

- Fabric Companion 0.4.0 supports giving, moving and removing stacks in the 36 storage and hotbar slots. It checks player UUID, game mode, current slot contents and revision on the game thread. Repeated delivery uses the original command result. Both companion families show armor, offhand, Ender Chest, durability and stored and applied enchantments.
- DOAL records an inventory request before delivery and records a separate completion after the Companion acknowledges success. The host checks current account and server access before initial delivery. Player events carry a small set of fields. Detailed inventory snapshots are available only through the inventory-filtered status path.
- The Inventory tab now uses selected CC0 2D Minecraft sprites from Item Sprites and category artwork from SpritePilot. Item names remain available for items without supplied artwork and for distinguishing material variants. The repository records the artwork sources and license. [Item Sprites](https://modrinth.com/resourcepack/item-sprites) · [SpritePilot RPG Items](https://spritepilot.com/free-game-assets/items)
- Player history can chart active players or recorded session time over 7 or 30 days. World statistics show Minecraft playtime, deaths, mob kills and advancement totals separately from DOAL-recorded sessions. Daily totals clip sessions at local midnight.
- Paper 1.20.4 build 499 and Purpur 1.20.4 build 2176 passed with a Minecraft protocol client connected to real game servers. Fabric 26.4.1 passed the same inventory, permission and audit assertions with a simulated player provided by Carpet on the real game server. Both tested headless client versions stalled during the Fabric protocol translation configuration stage. A native Fabric client run remains the Phase 1 verification gate.
- Tests exercised all 68 slots in the UI, armor and offhand mapping, Ender Chest, stack count, durability, applied and stored enchantments, successful give, move and remove, stale revision rejection, inventory redaction and cross-server denial. Typechecking, the renderer build, the Companion regression smoke suite, 25 Node regression tests and the Windows package build passed. The packaged Companion JARs match the tested builds. Installer and packaged startup verification remain open.
- Performance is part of each phase. Player analytics now buckets only the local days a session overlaps, and switching the chart period reuses the sorted history. A synthetic 100,000-session benchmark reduced median 30-day aggregation from 9.25 ms to 1.98 ms with matching results. Whole-app CPU, memory and latency profiling remains in Phase 6.
- Phase 2 and the later phases remain pending. The existing remote management design below still applies. DOAL Companion is loopback-only.

### Phase 1 files

- The Fabric bridge, inventory operations and reproducible build are under companion-fabric. The Paper and Purpur companion changes are in companion-plugin. Both JARs were rebuilt.
- Desktop changes are in src/main.ts, src/accountBridge.ts, src/companion.ts, src/PlayerInsights.tsx, src/playerAnalytics.ts, src/playerInsights.css, src/inventoryIcons.ts and src/assets/inventory.
- Phase 1 regression coverage is in tests/live-player.cjs, tests/companionInventory.test.mjs and tests/playerAnalytics.test.mjs. The existing Companion runner also accepts --live-player and uses disposable server profiles. The client, third-party fixture mods and downloaded servers are test dependencies kept outside the shipped application.

## Previous checkpoint

## Accounts and desktop permissions

- Patch 05 was present in the source tree. It added the Accounts route but still relied on typed server IDs and offered only basic account creation and session revocation.
- The desktop now opens with owner setup or sign-in. If the installation is already signed in, DOAL opens the server workspace directly. The operating system account protects the saved sign-in through Electron safeStorage on Windows.
- The Accounts page supports profile edits, password changes, account creation, single-use invitations, account disabling, owner-confirmed deletion, per-server access, individual and bulk session revocation, and activity history. Invitation codes expire after seven days. Account sessions have no time limit and password changes and account disabling revoke them.
- The account store migrates the previous account list and session digests on its first durable update. It saves account, session and audit changes together and serializes writes in a single desktop instance. It shows up to 100 recent entries and retains the most recent 1,000. Previous versions of DOAL expect the legacy schema.
- The main process checks the exact application renderer URL and main frame, validates an authenticated account, and authorizes each desktop operation. Server lists, statuses, events and Companion data follow the current account's scope. Local launch overrides, file management, software and plugin installation, runtime configuration, automation and account administration require the owner. Delegated console commands carry the privileges of the Minecraft console, including commands provided by installed plugins.
- These accounts govern DOAL operations within a Windows profile. Other applications running as the same Windows user share that operating system boundary. Existing scripts, Java processes and plugin code also run under the Windows user. Revisit those boundaries before putting the management interface on a network. [Electron security guidance](https://www.electronjs.org/docs/latest/tutorial/security) and [Electron safeStorage semantics](https://www.electronjs.org/docs/latest/api/safe-storage).

## Player workspace and companions

- The Inventory tab displays armor, offhand, the 27 storage slots, the hotbar and the 27 Ender Chest slots together. It shows names, counts, details, enchantments and durability where available. Missing snapshots are displayed as unavailable. The UI uses short item labels with full names in slot details.
- Paper and Purpur reuse the Paper API 1.20.4 companion. The companion now reports latency, experience progress, deaths and active effects with its existing telemetry. Editing player storage uses server acknowledgement and revisions for move and remove operations, with confirmation before removal and an account audit entry after acknowledgement.
- The Fabric build uses Minecraft 26.4.1, Fabric Loader 0.20.1 and no Fabric API dependency. It adds read-only inventory, armor, offhand and Ender Chest plus the same additional player telemetry. Compatible Fabric installations can now install the Companion during server creation. The Forge package includes the Fabric and Paper JARs.
- Inventory editing remains limited to the Paper and Purpur player's 36 storage and hotbar slots. Fabric editing, a live test with an authenticated Minecraft player, and a live test on a Paper or Purpur server remain open. The account and parser smoke tests use isolated fixtures.

## Remote management design

DOAL currently uses a loopback listener for Minecraft Companion traffic. Host and remote-client modes, host registration, invitations between devices and remote connections are pending.

A managed remote deployment should use an outbound, mutually authenticated TLS connection from the host to a relay over port 443. The client should authenticate separately and the host should check every operation against the account and server scope. Use standard TLS libraries and per-installation host certificates. The relay should establish connectivity and forward authenticated traffic without gaining access to host credentials or server data. Keep the Minecraft Companion listener local and separate from remote management.

Register the host using an owner-approved, short-lived enrollment code and an installation identity. Bind invitations to the enrolled host and intended account. Use host-backed revocation for durable client sessions. Scope connection requests, subscriptions and rate limits by authenticated principal and host. Recheck permissions when reconnecting, delivering events, changing a permission or revoking a session. Version the request and event formats and bound queues and resume offsets.

Start with status and console reads. Before enabling lifecycle or writes, separate the host service from the desktop and Minecraft process privileges, confine native file handles to the registered roots, and exercise multi-client authorization and revocation races. Gate raw console commands and executable or configuration changes independently. Enabling remote access also requires transport, relay failure, rate-limit, credential rotation and cross-server streaming tests.

## Roadmap status

- The existing engine, console, player history, diagnostics, backups, monitoring, file management, software and automation remain in place. This pass exercised account and access controls, engine lifecycle, import and relinking, player history, backup integrity and restoration, and companion messaging.
- Remaining work includes delegated policies for host-sensitive features, remote management, a live player inventory editing test, item textures with verified distribution rights, full Paper and Purpur runtime verification, and automatic Companion updates for later Fabric versions.
- Open roadmap items include broader server software upgrades, version compatibility testing, automation triggers and retention, mod dependency installation and updates, accessibility and performance profiling, and release distribution. The optional player POV feature was outside this pass.

## Files changed in this pass

- Accounts and authorization live in account-security, src/accountBridge.ts, src/accountTypes.ts and src/desktopAuthorization.ts. IPC and process integration changed in src/main.ts and src/monitor.ts.
- The desktop UI changed in src/AccountPanel.tsx, src/accounts.css, src/App.tsx, src/ConsoleTools.tsx, src/CreateServer.tsx, src/CompanionPanel.tsx, src/PlayerInsights.tsx and src/playerInsights.css. Telemetry validation lives in src/companion.ts.
- Companion sources and the Fabric JAR changed under companion-plugin and companion-fabric. Forge resource configuration changed in forge.config.mts. Account, migration, startup, authorization, engine, player, companion and monitor tests were added or adapted under account-security and tests.

## Verification on Windows

- TypeScript checking and the production Vite build passed.
- Twenty-one Node tests passed across account and legacy session migration, launch options, player telemetry, repository downloads, backup integrity and restoration, and monitoring.
- Electron smoke tests passed for owner setup, invitation activation, account editing and deletion, password changes, logout, encrypted sign-in across two processes, session revocation, signed-out and cross-server denial, backup and file operations, and account page overflow at the minimum window size.
- Engine smoke tests passed for start, stop, restart, crash recovery, console streaming and history, custom Java, concurrent servers, folder creation and reconnection. Player smoke tests passed for history, notes, statistics and temporary bans.
- Companion tests passed for Paper fixture installation and rollback, loopback authentication, snapshot delivery, command queue and acknowledgement. A real Minecraft 26.4.1 server on Fabric Loader 0.20.1 and Java 27 started with the rebuilt mod, reported TPS and MSPT, and stopped gracefully. The test server contained no connected Minecraft players.
- Forge development startup and the packaged Windows executable both passed owner setup. The packaged executable also reopened the previously signed-in test profile. This verification used an application restart.
- Repository-wide lint and formatting checks still report existing issues across source and archived patch folders. There was no repository-wide reformat. Electron 45 reports deprecation of its synchronous safeStorage methods, which this update retains for compatibility with encrypted sign-ins made by previous DOAL patches.

The package uses the local Electron archive cache through the optional DOAL_ELECTRON_ZIP_DIR variable. The Fabric companion can be rebuilt with node companion-fabric/build.cjs and a local initialized Fabric 26.4.1 server directory.

The final Squirrel build produced out/make/squirrel.windows/x64/doal-1.0.0 Setup.exe. The immediately preceding Windows package passed the startup and encrypted restart smoke tests. After the final renderer change, Windows Application Control blocked the new packaged executable at process launch. The final Electron account smoke suite passed. Installation from Setup.exe was outside the verification run.
