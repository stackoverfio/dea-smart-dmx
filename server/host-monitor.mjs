import { execFile } from 'node:child_process'
import { readFile, readdir, realpath, statfs } from 'node:fs/promises'
import { arch, cpus, freemem, hostname, loadavg, networkInterfaces, platform, release, totalmem, uptime } from 'node:os'
import { promisify } from 'node:util'

const exec=promisify(execFile)
const read=path=>readFile(path,'utf8').then(value=>value.replace(/\0/g,'').trim(),()=>null)
const list=path=>readdir(path).catch(()=>[])
const canonical=path=>realpath(path).catch(()=>null)
const linux=platform()==='linux'
const value=text=>text!==null&&/^\d+$/.test(text)?Number(text):null
const command=(file,args)=>exec(file,args,{timeout:1000,windowsHide:true,maxBuffer:16384}).then(r=>r.stdout.trim(),()=>null)

function cpuTotals(){
  return cpus().reduce(({idle,total},{times})=>({
    idle:idle+times.idle,total:total+Object.values(times).reduce((a,b)=>a+b,0)
  }),{idle:0,total:0})
}

export function cpuUsage(before,after){
  const total=after.total-before.total, idle=after.idle-before.idle
  return total>0&&idle>=0&&idle<=total?Math.round((1-idle/total)*100):null
}

async function routeDevice(address){
  if(!address)return null
  const raw=await command('ip',['-j','-4','route','get',address])
  try{return JSON.parse(raw)?.[0]?.dev??null}catch{return null}
}

export function interfaceRole(info,roles){
  const {name,wifi,usb,kind}=info
  if(name===roles.hotspot)return {role:'hotspot',eligible:false}
  if(name===roles.artNet||roles.artNetRoutes.includes(name))return {role:'artnet',eligible:false}
  if(name==='sdmx-update')return {role:'updates',eligible:false}
  if(wifi)return {role:'wifi',eligible:false}
  if(kind==='loopback')return {role:'local',eligible:false}
  if(!usb||kind!=='ethernet')return {role:'other',eligible:false}
  if(info.master||info.addresses.length)return {role:'configured',eligible:false}
  return {role:'available',eligible:true}
}

export function djLinkAdapter(link,interfaces){
  if(link?.interfaceMac)return interfaces.find(info=>info.mac?.toLowerCase()===link.interfaceMac.toLowerCase())
  if(link?.interface==='auto-xdj'){
    const matches=interfaces.filter(info=>info.eligible&&info.usb&&info.kind==='ethernet'&&/^c8:3d:fc:/i.test(info.mac??''))
    return matches.length===1?matches[0]:undefined
  }
  return interfaces.find(info=>info.name===link?.interface)
}

async function interfaces(settings){
  let local={}
  try{local=networkInterfaces()}catch{}
  const configured=linux?await Promise.all([
    command('nmcli',['-g','connection.interface-name','connection','show','id','Smart DMX Hotspot']),
    command('nmcli',['-g','connection.interface-name','connection','show','id','Smart DMX Art-Net']),
    routeDevice(settings?.ip),routeDevice(settings?.discovery)
  ]):[]
  const [hotspot,artNet,...artNetRoutes]=configured
  const roles={hotspot,artNet,artNetRoutes:artNetRoutes.filter(Boolean)}
  const names=linux?await list('/sys/class/net'):Object.keys(local)
  return Promise.all(names.map(async name=>{
    const root='/sys/class/net/'+name, addresses=(local[name]??[]).map(({address,family,cidr,scopeid})=>({address,family,cidr,scopeid}))
    const base={name,addresses,mac:local[name]?.[0]?.mac??null,carrier:null,speed:null,state:null,rx:null,tx:null,
      wifi:false,usb:false,master:false,kind:local[name]?.[0]?.internal?'loopback':'other'}
    if(!linux)return {...base,...interfaceRole(base,roles)}
    const [device,phy,wifiPath,type,mac,carrier,speed,state,rx,tx,master,ifindex]=await Promise.all([
      canonical(root+'/device'),canonical(root+'/phy80211'),canonical(root+'/wireless'),read(root+'/type'),read(root+'/address'),
      read(root+'/carrier'),read(root+'/speed'),read(root+'/operstate'),read(root+'/statistics/rx_bytes'),
      read(root+'/statistics/tx_bytes'),canonical(root+'/master'),read(root+'/ifindex')
    ])
    const info={...base,mac,ifindex:value(ifindex),carrier:carrier===null?null:carrier==='1',speed:value(speed),state,rx:value(rx),tx:value(tx),
      wifi:Boolean(phy||wifiPath),usb:/\/usb\d+\//.test(device??''),master:Boolean(master),
      kind:type==='772'?'loopback':type==='1'?'ethernet':'other'}
    return {...info,...interfaceRole(info,roles)}
  }))
}

async function temperature(){
  if(!linux)return null
  const zones=(await list('/sys/class/thermal')).filter(name=>name.startsWith('thermal_zone'))
  for(const name of zones){
    const base='/sys/class/thermal/'+name
    const type=await read(base+'/type')
    if(!/cpu|soc/i.test(type??''))continue
    const raw=value(await read(base+'/temp'))
    if(raw!==null&&raw<=150000)return raw/1000
  }
  return null
}

export class HostMonitor {
  constructor(path){
    this.path=path
    this.previous=cpuTotals()
    this.reading=null
    this.network=[]
    this.networkKey=''
    this.nextNetwork=0
    this.model=null
  }

  async sample(settings,now=Date.now()){
    const after=cpuTotals(), cpu=cpuUsage(this.previous,after)
    this.previous=after
    const networkKey=[settings?.ip,settings?.discovery].join('/')
    if(this.networkKey!==networkKey||now>=this.nextNetwork){
      this.network=await interfaces(settings)
      this.networkKey=networkKey
      this.nextNetwork=now+4000
    }
    const [temp,space,mem,model]=await Promise.all([
      temperature(),statfs(this.path).catch(()=>null),linux?read('/proc/meminfo'):null,
      this.model===null&&linux?read('/proc/device-tree/model'):this.model
    ])
    this.model=model??''
    const memoryTotal=totalmem(), available=mem?.match(/^MemAvailable:\s+(\d+)\s+kB/m)?.[1]
    this.reading={
      at:now,hostname:hostname(),model:this.model,platform:platform(),kernel:release(),arch:arch(),uptime:uptime(),
      cpu,cores:cpus().length,temperature:temp,load:linux?loadavg():null,
      memory:{total:memoryTotal,available:available?Number(available)*1024:freemem()},
      disk:space?{total:space.blocks*space.bsize,used:(space.blocks-space.bfree)*space.bsize,available:space.bavail*space.bsize}:null,
      interfaces:this.network
    }
    return this.reading
  }
}

// Solo sulla pagina diagnostica. Nessun identificativo delle stazioni viene esposto.
export function linkStats(info,stations,tcp){
  const radio=info?.match(/channel\s+(\d+)\s+\((\d+) MHz\)/)
  const peers=stations?.split(/^Station /m).slice(1)??[]
  const single=peers.length===1?peers[0]:''
  const field=match=>match?Number(match[1]):null
  return {
    channel:field(radio),mhz:radio?Number(radio[2]):null,
    signal:field(single.match(/\bsignal:\s*(-?\d+)/)),
    retries:field(single.match(/tx retries:\s*(\d+)/)),
    failed:field(single.match(/tx failed:\s*(\d+)/)),
    rtt:field(tcp?.match(/\brtt:([\d.]+)\//)),
    retrans:field(tcp?.match(/\bretrans:\d+\/(\d+)/)),
    queued:field(tcp?.match(/^(?:ESTAB\s+)?\d+\s+(\d+)\s+/m))
  }
}
export async function inspectLink(interfaces,peer){
  if(!linux)return null
  const name=interfaces.find(i=>i.role==='hotspot')?.name
  const [info,stations,tcp]=await Promise.all([
    name?command('iw',['dev',name,'info']):null,
    name?command('iw',['dev',name,'station','dump']):null,
    peer?command('ss',['-Htin','state','established','sport','=',':'+peer.localPort,'and','dport','=',':'+peer.remotePort,'and','dst',peer.remoteAddress]):null
  ])
  return linkStats(info,stations,tcp)
}
