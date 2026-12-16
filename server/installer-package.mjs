import { createHash } from 'node:crypto'
import { gunzip } from 'node:zlib'
import { promisify } from 'node:util'
import { requireThat } from './model.mjs'

// Controlli sull'installer autonomo (bootstrap + marcatore + tar.gz in base64) caricato dall'app.
const unzip=promisify(gunzip)
export const INSTALLER_MAX_BYTES=16*1024*1024
const ARCHIVE_MAX_BYTES=64*1024*1024
const SHEBANG='#!/usr/bin/env bash\n'
const MARKER='\n__SMART_DMX_ARCHIVE__\n'
const PACKAGE_NAME='smart-dmx-lighting-controller'
const REQUIRED=['smart-dmx/package.json','smart-dmx/deploy/install.sh','smart-dmx/deploy/bootstrap.sh',
  'smart-dmx/server/app.mjs','smart-dmx/public/index.html']
const version=/^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/

export const sha256=buffer=>createHash('sha256').update(buffer).digest('hex')

const text=(block,start,length)=>{
  const end=block.indexOf(0,start)
  return block.subarray(start,end<0||end>start+length?start+length:end).toString('utf8')
}
const octal=(block,start,length)=>{
  const raw=text(block,start,length).trim()
  requireThat(/^[0-7]{1,11}$/.test(raw),'Archivio dell’installer danneggiato')
  return Number.parseInt(raw,8)
}
const paxPath=payload=>{
  let offset=0, found=null
  while(offset<payload.length){
    const space=payload.indexOf(32,offset), length=Number(payload.subarray(offset,space).toString('latin1'))
    requireThat(space>offset&&Number.isInteger(length)&&length>space-offset&&offset+length<=payload.length,
      'Archivio dell’installer danneggiato')
    const record=payload.subarray(space+1,offset+length-1).toString('utf8'), equal=record.indexOf('=')
    if(record.slice(0,equal)==='path')found=record.slice(equal+1)
    offset+=length
  }
  return found
}

// Restituisce i file normali dell'archivio tar (formati ustar, pax e nomi lunghi GNU).
export function tarEntries(archive){
  const entries=new Map()
  let offset=0, longName=null
  while(offset+512<=archive.length){
    const block=archive.subarray(offset,offset+512)
    if(block.every(byte=>byte===0))break
    const stored=octal(block,148,8)
    const sum=block.reduce((total,byte,index)=>total+(index>=148&&index<156?32:byte),0)
    requireThat(sum===stored,'Archivio dell’installer danneggiato')
    const size=octal(block,124,12), type=String.fromCharCode(block[156]||48)
    const start=offset+512, end=start+size
    requireThat(end<=archive.length,'Archivio dell’installer troncato')
    const payload=archive.subarray(start,end)
    const prefix=block.subarray(257,263).toString('latin1').startsWith('ustar')?text(block,345,155):''
    let name=longName??(prefix?prefix+'/':'')+text(block,0,100)
    longName=null
    if(type==='x'){longName=paxPath(payload)}
    else if(type==='L'){longName=text(payload,0,payload.length)}
    else if(type!=='g'){
      requireThat(!name.startsWith('/')&&!name.split('/').includes('..'),'L’installer contiene percorsi non validi')
      requireThat(type==='0'||type==='5','L’installer contiene collegamenti o file speciali')
      if(type==='0')entries.set(name,payload)
    }
    offset=start+Math.ceil(size/512)*512
  }
  return entries
}

// Verifica formato e contenuto senza eseguire nulla. Restituisce versione e impronta.
export async function inspectInstaller(buffer){
  requireThat(Buffer.isBuffer(buffer)&&buffer.length>0,'File vuoto')
  requireThat(buffer.length<=INSTALLER_MAX_BYTES,'Il file supera i 16 MB')
  requireThat(buffer.subarray(0,SHEBANG.length).toString('latin1')===SHEBANG,
    'Non è un installer Smart DMX. Scegli Installa-Smart-DMX-Raspberry.sh.')
  const marker=buffer.indexOf(MARKER)
  requireThat(marker>0,'Non è l’installer autonomo. Scegli Installa-Smart-DMX-Raspberry.sh.')
  const encoded=buffer.subarray(marker+MARKER.length).toString('latin1').replace(/[\r\n]/g,'')
  requireThat(encoded.length>0&&/^[A-Za-z0-9+/]+={0,2}$/.test(encoded),'Archivio dell’installer danneggiato')
  let archive
  try{archive=await unzip(Buffer.from(encoded,'base64'),{maxOutputLength:ARCHIVE_MAX_BYTES})}
  catch{throw new Error('Archivio dell’installer danneggiato')}
  const entries=tarEntries(archive)
  for(const name of REQUIRED)requireThat(entries.has(name),'Il pacchetto è incompleto: manca '+name.slice(10))
  let pkg
  try{pkg=JSON.parse(entries.get('smart-dmx/package.json').toString('utf8'))}
  catch{throw new Error('package.json dell’installer non valido')}
  requireThat(pkg?.name===PACKAGE_NAME&&version.test(pkg.version??''),'Il pacchetto non è DEA Smart DMX')
  return {version:pkg.version,sha256:sha256(buffer),size:buffer.length}
}

// Confronto numerico tra versioni x.y.z: positivo se a è più recente di b.
export function compareVersions(a,b){
  const left=version.exec(String(a).replace(/^v/,''))?.slice(1).map(Number)
  const right=version.exec(String(b).replace(/^v/,''))?.slice(1).map(Number)
  if(!left||!right)return Number.NaN
  for(let i=0;i<3;i++)if(left[i]!==right[i])return left[i]-right[i]
  return 0
}
