# License review

## Project license

The repository already uses the [MIT license](../../LICENSE) for DOAL-owned source, including its Companion source. That choice is retained. It does not replace the licenses on dependencies, upstream runtime binaries or artwork. No conflicting license declaration was found in DOAL's own source.

## Dependency inventory

The [npm inventory](npm-license-inventory.json) records 296 resolved lockfile packages, their versions, integrity values, declared licenses and installed license-file locations. All have declared licenses. The observed license expressions are MIT, ISC, BSD-2-Clause, BSD-3-Clause, Apache-2.0, BlueOak-1.0.0, MPL-2.0 and MIT OR CC0-1.0. This inventory includes development tools and platform-specific optional packages. Some optional packages are absent on Windows, so their license text was not locally available.

The reviewed declarations do not require relicensing DOAL-owned files away from MIT. Retain dependency copyright and license notices. Apache-licensed components retain their Apache terms and any applicable NOTICE files. MPL obligations remain attached to covered files, including source availability when applicable. See [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0) and [Mozilla's MPL guidance](https://www.mozilla.org/en-US/MPL/2.0/FAQ/).

The desktop includes Electron/Chromium and their component licenses. Preserve LICENSE and LICENSES.chromium.html next to the packaged executable. The application resources include [third-party license texts](../../assets/THIRD-PARTY-LICENSES.txt). This audit inventories npm declarations and runtime notices. It is not a claim that every Chromium component has been independently legally reviewed.

The Paper Companion bundles Gson 2.11.0 and its transitive Google Error Prone annotations 2.27.0 dependency under Apache-2.0. Both were identified in the actual archive, including Maven metadata. The annotation notices were added to the packaged license bundle. Paper's API is compile-only. The inspected Fabric, Forge and NeoForge archives contain DOAL classes without bundled Minecraft classes. Their APIs and mappings are build inputs. Inspect final Companion archives again before each release. Server software, Java and Minecraft server binaries remain external downloads and must not be added to release artifacts or relicensed under MIT.

## Java API licensing

The [Java inventory](java-license-inventory.json) separately records 348 components observed in the three Gradle verification metadata files. POM declarations or current upstream license evidence were found for 336. The remaining 12 are explicitly flagged without an established open-source redistribution grant, or are metadata-only parent/dependency POMs. Current upstream evidence is distinguished from exact-version legal clearance. The BungeeCord upstream license also contains an additional commercial-hosting restriction, which must not be mislabeled as standard BSD. That component is not embedded in the reviewed Companion archives. The inventory records the evidence and review limits for each component. The inventory distinguishes the two dependencies included in the Paper Companion from external compiler, mapping and runtime inputs.

NeoForm's POM declares no redistribution permission. Its mapping/build artifacts remain external inputs. The build now checks every Companion archive for unreviewed classes, nested binaries and mapping files before packaging. No Minecraft server, loader runtime, NeoForm artifact or unreviewed dependency is added to a Companion archive by this preparation. This check verifies the observed contents and does not resolve Paper API linking obligations.

Official source archives for six Mojang inputs were also inspected without finding an open-source grant in their source headers. Patchy source retrieval returned 404. Public source availability alone is insufficient to establish redistribution rights. Those inputs remain excluded from the distributed Companions.

Gradle cache upload and restore are disabled for the release workflow because those caches can contain restricted Minecraft/NeoForm inputs. Release artifacts contain only the reviewed application outputs and metadata. Do not publish raw Gradle caches or build workspaces.

[Paper's API license](https://github.com/PaperMC/Paper/blob/main/paper-api/LICENCE.txt) is GPL-3.0. Compile-only configuration establishes that the API classes are not bundled, but does not by itself resolve whether plugin linking creates distribution obligations. Preserve MIT on DOAL's original source and do not describe the entire runtime/plugin combination as MIT-only. Confirm the Paper plugin's distribution treatment with the upstream project or an appropriate licensing review before declaring binary distribution fully cleared. No plugin code or feature has been removed or relicensed during this preparation.

[Forge's license](https://github.com/MinecraftForge/MinecraftForge/blob/1.20.x/LICENSE.txt) explicitly addresses ordinary mod linkage under LGPL-2.1. [NeoForge](https://github.com/neoforged/NeoForge/blob/1.21.1/LICENSE.txt) uses LGPL-2.1, and [Fabric Loader](https://github.com/FabricMC/fabric-loader/blob/master/LICENSE) uses Apache-2.0. These runtime projects retain their own terms. Their server binaries, mappings and associated Minecraft content are not licensed by DOAL's MIT notice.

## Assets

SpritePilot's upstream items page explicitly declares CC0. Modrinth's project API declares Item Sprites CC0-1.0. All 12 included Item Sprites PNGs match the checksum-verified upstream version 0.0.3 archive byte-for-byte. Existing attribution is retained. These declarations describe the upstream claims and do not establish rights in any underlying Minecraft-derived artwork beyond what the upstream creator can grant.

The maintainer confirmed that the dog logo was generated with ChatGPT and supplied it for use in the project. The PNG and derived ICO are distributed with the MIT-licensed project. This records the supplied provenance and does not claim that AI-generated artwork has exclusive copyright protection. No asset or application feature has been removed.

Release packaging includes an upstream Squirrel loading GIF and helper binaries. Preserve their applicable Electron installer/Squirrel notices and upstream publisher identity. Foundation signing must not be used to relabel arbitrary upstream components as DOAL code.

## Release gate

Inherited installer notices have been added to the runtime notice bundle. The Paper API linking question remains open. Generate a fresh dependency inventory after lockfile changes and inspect the actual packaged archives. Retain all third-party terms alongside the MIT project license and review the rights of any future contributions.
