import {createPublicKey,verify,createHash} from 'node:crypto'
import {createWriteStream} from 'node:fs'
import {pipeline} from 'node:stream/promises'
import {compareVersions,isPrerelease} from './version.mjs'

const key=createPublicKey({key:Buffer.from('MCowBQYDK2VwAyEAXRaBMbqw2qy7b1oR60esQFjYnLBcXoVP7EmpBVEOePw=','base64'),format:'der',type:'spki'})
const repo='https://github.com/stackoverfio/dea-smart-dmx/releases/'
const maxSize=600*1024*1024

export function target(tag){
  const m=typeof tag==='string'&&/^(windows|debian)-v(\d{1,7}\.\d{1,7}\.\d{1,7}(?:-beta\.\d{1,7})?)(?:-r([1-9]\d{0,5}))?$/.exec(tag)
  if(!m||(m[1]==='debian')!==Boolean(m[3]))return null
  const [,platform,version,rev]=m
  const name=rev?'dea-smart-dmx_'+version+'-'+rev+'_amd64.deb':'DEA-Smart-DMX-Windows-x64.exe'
  return {tag,platform,version,revision:Number(rev||0),name,url:repo+'download/'+tag+'/'+name,page:repo+'tag/'+tag}
}

function compare(a,b){
  return compareVersions(a.version,b.version)||a.revision-b.revision
}

export function newer(tag,current){
  const a=target(tag), b=target(current)
  return Boolean(a&&b&&a.platform===b.platform&&compare(a,b)>0)
}

export function pick(list,current,channel){
  const candidates=[]
  for(const row of list){
    const t=target(row?.tag_name)
    if(!t||row.draft||!newer(t.tag,current)||!Array.isArray(row.assets))continue
    const prerelease=Boolean(row.prerelease)||isPrerelease(t.version)
    if(prerelease&&channel!=='beta')continue
    const file=row.assets.find(a=>a.name===t.name&&a.browser_download_url===t.url&&a.state==='uploaded')
    const sig=row.assets.find(a=>a.name===t.name+'.sig'&&a.browser_download_url===t.url+'.sig'&&a.state==='uploaded')
    const sha256=file?.digest?.match(/^sha256:([a-f0-9]{64})$/)?.[1]
    if(!sha256||!sig||!Number.isSafeInteger(file.size)||file.size<=0||file.size>maxSize)continue
    candidates.push({...t,sha256,prerelease,size:file.size,publishedAt:row.published_at??null,title:String(row.name||t.tag).slice(0,200),
      changelog:String(row.body||'').slice(0,8000)})
  }
  return candidates.sort((a,b)=>compare(b,a))[0]??null
}

export function message(tag,sha256){
  return Buffer.from('DEA Smart DMX OTA v1\n'+tag+'\n'+sha256+'\n')
}

export function authenticate(proof,current,publicKey=key){
  const {tag,sha256,signature}=proof
  if(!newer(tag,current)||typeof sha256!=='string'||!/^[a-f0-9]{64}$/.test(sha256)||
    typeof signature!=='string'||!/^[A-Za-z0-9+/]{86}==$/.test(signature)||
    !verify(null,message(tag,sha256),publicKey,Buffer.from(signature,'base64')))
    throw new Error('Firma o versione del pacchetto non valida')
  return target(tag)
}

export async function fetchSmall(url,limit){
  const res=await fetch(url,{headers:{'User-Agent':'DEA-Smart-DMX'},signal:AbortSignal.timeout(20000)})
  if(!res.ok||!res.body)throw new Error('GitHub HTTP '+res.status)
  const chunks=[]
  let size=0
  const reader=res.body.getReader()
  for(;;){
    const {value:part,done}=await reader.read()
    if(done)break
    size+=part.length
    if(size>limit){await reader.cancel();throw new Error('Risposta troppo grande')}
    chunks.push(part)
  }
  return Buffer.concat(chunks).toString('utf8')
}

export async function download(proof,current,path){
  const item=authenticate(proof,current)
  const res=await fetch(item.url,{signal:AbortSignal.timeout(360000)})
  if(!res.ok||!res.body)throw new Error('Download HTTP '+res.status)
  await saveVerified(res.body,proof.sha256,path)
}

export async function saveVerified(body,sha256,path){
  const hash=createHash('sha256')
  let size=0
  async function* bytes(){
    for await(const part of body){
      size+=part.length
      if(size>maxSize)throw new Error('Pacchetto troppo grande')
      hash.update(part)
      yield part
    }
  }
  await pipeline(bytes(),createWriteStream(path,{flags:'wx',mode:0o600}))
  if(!size||hash.digest('hex')!==sha256)throw new Error('SHA-256 del pacchetto non valido')
}
