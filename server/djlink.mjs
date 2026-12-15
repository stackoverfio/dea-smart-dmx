import { createConnection } from 'node:net'

const magic=Buffer.from('Qspt1WmJOL')
const freshBeat=(beat,now)=>beat&&now-beat.at<=Math.max(2500,192000/beat.bpm)
const freshMaster=(device,now)=>device.master?.value&&now-device.master.at<2500

// Field offsets documented by Deep Symmetry's DJ Link Ecosystem Analysis.
export function decodeDjLink(port,packet) {
  if(packet.length<11||!packet.subarray(0,10).equals(magic))return null
  const type=packet[10]
  const announce=port===50000&&type===0x06&&packet.length===0x36
  const beat=port===50001&&type===0x28&&packet.length===0x60
  const status=port===50002&&type===0x0a&&packet.length>=0xcc
  if(!announce&&!beat&&!status)return {kind:'other',type}
  const start=announce?12:11
  const name=packet.subarray(start,start+20).toString('ascii').split('\0')[0].trim()
  const player=packet[announce?0x24:0x21]
  if(announce)return {kind:'presence',player,name,type}
  if(status)return {kind:'status',player,name,type,master:Boolean(packet[0x89]&0x20)}
  const trackBpm=packet.readUInt16BE(0x5a)/100
  const pitch=packet.readUIntBE(0x55,3)/0x100000
  const bpm=trackBpm*pitch
  if(bpm<30||bpm>300||pitch>2||trackBpm>=655.35)return {kind:'other',type}
  const beatInBar=packet[0x5c]
  return {kind:'beat',player,name,type,bpm,trackBpm,pitch,beatInBar:beatInBar>=1&&beatInBar<=4?beatInBar:null}
}

export class DjLinkMonitor {
  devices=new Map()
  ports={50000:0,50001:0,50002:0}
  types=new Map()
  carrier=null
  state='idle'
  error=''
  selected=null
  invalid=0
  lastPacket=null

  receive(port,ip,payload,now) {
    if(!Object.hasOwn(this.ports,port))return
    this.ports[port]++
    this.lastPacket=now
    const packet=decodeDjLink(port,payload)
    if(!packet){this.invalid++;return}
    const type=port+'/0x'+packet.type.toString(16).padStart(2,'0')
    this.types.set(type,(this.types.get(type)??0)+1)
    if(packet.kind==='other'||!packet.player)return
    const key=ip+'/'+packet.player
    const device=this.devices.get(key)??{key,ip,player:packet.player,name:packet.name}
    if(this.devices.size>=32&&!this.devices.has(key))this.devices.delete(this.devices.keys().next().value)
    device.seen=now
    if(packet.name)device.name=packet.name
    if(packet.kind==='status')device.master={value:packet.master,at:now}
    if(packet.kind==='beat'){
      const gap=now-(device.beat?.at??-Infinity), period=60000/packet.bpm
      if(gap<period*.45)return
      const repeated=gap<=period*1.65&&gap>=period*.55
      device.beat={bpm:packet.bpm,trackBpm:packet.trackBpm,pitch:packet.pitch,at:now,
        beatInBar:packet.beatInBar,count:repeated?Math.min(2,device.beat.count+1):1}
    }
    this.devices.set(key,device)
  }

  clock(now,player=0) {
    if(this.state!=='listening'||this.carrier===false){this.selected=null;return null}
    const available=[...this.devices.values()].filter(device=>freshBeat(device.beat,now)&&device.beat.count>=2&&
      (player?player===device.player:device.player<=6))
    const masters=player?[]:available.filter(device=>freshMaster(device,now))
    const candidates=masters.length?masters:available
    const source=candidates.find(device=>device.key===this.selected)??candidates[0]
    this.selected=source?.key??null
    return source?.beat.bpm??null
  }

  status(now) {
    const devices=[...this.devices.values()].sort((a,b)=>a.player-b.player).map(d=>({
      key:d.key,ip:d.ip,player:d.player,name:d.name,ageMs:Math.round(now-d.seen),
      bpm:d.beat?.bpm??null,trackBpm:d.beat?.trackBpm??null,beat:d.beat?.beatInBar??null,
      pitch:d.beat?.pitch??null,beatAgeMs:d.beat?Math.round(now-d.beat.at):null,
      active:Boolean(freshBeat(d.beat,now)),master:Boolean(freshMaster(d,now))
    }))
    return {state:this.state,error:this.error,carrier:this.carrier,ports:this.ports,invalid:this.invalid,
      packetAgeMs:this.lastPacket===null?null:Math.round(now-this.lastPacket),selected:this.selected,devices,
      types:[...this.types.entries()].sort((a,b)=>b[1]-a[1]).slice(0,12)}
  }
}

export class DjLinkReceiver {
  constructor(){
    this.monitor=new DjLinkMonitor()
    this.interface=''
    this.retryAt=0
    this.socket=null
    this.interfaces=[]
    this.blocked=false
  }

  configure(config,blocked=false){
    const iface=config?.interface??''
    if(iface===this.interface&&blocked===this.blocked)return
    this.stop()
    this.monitor=new DjLinkMonitor()
    this.interface=iface
    this.blocked=blocked
    this.retryAt=0
    if(iface&&process.platform!=='linux')this.monitor.state='unsupported'
    else if(iface&&blocked)this.monitor.state='blocked'
  }

  stop(){
    const socket=this.socket
    this.socket=null
    socket?.destroy()
  }

  update(now){
    if(!this.interface||this.blocked||process.platform!=='linux'||this.socket||now<this.retryAt)return
    this.monitor.state='connecting'
    const socket=createConnection('/run/smart-dmx-djlink.sock')
    this.socket=socket
    socket.setEncoding('utf8')
    socket.once('connect',()=>socket.write(this.interface+'\n'))
    let pending=''
    socket.on('data',chunk=>{
      if(this.socket!==socket)return
      pending+=chunk
      let end
      while((end=pending.indexOf('\n'))!==-1){
        const line=pending.slice(0,end)
        pending=pending.slice(end+1)
        this.message(line)
      }
      if(pending.length>2048)socket.destroy()
    })
    socket.on('error',error=>{
      if(this.socket!==socket)return
      this.monitor.error='code' in error&&error.code==='ENOENT'?'Socket di ricezione assente sul Pi':error.message
    })
    socket.on('close',()=>{
      if(this.socket!==socket)return
      this.socket=null
      this.retryAt=performance.now()+2500
      this.monitor.state='error'
      this.monitor.carrier=null
      this.monitor.error||='Ricevitore disconnesso'
    })
  }

  message(line){
    if(line.length>2048)return
    let event
    try{event=JSON.parse(line)}catch{return}
    if(event.error){this.monitor.error=event.error;return}
    if(event.state==='listening'){
      this.monitor.state='listening'
      this.monitor.error=''
      this.monitor.devices.clear()
      return
    }
    if(typeof event.carrier==='boolean'){this.monitor.carrier=event.carrier;return}
    if(typeof event.payload==='string')this.monitor.receive(event.port,event.ip,Buffer.from(event.payload,'hex'),performance.now())
  }

  status(now){
    return {...this.monitor.status(now),interface:this.interface,interfaces:this.interfaces}
  }
}
