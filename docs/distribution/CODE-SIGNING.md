# Code signing policy

DOAL's published Windows releases are currently unsigned. The maintainer has submitted the SignPath Foundation application and it is under review. No SignPath certificate or signing approval has been granted.

If the project is accepted and signing succeeds, the release attribution will be “Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org).” This is a proposed attribution, not a statement about current releases.

The repository owner is [CheeseDoodle303](https://github.com/CheeseDoodle303). Proposed committer, reviewer and signing approver roles are assigned to that account, subject to the owner's confirmation. External contributions require review. GitHub and SignPath accounts used for these roles must have multi-factor authentication enabled. Every signing request requires manual approval in SignPath.

Windows builds originate from the official repository through GitHub-hosted Actions. The workflow uploads each artifact before requesting a signature. Signing is limited to explicitly approved DOAL executables with matching product names and release versions. Upstream DLLs and Squirrel components are not submitted for signing under DOAL's identity. Electron-derived executable and installer eligibility must be confirmed with SignPath before enabling production signing.

Returned signatures, timestamps and certificate fingerprints are verified before release collection. A successful build alone does not establish that an artifact is signed or compatible with Smart App Control. Installation, startup, updates and removal must be tested with Windows security enabled before publication.

See the [privacy policy](PRIVACY.md), [integration guide](SIGNPATH.md), [license review](LICENSE-REVIEW.md) and [Foundation terms](https://signpath.org/terms).
