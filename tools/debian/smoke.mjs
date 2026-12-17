import {spawn} from 'node:child_process'
import {readFile} from 'node:fs/promises'
import {once} from 'node:events'
import {setTimeout as wait} from 'node:timers/promises'
import assert from 'node:assert/strict'

const version=JSON.parse(await readFile('package.json','utf8')).version
const data=process.cwd()+'/test-state'
let key
for(let round=1;round<=2;round++){
  const child=spawn(process.execPath,['server/app.mjs'],{env:{PATH:process.env.PATH,DMX_DATA:data,DMX_HOST:'127.0.0.1',DMX_PORT:'0'},stdio:['ignore','pipe','inherit']})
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
    const status=await get('/api/status')
    assert.equal(status.net.mode,'simulation')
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
