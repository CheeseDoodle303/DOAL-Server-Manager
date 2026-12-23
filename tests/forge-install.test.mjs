import {test} from 'node:test';
import assert from 'node:assert/strict';
import {coordinate,parseForgeVersions,forgeLaunch} from '../src/forgeCoordinates.ts';
test('Forge coordinates and Windows arguments',()=>assert.equal(coordinate('forge','1.20.1-47.1.0').args,'libraries/net/minecraftforge/forge/1.20.1-47.1.0/win_args.txt'));
test('NeoForge coordinates',()=>assert.equal(forgeLaunch('neoforge-21.1.1-installer.jar'),'libraries/net/neoforged/neoforge/21.1.1/win_args.txt'));
test('reject unsafe and unsupported coordinates',()=>{assert.throws(()=>coordinate('forge','../evil'));assert.throws(()=>coordinate('neoforge','21.1.1-beta'));assert.equal(forgeLaunch('paper.jar'),undefined)});
test('filter metadata',()=>assert.deepEqual(parseForgeVersions('neoforge','<version>21.1.1</version><version>bad</version><version>21.1.2</version>'),['21.1.2','21.1.1']));
