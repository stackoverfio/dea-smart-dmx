// Activated only via the restricted systemd socket. Accept no paths, commands or URLs.
import {Socket} from 'node:net'
import {execFileSync} from 'node:child_process'
import {mkdtemp,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {authenticate,download} from './pc-package.mjs'

const socket=new Socket({fd:0,readable:true,writable:true})
socket.on('error',()=>socket.destroy())
const dpkg=(...args)=>execFileSync('/usr/bin/dpkg-query',args,{encoding:'utf8'}).trim()
const current=()=> 'debian-v'+dpkg('-W','-f=${Version}','dea-smart-dmx').replace('~beta.','-beta.').replace(/-(\d+)$/,'-r$1')
let tmp
try{
  const proof=await new Promise((resolve,reject)=>{
    let input=''
    socket.setTimeout(5000,()=>socket.destroy())
    socket.on('close',()=>reject(new Error('Connessione non disponibile')))
    socket.on('data',chunk=>{
      input+=chunk.toString('utf8')
      if(input.length>1024){socket.destroy();return}
      if(input.includes('\n')){
        socket.setTimeout(0)
        try{resolve(JSON.parse(input))}catch{reject(new Error('Richiesta non valida'))}
      }
    })
  })
  const before=current()
  const item=authenticate(proof,before)
  tmp=await mkdtemp('/var/cache/dea-ota-')
  const file=join(tmp,item.name)
  await download(proof,before,file)
  const info=field=>execFileSync('/usr/bin/dpkg-deb',['-f',file,field],{encoding:'utf8'}).trim()
  const version=item.version.replace('-beta.','~beta.')+'-'+item.revision
  if(item.platform!=='debian'||info('Package')!=='dea-smart-dmx'||info('Architecture')!=='amd64'||
    info('Version')!==version||before!==current()||socket.destroyed||socket.readableEnded)
    throw new Error('Pacchetto Debian incompatibile o sessione terminata')
  execFileSync('/usr/bin/apt-get',['-y','--no-remove','--only-upgrade','install',file],
    {stdio:['ignore','inherit','inherit']})
  if(current()!==item.tag)throw new Error('Versione invariata')
}catch(error){
  console.error(error.message)
  socket.write('Installazione Debian non riuscita. Controlla il registro dea-smart-dmx-ota@ e riprova.')
  process.exitCode=1
}finally{
  if(tmp)await rm(tmp,{recursive:true,force:true})
  socket.end()
  socket.unref()
}
