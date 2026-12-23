export function diagnoseLog(text:string){
 const rules:[RegExp,string,string][]=[
 [/UnsupportedClassVersionError|compiled by a more recent version/i,'Java version mismatch','Choose the Java version required by the server software.'],
 [/address already in use|failed to bind to port/i,'Port already in use','Check the configured local port and other running servers.'],
 [/OutOfMemoryError|GC overhead limit exceeded/i,'Memory exhaustion','Review heap usage, physical memory and mod load.'],
 [/Missing.*dependenc|requires.*(?:mod|version)|Mod resolution encountered/i,'Dependency or version mismatch','Review the mod loader, required dependencies and compatible versions.'],
 [/NoSuchMethodError|NoClassDefFoundError|Mixin apply failed/i,'Mod or plugin compatibility','Check recent mod/plugin changes and matching Minecraft versions.'],
 [/Failed to load level|Failed to read chunk|RegionFile.*corrupt/i,'Possible world data issue','Stop the server and verify a known-good backup before attempting repair.'],
 [/No space left on device|disk full|not enough space/i,'Storage full','Free storage space without deleting world data.'],
 [/Can't keep up!|server is overloaded/i,'Server tick lag','Compare TPS, MSPT, CPU and player load.'],
 ];
 return rules.filter(([pattern])=>pattern.test(text.slice(-50000))).map(([,title,advice])=>({title,advice}));
}
