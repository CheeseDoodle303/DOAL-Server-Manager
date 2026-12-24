# License review

## Project license

The repository already uses the [MIT license](../../LICENSE) for DOAL-owned source, including its Companion source. That choice is retained. It does not replace the licenses on dependencies, upstream runtime binaries or artwork. The maintainer should confirm ownership of contributed source before publication.

## Dependency inventory

The [npm inventory](npm-license-inventory.json) records 296 resolved lockfile packages, their versions, integrity values, declared licenses and installed license-file locations. All have declared licenses. The observed license expressions are MIT, ISC, BSD-2-Clause, BSD-3-Clause, Apache-2.0, BlueOak-1.0.0, MPL-2.0 and MIT OR CC0-1.0. This inventory includes development tools and platform-specific optional packages. Some optional packages are absent on Windows, so their license text was not locally available.

The reviewed declarations do not require relicensing DOAL-owned files away from MIT. Retain dependency copyright and license notices. Apache-licensed components retain their Apache terms and any applicable NOTICE files. MPL obligations remain attached to covered files, including source availability when applicable. See [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0) and [Mozilla's MPL guidance](https://www.mozilla.org/en-US/MPL/2.0/FAQ/).

The desktop includes Electron/Chromium and their component licenses. Preserve LICENSE and LICENSES.chromium.html next to the packaged executable. The application resources include [third-party license texts](../../assets/THIRD-PARTY-LICENSES.txt). This audit inventories npm declarations and runtime notices. It is not a claim that every Chromium component has been independently legally reviewed.

The Paper Companion bundles Gson 2.11.0 under Apache-2.0. Its build uses Paper's API as compile-only. Fabric, Forge and NeoForge APIs and mappings are build inputs. Inspect final Companion archives for unexpected embedded upstream classes before each release. Server software, Java and Minecraft server binaries must remain external downloads and must not be added to release artifacts. Do not relicense those downloads under MIT.

## Assets

SpritePilot's upstream items page explicitly declares CC0. Modrinth's project API declares Item Sprites CC0-1.0. Existing attribution is retained. These declarations describe the upstream claims and do not establish rights in any underlying Minecraft-derived artwork beyond what the upstream creator can grant. Clarify provenance before representing the entire application as cleared for public distribution.

The maintainer confirmed that the dog logo was generated with ChatGPT and supplied it for use in the project. The PNG and derived ICO are distributed with the MIT-licensed project. This records the supplied provenance and does not claim that AI-generated artwork has exclusive copyright protection. No asset or application feature has been removed.

Release packaging includes an upstream Squirrel loading GIF and helper binaries. Preserve their applicable Electron installer/Squirrel notices and upstream publisher identity. Foundation signing must not be used to relabel arbitrary upstream components as DOAL code.

## Release gate

Before making the repository public, review inherited runtime notices and confirm source ownership. Generate a fresh dependency inventory after lockfile changes and inspect the actual packaged archives. Retain all third-party terms alongside the MIT project license.
