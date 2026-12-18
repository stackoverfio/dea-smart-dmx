import {spawn} from 'node:child_process'
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {randomBytes} from 'node:crypto'
import {once} from 'node:events'
import {setTimeout as wait} from 'node:timers/promises'
import assert from 'node:assert/strict'

const version=JSON.parse(await readFile('package.json','utf8')).version
const data=process.cwd()+'/test-state'
let key
await mkdir(data,{recursive:true})
const token=randomBytes(24).toString('base64url')
const tokenFile=data+'/kiosk-token'
for(let round=1;round<=2;round++){
  if(round===2)await writeFile(tokenFile,token,{mode:0o600})
  const child=spawn(process.execPath,['server/app.mjs'],{env:{PATH:process.env.PATH,DMX_KIOSK_TOKEN:tokenFile,DMX_DATA:data,DMX_HOST:'127.0.0.1',DMX_PORT:'0'},stdio:['ignore','pipe','inherit']})
  try{
    let log=''
    child.stdout.on('data',v=>log+=v)
    const end=Date.now()+10000
    let url
    while(!(url=log.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0])){
      assert(child.exitCode===null&&Date.now()<end,log)
      await wait(50)
    }
    while(!(await fetch(url+'/health')).ok){assert(Date.now()<end);await wait(50)}
    const kiosk=async candidate=>fetch(url+'/kiosk?t='+candidate,{redirect:'manual'})
    assert.equal((await kiosk('invalid')).headers.get('set-cookie'),null)
    const screen=await kiosk(token)
    assert.equal(screen.status,303)
    assert.equal(screen.headers.has('set-cookie'),round===2)
    if(round===2){
      const cookie=screen.headers.get('set-cookie').split(';')[0]
      assert.equal((await fetch(url+'/api/config',{headers:{cookie}})).status,200)
    }
    const current=(await readFile(data+'/access-key','utf8')).trim()
    if(round===1)key=current
    assert.equal(current,key)
    const login=await fetch(url+'/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key})})
    assert.equal(login.status,200)
    const headers={cookie:login.headers.get('set-cookie').split(';')[0]}
    const get=async path=>(await fetch(url+path,{headers})).json()
    const ota=await get('/api/updates')
    assert.equal(ota.installed,version)
    assert.equal(ota.state,'unsupported')
    if(round===1){
      const {promisify}=await import('node:util')
      const {execFile}=await import('node:child_process')
      await promisify(execFile)(process.execPath,['network-plan.mjs','configure','http','127.0.0.1',
        new URL(url).port,data,'10.20.30.2','10.20.30.255'])
    }
    const {config}=await get('/api/config')
    const settings=config.projects[config.active].settings
    assert.equal(settings.ip,'10.20.30.2')
    assert.equal(settings.discovery,'10.20.30.255')
    const status=await get('/api/status')
    assert.equal(status.net.mode,'simulation')
    assert.equal(status.blackout,true)
    assert.equal(status.net.sent,0)
    assert.equal((await fetch(url+'/app.mjs',{headers})).status,200)
    console.log(version,process.arch,process.version,'boot',round,'OK')
  }finally{
    if(child.exitCode===null&&child.signalCode===null){
      const closed=once(child,'exit')
      child.kill()
      await closed
    }
  }
}
