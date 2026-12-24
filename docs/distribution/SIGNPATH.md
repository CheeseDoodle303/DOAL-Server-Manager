# SignPath integration

The [Windows workflow](../../.github/workflows/windows-release.yml) builds source on GitHub-hosted Windows agents. It requires all four Companion JARs, packages Electron, optionally signs the application, creates the Squirrel installer from the same packaged directory, optionally signs the installer, runs packaged startup tests, and collects final checksums. Unsigned mode is the default. It never publishes a GitHub release automatically.

## Enrollment

Complete the [application packet](SIGNPATH-APPLICATION.md) and obtain Foundation approval first. Confirm whether DOAL's Electron-derived executable and Squirrel installer can be signed under this program. Upstream helper binaries, DLLs and third-party JARs are outside the proposed signing allowlist. A signed outer installer does not guarantee that every installed helper passes Smart App Control.

Install the SignPath GitHub App with access to this repository and link GitHub as the trusted build system. Configure two artifact configurations using [application.xml](../../.github/signpath/application.xml) and [installer.xml](../../.github/signpath/installer.xml), with slugs application and installer. Have SignPath validate both configurations against actual artifacts and enforce source repository, workflow, branch or tag, product name and version restrictions.

Set repository variables SIGNPATH_ORGANIZATION_ID, SIGNPATH_PROJECT_SLUG, SIGNPATH_POLICY_SLUG and SIGNPATH_CERT_SHA256. Independently confirm the certificate's SHA-256 fingerprint with the provider. Store only the scoped submitter token in the SIGNPATH_API_TOKEN environment secret. Never commit tokens or private keys.

The older make-signed-windows.ps1 script is a separate certificate-store signing route. It is not the Foundation workflow and must not be used to sign upstream runtime files with a Foundation identity.

Configure the signpath-release GitHub environment with the maintainer as required reviewer and appropriate protected release branches/tags. Keep mandatory manual approval enabled in the SignPath policy. Each build makes two signing requests, so both require approval. All preceding jobs must use GitHub-hosted runners. Review contributions, workflow changes and dependency updates before signing.

## Validation

Run unsigned mode first. Verify the four source-built Companions, installed runtime notices and source revision. Current Java builds still depend on remote repositories, a Paper snapshot and a Forge plugin version range. This is an auditable automated build, not a claim of byte-for-byte reproducibility. Pin/lock those Java resolutions before treating builds as reproducible.

Run signing mode only after configuration and eligibility are approved. Missing settings, rejected signatures, incorrect product metadata, absent timestamps or a mismatched signing certificate fail the build. Verify the signed application is retained inside the resulting installer and nupkg, and test install, launch, update, shortcuts and uninstall with Smart App Control enabled. Existing unsigned upstream helpers may require upstream signing or an agreed packaging solution. Do not bypass enforcement or sign upstream code without authorization.

Update the release version before publishing a replacement for 1.0.4. Generate checksums from the final signed artifacts and link the [Code signing policy](CODE-SIGNING.md) in every release description. Do not overwrite existing release files or describe unsigned mode as signed. The updater's Ed25519 metadata signature is separate from Windows Authenticode.

Documentation was prepared from [SignPath's GitHub integration](https://docs.signpath.io/trusted-build-systems/github) and [artifact configuration examples](https://docs.signpath.io/artifact-configuration/examples). Enrollment and an end-to-end successful signing run are still outstanding.

## Verified unsigned build

[GitHub Actions run 51533655579](https://github.com/CheeseDoodle303/DOAL-Server-Manager/actions/runs/51533655579) passed on source commit 4b6f754. It installed locked npm dependencies, passed TypeScript and all 137 regression tests, compiled all four Companions, packaged Electron, built and validated the Windows installer, passed isolated packaged startup/account setup/restart tests, collected checksums and uploaded unsigned artifacts. The earlier run exposed a PowerShell module availability issue in asset hashing, which was corrected using the existing .NET SHA-256 API. The successful rerun also completed Gradle cache cleanup.

Signing steps were intentionally skipped. This result demonstrates the unsigned source-build path. It does not demonstrate a SignPath signature, Foundation approval, or Windows 11 Smart App Control installation compatibility. No new GitHub release was published.
