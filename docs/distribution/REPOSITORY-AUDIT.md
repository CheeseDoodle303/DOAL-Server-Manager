# Repository publication audit

The audit covered the fetched remote branches and tags, the current tracked tree, historical object contents, and the working directory. Raw reports remain in ignored out/oss-audit and out/security-audit directories because they can contain local paths or other private metadata.

## Scope and results

- The original repository had 208 tracked files and 11 commits reachable from all refs. Gitleaks 8.30.1 scanned all reachable commit history and reported no credential matches.
- Git object inspection enumerated 977 blobs, 11 commits and 141 trees, including unreachable objects. All 470 text blobs/commit records were scanned. The single match was the public JDK java.security configuration property jdk.tls.keyLimits, not a credential.
- Another 517 binary blobs were identified, including unreachable local build/toolchain data. These are outside text-pattern scanning. Only reachable Git objects are sent during an ordinary branch push. Do not publish the local .git directory or a complete workspace archive.
- The workspace scan examined approximately 739 MB with a 10 MB per-file cap. Eight matches were classified as JDK/tooling examples or disposable Electron test-profile keys in ignored directories. Large generated artifacts were excluded by the scanner size cap. No claim of exhaustive inspection of binary payloads or encrypted files is made.
- Reachable text objects contained no credential filenames or developer home-directory paths. Third-party contact addresses and example addresses remain in license/source text where appropriate.
- Git author and committer metadata contains a personal email address. That is a publication decision even though no credential was found. The owner has been asked whether to retain it or prepare a separate publication history. No history rewrite or repository visibility change has occurred.
- The two tracked documentation screenshots were visually reviewed. They show generic server names and example C:/Minecraft paths, without account secrets. Tracked PNGs contain no text or EXIF metadata chunks.
- Ignored application profiles, configuration backups, toolchains, diagnostic logs, credentials and build outputs stay outside source publication. Existing key/certificate patterns and backup directories remain ignored.

## Licensing and provenance

The dependency inventory covers 296 npm lockfile packages with declared licenses. MIT is retained for DOAL-owned code. Third-party licensing and asset provenance are documented in the [license review](LICENSE-REVIEW.md). The maintainer confirmed the dog logo was generated with ChatGPT. Missing Electron installer and Squirrel license notices were added to the packaged notices.

The Paper JAR audit also identified Error Prone annotations bundled transitively with Gson. Their Apache-2.0 attribution was added. All 12 included Item Sprites images matched the upstream checksum-verified CC0 archive. The npm inventory does not stand in for the separate Java and packaged-runtime review.

## Repeating the source scan

Use the official Gitleaks distribution. The verified Windows scanner archive was version 8.30.1 with SHA-256 d29144deff3a68aa93ced33dddf84b7fdc26070add4aa0f4513094c8332afc4e. Fetch remote branches and tags first, then run the following from the source checkout, storing reports under ignored out/oss-audit.

```powershell
gitleaks git . --log-opts="--all --full-history" --redact --report-format json --report-path out/oss-audit/history-secrets.json
gitleaks dir . --max-target-megabytes 10 --redact --report-format json --report-path out/oss-audit/worktree-secrets.json
```

Review every finding privately. Do not add broad exclusions just to obtain a passing scan. Check commit identities, binary assets and unreferenced local objects separately. Never publish raw profiles or a workspace archive as a source release.

## Publication status

The repository remains private. Before changing visibility, the owner must decide how to handle the personal commit email. The maintainer has submitted the SignPath application directly. No duplicate application should be sent. A clean scanner report reduces risk but does not prove that no sensitive information exists. New preparation commits use the maintainer's GitHub noreply address.

Keep private account/profile data and raw scanner reports outside the repository. Re-run the history and worktree scans after further changes and before making source or releases public. The workflows, license inventory, signing configuration and policies should be reviewed with the final publication revision.

The follow-up scan through source commit 4b6f754 covered all 13 reachable commits and reported no credential matches. Preparation changes were also scanned before each commit. The unsigned hosted build passed on that revision. Signing is still untested, the Paper API linking review remains open, and the decision about public exposure of the historical commit email remains pending.
