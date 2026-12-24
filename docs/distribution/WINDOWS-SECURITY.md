# Windows distribution investigation

## Findings

Investigated DOAL 1.0.3 (0085d5f) and 1.0.4 (eb50b55).

- Forge configuration, build scripts and resolved dependencies are unchanged. Package metadata changed version only.
- Both installers and both doal.exe files are unsigned.
- Native payload filenames are identical. The six DLLs are byte-identical. Only doal.exe changed among native payload binaries. d3dcompiler_47.dll has a valid Microsoft signature. The other five DLLs are unsigned in both versions.
- Independently streamed all four published installer and portable ZIP assets from GitHub and verified their hashes against published SHA256SUMS.txt. All matched.
- Code Integrity events 3033 and 3077 identify Downloads/DOAL-1.0.4-windows-x64-setup.exe as blocked on December 23, 2026. Policy ID was {0283ac0f-fff1-49ae-ada1-8a933130cad6}.
- Smart App Control reports On. Defender antivirus and real-time protection report enabled.
- Packaged 1.0.4 passed tests/startup.cjs with these settings, including owner setup and restart persistence.
- Launching the locally rebuilt 1.0.4 installer also returned “An Application Control policy has blocked this file.” Installation remains blocked.
- The earlier downloaded file is absent, so its on-disk hash could not be checked. Published release assets and local build hashes match.
- No code-signing certificate was found in CurrentUser or LocalMachine personal certificate stores.

Unsigned release trust is the distribution problem supported by this evidence. Previous acceptance does not establish trust for a new binary hash. These logs do not disclose Microsoft's reputation assessment, so the reason for different treatment of 1.0.3 cannot be proven.

Local evidence is in out/security-audit, including raw Code Integrity XML, binary signatures and hashes, and independently verified published checksums. Raw event logs contain local paths and should remain private.

## Prepared signing support

Existing Forge configuration already passes a certificate-store thumbprint to both Electron Packager and Squirrel, using SHA-256 and timestamping.

scripts/make-signed-windows.ps1 adds an automated entry point. Set DOAL_SIGN_THUMBPRINT to an existing authorized identity in CurrentUser/My on a Windows signing runner. It validates certificate expiry, key availability, code-signing usage and certificate chain before building. It verifies signatures on every shipped EXE, DLL and native module, and verifies publisher and timestamp on doal.exe and Setup.exe. It writes authenticode.json only after success. No certificate or secret is stored in this repository.

Use a signing runner with the existing certificate or hardware-backed provider and an approved script execution configuration. This machine prohibits PowerShell scripts. Its policy was left unchanged. The script parsed successfully but a signed end-to-end build has not been run. A signing identity is still required.

Sign before creating nupkg files, installer bundles, archives and checksums. Do not sign an existing published Setup.exe in place or mutate published checksums. Use a new release version after signed artifacts pass testing. Test installer, application, update and uninstall flows on a Windows 11 machine with Smart App Control On. GitHub hosted Windows runners alone do not demonstrate Smart App Control compatibility.

The separate Ed25519 updater manifest signature does not establish Windows Authenticode trust.

## Legitimate signing options

- Existing CA-issued Authenticode identity with hardware-backed key storage. Current Forge certificate-store integration supports an installed provider.
- Microsoft Azure Artifact Signing Public Trust. This requires identity validation, eligible account and region, and authenticated service integration. It is an alternative provider integration, not configured by the certificate-store script.
- Microsoft Store MSIX distribution. Store signing is available after certification, but requires packaging and distribution work.

No certificate was purchased, no signing account was created, no private trust root was installed, and no security controls were disabled. A trusted identity and successful security-enabled installation test are required before claiming resolution.

References

- https://learn.microsoft.com/windows/apps/package-and-deploy/code-signing-options
- https://learn.microsoft.com/windows/apps/develop/smart-app-control/test-your-app-with-smart-app-control
- https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart
- https://www.electronforge.io/guides/code-signing/code-signing-windows
