import dgram from 'node:dgram'
import { isIPv4 } from 'node:net'
import { networkInterfaces } from 'node:os'
const ID=Buffer.from('Art-Net\0','ascii')
export const ARTNET_PORT=6454
export function artDmx(universe,sequence,data) {
  if(!Number.isInteger(universe) || universe<0 || universe>32767 || data.length<2 || data.length>512 || data.length%2) {
    throw new RangeError('ArtDmx: port address o lunghezza non validi')
  }
  const packet=Buffer.alloc(18+data.length)
  ID.copy(packet)
  packet.writeUInt16LE(0x5000,8)
  packet.writeUInt16BE(14,10)
  packet[12]=sequence
  packet.writeUInt16LE(universe,14)
  packet.writeUInt16BE(data.length,16)
  packet.set(data,18)
  return packet
}
export function artPoll() {
  const p=Buffer.alloc(18)
  ID.copy(p)
  p.writeUInt16LE(0x2000,8)
  p.writeUInt16BE(14,10)
  p[13]=0x10
  return p
}
export function parsePollReply(packet,address) {
  if(packet.length<207 || !packet.subarray(0,8).equals(ID) || packet.readUInt16LE(8)!==0x2100) return null
  const name=packet.subarray(26,44).toString('utf8').split('\0')[0].trim()
  const net=packet[18]&127, subnet=packet[19]&15
  const count=Math.min(4,packet.readUInt16BE(172))
  const ports=[], outputs=[]
  for(let i=0;i<count;i++) {
    if(packet[174+i]&128) {
      const universe=(net<<8)|(subnet<<4)|(packet[190+i]&15)
      ports.push(universe)
      outputs.push(universe)
    }
    if(packet[174+i]&64) ports.push((net<<8)|(subnet<<4)|(packet[186+i]&15))
  }
  return {ip:address,name:name||address,ports:[...new Set(ports)],outputs:[...new Set(outputs)],bindIndex:packet[211]||1}
}
const ipv4Number=ip=>ip.split('.').reduce((n,octet)=>(n<<8)|Number(octet),0)
const dotted=n=>[24,16,8,0].map(shift=>(n>>>shift)&255).join('.')
export function discoveryNetworks(preferred,interfaces=networkInterfaces()) {
  const networks=new Map()
  for(const [name,addresses] of Object.entries(interfaces)){
    if(name==='sdmx-update')continue
    for(const entry of addresses??[]){
      if(entry.family!=='IPv4'||entry.internal||!isIPv4(entry.netmask))continue
      const mask=ipv4Number(entry.netmask)
      if((~mask>>>0)<3)continue
      const network=ipv4Number(entry.address)&mask
      const broadcast=dotted(network|~mask)
      if(broadcast!=='255.255.255.255')networks.set(broadcast,{network,mask,broadcast})
    }
  }
  const preferredNetwork=networks.get(preferred)
  return preferredNetwork?[preferredNetwork]:[...networks.values()]
}
export class ArtNet {
  // Le porte diverse da 6454 servono solo ai test, per ricevere i frame senza contendere la porta standard.
  constructor({bindPort=ARTNET_PORT,destinationPort=ARTNET_PORT}={}) {
    this.bindPort=bindPort
    this.destinationPort=destinationPort
  }
  socket=null
  ready=false
  pending=0
  sequence=0
  lastPoll=-Infinity
  nodes=new Map()
  // Universi già confermati dal nodo in questa sessione di trasmissione: restano attivi anche se l'ArtPoll tace.
  routed=new Map()
  silent=[]
  sent=0
  errors=0
  lastError=''
  output=''
  scan=null
  // A desktop binding is fixed for the lifetime of the socket.
  binding=null
  start() {
    if(this.socket)return
    if(process.env.DMX_DESKTOP==='1'&&!this.binding?.address)throw new Error('Scheda Art-Net non selezionata')
    const socket=dgram.createSocket('udp4')
    this.socket=socket
    this.nodes.clear()
    socket.on('error',e=>{
      this.error(e)
      if(!this.ready && this.socket===socket){
        if(this.discovering){this.scan.error='Porta Art-Net UDP 6454 non disponibile · '+e.message;this.scan.running=false}
        this.stop()
      }
    })
    socket.on('message',(data,peer)=>{
      const node=parsePollReply(data,peer.address)
      if(!node || this.socket!==socket)return
      const key=node.ip+'/'+node.bindIndex
      if(this.nodes.has(key) || this.nodes.size<256)this.nodes.set(key,{...node,seen:performance.now()})
      if(this.discovering && (this.scan.nodes.has(key)||this.scan.nodes.size<256)){
        const address=ipv4Number(peer.address)
        const network=this.scan.networks.find(n=>(address&n.mask)===n.network)
        if(network)this.scan.nodes.set(key,{...node,broadcast:network.broadcast})
      }
    })
    socket.bind(this.bindPort,this.binding?.address??'0.0.0.0',()=>{
      if(this.socket!==socket) return
      socket.setBroadcast(true)
      this.ready=true
      this.lastPoll=-Infinity
      this.sendDiscovery()
    })
  }
  error(e) { this.errors++; this.lastError=e.message }
  stop() {
    const socket=this.socket
    this.socket=null
    this.ready=false
    this.routed.clear()
    this.silent=[]
    if(socket) socket.close()
  }
  send(packet,ip,frame=false,onError=undefined) {
    if(!this.ready || this.pending>=96) return
    if(this.binding && (this.binding.target?ip!==this.binding.target:
      frame||ip!==this.binding.broadcast))return
    this.pending++
    this.socket.send(packet,this.destinationPort,ip,e=>{
      this.pending--
      if(e){this.error(e);onError?.(e)}
      else if(frame) this.sent++
    })
  }
  get discovering(){return this.scan?.running===true}
  discover(preferred,now) {
    if(this.discovering)throw new Error('Ricerca Art-Net già in corso.')
    if(!isIPv4(preferred))throw new Error('Inserisci un indirizzo IPv4 valido nel campo Broadcast discovery.')
    const networks=this.binding?[{mask:ipv4Number(this.binding.netmask),network:this.binding.network,
      broadcast:this.binding.broadcast}]:discoveryNetworks(preferred)
    if(!networks.length)throw new Error('Nessuna interfaccia IPv4 locale disponibile per la ricerca.')
    this.scan={networks,nodes:new Map(),running:true,until:now+3000,error:''}
    this.start()
    this.sendDiscovery()
  }
  sendDiscovery() {
    if(!this.ready||!this.discovering)return
    const scan=this.scan
    for(const {broadcast} of scan.networks){
      this.send(artPoll(),broadcast,false,error=>{scan.error='Invio ArtPoll non riuscito · '+error.message})
    }
  }
  tick(now) {
    if(this.discovering && now>=this.scan.until){
      this.scan.running=false
      if(!this.ready&&!this.scan.error)this.scan.error='La porta Art-Net UDP 6454 non ha risposto.'
    }
    for(const [key,n] of this.nodes)if(now-n.seen>10000)this.nodes.delete(key)
  }
  poll(settings,now,verifyTarget=false) {
    if(!this.ready)return
    if(now-this.lastPoll>3000) {
      this.lastPoll=now
      this.send(artPoll(),this.binding?.target??settings.discovery)
      if(verifyTarget&&settings.ip!==settings.discovery)this.send(artPoll(),settings.ip)
    }
  }
  confirmsOutputs(ip,universes,since) {
    const outputs=new Set([...this.nodes.values()].filter(node=>node.ip===ip&&node.seen>=since).flatMap(node=>node.outputs))
    return this.ready&&universes.size>0&&[...universes.keys()].every(universe=>outputs.has(universe))
  }
  frames(frames,settings,now) {
    this.tick(now)
    this.output=settings.broadcast ? settings.ip+' (broadcast legacy)' : settings.ip
    this.poll(settings,now)
    this.sequence=this.sequence%255+1
    const replies=[...this.nodes.values()].filter(n=>n.ip===settings.ip)
    const subscribers=new Set(replies.flatMap(n=>n.ports))
    const silent=[]
    for(const [universe,data] of frames){
      if(subscribers.has(universe))this.routed.set(universe,settings.ip)
      else if(replies.length&&this.routed.get(universe)===settings.ip)this.routed.delete(universe)
      const known=this.routed.get(universe)===settings.ip
      if(known&&!subscribers.has(universe)&&!settings.broadcast&&!settings.manualUnicast)silent.push(universe)
      if(settings.broadcast || settings.manualUnicast || subscribers.has(universe) || known) {
        this.send(artDmx(universe,this.sequence,data),settings.ip,true)
      }
    }
    this.silent=silent
  }
  warning(live,ip=this.output) {
    if(!live)return ''
    if(!this.ready)return 'Porta Art-Net UDP 6454 non aperta'+(this.lastError?' · '+this.lastError:'')+' · nuovo tentativo in corso'
    if(this.silent.length)return 'Il nodo '+ip+' non risponde all’ArtPoll · universi '+this.silent.join(', ')+' ancora trasmessi'
    return ''
  }
  status(live) {
    return {mode:live?'live':'simulation',ready:this.ready,output:this.output,sent:this.sent,warning:this.warning(live),
      errors:this.errors,lastError:this.lastError,nodes:[...this.nodes.values()],
      discovery:this.scan?{running:this.scan.running,error:this.scan.error,
        broadcasts:this.scan.networks.map(n=>n.broadcast),nodes:[...this.scan.nodes.values()]}:null}
  }
}
