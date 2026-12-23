import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dependencyPlan,repositoryTarget} from '../src/repository.ts';
const target=repositoryTarget('Fabric','1.20.4');
const dep={project_id:'dep',version_id:'v2',dependency_type:'required'};
const version=(id,project_id,dependencies=[])=>({id,project_id,dependencies,game_versions:['1.20.4'],loaders:['fabric'],files:[{filename:id+'.jar',hashes:{sha1:'a'.repeat(40)},url:'https://cdn.modrinth.com/'+id+'.jar'}]});
test('dependencies first and deduplicated',async()=>{const map={'/version/v1':version('v1','root',[dep,dep]),'/version/v2':version('v2','dep')};assert.deepEqual((await dependencyPlan('root','v1',target,async p=>map[p])).map(v=>v.id),['v2','v1']);});
test('reject incompatible dependency',async()=>{await assert.rejects(dependencyPlan('root','v1',target,async p=>p.endsWith('v1')?version('v1','root',[dep]):{...version('v2','dep'),loaders:['forge']}));});
test('reject cycle',async()=>{await assert.rejects(dependencyPlan('root','v1',target,async p=>p.endsWith('v1')?version('v1','root',[dep]):version('v2','dep',[{project_id:'root',version_id:'v1',dependency_type:'required'}])),/Circular/);});
