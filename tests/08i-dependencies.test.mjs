import {test} from 'node:test';import assert from 'node:assert/strict';import {missingUpdateDependencies as plan} from '../src/missingUpdateDependencies.ts';
const root={project:'root',id:'r',fileName:'root.jar',sha1:'a'}, dep={project:'dep',id:'d',fileName:'dep.jar',sha1:'b'};
test('missing dependency selected once',()=>assert.deepEqual(plan([[dep,root],[dep]],[root],new Map(),false),[dep]));
test('existing exact dependency skipped',()=>assert.deepEqual(plan([[dep,root]],[root],new Map([['dep','b']]),false),[]));
test('different installed version blocked',()=>assert.throws(()=>plan([[dep]],[root],new Map([['dep','c']]),false)));
test('unknown installed JAR blocks new dependency',()=>assert.throws(()=>plan([[dep]],[root],new Map(),true)));
test('conflicting plans blocked',()=>assert.throws(()=>plan([[dep],[{...dep,id:'other'}]],[root],new Map(),false)));
test('filename collision blocked',()=>assert.throws(()=>plan([[{...dep,fileName:'ROOT.jar'}]],[root],new Map(),false)));
