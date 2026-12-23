# DOAL user guide

[README](../README.md) · [Remote management](REMOTE-MANAGEMENT.md) · [Troubleshooting](TROUBLESHOOTING.md)

## Install and sign in

1. Download a Windows x64 installer from [GitHub Releases](https://github.com/CheeseDoodle303/DOAL-Server-Manager/releases). Check its SHA-256 checksum and signature against the release notes. Launch DOAL after installation.
2. Create the owner account on first launch. Keep its credentials private. Sign in with that account on later launches or redeem an invitation with the username and code supplied by the owner.
3. Open **Settings** to choose a default server directory, theme, accent, interface scale and dashboard widgets. Set up Windows notifications, the system tray and launch at sign-in where supported. Keep your application data and server files backed up separately.

## Dashboard and activity

- Open a server card or go to **Servers** and search by name. Cards show status and selected monitoring data. Lifecycle actions depend on your permissions.
- Use the bell to review alerts, mark them read or dismiss them. Notification category preferences control which alerts you see.
- Read per-server history and metrics in **Monitoring**. A missing reading is unknown. A local TCP result describes the host's local connection only. Friends connecting over the internet still need game network access.

## Create or register a server

1. Open **Servers > New server**. Enter a name, pick software and choose a Minecraft or loader version. Choose whether to install the bundled Companion when that option appears.
2. Alternatively, select **Add existing** and pick the existing server root, which normally contains the server JAR, world folders and `server.properties`.
3. Open **Software** and choose **Use at startup** for the intended JAR when multiple versions are present. Minecraft servers and loaders require different Java versions. Select Java in **Console > Launch settings**.
4. Set memory to leave room for Windows and other servers. Use a memory preset or set minimum and maximum values. The JVM tuning field accepts the options listed in the panel. Save launch settings.
5. Select **Start**. If DOAL displays the Minecraft EULA, read it and decide whether to accept. Follow the console to verify that the server has completed startup.

In **Settings**, use the registration section to rename a server, reconnect its folder after moving it, or remove it from DOAL. Removing a registration leaves the underlying files in place. Stop the server before changing its folder.

## Server lifecycle and console

- Select **Stop** for a graceful shutdown and wait for saves. Use **Restart** to stop and start with the chosen launch settings. **Force stop** terminates the process after confirmation and can lose unsaved changes.
- In **Launch settings**, enable crash retries only if you want automatic restarts. Choose the delay and retry limit. Stop cancels a scheduled restart. Read the last error before manually retrying.
- Enter a command and press **Enter** or select **Send**. Use the arrow keys to recall recent input. Tab completes a unique supported suggestion. Enable on-disk history only on profiles where stored command text is appropriate.
- Open the saved commands section to store a named command or an alias. Select an entry to place the text in the command field for review before sending. Remove obsolete entries or clear history when needed.
- Search or filter standard output, errors and warnings. Toggle timestamps and auto-scroll, pause the view, clear its buffer or export visible output. **Historical logs and crash reports** opens bounded previews of plain and compressed logs.

![DOAL console for a disposable example server](images/console.png)

## Software, mods and plugins

1. In **Software**, select the provider and load versions. Choose a release, stop the server and install it. Many downloads install alongside existing JARs. Review provider checks, Java requirements and dependency changes before selecting a startup target.
2. Use the upgrade controls for supported layouts. Review the last recovery point before choosing **Rollback last upgrade**. Rollback uses the pre-upgrade backup and may replace matching files, including world data. Export a fresh backup if you need to keep intervening changes.
3. In **Mods & Plugins**, select the correct folder for the loader. Import local JARs or search **Browse Modrinth** for matching releases. Review dependencies, the installed update list and repository history. Finish each mutation before starting the server.
4. In the server **Settings** tab, edit supported `server.properties` values and save them before restarting. If the file has yet to be generated, complete one server start and stop first.

## Players and moderation

1. Open **Players** to search the directory, select a player and review profile tabs. Use **Statistics** and **History** for gameplay and session details. Results depend on the server records and Companion telemetry available to DOAL.
2. Add a note from the player profile and save it. Review player analytics and choose a time window or export where displayed.
3. Use the **Access** and moderation controls for bans, temporary bans, whitelist entries and operator access where supported. Check the username or UUID, duration and reason before confirming. Review the resulting moderation history.
4. Run live actions from the player or **Companion** panel after a heartbeat appears. Use the controls offered by your loader and DOAL permissions, such as heal, feed, change game mode and teleport. After a timeout, check the player's actual state before repeating an action.

## Inventory, Ender Chest and shared views

1. Stop the server and install the compatible integration from **Companion**. Start the server and wait for an online heartbeat. Select an online player and open the inventory.
2. Choose an item or slot in the inventory, equipment or Ender Chest. Use the displayed actions to give an item, move a stack or remove it. Review quantities and confirm destructive changes. Refresh when DOAL reports that the slot revision changed.
3. A player may need to close their in-game container before you can edit. Native integrations require an empty destination within the supported container for a move. Live permission and server checks apply to every operation.
4. For Paper or Purpur, the player runs `/doalpov` to share a reconstructed terrain preview and runs it again to stop. For matching Forge and NeoForge clients, the player installs the client mod, presses **F8**, accepts sharing and uses **F1** to hide the HUD. Choose the consenting player and open the viewer. The player ends sharing with **F8** or by disconnecting. See exact targets and verification status. [Companion compatibility](COMPANION-COMPATIBILITY.md)

## Worlds, seeds and backups

1. Stop the server and open **Worlds**. Select an existing world to view detected metadata and choose it as the startup world. Use import, export, duplicate or rename when permitted. Confirm archive actions carefully.
2. To generate a world, enter a new folder name under the world controls and configure a seed. Leave the seed blank for random generation. Start the server to generate the world. A configured seed applies only to a new world.
3. In **Backups**, choose a full server or supported world scope, provide a recognizable name and description, then create a backup. Verify it and export the archive to separate storage. Apply retention only after checking the backups it will archive.
4. To restore, stop the server and select a verified backup. For an imported archive, verify its integrity and inspect it before choosing Restore. Read the overwrite scope and confirm. DOAL prepares a recovery point before replacing matching data. Validate the restored world before starting regular play.

## Files and archives

1. Open **Files**. Use the breadcrumbs to navigate, filter the current folder or search the server. Select an item to see the permitted actions.
2. Stop the server before writing. Create, import or rename items. Export files or folders to a separate local destination. Review confirmation prompts before archiving selected entries.
3. Open a supported text file to edit it. Review unsaved changes, use Find or Replace as needed, and save. Reload an externally modified file before applying your changes again.
4. Select **Compress .tar.gz** to create an archive. Select a compatible archive and **Extract archive** to create a new folder. Inspect the extracted files before moving them into place.

## Settings, permissions and remote sessions

- Under **Accounts > Profile**, update the username or change the password. A password change revokes sessions. Review **Sessions** and revoke sessions you no longer use. **Activity** records recent administrative actions.
- As the owner, use **Accounts > People** to create or invite a user. Configure a server role under the server's **Permissions** and grant access only to the intended account. To customize a linked account, enable its role override, choose grants and save the assignment.
- In **Remote management**, start the host or connect to one. Configure private network or relay connectivity, enroll each device once, and revoke it when access ends. Friends receive the servers and actions permitted by the host account. [Host and client setup](REMOTE-MANAGEMENT.md)

## Automation, alerts and Discord

1. Open **Automation > Scheduled tasks**. Choose the first action, local date and time, and optional repeat interval. Enter text for announcements or commands. Keep credentials out of task text.
2. Add actions to a chain when needed. Save the schedule, then check the next run and recorded result. Chains stop on failure. Review tasks that ran while you were away before retrying.
3. In **Health & automation**, configure threshold alerts using the measured metric and required consecutive samples. Set an event rule, condition, actions and cooldown. Use a condition and cooldown appropriate to the workload. Keep DOAL running for host-side monitoring and automation.
4. Expand **Discord relay** and configure your bot token, server ID and text channel ID. Select the events to send. Enable inbound messages only if needed and enter the allowlisted user IDs. Check Discord-side permissions and use **Post server status** to verify outbound delivery.
5. For one-way delivery, configure **Discord webhooks** with a private webhook URL and desired categories, then use **Send test**. Inform players before relaying their chat. Disconnect the integration when you no longer need it.

## Updates and support

Configured Windows installations can check for updates under **Settings**. Once the update is ready, stop active servers and complete pending operations before choosing **Install and restart**. For a build without a feed, check the GitHub release page for available installers and follow their upgrade instructions.

**Settings > Export support report** writes a JSON file with versions, resource totals and activity flags. It excludes names, paths, logs and credentials. Review anything you plan to share. **Application data** and **Diagnostic logs** open local directories for owner review. [Troubleshooting](TROUBLESHOOTING.md)
