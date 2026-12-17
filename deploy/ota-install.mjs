import { mkdtemp, open, rename, rm, unlink, writeFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { installedVersion, latestRelease, releaseByTag, requestName, resultPath, updateNetworkReady, uploadName } from '../server/ota.mjs'
import { inspectInstaller, INSTALLER_MAX_BYTES, sha256 } from '../server/installer-package.mjs'
import { compareVersions, validVersion } from '../server/version.mjs'

const request='/var/lib/smart-dmx/'+requestName
const upload='/var/lib/smart-dmx/'+uploadName
const install=args=>new Promise((resolve,reject)=>{
  const child=spawn('/usr/local/sbin/smart-dmx-aggiorna',args,{stdio:'inherit'})
  child.once('error',reject)
  child.once('exit',code=>code===0?resolve():reject(new Error('Installazione fallita. Controlla il log di smart-dmx-ota.')))
})

// Il file caricato appartiene all'account del servizio: root ne legge una copia e la verifica di nuovo.
async function uploadedInstaller(expected){
  const fd=await open(upload,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK)
  let buffer
  try{
    const stat=await fd.stat()
    if(!stat.isFile()||stat.size<1||stat.size>INSTALLER_MAX_BYTES)throw new Error('Pacchetto caricato non valido')
    buffer=Buffer.alloc(stat.size)
    const {bytesRead}=await fd.read(buffer,0,stat.size,0)
    if(bytesRead!==stat.size)throw new Error('Pacchetto caricato non valido')
  }finally{await fd.close()}
  await unlink(upload).catch(()=>{})
  if(sha256(buffer)!==expected)throw new Error('Il pacchetto caricato è cambiato. Caricalo di nuovo.')
  const info=await inspectInstaller(buffer)
  if('v'+info.version!==tag)throw new Error('La versione del pacchetto non corrisponde.')
  if(compareVersions(info.version,installedVersion)<0)throw new Error('Il pacchetto è più vecchio della versione installata.')
  return buffer
}
let id=null
let tag=null

async function report(state,error=''){
  const temporary=resultPath+'.part'
  await writeFile(temporary,JSON.stringify({id,tag,state,error,at:Date.now()})+'\n',{mode:0o644})
  await rename(temporary,resultPath)
}

try{
  const fd=await open(request,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK)
  let input
  try{
    const stat=await fd.stat()
    if(!stat.isFile()||stat.size>512)throw new Error('Richiesta OTA non valida')
    const data=Buffer.alloc(513)
    const {bytesRead}=await fd.read(data)
    if(bytesRead>512)throw new Error('Richiesta OTA non valida')
    input=JSON.parse(data.subarray(0,bytesRead).toString('utf8'))
  }finally{await fd.close()}
  await unlink(request)
  if(!/^[a-f0-9-]{36}$/.test(input?.id??'')||!validVersion(input?.tag))
    throw new Error('Richiesta OTA non valida')
  id=input.id
  tag=input.tag
  if(!Number.isFinite(input.at)||Date.now()-input.at>120000||input.at>Date.now()+5000)throw new Error('Richiesta OTA scaduta')
  if(input.source==='file'){
    if(!/^[a-f0-9]{64}$/.test(input.sha256??''))throw new Error('Richiesta OTA non valida')
    await report('installing')
    const buffer=await uploadedInstaller(input.sha256)
    const scratch=await mkdtemp(join(process.env.RUNTIME_DIRECTORY??'/run/smart-dmx-ota','upload-'))
    try{
      const installer=join(scratch,'Installa-Smart-DMX-Raspberry.sh')
      await writeFile(installer,buffer,{flag:'wx',mode:0o600})
      await install([installer])
    }finally{await rm(scratch,{recursive:true,force:true})}
  }else{
    if(input.source!==undefined||![undefined,'stable','beta'].includes(input.channel))throw new Error('Richiesta OTA non valida')
    await report('installing')
    if(!await updateNetworkReady())throw new Error('La connessione Internet su sdmx-update non è più disponibile')
    // pick: versione scelta dall'elenco (anche precedente), riletta da GitHub con il suo SHA-256.
    if(input.pick!==undefined&&input.pick!==true)throw new Error('Richiesta OTA non valida')
    const release=input.pick?await releaseByTag(input.channel??'stable',tag):await latestRelease(input.channel??'stable')
    if(release?.tag!==tag)throw new Error('La release è cambiata. Verifica gli aggiornamenti dall’app.')
    await install([release.url,release.sha256])
  }
  await report('installed')
}catch(error){
  if(id===null)await unlink(request).catch(()=>{})
  await unlink(upload).catch(()=>{})
  await report('failed',error.message)
  console.error(error.message)
  process.exitCode=1
}
