import { execFile } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { link, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { uid, requireThat } from './model.mjs'
import { inspectInstaller, INSTALLER_MAX_BYTES } from './installer-package.mjs'
import { compareVersions, isPrerelease, newerVersion, validVersion } from './version.mjs'

export { newerVersion }

const exec=promisify(execFile)
const pkg=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'))
export const repository=new URL(pkg.repository.url).pathname.slice(1).replace(/\.git$/,'')
export const installedVersion=pkg.version
export const updateInterface='sdmx-update'
export const requestName='ota-request.json'
export const uploadName='ota-upload.sh'
export const resultPath='/run/smart-dmx-ota/result.json'
export const channelName='ota-channel.json'
export const channels=['stable','beta']
const JOB_TIMEOUT=450000
const RESULT_MAX_AGE=3600000
const installerName='Installa-Smart-DMX-Raspberry.sh'
const run=(file,args,options={})=>exec(file,args,{timeout:3500,maxBuffer:16384,...options})

// Canale stabile: solo release normali con tag x.y.z. Canale beta: anche pre-release (x.y.z-beta.n).
const allowed=(raw,channel)=>!raw?.draft&&validVersion(raw?.tag_name)&&
  (channel==='beta'||!raw.prerelease&&!isPrerelease(raw.tag_name))

export function parseRelease(raw,installed=installedVersion,repo=repository,channel='stable',anyVersion=false){
  if(!allowed(raw,channel)||!anyVersion&&!newerVersion(raw.tag_name,installed))return null
  const tag=raw.tag_name
  const url='https://github.com/'+repo+'/releases/download/'+tag+'/'+installerName
  const asset=Array.isArray(raw.assets)?raw.assets.find(item=>item.name===installerName&&item.state==='uploaded'):null
  const digest=asset?.digest?.match(/^sha256:([a-f0-9]{64})$/i)?.[1]?.toLowerCase()
  requireThat(asset?.browser_download_url===url&&digest,'Release senza installer verificabile')
  return {tag,url,sha256:digest,prerelease:Boolean(raw.prerelease)||isPrerelease(tag),title:String(raw.name||tag).slice(0,250),
    changelog:String(raw.body??'').slice(0,16000),publishedAt:raw.published_at??null,
    page:'https://github.com/'+repo+'/releases/tag/'+tag}
}

export async function updateNetworkReady(){
  if(process.platform!=='linux')return false
  try{
    const [,route,connection,lease]=await Promise.all([
      run('systemctl',['is-active','--quiet','smart-dmx-updates-network.service']),
      run('ip',['-4','route','show','default','dev',updateInterface]),
      run('nmcli',['-g','GENERAL.CONNECTION','device','show',updateInterface]),
      run('nmcli',['-g','DHCP4.OPTION','device','show',updateInterface])
    ])
    return Boolean(route.stdout.trim()&&connection.stdout.trim()==='Smart DMX Internet'&&lease.stdout.trim())
  }catch{return false}
}

// Tra le release elencate sceglie la più recente ammessa dal canale, stabile o beta che sia.
export function pickRelease(list,installed=installedVersion,repo=repository,channel='beta'){
  requireThat(Array.isArray(list),'GitHub ha restituito un elenco di release non valido')
  const best=list.filter(raw=>allowed(raw,channel)&&newerVersion(raw.tag_name,installed))
    .reduce((top,raw)=>!top||compareVersions(raw.tag_name,top.tag_name)>0?raw:top,null)
  return best?parseRelease(best,installed,repo,channel):null
}

// Elenco per scegliere una versione, anche precedente: solo release del canale con installer verificabile,
// esclusa quella installata, dalla più recente. La prima resta quella suggerita.
export function listReleases(list,installed=installedVersion,repo=repository,channel='stable',limit=12){
  requireThat(Array.isArray(list),'GitHub ha restituito un elenco di release non valido')
  return list.filter(raw=>allowed(raw,channel)&&compareVersions(raw.tag_name,installed)!==0)
    .sort((a,b)=>compareVersions(b.tag_name,a.tag_name))
    .flatMap(raw=>{try{const release=parseRelease(raw,installed,repo,channel,true);return release?[release]:[]}catch{return []}})
    .slice(0,limit)
    .map(release=>({...release,changelog:release.changelog.slice(0,4000),older:compareVersions(release.tag,installed)<0}))
}

async function github(path,maxBuffer){
  const endpoint='https://api.github.com/repos/'+repository+path
  const {stdout}=await run('curl',['-q','--ipv4','--interface',updateInterface,'--noproxy','*',
    '--proto','=https','--silent','--show-error','--connect-timeout','6','--max-time','12',
    '--header','Accept: application/vnd.github+json','--header','User-Agent: DEA-Smart-DMX',
    '--write-out','\n%{http_code}',endpoint],{timeout:14000,maxBuffer})
  const split=stdout.lastIndexOf('\n'), code=stdout.slice(split+1)
  if(code==='404')return null
  requireThat(code==='200','GitHub non ha restituito la release (HTTP '+code+')')
  return JSON.parse(stdout.slice(0,split))
}

export async function channelReleases(channel='stable'){
  const list=await github('/releases?per_page=30',6*1024*1024)??[]
  return {latest:pickRelease(list,installedVersion,repository,channel),releases:listReleases(list,installedVersion,repository,channel)}
}
// Per installare una versione scelta dall'elenco, anche precedente: la release viene riletta da GitHub.
export async function releaseByTag(channel,tag){
  requireThat(validVersion(tag),'Versione non valida')
  const raw=await github('/releases/tags/'+encodeURIComponent(tag),512*1024)
  const release=raw&&parseRelease(raw,installedVersion,repository,channel,true)
  requireThat(release?.tag===tag,'La release scelta non è disponibile sul canale '+(channel==='beta'?'Beta':'Stabile'))
  return release
}

export async function latestRelease(channel='stable'){
  if(channel==='beta')return pickRelease(await github('/releases?per_page=20',4*1024*1024)??[])
  const raw=await github('/releases/latest',512*1024)
  return raw&&parseRelease(raw)
}

export function readChannel(file){
  try{
    const value=JSON.parse(readFileSync(file,'utf8'))?.channel
    return channels.includes(value)?value:'stable'
  }catch{return 'stable'}
}

export class OtaController {
  constructor(data,enabled,resultFile=resultPath){
    this.enabled=enabled
    this.path=join(data,requestName)
    this.resultFile=resultFile
    this.state=enabled?'offline':'unsupported'
    this.release=null
    this.releases=[]
    this.error=''
    this.checkedAt=0
    this.job=null
    this.refreshing=false
    this.uploadFile=join(data,uploadName)
    this.upload=null
    this.receiving=false
    this.channelFile=join(data,channelName)
    this.channel=readChannel(this.channelFile)
  }
  // Il canale scelto resta salvato sul Pi; cambiarlo forza una nuova verifica su GitHub.
  async setChannel(channel){
    requireThat(channels.includes(channel),'Canale di aggiornamento non valido')
    requireThat(this.job?.state!=='pending','Aggiornamento in corso')
    if(channel===this.channel)return
    const temporary=this.channelFile+'.'+uid()
    try{
      await writeFile(temporary,JSON.stringify({channel})+'\n',{flag:'wx',mode:0o600})
      await rename(temporary,this.channelFile)
    }finally{await unlink(temporary).catch(()=>{})}
    this.channel=channel
    this.release=null
    this.releases=[]
    this.checkedAt=0
    if(['available','current','error'].includes(this.state))this.state='checking'
    this.error=''
  }
  async syncJob(now){
    if(this.job&&this.job.state!=='pending')return
    const result=await readFile(this.resultFile,'utf8').then(text=>JSON.parse(text)).catch(()=>null)
    if(result&&['installing','failed','installed'].includes(result.state)){
      if(this.job?.id===result.id){
        if(result.state!=='installing')this.job={...this.job,state:result.state,error:result.error??''}
      }else if(!this.job&&typeof result.id==='string'&&validVersion(result.tag)){
        const at=result.at??await stat(this.resultFile).then(file=>file.mtimeMs).catch(()=>0)
        const maxAge=result.state==='installing'?JOB_TIMEOUT:RESULT_MAX_AGE
        if(at<=now&&now-at<maxAge){
          this.job={id:result.id,tag:result.tag,state:result.state==='installing'?'pending':result.state,at,error:result.error??''}
        }
      }
    }
    if(this.job?.state==='pending'&&now-this.job.at>JOB_TIMEOUT){
      const queued=await readFile(this.path,'utf8').then(text=>JSON.parse(text)).catch(()=>null)
      if(queued?.id===this.job.id)await unlink(this.path).catch(()=>{})
      this.job={...this.job,state:'failed',error:'Il servizio di aggiornamento non ha risposto.'}
    }
  }
  async refresh(now=Date.now()){
    if(!this.enabled||this.refreshing)return
    this.refreshing=true
    try{
      await this.syncJob(now)
      if(this.job?.state==='pending')return
      if(!await updateNetworkReady()){
        this.state='offline'
        this.error=''
        this.release=null
        this.releases=[]
        this.checkedAt=0
        return
      }
      if(now-this.checkedAt<(this.state==='error'?30000:90000))return
      this.checkedAt=now
      this.state='checking'
      const channel=this.channel
      try{
        const {latest:release,releases}=await channelReleases(channel)
        if(channel!==this.channel){this.checkedAt=0;return}
        this.release=release
        this.releases=releases
        this.state=release?'available':'current'
        this.error=''
      }catch(error){
        if(channel!==this.channel){this.checkedAt=0;return}
        this.release=null
        this.releases=[]
        this.state='error'
        this.error=error.message
      }
    }finally{this.refreshing=false}
  }
  async schedule(tag,{older=false}={}){
    requireThat(this.job?.state!=='pending','Aggiornamento già in corso')
    if(this.enabled&&this.state==='available'&&this.release?.tag===tag){
      await this.discard()
      await this.enqueue({tag,id:uid(),at:Date.now(),state:'pending',channel:this.channel})
      return
    }
    // Versione scelta dall'elenco: se è precedente serve la conferma esplicita del ritorno indietro.
    const chosen=this.enabled&&['available','current'].includes(this.state)?this.releases.find(release=>release.tag===tag):null
    requireThat(chosen,'La release non è più disponibile')
    requireThat(!chosen.older||older===true,'Conferma il ritorno a una versione precedente')
    await this.discard()
    await this.enqueue({tag,id:uid(),at:Date.now(),state:'pending',channel:this.channel,pick:true})
  }
  // Riceve un installer dal browser, lo verifica e lo conserva per l'installazione confermata.
  async receive(stream,{length,expected=null,name=''}){
    requireThat(this.enabled,'Gli aggiornamenti dall’app sono disponibili sul Raspberry Pi installato con lo script.')
    requireThat(this.job?.state!=='pending'&&!this.receiving,'Aggiornamento o caricamento già in corso')
    requireThat(Number.isSafeInteger(length)&&length>0,'Dimensione del file mancante')
    requireThat(length<=INSTALLER_MAX_BYTES,'Il file supera i 16 MB')
    requireThat(expected===null||/^[a-f0-9]{64}$/.test(expected),'SHA-256 non valido')
    this.receiving=true
    try{
      const parts=[]
      let size=0
      for await(const chunk of stream){
        size+=chunk.length
        requireThat(size<=length,'Il file supera la dimensione dichiarata')
        parts.push(chunk)
      }
      requireThat(size===length,'Caricamento incompleto. Riprova.')
      const buffer=Buffer.concat(parts,size)
      const info=await inspectInstaller(buffer)
      requireThat(expected===null||info.sha256===expected,'Lo SHA-256 non corrisponde al file .sha256. Scarica di nuovo la release.')
      requireThat(compareVersions(info.version,installedVersion)>=0,
        'Il pacchetto '+info.version+' è più vecchio della versione installata '+installedVersion+'.')
      await this.discard()
      const temporary=this.uploadFile+'.'+uid()
      try{
        await writeFile(temporary,buffer,{flag:'wx',mode:0o600})
        await rename(temporary,this.uploadFile)
      }finally{await unlink(temporary).catch(()=>{})}
      this.upload={...info,tag:'v'+info.version,prerelease:isPrerelease(info.version),verified:expected!==null,
        name:String(name).replace(/[^\w.\- ]/g,'').slice(0,80),at:Date.now()}
      return this.upload
    }finally{this.receiving=false}
  }
  async discard(){
    requireThat(this.job?.state!=='pending','Aggiornamento in corso')
    this.upload=null
    await unlink(this.uploadFile).catch(()=>{})
  }
  async scheduleUpload(sha256){
    requireThat(this.enabled&&this.upload?.sha256===sha256,'Il pacchetto caricato non è più disponibile. Caricalo di nuovo.')
    requireThat(this.job?.state!=='pending','Aggiornamento già in corso')
    await this.enqueue({tag:this.upload.tag,id:uid(),at:Date.now(),state:'pending',source:'file',sha256})
    this.upload=null
  }
  async enqueue(job){
    this.job=job
    const temporary=this.path+'.'+job.id
    try{
      await writeFile(temporary,JSON.stringify(job),{flag:'wx',mode:0o600})
      await link(temporary,this.path)
    }
    catch(error){this.job=null;throw error}
    finally{await unlink(temporary).catch(()=>{})}
  }
  status(){
    return {installed:installedVersion,prerelease:isPrerelease(installedVersion),channel:this.channel,
      repository,interface:updateInterface,state:this.state,
      release:this.release,releases:this.releases??[],error:this.error,checkedAt:this.checkedAt||null,job:this.job,
      upload:this.upload,receiving:this.receiving,maxUpload:INSTALLER_MAX_BYTES}
  }
}
