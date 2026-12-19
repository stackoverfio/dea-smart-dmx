import { createConnection } from 'node:net'
import { mixerClockDeck } from './pioneer-clock.mjs'

const magic=Buffer.from('Qspt1WmJOL')
const freshBeat=(beat,now)=>beat&&now-beat.at<=Math.max(2500,192000/beat.bpm)
const freshStatus=(device,now)=>device?.status&&now-device.status.at<2500?device.status:null
const freshMaster=(device,now)=>freshStatus(device,now)?.master===true
function currentTempo(device,now){
  const status=freshStatus(device,now), beat=freshBeat(device.beat,now)?device.beat:null
  return status?.tempo&&(!beat||status.at>beat.at)?status.tempo:beat
}
function readTempo(trackBpm,pitch){
  const bpm=trackBpm*pitch
  return bpm>=30&&bpm<=300&&pitch<=2&&trackBpm<655.35?{bpm,trackBpm,pitch}:null
}

// Field offsets documented by Deep Symmetry's DJ Link Ecosystem Analysis.
export function decodeDjLink(port,packet) {
  if(packet.length<11||!packet.subarray(0,10).equals(magic))return null
  const type=packet[10]
  const announce=port===50000&&type===0x06&&packet.length===0x36
  const beat=port===50001&&type===0x28&&packet.length===0x60
  const status=port===50002&&type===0x0a&&packet.length>=0xcc
  if(port===50001&&type===0x03&&(packet.length===0x2d||packet.length===0x35)){
    const offsets=packet.length===0x35?[0x24,0x25,0x26,0x27,0x2d,0x2e]:[0x24,0x25,0x26,0x27]
    return {kind:/** @type {const} */ ('onAir'),type,channels:offsets.map(offset=>packet[offset]!==0)}
  }
  if(!announce&&!beat&&!status)return {kind:/** @type {const} */ ('other'),type}
  const start=announce?12:11
  const name=packet.subarray(start,start+20).toString('ascii').split('\0')[0].trim()
  const player=packet[announce?0x24:0x21]
  if(announce)return {kind:/** @type {const} */ ('presence'),player,name,type}
  if(status){
    const flags=packet[0x89], playing=Boolean(flags&0x40)
    const tempo=playing&&packet.readUInt16BE(0x90)===0x8000?
      readTempo(packet.readUInt16BE(0x92)/100,packet.readUInt32BE(0x8c)/0x100000):null
    const target=packet[0x9f]
    const trackBeat=packet.readUInt32BE(0xa0), nextCue=packet.readUInt16BE(0xa4)
    return {kind:/** @type {const} */ ('status'),player,name,type,playing,master:Boolean(flags&0x20),
      sync:Boolean(flags&0x10),onAir:Boolean(flags&0x08),handoff:target>=1&&target<=6&&target!==player?target:null,
      trackBeat:trackBeat===0xffffffff?null:trackBeat,nextCue:nextCue<=256?nextCue:null,tempo}
  }
  const tempo=readTempo(packet.readUInt16BE(0x5a)/100,packet.readUIntBE(0x55,3)/0x100000)
  if(!tempo)return {kind:/** @type {const} */ ('other'),type}
  const beatInBar=packet[0x5c]
  // The beat packet reports intervals at the track's original tempo.
  const intervals=[0x24,0x28,0x2c,0x30,0x34,0x38].map(offset=>{
    const time=packet.readUInt32BE(offset)
    return time>0&&time!==0xffffffff?Math.round(time/tempo.pitch):null
  })
  return {kind:/** @type {const} */ ('beat'),player,name,type,...tempo,intervals,
    beatInBar:beatInBar>=1&&beatInBar<=4?beatInBar:null}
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
  mixer=null

  mixerChannels(now){
    return this.mixer&&now-this.mixer.at<2500?this.mixer.channels:null
  }

  resetSources(){
    this.devices.clear()
    this.mixer=null
    this.selected=null
  }

  receive(port,ip,payload,now) {
    if(!Object.hasOwn(this.ports,port))return
    this.ports[port]++
    this.lastPacket=now
    const packet=decodeDjLink(port,payload)
    if(!packet){this.invalid++;return}
    const type=port+'/0x'+packet.type.toString(16).padStart(2,'0')
    this.types.set(type,(this.types.get(type)??0)+1)
    if(packet.kind==='onAir'){
      this.mixer={at:now,channels:packet.channels}
      return
    }
    if(packet.kind==='other'||!packet.player)return
    const key=ip+'/'+packet.player
    const device=this.devices.get(key)??{key,ip,player:packet.player,name:packet.name,ports:{50000:0,50001:0,50002:0}}
    if(this.devices.size>=32&&!this.devices.has(key))this.devices.delete(this.devices.keys().next().value)
    device.seen=now
    device.ports[port]++
    if(packet.name)device.name=packet.name
    if(packet.kind==='status'){
      const claimedAt=packet.master&&freshMaster(device,now)?device.status.claimedAt:now
      device.status={at:now,claimedAt,master:packet.master,handoff:packet.handoff,tempo:packet.tempo,
        playing:packet.playing,sync:packet.sync,onAir:packet.onAir,trackBeat:packet.trackBeat,nextCue:packet.nextCue}
    }
    if(packet.kind==='beat'){
      const gap=now-(device.beat?.at??-Infinity), period=60000/packet.bpm
      if(gap>=period*.45){
        // Un beat UDP perso produce un intervallo di circa 2, 3 o 4 periodi: resta un beat regolare.
        const ratio=gap/period, beats=Math.round(ratio)
        const repeated=ratio>=.55&&ratio<=1.65||beats>=2&&beats<=4&&Math.abs(ratio-beats)<=.2
        device.beat={bpm:packet.bpm,trackBpm:packet.trackBpm,pitch:packet.pitch,at:now,
          beatInBar:packet.beatInBar,intervals:packet.intervals,count:repeated?Math.min(2,device.beat.count+1):1}
      }
    }
    this.devices.set(key,device)
  }

  clock(now,player=0,levels=null) {
    this.midiBeat=null
    if(this.state!=='listening'||this.carrier===false){this.selected=null;return null}
    const devices=[...this.devices.values()].filter(device=>player?player===device.player:device.player<=6)
    const previous=devices.find(device=>device.key===this.selected)
    if(!player){
      if(levels){
        const decks=devices.filter(device=>device.name==='XDJ-XZ'&&device.player<=2&&
          freshBeat(device.beat,now)&&(device.beat.count>=2||device.key===this.selected))
        const source=mixerClockDeck(decks,levels,this.selected)
        if(source){
          this.selected=source.key
          this.midiBeat={key:source.key,at:source.beat.at}
          return source.beat.bpm
        }
      }
      const channels=this.mixerChannels(now)
      const audible=devices.filter(device=>(channels?.[device.player-1]??freshStatus(device,now)?.onAir)===true&&
        currentTempo(device,now))
      const candidates=audible.length?audible:devices
      const masters=candidates.filter(device=>freshMaster(device,now)&&currentTempo(device,now))
      const target=freshStatus(previous,now)?.handoff
      const master=masters.find(device=>device.player===target)??
        masters.sort((a,b)=>b.status.claimedAt-a.status.claimedAt)[0]
      const source=previous&&audible.includes(previous)?previous:master??audible.sort((a,b)=>a.player-b.player)[0]
      if(source){
        this.selected=source.key
        return currentTempo(source,now)?.bpm??null
      }
    }
    const available=devices.filter(device=>freshBeat(device.beat,now)&&(device.beat.count>=2||device.key===this.selected))
    const source=previous&&available.includes(previous)?previous:available[0]
    this.selected=source?.key??null
    return source?.beat.bpm??null
  }

  status(now) {
    const channels=this.mixerChannels(now)
    const devices=[...this.devices.values()].sort((a,b)=>a.player-b.player).map(d=>{
      const status=freshStatus(d,now)
      const tempoFromStatus=status?.tempo&&(!d.beat||status.at>d.beat.at)
      const tempo=tempoFromStatus?status.tempo:d.beat
      const onAirFromMixer=channels?.[d.player-1]
      const active=Boolean(freshBeat(d.beat,now))
      return {
        key:d.key,ip:d.ip,player:d.player,name:d.name,ageMs:Math.round(now-d.seen),
        bpm:tempo?.bpm??null,trackBpm:tempo?.trackBpm??null,beat:d.beat?.beatInBar??null,
        pitch:tempo?.pitch??null,beatAgeMs:d.beat?Math.round(now-d.beat.at):null,
        bpmSource:tempoFromStatus?'status':tempo?'beat':null,bpmFresh:Boolean(tempoFromStatus||active),
        statusAgeMs:d.status?Math.round(now-d.status.at):null,statusFresh:Boolean(status),active,
        master:status?.master??null,playing:status?.playing??null,sync:status?.sync??null,
        onAir:onAirFromMixer??status?.onAir??null,onAirSource:onAirFromMixer!==undefined?'mixer':status?'status':null,
        handoff:status?.handoff??null,trackBeat:status?.trackBeat??null,nextCue:status?.nextCue??null,
        intervals:d.beat?.intervals??null,ports:d.ports
      }
    })
    return {state:this.state,error:this.error,carrier:this.carrier,ports:this.ports,invalid:this.invalid,
      mixerOnAir:channels?.flatMap((active,index)=>active?[index+1]:[])??null,
      packetAgeMs:this.lastPacket===null?null:Math.round(now-this.lastPacket),selected:this.selected,
      selectedByMidi:Boolean(this.midiBeat),devices,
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
    // Al reinserimento USB il nome e il MAC restano uguali ma il socket è legato al vecchio indice.
    const ifindex=config?.ifindex??null
    if(iface===this.interface&&blocked===this.blocked&&this.ifindex===ifindex)return
    this.ifindex=ifindex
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
      this.monitor.resetSources()
      return
    }
    if(typeof event.carrier==='boolean'){
      this.monitor.carrier=event.carrier
      if(!event.carrier)this.monitor.resetSources()
      return
    }
    if(typeof event.payload==='string')this.monitor.receive(event.port,event.ip,Buffer.from(event.payload,'hex'),performance.now())
  }

  status(now){
    return {...this.monitor.status(now),interface:this.interface,interfaces:this.interfaces}
  }
}
