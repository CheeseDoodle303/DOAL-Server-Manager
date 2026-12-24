# Security

## Supported release line

Use the latest version approved for your installation. Published Windows releases through DOAL 1.0.4 are unsigned, and Windows Smart App Control has blocked the 1.0.4 installer. Do not disable Windows security to run it. Check release notes for signing, installation and update verification status. [GitHub Releases](https://github.com/CheeseDoodle303/DOAL-Server-Manager/releases) · [Code signing policy](docs/distribution/CODE-SIGNING.md)

## Report a vulnerability

Use **Security > Report a vulnerability** in the GitHub repository if private reporting is enabled. Otherwise contact the repository owner privately before opening a public issue. Include the affected DOAL version, affected operation, expected authorization, observed behavior and a minimal reproduction using disposable data. Keep passwords, tokens, private keys, account databases, pairing bundles and real server data out of the report. [Repository security page](https://github.com/CheeseDoodle303/DOAL-Server-Manager/security)

## Operate securely

- Create a separate account for each friend. Grant only required actions on assigned servers. Review and revoke unused devices and sessions. Protect the installation owner account and the Windows user running DOAL.
- Verify the host fingerprint out of band before pairing. Share short-lived pairing bundles privately. Use a private LAN or VPN, or a managed DOAL relay with a trusted TLS certificate. Keep the Companion bridge and host-only management interfaces private. [Remote management](docs/REMOTE-MANAGEMENT.md)
- Keep app data, server configuration backups and logs private. Store copies of backups securely and test restores. Review support reports and diagnostic attachments before sharing.
- Verify release checksums and signatures before deploying. Use a trusted Windows signing identity and a pinned update source. Keep release signing keys offline or in controlled signing storage. [Building and updates](docs/BUILDING.md)
- Review server plugins and mods before installation. They execute with the privileges of the Minecraft process. Use disposable server worlds and separate profiles for testing backups, access and update recovery.

## Verification scope

The project checks local authorization and session revocation, paired TLS, relay and transfer behavior, archive and file safeguards, Companion authentication and Windows launch recovery. The private relay and hosted updater also depend on the operator's deployment and trust configuration. See the verification record for live and fixture boundaries. [Development ledger](docs/project/DEVELOPMENT-LEDGER.md)
