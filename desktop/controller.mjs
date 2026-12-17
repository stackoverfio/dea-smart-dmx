// The parent's anonymous pipes are the only desktop control channel.
import { once } from 'node:events'
import { mkdir } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as delay } from 'node:timers/promises'
import { DesktopManager } from './manager.mjs'

const data=process.argv[2]
if(!data||!isAbsolute(data))throw new Error('Percorso dati desktop non valido')
await mkdir(data,{recursive:true,mode:0o700})
// Also guard against an old controller still flushing after its parent exited.
const lock=new DatabaseSync(join(data,'desktop.lock.sqlite'),{timeout:3000})
lock.exec('BEGIN EXCLUSIVE')
process.on('exit',()=>lock.close())
for(const key of Object.keys(process.env))if(key.startsWith('DMX_'))delete process.env[key]
Object.assign(process.env,{DMX_DATA:data,DMX_PORT:'0',DMX_HOST:'127.0.0.1',DMX_DESKTOP:'1'})

const manager=new DesktopManager(data)
await manager.load()
const {server,stop,issueDesktopTicket,installDesktop}=await import('../server/app.mjs')
installDesktop(manager)
if(!server.listening)await once(server,'listening')
const origin='http://127.0.0.1:'+server.address().port
process.stdin.once('end',stop)
process.stdin.once('error',stop)
process.stdout.on('error',stop)
process.stdin.resume()
for(let attempt=0;attempt<100;attempt++){
  if(!server.listening)break
  const response=await fetch(origin+'/health')
  if((await response.json()).ok){
    process.stdout.write(JSON.stringify({desktop:origin+'/kiosk?t='+issueDesktopTicket()})+'\n')
    break
  }
  if(attempt===99)stop()
  else await delay(100)
}
