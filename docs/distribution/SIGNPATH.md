# SignPath integration

The [Windows workflow](../../.github/workflows/windows-release.yml) automatically builds source on GitHub-hosted Windows agents for application changes pushed to main and version tags. Documentation-only branch pushes are skipped. Manual unsigned builds remain available. It requires all four Companion JARs, packages Electron, optionally signs the application, creates the Squirrel installer from the same packaged directory, optionally signs the installer, runs packaged startup tests, and collects final checksums. Unsigned mode is the default. It never publishes a GitHub release automatically.

## Review and activation

The maintainer has already submitted the application. Do not submit another. Track its status in the [review record](SIGNPATH-APPLICATION.md) and wait for Foundation approval before enabling signing. Confirm whether DOAL's Electron-derived executable and Squirrel installer can be signed under this program. Upstream helper binaries, DLLs and third-party JARs are outside the proposed signing allowlist. A signed outer installer does not guarantee that every installed helper passes Smart App Control.

Install the SignPath GitHub App with access to this repository and link GitHub as the trusted build system. Configure two artifact configurations using [application.xml](../../.github/signpath/application.xml) and [installer.xml](../../.github/signpath/installer.xml), with slugs application and installer. Have SignPath validate both configurations against actual artifacts and enforce source repository, workflow, branch or tag, product name and version restrictions.

After Foundation approval, set SIGNPATH_APPROVED to true and configure repository variables SIGNPATH_ORGANIZATION_ID, SIGNPATH_PROJECT_SLUG, SIGNPATH_POLICY_SLUG and SIGNPATH_CERT_SHA256. Independently confirm the certificate's SHA-256 fingerprint with the provider. Store only the scoped submitter token in the SIGNPATH_API_TOKEN environment secret. Never commit tokens or private keys.

The older make-signed-windows.ps1 script is a separate certificate-store signing route. It is not the Foundation workflow and must not be used to sign upstream runtime files with a Foundation identity.

Configure the signpath-release GitHub environment with the maintainer as required reviewer and appropriate protected release branches/tags. Keep mandatory manual approval enabled in the SignPath policy. Each build makes two signing requests, so both require approval. All preceding jobs must use GitHub-hosted runners. Review contributions, workflow changes and dependency updates before signing.

## Validation

Unsigned builds use exact Node and Java toolchain versions, pinned GitHub Actions and Gradle versions, dependency lockfiles and checksum verification metadata. Paper uses an immutable timestamped API coordinate and checksum because Gradle represents unique snapshot versions inconsistently in lockfiles. Forge uses a fixed plugin version. Fabric compile inputs are pinned by SHA-256.

ForgeGradle's locally generated mapped compile JAR has a separate committed content fingerprint. Every ZIP entry name, directory flag and file content hash is included in that fingerprint, and the verification task runs before Java compilation. This permits archive timestamp/compression differences while rejecting changed entry contents. Only this exact generated artifact uses that content check. Downloaded artifacts retain Gradle's byte-level checksum checks.

The unsigned workflow compiles and packages twice, then compares every Companion JAR and every packaged application file. A payload mismatch fails the build. REPRODUCIBILITY.json also reports whether the complete installer and Squirrel package match. Packaging metadata and signing timestamps may differ, so full installer byte identity must be read from the report and must not be assumed. These checks use the same hosted runner and pinned toolchains, and do not establish cross-machine reproducibility.

Portable ZIPs use a sorted entry list and the source commit timestamp through Windows' standard ZIP library. Source file timestamps and contents are preserved. The workflow compares complete ZIP hashes, checks every extracted file against the original payload, and runs startup/account setup/restart tests on the extracted portable application. Collection checks that the final ZIP matches the verified result for the same source commit.

SOURCE.txt and BUILD-PROVENANCE.json accompany the release files. They record the exact commit/tree, source timestamp, workflow run, runner image, toolchain versions, input lockfile hashes, output hashes and reproducibility results. SHA256SUMS.txt covers the binaries and these records. Verify provenance against the GitHub workflow rather than treating a self-reported JSON file as an independent signature.

Run signing mode only after configuration and eligibility are approved. Missing settings, rejected signatures, incorrect product metadata, absent timestamps or a mismatched signing certificate fail the build. Verify the signed application is retained inside the resulting installer and nupkg, and test install, launch, update, shortcuts and uninstall with Smart App Control enabled. Existing unsigned upstream helpers may require upstream signing or an agreed packaging solution. Do not bypass enforcement or sign upstream code without authorization.

Update the release version before publishing a replacement for 1.0.4. Generate checksums from the final signed artifacts and link the [Code signing policy](CODE-SIGNING.md) in every release description. Do not overwrite existing release files or describe unsigned mode as signed. The updater's Ed25519 metadata signature is separate from Windows Authenticode.

Documentation was prepared from [SignPath's GitHub integration](https://docs.signpath.io/trusted-build-systems/github) and [artifact configuration examples](https://docs.signpath.io/artifact-configuration/examples). Foundation approval, account configuration and an end-to-end successful signing run are still outstanding.

## Verified unsigned build

[Automatic push build 51544576344](https://github.com/CheeseDoodle303/DOAL-Server-Manager/actions/runs/51544576344) passed on source commit 556d4b3937ed6bbf10427a350c8548f687aeffda. It passed TypeScript and all 140 tests, compiled all four Companions from verified inputs, packaged Electron, built the installer, and passed startup/account setup/restart checks for both the original packaged application and the extracted portable application. Final checksums, source provenance and unsigned build artifacts were uploaded. This verifies automatic builds without a manual dispatch.

Two builds on that runner produced byte-identical results for all four Companion JARs, all 80 packaged application files and the complete portable ZIP. Both ZIPs had SHA-256 a994d22064e128fac53e68559b4cc7acce9df790cdf624f92f7923146d0053d4, and extracted contents matched the original payload. The complete Squirrel installer and nupkg were **not byte-identical**. Their container nondeterminism remains unresolved; the result establishes reproducible application and portable payloads on the same runner, not fully reproducible installers or cross-machine builds. The uploaded REPRODUCIBILITY.json records both successes and differences.

Signing was disabled and no SignPath request was submitted. Hosted startup tests do not replace installation testing with Windows 11 Smart App Control. The existing unsigned 1.0.4 installer remains subject to the previously observed block. No security setting was disabled and no replacement release was published.

### Earlier baseline

[GitHub Actions run 51533655579](https://github.com/CheeseDoodle303/DOAL-Server-Manager/actions/runs/51533655579) passed on source commit 4b6f754. It installed locked npm dependencies, passed TypeScript and all 137 regression tests, compiled all four Companions, packaged Electron, built and validated the Windows installer, passed isolated packaged startup/account setup/restart tests, collected checksums and uploaded unsigned artifacts. The earlier run exposed a PowerShell module availability issue in asset hashing, which was corrected using the existing .NET SHA-256 API. The successful rerun also completed Gradle cache cleanup.

Signing steps were intentionally skipped. This result demonstrates the unsigned source-build path. It does not demonstrate a SignPath signature, Foundation approval, or Windows 11 Smart App Control installation compatibility. No new GitHub release was published.
