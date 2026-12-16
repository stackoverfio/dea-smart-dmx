import { open, rename, unlink, writeFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { spawn } from 'node:child_process'
import { latestRelease, requestName, resultPath, updateNetworkReady } from '../server/ota.mjs'

const request='/var/lib/smart-dmx/'+requestName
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
  if(!/^[a-f0-9-]{36}$/.test(input?.id??'')||!/^v?\d+\.\d+\.\d+$/.test(input?.tag??''))
    throw new Error('Richiesta OTA non valida')
  id=input.id
  tag=input.tag
  if(!Number.isFinite(input.at)||Date.now()-input.at>120000||input.at>Date.now()+5000)throw new Error('Richiesta OTA scaduta')
  await report('installing')
  if(!await updateNetworkReady())throw new Error('La connessione Internet su sdmx-update non è più disponibile')
  const release=await latestRelease()
  if(release?.tag!==tag)throw new Error('La release è cambiata. Verifica gli aggiornamenti dall’app.')
  await new Promise((resolve,reject)=>{
    const child=spawn('/usr/local/sbin/smart-dmx-aggiorna',[release.url,release.sha256],{stdio:'inherit'})
    child.once('error',reject)
    child.once('exit',code=>code===0?resolve():reject(new Error('Installazione fallita. Controlla il log di smart-dmx-ota.')))
  })
  await report('installed')
}catch(error){
  if(id===null)await unlink(request).catch(()=>{})
  await report('failed',error.message)
  console.error(error.message)
  process.exitCode=1
}
