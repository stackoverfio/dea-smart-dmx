import { isIPv4 } from 'node:net'
import { request } from 'node:https'

function ipv4(value) {
  if(!isIPv4(value))throw new Error('Indirizzo IPv4 non valido: '+value)
  return value.split('.').reduce((n,part)=>n*256+Number(part),0)
}
const dotted=n=>[24,16,8,0].map(shift=>(n>>>shift)&255).join('.')
function subnet(value) {
  const match=/^([^/]+)\/([1-9][0-9]?)$/.exec(value)
  const prefix=Number(match?.[2])
  if(!match||prefix<8||prefix>30)throw new Error('Usa un indirizzo IPv4 con prefisso da /8 a /30.')
  const ip=ipv4(match[1]), size=2**(32-prefix)
  const start=Math.floor(ip/size)*size, end=start+size-1
  if(ip===start||ip===end)throw new Error('Scegli un indirizzo del Pi diverso da quello di rete e broadcast.')
  return {ip,start,end,host:match[1]}
}
export function networkPlan(hotspot,ethernet,node) {
  const wifi=subnet(hotspot), wire=subnet(ethernet)
  if(wifi.start<=wire.end&&wire.start<=wifi.end)throw new Error('Le reti Wi-Fi ed Ethernet devono essere distinte.')
  const gateway=ipv4(node)
  if(gateway<=wire.start||gateway>=wire.end||gateway===wire.ip)throw new Error('Il nodo Art-Net deve avere un IP libero nella rete Ethernet.')
  return {host:wifi.host,discovery:dotted(wire.end)}
}

async function setupApp(scheme,address,port,data,ip,discovery) {
  const {readFile}=await import('node:fs/promises')
  const {join}=await import('node:path')
  const {request:requestHttp}=await import('node:http')
  const key=(await readFile(join(data,'access-key'),'utf8')).trim()
  let cookie
  const send=(path,method,body)=>new Promise((resolve,reject)=>{
    const call=(scheme==='https'?request:requestHttp)({
      hostname:address,port,path,method,timeout:3000,rejectUnauthorized:false,
      headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})}
    },res=>{
      const chunks=[]
      res.on('data',chunk=>chunks.push(chunk))
      res.on('error',reject)
      res.on('end',()=>{
        try {
          const value=JSON.parse(Buffer.concat(chunks).toString())
          if(res.statusCode>=400)throw new Error(value.error??'Errore Smart DMX')
          if(res.headers['set-cookie'])cookie=res.headers['set-cookie'][0].split(';')[0]
          resolve(value)
        }catch(error){reject(error)}
      })
    })
    call.on('error',reject)
    call.on('timeout',()=>call.destroy(new Error('Smart DMX non risponde')))
    call.end(body===undefined?undefined:JSON.stringify(body))
  })
  await send('/api/login','POST',{key})
  try {
    const {config,revision}=await send('/api/config','GET')
    Object.assign(config.projects[config.active].settings,{ip,discovery,broadcast:false,manualUnicast:false})
    await send('/api/config','PUT',{config,revision})
  }finally{await send('/api/logout','POST',{}).catch(()=>{})}
}

if(import.meta.main) {
  try {
    const [mode,...args]=process.argv.slice(2)
    if(mode==='validate'){
      const {host,discovery}=networkPlan(...args)
      process.stdout.write(host+' '+discovery+'\n')
    }else if(mode==='configure')await setupApp(...args)
    else throw new Error('Operazione di rete sconosciuta')
  }catch(error){console.error(error.message);process.exitCode=1}
}
