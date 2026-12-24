# Privacy policy

This policy describes the DOAL desktop application and optional Companion and relay components. It is prepared for maintainer review before public distribution.

## Local information

DOAL stores server paths, settings, local account records, password hashes, permissions, device and session records, logs and operational history on the computer running it. Features can also access worlds, server properties, installed plugins and mods, backups, player identifiers and inventory information. Authentication secrets and remote connection credentials require protection alongside the Windows account and application data directory. Some credentials use Electron's operating-system-backed secure storage. Backups and exported files may contain sensitive data.

DOAL does not require a maintainer-hosted user account. The reviewed source contains no advertising or independent analytics SDK. Local diagnostics and support reports should be reviewed before the user shares them. Reports submitted to GitHub are processed under [GitHub's privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).

## Network features

Requests for server software, Java requirements, loader metadata and plugins or mods contact the relevant providers. These providers receive connection information such as the requesting IP address and request metadata. Downloads can involve Microsoft/Mojang, PaperMC, Purpur, Fabric, Forge, NeoForge, Modrinth and their hosting services. A network feature can continue operating automatically after an operator enables it.

Optional update features contact the configured update service or GitHub. A private-release access token, if supplied, authorizes those GitHub requests. Automatic update preferences default to off in the reviewed source. Update configuration and behavior depend on the build and saved preferences.

Remote management exchanges server status, accounts, commands and selected files with the host or relay selected by the operator. Saved connections may reconnect automatically. The operator controls relay deployment and its logging and retention. Optional Discord integration and webhooks send configured status, notifications or commands to Discord. Disable these integrations and revoke their credentials when they are no longer needed.

Native Companion game-view sharing requires the player's explicit in-game consent. In the reviewed implementation, capture pauses on menus, lost focus or visible HUD, excludes desktop and audio, and frames expire within approximately three seconds. Sharing can be revoked with F8 and disconnect clears consent. Player status, position and inventory information used for administration are distinct from optional game-view sharing. Server operators are responsible for informing players about their server's data practices.

## Third-party policies

Third-party service operators apply their own terms and privacy practices. Review the policies for the services you use, including [Microsoft](https://privacy.microsoft.com/privacystatement), [GitHub](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement), [Discord](https://discord.com/privacy), [Modrinth](https://modrinth.com/legal/privacy), [PaperMC](https://papermc.io/privacy), [Fabric](https://fabricmc.net/privacy/), and any selected server, download, webhook or relay provider. This list identifies affected services and does not assert that DOAL controls their processing.

## Control and retention

Use DOAL's preferences to disable optional updates and integrations, revoke sessions and devices, stop servers and sharing, and remove saved connections. Deleting an account does not necessarily delete server logs or backups. Windows uninstall removes application components but may leave user data, server folders, logs and backups. Review and delete those separately when appropriate. Deleting local records does not delete copies already sent to other systems.

DOAL's maintainer does not set retention periods for independently operated servers, relays, Discord or other third-party services. Contact the applicable operator about those records. Do not post passwords, tokens, private keys, server archives or account databases in public issues. Use the [security reporting guidance](../../SECURITY.md) for sensitive reports.
