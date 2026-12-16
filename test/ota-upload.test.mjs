import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { gzipSync } from 'node:zlib'
import { inspectInstaller, sha256 } from '../server/installer-package.mjs'
import { installedVersion, OtaController } from '../server/ota.mjs'

function header(name,size,type='0'){
  const block=Buffer.alloc(512)
  block.write(name.slice(0,100),0,'utf8')
  block.write('0000644\0',100);block.write('0000000\0',108);block.write('0000000\0',116)
  block.write(size.toString(8).padStart(11,'0')+'\0',124);block.write('00000000000\0',136)
  block.write(type,156);block.write('ustar\0',257);block.write('00',263)
  block.fill(32,148,156)
  const sum=block.reduce((total,byte)=>total+byte,0)
  block.write(sum.toString(8).padStart(6,'0')+'\0 ',148)
  return block
}
const pad=buffer=>Buffer.concat([buffer,Buffer.alloc((512-buffer.length%512)%512)])
function tar(files){
  const parts=[]
  for(const [name,content,type] of files){
    const payload=Buffer.from(content)
    if(Buffer.byteLength(name)>100){
      let record=' path='+name+'\n', length=record.length
      while(String(length).length+record.length!==length)length=String(length).length+record.length
      const pax=Buffer.from(length+record)
      parts.push(header('PaxHeader',pax.length,'x'),pad(pax))
    }
    parts.push(header(name,payload.length,type),pad(payload))
  }
  return Buffer.concat([...parts,Buffer.alloc(1024)])
}
const base=(version='9.9.9',name='smart-dmx-lighting-controller')=>[
  ['smart-dmx/package.json',JSON.stringify({name,version})],['smart-dmx/deploy/install.sh','#!/bin/sh\n'],
  ['smart-dmx/deploy/bootstrap.sh','#!/bin/sh\n'],['smart-dmx/server/app.mjs',''],['smart-dmx/public/index.html','<!doctype html>'],
  ['smart-dmx/server/catalog/'+'molto-lungo/'.repeat(10)+'profilo.json','{}']]
const installer=(files=base(),head='#!/usr/bin/env bash\necho ok\n')=>
  Buffer.from(head+'\n__SMART_DMX_ARCHIVE__\n'+gzipSync(tar(files)).toString('base64').replace(/(.{76})/g,'$1\n')+'\n')

test('L’installer caricato viene riconosciuto anche con nomi lunghi pax',async()=>{
  const buffer=installer()
  assert.deepEqual(await inspectInstaller(buffer),{version:'9.9.9',sha256:sha256(buffer),size:buffer.length})
})

test('Sono respinti file che non sono installer Smart DMX completi e sicuri',async()=>{
  await assert.rejects(inspectInstaller(Buffer.from('ciao')),/installer Smart DMX/)
  await assert.rejects(inspectInstaller(Buffer.from('#!/usr/bin/env bash\necho\n')),/autonomo/)
  await assert.rejects(inspectInstaller(installer(base().filter(([name])=>!name.endsWith('install.sh')))),/incompleto/)
  await assert.rejects(inspectInstaller(installer(base('1.0.0','altro'))),/non è DEA Smart DMX/)
  await assert.rejects(inspectInstaller(installer([...base(),['smart-dmx/../etc/passwd','x']])),/percorsi non validi/)
  await assert.rejects(inspectInstaller(installer([...base(),['smart-dmx/link','','2']])),/collegamenti/)
  const broken=installer(); broken[broken.length-20]=0x21
  await assert.rejects(inspectInstaller(broken),/danneggiato|troncato/)
})

test('Il controller verifica impronta, dimensione e versione prima di accodare l’installazione da file',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'sdmx-ota-upload-'))
  try{
    const ota=new OtaController(dir,true,join(dir,'result.json'))
    const buffer=installer()
    const send=(data,options)=>ota.receive(Readable.from([data.subarray(0,100),data.subarray(100)]),{length:data.length,...options})
    await assert.rejects(send(buffer,{expected:'0'.repeat(64)}),/non corrisponde/)
    await assert.rejects(send(buffer,{length:buffer.length+1}),/incompleto/)
    await assert.rejects(send(installer(base('0.0.1'))),/più vecchio/)
    assert.equal(ota.upload,null)
    const upload=await send(buffer,{expected:sha256(buffer),name:'Installa<x>.sh'})
    assert.deepEqual([upload.tag,upload.verified,upload.name],['v9.9.9',true,'Installax.sh'])
    assert.deepEqual(await readFile(join(dir,'ota-upload.sh')),buffer)
    assert.equal((await stat(join(dir,'ota-upload.sh'))).size,buffer.length)
    await assert.rejects(ota.scheduleUpload('f'.repeat(64)),/non è più disponibile/)
    await ota.scheduleUpload(upload.sha256)
    const request=JSON.parse(await readFile(join(dir,'ota-request.json'),'utf8'))
    assert.deepEqual([request.source,request.sha256,request.tag,request.state],['file',upload.sha256,'v9.9.9','pending'])
    assert.ok(Buffer.byteLength(JSON.stringify(request))<=512)
    await assert.rejects(send(buffer),/già in corso/)
    assert.equal(ota.status().upload,null)
  }finally{await rm(dir,{recursive:true,force:true})}
})

test('Si può reinstallare la stessa versione e annullare il pacchetto caricato',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'sdmx-ota-upload-'))
  try{
    const ota=new OtaController(dir,true,join(dir,'result.json'))
    const buffer=installer(base(installedVersion))
    const upload=await ota.receive(Readable.from([buffer]),{length:buffer.length})
    assert.equal(upload.verified,false)
    await ota.discard()
    assert.equal(ota.upload,null)
    await assert.rejects(stat(join(dir,'ota-upload.sh')),/ENOENT/)
    const off=new OtaController(dir,false)
    await assert.rejects(off.receive(Readable.from([buffer]),{length:buffer.length}),/Raspberry Pi installato/)
  }finally{await rm(dir,{recursive:true,force:true})}
})

test('Un pacchetto beta si carica sopra la stabile, ma non sopra la stabile omonima',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'sdmx-ota-upload-'))
  try{
    const ota=new OtaController(dir,true,join(dir,'result.json'))
    const send=data=>ota.receive(Readable.from([data]),{length:data.length})
    const [major,minor,patch]=installedVersion.split('-')[0].split('.').map(Number)
    const upload=await send(installer(base(major+'.'+(minor+1)+'.0-beta.1')))
    assert.deepEqual([upload.tag,upload.prerelease],['v'+major+'.'+(minor+1)+'.0-beta.1',true])
    await ota.discard()
    if(!installedVersion.includes('-'))await assert.rejects(send(installer(base(installedVersion+'-beta.1'))),/più vecchio/)
    await assert.rejects(inspectInstaller(installer(base('v9.9.9'))),/non è DEA Smart DMX/)
    assert.equal((await send(installer())).prerelease,false)
  }finally{await rm(dir,{recursive:true,force:true})}
})
