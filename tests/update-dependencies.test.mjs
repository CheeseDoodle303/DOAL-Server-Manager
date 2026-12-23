import {test} from 'node:test';
import assert from 'node:assert/strict';
import {verifyUpdateDependencies} from '../src/updateDependencies.ts';
const plan=[{id:'dep',sha1:'abc',fileName:'dep.jar'},{id:'root',sha1:'def',fileName:'root.jar'}];
test('accept exact dependency',()=>assert.doesNotThrow(()=>verifyUpdateDependencies(plan,'root',new Set(['abc']))));
test('reject missing or different dependency',()=>assert.throws(()=>verifyUpdateDependencies(plan,'root',new Set(['xyz'])),/Required dependency/));
test('reject missing root',()=>assert.throws(()=>verifyUpdateDependencies(plan,'other',new Set(['abc','def'])),/release missing/));
