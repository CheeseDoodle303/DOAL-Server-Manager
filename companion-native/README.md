# DOAL native Companions

| Minecraft | Loader build | JDK | Gradle |
| --- | --- | --- | --- |
| 1.20.1 | Forge 47.4.10 | 17 | 8.7 |
| 1.21.1 | NeoForge 21.1.200 | 21 | 8.10.2 |

Select the appropriate installed JDK and Gradle version for each target. Run `gradle -p companion-native/forge build` or `gradle -p companion-native/neoforge build` from the project root. The optional build.ps1 wrapper accepts -Loader, -Jdk and -Gradle. Use a trusted toolchain with access to the loader repositories. Only install successful outputs from the corresponding build/libs directory. See the [ledger](../docs/project/DEVELOPMENT-LEDGER.md) for actual verification depth.

Stop the managed server, select the matching installer JAR in Software and install Companion. Keep the loopback configuration and server token private. Players who want to share their game view install only the matching mod JAR in their own modded client. Normal management works without sharing.

Press F8 in game, review the prompt, accept, then use F1 to hide the HUD. Select the online player in Companion and open the viewer. Press F8 again to revoke sharing. Disconnect clears consent. Capture pauses on menus, focus loss and visible HUD. Only the game view is sampled, at about 0.8 frames per second. Frames expire within three seconds. Capture does not include desktop or audio. Paper and Purpur provide a terrain preview.

Native actions include telemetry, same-container inventory and Ender Chest operations, heal, feed, kick, gamemode, same-dimension teleport, announcements and save. Slot changes require current revisions, an empty destination where applicable and no open container. The native bridge does not implement OP or whitelist actions. Validate native gameplay and consent on disposable worlds with matching clients before deployment.
