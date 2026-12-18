import {createConnection} from 'node:net'
import {join} from 'node:path'
import {rename,rm} from 'node:fs/promises'
import {DatabaseSync,backup} from 'node:sqlite'
import {OtaController} from './ota.mjs'
import {pick,target,authenticate,download,fetchSmall} from './pc-package.mjs'

const feed='https://api.github.com/repos/stackoverfio/dea-smart-dmx/releases?per_page=50'

export function requestDebian(proof){
  return new Promise((_,reject)=>{
    const socket=createConnection('/run/dea-smart-dmx-ota.sock')
    socket.setTimeout(480000,()=>socket.destroy(new Error('Tempo di installazione scaduto')))
    socket.once('connect',()=>socket.write(JSON.stringify(proof)+'\n'))
    socket.once('error',reject)
    socket.once('close',()=>reject(new Error('Installazione Debian interrotta. Verifica il servizio OTA.')))
    socket.once('data',data=>{
      socket.destroy()
      reject(new Error(data.toString('utf8').slice(0,250)))
    })
  })
}

export class PcOta extends OtaController {
  constructor(data,current,finish){
    super(data,false)
    this.current=current
    this.platform=target(current).platform
    this.data=data
    this.finish=finish
    this.state='checking'
  }
  status(){
    return {...super.status(),platform:this.platform,interface:'internet',installed:this.current}
  }
  async refresh(now=Date.now()){
    if(this.refreshing||this.job?.state==='pending'||(this.checkedAt&&now-this.checkedAt<1800000))return
    this.refreshing=true
    const channel=this.channel
    this.state='checking'
    this.release=null
    this.error=''
    try{
      const list=JSON.parse(await fetchSmall(feed,5*1024*1024))
      if(this.channel!==channel)return
      this.release=pick(list,this.current,channel)
      this.state=this.release?'available':'current'
    }catch(error){
      this.error='Verifica GitHub non riuscita. '+error.message
      this.state='error'
    }finally{
      if(this.channel===channel)this.checkedAt=Date.now()
      this.refreshing=false
    }
  }
  async schedule(tag){
    if(this.refreshing||this.job?.state==='pending'||!this.release||this.release.tag!==tag||
       this.state!=='available'||this.release.prerelease&&this.channel!=='beta')
      throw new Error('Aggiornamento non disponibile. Controlla di nuovo.')
    this.job={tag,state:'pending',at:Date.now()}
    this.install(this.release).catch(error=>{
      this.job={tag,state:'failed',error:error.message,at:Date.now()}
    })
  }
  async install(release){
    const {tag,sha256}=release
    const signature=(await fetchSmall(target(tag).url+'.sig',512)).trim()
    const proof={tag,sha256,signature}
    authenticate(proof,this.current)
    const snapshot=join(this.data,'prima-aggiornamento.sqlite')
    const db=new DatabaseSync(join(this.data,'controller.sqlite'),{readOnly:true})
    try{
      await backup(db,snapshot+'.tmp')
      await rename(snapshot+'.tmp',snapshot)
    }finally{db.close()}
    if(this.platform==='debian')return requestDebian(proof)
    const installer=join(this.data,'DEA-Update.exe')
    const partial=installer+'.part'
    await rm(partial,{force:true})
    try{
      await download(proof,this.current,partial)
      await rename(partial,installer)
    }finally{await rm(partial,{force:true})}
    this.finish()
  }
}
