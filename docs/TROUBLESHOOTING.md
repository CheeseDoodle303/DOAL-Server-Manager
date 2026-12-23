# Troubleshooting

[README](../README.md) · [User guide](USER-GUIDE.md)

## Startup and installation

| Symptom | Check |
| --- | --- |
| The app opens to a recovery screen | Use **Reload**. In a development checkout, make sure Vite started successfully and the preload built. For an installed release, verify the installer hash and installation directory before reinstalling. |
| Windows blocks the executable | Inspect its Authenticode signature and open **Event Viewer > Applications and Services Logs > Microsoft > Windows > CodeIntegrity > Operational**. The reported release environment recorded events 3033 and 3077 for unsigned binaries. Use the appropriate signed installer under your existing Windows policy. |
| Account or settings appear missing | Confirm the installation is reading its original DOAL user-data folder. Keep existing profile files and avoid resetting the owner or restoring only part of an account database. |
| Port or disk space error | Check free disk space, write access and whether any other process is using that port. Minecraft game and DOAL management listeners use separate ports. |

## Servers and Java

1. Open **Console > Launch settings** and verify the Java path and memory bounds. `UnsupportedClassVersionError` usually indicates Java older than the selected JAR requires. Choose the appropriate runtime for your server version and loader.
2. Check the startup JAR in **Software** and confirm it still exists. Reconnect a relocated server folder from its registration settings. Start manually once to review EULA acceptance.
3. Read **Historical logs and crash reports** for bind, loader, memory and dependency errors. Stop a crash loop, correct the configuration and launch manually before re-enabling retries.
4. If a software upgrade fails, inspect the listed recovery backup. Verify and export a safety copy before reverting software and worlds.

## Companion and players

- Check the exact Minecraft version, loader and compatible Companion. Stop the server before installing or repairing. Restart and wait for the heartbeat.
- If an inventory operation is rejected, refresh the player and slot, verify your grant, and ask the player to close any open inventory container. For modifications after a timeout, inspect the current slot and audit before trying again.
- For POV, verify that the player consented and is still online. Use `/doalpov` for a Paper/Purpur terrain preview. A supported native client uses F8 consent and hides its HUD with F1. [Compatibility and consent](COMPANION-COMPATIBILITY.md)

## Remote management

- Confirm the host is awake, running DOAL and using the expected private interface. A client on another machine needs a reachable private address or a ready relay.
- If enrollment fails, check for a typo, expired or replaced pairing bundle, invalid host-account password or mismatched fingerprint. Generate a fresh bundle and verify the fingerprint privately.
- If a remembered device loses access, check device expiry, revocation, the account's status and server assignment. Review the **Enrolled devices** list on the host. Keep server grants minimal when restoring access.
- If the relay never reports ready, check hostname, port, certificate validity and chain, route allowlist and service logs. A successful local preflight checks configuration. Verify the client path separately. [Relay deployment](RELAY-DEPLOYMENT.md)

## Backups, automation and updates

- If backup verification fails, preserve the archive and use another verified recovery point. Stop the server before restoring. Inspect the restore result and confirm the chosen world before launch.
- For a missed schedule or action-chain failure, inspect its last result and the host's current state. Make sure DOAL was running, the selected condition was satisfied and Java and EULA requirements were already met. Review the outcome before choosing **Run now**.
- If a Discord test fails, confirm the channel, token or webhook, and Discord-side permission and rate-limit status. Renew a credential through the existing settings if needed.
- If update controls are unavailable, check that the installed build has an update source configured. GitHub updates require an installed Squirrel build and a stable release, and private releases require a fine-grained token with read-only Contents permission for that repository. Wait for running servers and operations to finish before applying an update.

## Collect a support report

In **Settings**, choose **Export support report** and review the file before sharing. Include the DOAL version, exact error, expected action and whether the issue reproduces in a disposable profile. If you share additional logs, remove tokens, private file paths, invite codes, account data and personally identifying details.
