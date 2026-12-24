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

## Publication status

The repository remains private. Before changing visibility, the owner must decide how to handle the personal commit email and confirm source ownership and public release approval. SignPath contact identity and terms acceptance are separate pending decisions. A clean scanner report reduces risk but does not prove that no sensitive information exists.

Keep private account/profile data and raw scanner reports outside the repository. Re-run the history and worktree scans after further changes and before making source or releases public. The workflows, license inventory, signing configuration and policies should be reviewed with the final publication revision.
