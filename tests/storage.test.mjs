import {test} from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import fs from 'node:fs/promises'
import os from 'node:os'
import {snapshot,verifyBackupIntegrity,restore,backupPath,archive,copyTree} from '../src/storage.ts'
async function fixture(t){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'doal-storage-'))
 t.after(()=>fs.rm(root,{force:true,recursive:true}))
 await fs.mkdir(path.join(root,'world'))
 await fs.writeFile(path.join(root,'world','level.dat'),'world-v1')
 await fs.writeFile(path.join(root,'server.properties'),'motd=Welcome')
 return root
}
test('full backup, checksum rejection, exact restore, safety copy',async t=>{
 const root=await fixture(t)
 const record=await snapshot(root,{name:'Before update'})
 assert.equal(record.fileCount,2)
 const source=await backupPath(root,record.name)
 await verifyBackupIntegrity(source)
 const item=path.join(root,'world','level.dat')
 await fs.writeFile(item,'world-v2')
 await fs.writeFile(path.join(root,'world','extra'),'preserved in safety copy')
 const result=await restore(root,record.name)
 assert.equal(await fs.readFile(item,'utf8'),'world-v1')
 assert.deepEqual(await fs.readdir(path.join(root,'world')),['level.dat'])
 const safety=await backupPath(root,result.safety)
 await verifyBackupIntegrity(safety)
 assert.equal(await fs.readFile(path.join(safety,'world','level.dat'),'utf8'),'world-v2')
 await fs.writeFile(path.join(source,'world','level.dat'),'world-v3')
 await assert.rejects(restore(root,record.name),/integrity/)
 assert.equal(await fs.readFile(item,'utf8'),'world-v1')
})
test('world-only restore preserves other server files',async t=>{
 const root=await fixture(t)
 const backup=await snapshot(root,{world:'world'})
 assert.equal(backup.fileCount,1)
 await fs.writeFile(path.join(root,'server.properties'),'user changes')
 await restore(root,backup.name)
 assert.equal(await fs.readFile(path.join(root,'server.properties'),'utf8'),'user changes')
 await archive(root,await backupPath(root,backup.name))
 await assert.rejects(backupPath(root,backup.name))
 assert.equal((await snapshot(root)).fileCount,2)
})
test('malformed manifest, traversal and linked directories fail closed',async t=>{
 const root=await fixture(t)
 await assert.rejects(backupPath(root,'../world'))
 const backup=await snapshot(root)
 const source=await backupPath(root,backup.name)
 await fs.writeFile(path.join(source,'.doal-backup.json'),'{')
 await assert.rejects(restore(root,backup.name),/manifest/)
 await fs.symlink(path.join(root,'world'),path.join(root,'junction'),'junction')
 await assert.rejects(snapshot(root))
 await assert.rejects(copyTree(path.join(root,'junction'),path.join(root,'out')))
 assert.deepEqual(await fs.readdir(path.join(root,'.doal-backups')),[backup.name])
})
test('interrupted publication rolls back changed server entries',async t=>{
 const root=await fixture(t)
 const backup=await snapshot(root)
 const file=path.join(root,'server.properties')
 await fs.writeFile(file,'changed')
 const rename=fs.rename
 t.mock.method(fs,'rename',async (source,target)=>{
   if(source.includes('.restore-')&&target===path.join(root,'world'))throw Error('forced publication failure')
   return rename(source,target)
 })
 await assert.rejects(restore(root,backup.name),/forced publication failure/)
 assert.equal(await fs.readFile(file,'utf8'),'changed')
 assert.equal(await fs.readFile(path.join(root,'world','level.dat'),'utf8'),'world-v1')
})

 test('rejects duplicate and malformed manifest entries',async t=>{
 const root=await fixture(t)
 const record=await snapshot(root)
 const source=await backupPath(root,record.name)
 const file=path.join(source,'.doal-backup.json')
 const metadata=JSON.parse(await fs.readFile(file,'utf8'))
 await fs.writeFile(file,JSON.stringify({...metadata,files:[metadata.files[0],metadata.files[0]]}))
 await assert.rejects(verifyBackupIntegrity(source),/duplicate/)
 await fs.writeFile(file,'null')
 await assert.rejects(verifyBackupIntegrity(source),/metadata/)
 })
