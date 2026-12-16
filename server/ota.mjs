import { execFile } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { link, readFile, stat, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { uid, requireThat } from './model.mjs'

const exec=promisify(execFile)
const pkg=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'))
export const repository=new URL(pkg.repository.url).pathname.slice(1).replace(/\.git$/,'')
export const installedVersion=pkg.version
export const updateInterface='sdmx-update'
export const requestName='ota-request.json'
export const resultPath='/run/smart-dmx-ota/result.json'
const JOB_TIMEOUT=450000
const RESULT_MAX_AGE=3600000
const installerName='Installa-Smart-DMX-Raspberry.sh'
const semver=/^v?(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/
const run=(file,args,options={})=>exec(file,args,{timeout:3500,maxBuffer:16384,...options})

export function newerVersion(tag,installed) {
  const next=semver.exec(tag)?.slice(1).map(Number)
  const current=semver.exec(installed)?.slice(1).map(Number)
  if(!next||!current)return false
  for(let i=0;i<3;i++)if(next[i]!==current[i])return next[i]>current[i]
  return false
}

export function parseRelease(raw,installed=installedVersion,repo=repository){
  if(raw?.draft||raw?.prerelease||!newerVersion(raw?.tag_name,installed))return null
  const tag=raw.tag_name
  const url='https://github.com/'+repo+'/releases/download/'+tag+'/'+installerName
  const asset=Array.isArray(raw.assets)?raw.assets.find(item=>item.name===installerName&&item.state==='uploaded'):null
  const digest=asset?.digest?.match(/^sha256:([a-f0-9]{64})$/i)?.[1]?.toLowerCase()
  requireThat(asset?.browser_download_url===url&&digest,'Release senza installer verificabile')
  return {tag,url,sha256:digest,title:String(raw.name||tag).slice(0,250),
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

export async function latestRelease(){
  const endpoint='https://api.github.com/repos/'+repository+'/releases/latest'
  const {stdout}=await run('curl',['-q','--ipv4','--interface',updateInterface,'--noproxy','*',
    '--proto','=https','--silent','--show-error','--connect-timeout','6','--max-time','12',
    '--header','Accept: application/vnd.github+json','--header','User-Agent: DEA-Smart-DMX',
    '--write-out','\n%{http_code}',endpoint],{timeout:14000,maxBuffer:512*1024})
  const split=stdout.lastIndexOf('\n'), code=stdout.slice(split+1)
  if(code==='404')return null
  requireThat(code==='200','GitHub non ha restituito la release (HTTP '+code+')')
  return parseRelease(JSON.parse(stdout.slice(0,split)))
}

export class OtaController {
  constructor(data,enabled,resultFile=resultPath){
    this.enabled=enabled
    this.path=join(data,requestName)
    this.resultFile=resultFile
    this.state=enabled?'offline':'unsupported'
    this.release=null
    this.error=''
    this.checkedAt=0
    this.job=null
    this.refreshing=false
  }
  async syncJob(now){
    if(this.job&&this.job.state!=='pending')return
    const result=await readFile(this.resultFile,'utf8').then(text=>JSON.parse(text)).catch(()=>null)
    if(result&&['installing','failed','installed'].includes(result.state)){
      if(this.job?.id===result.id){
        if(result.state!=='installing')this.job={...this.job,state:result.state,error:result.error??''}
      }else if(!this.job&&typeof result.id==='string'&&semver.test(result.tag)){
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
        this.checkedAt=0
        return
      }
      if(now-this.checkedAt<(this.state==='error'?30000:90000))return
      this.checkedAt=now
      this.state='checking'
      try{
        this.release=await latestRelease()
        this.state=this.release?'available':'current'
        this.error=''
      }catch(error){
        this.release=null
        this.state='error'
        this.error=error.message
      }
    }finally{this.refreshing=false}
  }
  async schedule(tag){
    requireThat(this.enabled&&this.state==='available'&&this.release?.tag===tag,'La release non è più disponibile')
    requireThat(this.job?.state!=='pending','Aggiornamento già in corso')
    const job={tag,id:uid(),at:Date.now(),state:'pending'}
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
    return {installed:installedVersion,repository,interface:updateInterface,state:this.state,
      release:this.release,error:this.error,checkedAt:this.checkedAt||null,job:this.job}
  }
}
