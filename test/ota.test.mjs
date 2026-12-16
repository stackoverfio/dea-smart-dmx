import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { newerVersion, OtaController, parseRelease } from '../server/ota.mjs'

test('OTA compares stable versions numerically and rejects older or preview tags',()=>{
  assert.equal(newerVersion('v0.10.0','0.9.9'),true)
  assert.equal(newerVersion('v0.2.0','0.2.0'),false)
  assert.equal(newerVersion('v0.1.9','0.2.0'),false)
  assert.equal(newerVersion('v0.3.0-beta.1','0.2.0'),false)
})

test('OTA accepts a newer installer only from the pinned release with a SHA-256 digest',()=>{
  const repo='owner/project', tag='v0.3.0', sha256='a'.repeat(64)
  const name='Installa-Smart-DMX-Raspberry.sh'
  const asset={name,state:'uploaded',digest:'sha256:'+sha256,
    browser_download_url:'https://github.com/'+repo+'/releases/download/'+tag+'/'+name}
  const raw={tag_name:tag,body:'Changelog',assets:[asset]}
  assert.equal(parseRelease(raw,'0.2.0',repo).sha256,sha256)
  assert.equal(parseRelease(raw,'0.2.0',repo).changelog,'Changelog')
  assert.equal(parseRelease({...raw,draft:true},'0.2.0',repo),null)
  assert.throws(()=>parseRelease({...raw,assets:[{...asset,digest:'sha256:abc'}]},'0.2.0',repo),/verificabile/)
  assert.throws(()=>parseRelease({...raw,assets:[{...asset,browser_download_url:'https://example.com/installer'}]},
    '0.2.0',repo),/verificabile/)
})

test('OTA keeps the result visible after the controller restarts, including receipts from older installers',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'sdmx-ota-result-'))
  const file=join(dir,'result.json')
  const job={id:'12345678-1234-1234-1234-123456789abc',tag:'v0.2.9'}
  try{
    await writeFile(file,JSON.stringify({...job,state:'installing'}))
    const restarted=new OtaController(dir,true,file)
    await restarted.syncJob(Date.now()+1)
    assert.equal(restarted.job.state,'pending')
    await writeFile(file,JSON.stringify({...job,state:'failed',error:'Il servizio non risponde'}))
    await restarted.syncJob(Date.now()+1)
    assert.equal(restarted.job.state,'failed')
    assert.equal(restarted.job.error,'Il servizio non risponde')

    await writeFile(file,JSON.stringify({...job,state:'installed',at:Date.now()}))
    const updated=new OtaController(dir,true,file)
    await updated.syncJob(Date.now()+1)
    assert.equal(updated.job.state,'installed')
    const later=new OtaController(dir,true,file)
    await later.syncJob(Date.now()+3600001)
    assert.equal(later.job,null)
  }finally{await rm(dir,{recursive:true,force:true})}
})
