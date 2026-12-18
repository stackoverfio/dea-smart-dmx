import { createServer } from 'node:http'
import { once } from 'node:events'
import { randomInt } from 'node:crypto'
import { readFile,writeFile,rename } from 'node:fs/promises'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { adapters,selected,artRoute } from '../server/desktop-network.mjs'

const assets=new Map([
  ['/desktop/',['manager.html','text/html']],
  ['/desktop/manager.css',['manager.css','text/css']],
  ['/desktop/manager.mjs',['ui.mjs','text/javascript']],
  ['/desktop/qr.mjs',['node_modules/qrcode-generator/dist/qrcode.mjs','text/javascript']]
])
const roles=['control','output','discovery','pioneer']
const defaults={control:'',output:'',discovery:'',separateDiscovery:false,pioneer:'',port:8080}

function linkDiscovery(profile){
  // Legacy profiles stored only the two adapter IDs.
  const separateDiscovery=profile.separateDiscovery??Boolean(profile.discovery&&profile.discovery!==profile.output)
  if(typeof separateDiscovery!=='boolean')throw new Error('Preferenza di ricerca non valida')
  return {...profile,separateDiscovery,discovery:separateDiscovery?profile.discovery:profile.output}
}

export class DesktopManager {
  constructor(data,inventory=adapters){
    this.file=join(data,'network.json')
    this.inventory=inventory
    this.profile={...defaults}
    this.details=new Map()
    this.error=''
  }
  async load(){
    try{
      const saved=JSON.parse(await readFile(this.file,'utf8'))
      for(const key of roles)if(typeof saved[key]==='string')this.profile[key]=saved[key]
      this.profile=linkDiscovery({...this.profile,separateDiscovery:saved.separateDiscovery})
      if(Number.isInteger(saved.port))this.profile.port=saved.port
    }catch(error){if(error.code!=='ENOENT')this.error='Impossibile leggere il profilo di rete.'}
    this.inspect()
  }
  inspect(){
    if(process.platform!=='win32'||this.inspecting)return
    this.inspecting=true
    // Static query, no administrator privileges or user-provided arguments.
    const ps=join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe')
    execFile(ps,['-NoProfile','-NonInteractive','-Command',
      'Get-NetAdapter | Select-Object MacAddress,LinkSpeed,MediaType,InterfaceDescription,InterfaceGuid,Status | ConvertTo-Json -Compress'],
      {timeout:8000,windowsHide:true},(error,text)=>{
        this.inspecting=false
        if(error||!text)return
        try{
          this.details.clear()
          for(const row of [JSON.parse(text)].flat()){
            const mac=row.MacAddress?.replaceAll('-',':').toLowerCase()
            if(mac)this.details.set(mac,{type:row.MediaType,speed:row.LinkSpeed,model:row.InterfaceDescription,guid:row.InterfaceGuid,status:row.Status})
          }
        }catch{ /* IPv4 and MAC remain available without PowerShell. */ }
      })
  }
  attach(handler,upgrade,dispatch){
    Object.assign(this,{handler,upgrade,dispatch})
    this.timer=setInterval(()=>this.check(),2000)
    this.timer.unref()
  }
  async asset(path){
    const entry=assets.get(path)
    if(entry)return {content:await readFile(new URL(entry[0],import.meta.url)),type:entry[1]+'; charset=utf-8'}
  }
  check(){
    if(!this.lan)return
    try{
      const card=selected(this.inventory(),this.lan.card.id)
      if(card.netmask===this.lan.card.netmask)return
    }catch{ /* Fail closed and require explicit re-enable. */ }
    this.disable()
    this.error='Rete di controllo scollegata o modificata. Verifica e riattiva l’accesso.'
  }
  status(){
    this.check()
    return {profile:this.profile,url:this.lan?.url??'',error:this.error,
      pairing:this.ticket?.until>Date.now()?{code:this.ticket.code,seconds:Math.ceil((this.ticket.until-Date.now())/1000)}:null,
      adapters:this.inventory().map(card=>({...card,...this.details.get(card.mac.toLowerCase())}))}
  }
  consume(key){
    const ticket=this.ticket
    if(!this.lan||!ticket||ticket.until<=Date.now())return false
    if(--ticket.attempts===0)this.ticket=null
    if(key!==ticket.code)return false
    this.ticket=null
    return true
  }
  disable(){
    this.ticket=null
    if(!this.lan)return
    const {listener,sockets}=this.lan
    this.lan=null
    listener.close()
    // closeAllConnections alone does not close upgraded WebSockets.
    for(const socket of sockets)socket.destroy()
  }
  close(){
    this.closed=true
    clearInterval(this.timer)
    this.disable()
  }
  async enable(){
    if(this.lan)throw new Error('Disattiva prima l’accesso esistente.')
    const {port,control}=this.profile
    const card=selected(this.inventory(),control)
    if(!Number.isInteger(port)||port<1024||port>65535)throw new Error('Porta non valida')
    const host=card.address+':'+port
    const listener=createServer()
    const sockets=new Set()
    const allowed=req=>this.lan?.listener===listener&&req.headers.host===host&&req.socket.localAddress===card.address
    listener.on('request',(req,res)=>{
      if(!allowed(req)){res.writeHead(403);res.end();return}
      this.handler(req,res)
    })
    listener.on('upgrade',(req,socket,head)=>{
      if(!allowed(req)){socket.destroy();return}
      this.upgrade(req,socket,head)
    })
    listener.on('connection',socket=>{
      sockets.add(socket)
      socket.once('close',()=>sockets.delete(socket))
    })
    try{
      listener.listen({host:card.address,port,exclusive:true})
      await once(listener,'listening')
    }catch(error){
      listener.close()
      throw new Error(error.code==='EADDRINUSE'?'Porta occupata. Scegli un’altra porta.':'Ascolto non disponibile sulla scheda selezionata.')
    }
    listener.on('error',()=>{
      if(this.lan?.listener===listener){this.disable();this.error='Connessione di controllo interrotta.'}
    })
    this.lan={listener,sockets,card,url:'http://'+host}
    if(this.closed)this.disable()
    else this.check()
  }
  async change(input){
    if(this.busy||this.closed)throw new Error('Operazione in corso')
    this.busy=true
    try{
      this.error=''
      const {action}=input
      if(action==='disable')return this.disable()
      if(action==='enable')return await this.enable()
      if(action==='refresh')return this.inspect()
      if(action==='pair'&&this.lan){
        this.ticket={code:String(randomInt(10000000,100000000)),until:Date.now()+120000,attempts:8}
        return
      }
      if(action==='scan'||action==='allow'){
        const id=this.profile[action==='scan'?'discovery':'output']
        const card=artRoute(this.inventory(),id,action==='allow'?input.target:undefined)
        if(id!==input.id||card.netmask!==input.netmask)throw new Error('Scheda cambiata, aggiorna il profilo.')
        return await this.dispatch({action,id,netmask:card.netmask,target:input.target})
      }
      if(action==='deny')return await this.dispatch({action})
      if(action!=='save')throw new Error('Operazione non disponibile')
      const {port}=input
      if(!Number.isInteger(port)||port<1024||port>65535)throw new Error('Usa una porta tra 1024 e 65535.')
      const rows=this.inventory()
      const {separateDiscovery,discovery}=linkDiscovery(input)
      const profile={port,separateDiscovery}
      for(const role of roles){
        const id=role==='discovery'?discovery:input[role]
        if(id!==''&&id!==this.profile[role])selected(rows,id)
        profile[role]=id
      }
      if(this.lan&&(this.profile.control!==profile.control||this.profile.port!==port))
        throw new Error('Disattiva il controllo remoto prima di cambiare scheda o porta.')
      if(profile.output!==this.profile.output||profile.discovery!==this.profile.discovery)
        await this.dispatch({action:'deny'})
      await writeFile(this.file+'.tmp',JSON.stringify(profile),{mode:0o600})
      await rename(this.file+'.tmp',this.file)
      this.profile=profile
    }finally{this.busy=false}
  }
}
