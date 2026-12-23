import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dependencyPlan,repositoryTarget} from '../src/repository.ts';
test('reject declared incompatible planned dependency',async()=>{const target=repositoryTarget('Fabric','1.20.4');const v=(id,project_id,dependencies)=>({id,project_id,dependencies,game_versions:['1.20.4'],loaders:['fabric'],files:[{filename:id+'.jar',hashes:{sha1:'a'.repeat(40)},url:'https://cdn.modrinth.com/'+id+'.jar'}]});await assert.rejects(dependencyPlan('root','v1',target,async p=>p.endsWith('v1')?v('v1','root',[{project_id:'dep',version_id:'v2',dependency_type:'required'},{project_id:'dep',dependency_type:'incompatible'}]):v('v2','dep',[])),/Incompatible projects/);});
