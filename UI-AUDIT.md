# DOAL desktop UI audit

Windows, December 23, 2026. The visual run used the actual Electron main process, isolated generated profiles, the built renderer and real IPC. The original logo and dark theme were retained. A screenshot confirms a rendered state. Only the actions explicitly described below were exercised. No production account, server, invite, webhook or world was used.

## Reproduction and evidence

Run `npm.cmd run verify:windows -- --ui --profile --dev --package` after the builds described in README. Use `node tests/run-companion.cjs --ui-audit --actions` after the renderer build for the separate interaction pass. The live player option requires an initialized fixture, a previously accepted EULA and the local protocol module. Set DOAL_CAPTURE_LIVE=1 only for a disposable test player. The UI harness captures local images and control metadata in .cache. These may include account labels, local paths, interfaces and fingerprints. Keep the evidence private.

| Electron scale | Minimum content | Normal content | Maximized content | Captures used |
| --- | --- | --- | --- | ---: |
| 100% | 834 x 535 | 1184 x 735 | 2560 x 1307 | 111 |
| 125% | 840 x 546 | 1188 x 744 | 2048 x 1042 | 99 |
| 150% | 840 x 548 | 1190 x 748 | 1707 x 863 | 99 |
| Separate form and recovery run | | | | 10 |
| Paper and Purpur live player runs | | | | 10 |

The outer windows were 850 x 600, 1200 x 800 and Windows maximized. These runs use Electron's device scale factor and check devicePixelRatio. No Windows desktop setting was changed. One later 150% run retained the normal size at the minimum step. Added explicit size checks and repeated that pass. The table uses the corrected pass. All 329 selected captures had no positive document-width overflow and no unlabelled controls flagged by the harness heuristic. Contact sheets and individual screenshots were inspected to diagnose overlap and style issues. The automated checks do not establish full screen-reader or WCAG compliance.

## Repeat verification

The Release 13 completion pass repeated 111, 99 and 99 captures at 100%, 125% and 150% Electron scaling and 10 independent interactive form captures. The 319 captures had zero positive document-width overflow and zero controls flagged by the label heuristic. Reviewed representative contact sheets and the actual dashboard and console images for the documentation. The capture harness replaces disposable machine paths in the two documentation views.

## Inspection checklist

| Surface | Evidence and actions |
| --- | --- |
| First launch, sign-in and errors | Created owner, tried invalid credentials, signed in as restricted member, opened invitation form, and forced a missing preload in an isolated recovery window. Verified keyboard focus and reload. |
| Dashboard and notifications | Viewed count cards, per-server history, local port control, compact mode, activity banner, unread dropdown, mark read, dismiss and account menu. Separate lifecycle tests exercise actual server processes. |
| Servers and onboarding | Searched for a match and no results, reviewed long names and paths, opened the create dialog, loaded software versions and closed it. No writes to the user's default storage. |
| Console and diagnostics | Opened launch options, retry controls, JVM and memory settings, historical logs, aliases and history. Measured 1,200 lines and searched the last entry. Engine tests cover custom Java, start, stop, concurrent processes, force stop and reconnection. |
| Players | Inspected directory, search, overview, inventory, statistics, history, notes, access and effects. Navigated profile tabs with arrows. Saved notes, tested a long player name and reviewed the restricted member experience. |
| Inventory, Ender Chest and POV | Live Paper and Purpur rendered 68 slots. Selected equipment and an Ender Chest item. Checked permission denials, move, remove, give, stale revisions and audit. Opened viewer before test-player consent, checked a rendered terrain preview and its removal after opt-out. Native frame receipt and revocation were simulated. |
| Worlds and backups | Inspected empty world, import and setup controls, backup scope, compressed library, retention and restore warnings. Separate tests exercise backup, restore, validation, rollback and hostile paths using test files. |
| Mods, plugins and software | Inspected provider selector, selected JAR, update controls, search, repository history, plugin and mod lists and Companion install controls. Exercised real server integrations and native JAR installation. |
| Files and editor | Long filename, actions, root, empty folder, folder and file creation, editor, find, replacement, dirty state and save. Verified the saved contents. Inspected a native Replace All confirmation through Windows accessibility controls. The repeatable draft test simulates both answers to that exact prompt. |
| Server configuration and permissions | Inspected registration, settings, grants and assignments. Created a role through its form. Integration checks cover role assignment, preventing removal while assigned, account isolation and invitations. |
| Automation, monitoring and Discord | Reviewed history ranges, charts, metrics, thresholds, recovery settings, scheduler, action chain, operation history and both Discord panels. Credentials were left blank. |
| Accounts | Reviewed profile, password form, people, account creation, invite, sessions and activity. Generated a disposable invitation, verified code length, and cleared the screen before capture. Integration tests cover redemption and rejection of reuse. |
| Remote management | Opened client and host, diagnostics and relay settings. Paired a real authenticated loopback session and opened remote console, players, worlds, backups, files, Companion, software and monitoring. Stopped the test listener, used reconnect and inspected interrupted state. |
| Application settings and updates | Inspected theme, scale, accent, categories, folder, tray, diagnostics and update availability. Switched light and dark themes, saved and restored preferences, checked persisted sign-in. The updater event tests use a test double. |
| Keyboard and sizing | Escape closes the account menu and remote dialog. Verified focus return, modal entry, profile arrow keys and recovery focus. Checked minimum, normal and maximized windows and the three scale factors above. |

## Corrections and limits

Moved remote access from a floating control covering file and backup actions into the navigation header. Kept signed-out access. Standardized dark inputs, selectors, fieldsets, scrollbars, disabled and focus states. Reduced wasted space above server controls. Kept remote action labels together for long filenames. Added a readable software list with technical details preserved. Limited chart height, displayed the last value, added accessible names and separated the history and notes defaults. Viewer permission denial now ends polling. Fixed the pre-stylesheet recovery screen background and reload focus.

Open checks include physical monitors at different OS scale settings, assistive technology, all native picker and menu popups, every destructive confirmation, external Discord delivery, real internet relay and second-device recovery, hosted update download and restart, and native modded client capture. No claim is made that every possible button, hover tooltip, operating system surface or failure combination was exercised.
