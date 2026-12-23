export type NativeTarget='forge'|'neoforge';
export function nativeCompanionTarget(jar:string){
 if(/^forge-1\.20\.1-47\.\d+\.\d+-installer\.jar$/.test(jar))return {loader:'forge' as const,minecraft:'1.20.1',metadata:'META-INF/mods.toml',file:'doal-companion-forge-1.20.1-1.0.0.jar'};
 if(/^neoforge-21\.1\.\d+-installer\.jar$/.test(jar))return {loader:'neoforge' as const,minecraft:'1.21.1',metadata:'META-INF/neoforge.mods.toml',file:'doal-companion-neoforge-1.21.1-1.0.0.jar'};
 return undefined;
}
export function nativeCompanionMetadata(text:string|undefined){return !!text&&/^modId\s*=\s*"doal_companion"\s*$/m.test(text)&&/^version\s*=\s*"1\.0\.0"\s*$/m.test(text)}
export const nativeActions=['heal','feed','kick','set_gamemode','teleport_to_player','save_all','list_players','broadcast','move_stack','remove_stack','give_stack'];
export function nativeVersion(version:string|null|undefined){return /^1\.0\.0-(?:forge|neoforge)$/.test(version??'')}
