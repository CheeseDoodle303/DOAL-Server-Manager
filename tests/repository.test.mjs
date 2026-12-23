import {test} from 'node:test';
import assert from 'node:assert/strict';
import {repositoryTarget,repositoryId,searchPath,releases} from '../src/repository.ts';
const target=repositoryTarget('Paper','1.20.4');
const fixture={id:'abc123',game_versions:['1.20.4'],loaders:['paper'],dependencies:[],files:[{primary:true,filename:'test.jar',hashes:{sha1:'a'.repeat(40)},url:'https://cdn.modrinth.com/data/test.jar'}]};
test('target and search filters',()=>{assert.equal(target.category,'plugin');assert.match(decodeURIComponent(searchPath(target,'test')),/versions:1.20.4/);assert.throws(()=>repositoryTarget('Unknown',null));assert.throws(()=>repositoryId('../bad'));});
test('compatible releases only',()=>{assert.equal(releases([fixture],target).length,1);assert.equal(releases([{...fixture,loaders:['fabric']}],target).length,0);assert.equal(releases([{...fixture,game_versions:['1.21']}],target).length,0);});
test('reject untrusted download and malformed hash',()=>{for(const f of [{...fixture.files[0],url:'https://evil.example/test.jar'},{...fixture.files[0],filename:'../test.jar'},{...fixture.files[0],hashes:{sha1:'bad'}}])assert.equal(releases([{...fixture,files:[f]}],target).length,0);});
test('required dependencies surfaced',()=>assert.equal(releases([{...fixture,dependencies:[{dependency_type:'required'}]}],target)[0].required,1));
