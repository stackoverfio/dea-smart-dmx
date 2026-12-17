import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { listReleases, newerVersion, OtaController, parseRelease, pickRelease, readChannel } from '../server/ota.mjs'
import { compareVersions, isPrerelease, validVersion } from '../server/version.mjs'

test('OTA compares versions with semver precedence, betas included',()=>{
  assert.equal(newerVersion('v0.10.0','0.9.9'),true)
  assert.equal(newerVersion('v0.2.0','0.2.0'),false)
  assert.equal(newerVersion('v0.1.9','0.2.0'),false)
  assert.equal(newerVersion('v0.3.0-beta.1','0.2.9'),true)
  assert.equal(newerVersion('v0.3.0','0.3.0-beta.2'),true)
  assert.equal(newerVersion('v0.3.0-beta.1','0.3.0'),false)
  assert.equal(compareVersions('0.3.0-beta.10','0.3.0-beta.2')>0,true)
  assert.equal(compareVersions('0.3.0-beta','0.3.0-beta.1')<0,true)
  assert.equal(compareVersions('0.3.0-1','0.3.0-alpha')<0,true)
  assert.equal(compareVersions('v0.3.0-rc.1','0.3.0-beta.9')>0,true)
  assert.equal(compareVersions('0.3.0-beta.1','0.3.0-beta.1'),0)
  assert.equal(isPrerelease('0.3.0-beta.1'),true)
  assert.equal(isPrerelease('0.3.0'),false)
  for(const bad of ['0.3','0.3.0-','0.3.0-beta..1','0.3.0-01','0.3.0+build','01.2.3','0.3.0-be ta',7,null])
    assert.equal(validVersion(bad),false,String(bad))
  assert.ok(Number.isNaN(compareVersions('0.3','0.2.0')))
})

test('OTA channels: stable ignores betas, beta picks the newest stable or pre-release',()=>{
  const repo='owner/project', sha256='b'.repeat(64), name='Installa-Smart-DMX-Raspberry.sh'
  const release=(tag,prerelease=false)=>({tag_name:tag,prerelease,body:'',assets:[{name,state:'uploaded',digest:'sha256:'+sha256,
    browser_download_url:'https://github.com/'+repo+'/releases/download/'+tag+'/'+name}]})
  assert.equal(parseRelease(release('v0.3.0-beta.1',true),'0.2.9',repo),null)
  assert.equal(parseRelease(release('v0.3.0-beta.1'),'0.2.9',repo),null,'tag beta non marcato resta fuori dallo stabile')
  assert.equal(parseRelease(release('v0.3.0',true),'0.2.9',repo),null)
  const beta=parseRelease(release('v0.3.0-beta.1',true),'0.2.9',repo,'beta')
  assert.equal(beta.tag,'v0.3.0-beta.1')
  assert.equal(beta.prerelease,true)
  assert.equal(parseRelease(release('v0.3.0'),'0.2.9',repo).prerelease,false)
  const list=[release('v0.2.9'),release('v0.3.0-beta.2',true),{...release('v0.4.0-beta.1',true),draft:true},
    release('v0.3.0-beta.10',true),release('nightly',true)]
  assert.equal(pickRelease(list,'0.2.9',repo).tag,'v0.3.0-beta.10')
  assert.equal(pickRelease([...list,release('v0.3.0')],'0.3.0-beta.10',repo).tag,'v0.3.0')
  assert.equal(pickRelease(list,'0.3.0',repo),null)
  assert.throws(()=>pickRelease({},'0.2.9',repo),/elenco/)
})

test('OTA channel is saved on the Pi and travels with the install request',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'sdmx-ota-channel-'))
  try{
    const ota=new OtaController(dir,true,join(dir,'result.json'))
    assert.equal(ota.status().channel,'stable')
    await assert.rejects(ota.setChannel('nightly'),/non valido/)
    ota.state='available'
    ota.release={tag:'v0.2.99'}
    await ota.setChannel('beta')
    assert.equal(ota.release,null)
    assert.equal(ota.state,'checking')
    assert.equal(new OtaController(dir,true).channel,'beta')
    ota.state='available'
    ota.release={tag:'v0.3.0-beta.1'}
    await ota.schedule('v0.3.0-beta.1')
    const request=JSON.parse(await readFile(join(dir,'ota-request.json'),'utf8'))
    assert.equal(request.channel,'beta')
    assert.equal(request.tag,'v0.3.0-beta.1')
    await assert.rejects(ota.setChannel('stable'),/in corso/)
    await writeFile(join(dir,'ota-channel.json'),'{"channel":"x"}')
    assert.equal(readChannel(join(dir,'ota-channel.json')),'stable')
    await writeFile(join(dir,'ota-channel.json'),'rotto')
    assert.equal(readChannel(join(dir,'ota-channel.json')),'stable')
  }finally{await rm(dir,{recursive:true,force:true})}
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
    // Margine di 1 s: su Windows il mtime del file può superare di poco Date.now().
    const restarted=new OtaController(dir,true,file)
    await restarted.syncJob(Date.now()+1000)
    assert.equal(restarted.job.state,'pending')
    await writeFile(file,JSON.stringify({...job,state:'failed',error:'Il servizio non risponde'}))
    await restarted.syncJob(Date.now()+1000)
    assert.equal(restarted.job.state,'failed')
    assert.equal(restarted.job.error,'Il servizio non risponde')

    await writeFile(file,JSON.stringify({...job,state:'installed',at:Date.now()}))
    const updated=new OtaController(dir,true,file)
    await updated.syncJob(Date.now()+1000)
    assert.equal(updated.job.state,'installed')
    const later=new OtaController(dir,true,file)
    await later.syncJob(Date.now()+3600001)
    assert.equal(later.job,null)
  }finally{await rm(dir,{recursive:true,force:true})}
})

test('OTA: elenco delle versioni anche precedenti, con conferma per tornare indietro',async()=>{
  const repo='owner/project', sha256='c'.repeat(64), name='Installa-Smart-DMX-Raspberry.sh'
  const release=(tag,prerelease=false,ok=true)=>({tag_name:tag,prerelease,body:'',assets:[{name,state:'uploaded',
    digest:ok?'sha256:'+sha256:'sha256:x',browser_download_url:'https://github.com/'+repo+'/releases/download/'+tag+'/'+name}]})
  const list=[release('v0.4.0'),release('v0.5.0-beta.1',true),release('v0.3.0'),release('v0.4.1',false,false),release('v0.5.0')]
  const stable=listReleases(list,'0.4.0',repo,'stable')
  assert.deepEqual(stable.map(r=>[r.tag,r.older]),[['v0.5.0',false],['v0.3.0',true]],'installata e senza digest escluse, la più recente prima')
  assert.deepEqual(listReleases(list,'0.4.0',repo,'beta').map(r=>r.tag),['v0.5.0','v0.5.0-beta.1','v0.3.0'])
  const dir=await mkdtemp(join(tmpdir(),'sdmx-ota-pick-'))
  try{
    const ota=new OtaController(dir,true,join(dir,'result.json'))
    ota.state='current'
    ota.releases=stable
    await assert.rejects(ota.schedule('v0.9.9'),/non è più disponibile/)
    await assert.rejects(ota.schedule('v0.3.0'),/precedente/)
    await ota.schedule('v0.3.0',{older:true})
    const request=JSON.parse(await readFile(join(dir,'ota-request.json'),'utf8'))
    assert.deepEqual([request.tag,request.pick,request.channel],['v0.3.0',true,'stable'])
    assert.ok(JSON.stringify(request).length<=512,'la richiesta resta sotto il limite dell’installatore')
  }finally{await rm(dir,{recursive:true,force:true})}
})
