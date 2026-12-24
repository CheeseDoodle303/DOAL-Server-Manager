# DOAL third-party notices

DOAL and its Companion source are distributed under the [MIT license](../LICENSE). The Windows distribution uses the following third-party components.

| Component | Distribution | License |
| --- | --- | --- |
| Electron and Chromium | Desktop runtime | Electron MIT and Chromium's component licenses. See LICENSE and LICENSES.chromium.html next to the executable. |
| React, React DOM and Scheduler | Bundled renderer | MIT |
| Lucide React | Bundled renderer icons | ISC and MIT |
| electron-squirrel-startup | Windows install and update integration | Apache-2.0 |
| debug and ms | Dependencies of electron-squirrel-startup | MIT |
| Gson 2.11.0 | Bundled in the Paper/Purpur Companion | Apache-2.0, Copyright Google Inc. |
| Google Error Prone annotations 2.27.0 | Transitive dependency bundled in the Paper/Purpur Companion | Apache-2.0 |
| Electron Windows Installer and Squirrel.Windows | Windows installer and update helpers | MIT |
| SpritePilot RPG Items and Modrinth Item Sprites | Inventory artwork | CC0-1.0 |

The runtime license texts are in THIRD-PARTY-LICENSES.txt in the application resources. [Inventory artwork attribution](../src/assets/inventory/item-sprites/ATTRIBUTION.md) records the upstream sources. Minecraft server software, Java, loaders and Gradle are acquired separately. DOAL distributes its own Companion JARs.

The Paper API used at compile time is GPL-3.0. Forge and NeoForge runtime projects use LGPL-2.1 and Fabric Loader uses Apache-2.0. They are not relicensed by DOAL's MIT notice. See the [Java API licensing review](distribution/LICENSE-REVIEW.md#java-api-licensing) for the open Paper linking question and upstream references.
